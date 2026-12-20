const fs = require("fs");
const path = require("path");
const vm = require("vm");

// workers/data-model.js est un module ESM : chargé sans transpileur, comme le worker.
function loadDataModel() {
  const source = fs.readFileSync(path.join(__dirname, "workers/data-model.js"), "utf8");
  const names = [...source.matchAll(/^export (?:async )?(?:const|function) (\w+)/gm)].map((m) => m[1]);
  const module = { exports: {} };
  new Function("module", `${source.replace(/^export /gm, "")}\nmodule.exports = { ${names.join(", ")} };`)(module);
  return module.exports;
}

// Le modèle du comparateur, tel que le navigateur le charge (même méthode que xaalyaRates.test.js).
function loadSiteModel() {
  const noop = () => {};
  const window = { addEventListener: noop };
  const context = {
    window,
    document: { readyState: "complete", addEventListener: noop, getElementById: () => null, documentElement: { lang: "fr" } },
    localStorage: { getItem: () => null },
    fetch: () => Promise.reject(new Error("pas de réseau")),
    console,
  };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "xaalyaRates.js"), "utf8"), context);
  return window.XaalyaModel;
}

const dataModel = loadDataModel();
const site = loadSiteModel();
const { computeBankBenchmark } = require("./xaalyaData.js");
const ratesData = JSON.parse(fs.readFileSync(path.join(__dirname, "rates.json"), "utf8"));
const SAMPLE = ["EUR/XOF", "EUR/XAF", "USD/NGN", "GBP/NGN", "USD/XOF", "GBP/GHS", "CAD/XOF", "CNY/KES", "AED/MAD", "CHF/ZAR"];

describe("Modèle xaalyaData (relevé du worker)", () => {
  test("couvre 294 corridors distincts : 7 devises d'envoi × 42 devises africaines", () => {
    expect(dataModel.CORRIDORS).toHaveLength(294);
    expect(new Set(dataModel.CORRIDORS).size).toBe(294);
    expect(dataModel.isKnownCorridor("EUR/XOF")).toBe(true);
    expect(dataModel.isKnownCorridor("EUR/USD")).toBe(false);
  });

  test("les 42 devises africaines couvrent toutes celles du comparateur", () => {
    const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
    const list = (name) => JSON.parse(html.match(new RegExp(`const ${name} = (\\[[^\\]]*\\])`))[1].replace(/'/g, '"'));
    for (const code of list("devisesCible")) expect(dataModel.TARGET_CURRENCIES).toContain(code);
    expect([...list("devisesSource")].sort()).toEqual([...dataModel.SOURCE_CURRENCIES].sort());
  });

  test.each(SAMPLE)("%s : mêmes opérateurs, mêmes coûts et même taux que le comparateur", (corridor) => {
    const [source, target] = corridor.split("/");
    const result = site.computeEstimates({ source, target, amount: 200, ratesData });
    const siteCosts = Object.fromEntries(result.estimates.map((e) => [e.profile.id, e.effectiveCostPct]));
    const workerCosts = Object.fromEntries(dataModel.OPERATORS.map((op) => [op.id, dataModel.operatorCostPct(op)]));
    expect(workerCosts).toEqual(siteCosts);

    const rates = dataModel.mergeRates({ primary: ratesData.rates });
    expect(dataModel.crossRate(rates, source, target)).toBeCloseTo(result.refRate, 6);
  });

  test("même repère bancaire / SWIFT que xaalyaData.js, sur les 294 corridors", () => {
    const gaps = [];
    for (const corridor of dataModel.CORRIDORS) {
      const [source, target] = corridor.split("/");
      for (const amount of [30, 100, 200, 500, 1000, 5000]) {
        const expected = computeBankBenchmark({ source, target, amount, ratesData }).effectiveCostPct;
        const actual = dataModel.bankCostPct(source, target, amount);
        if (actual !== expected) gaps.push(`${corridor} ${amount}: ${actual} au lieu de ${expected}`);
      }
    }
    expect(gaps).toEqual([]);
  });

  test("fusion des taux : même priorité que update-rates.js, parités fixes en dernier", () => {
    const merged = dataModel.mergeRates({
      backup: { NGN: 1500, XOF: 600, GHS: 15 },
      primary: { ngn: 1600, ghs: 0 },
      ecb: { USD: 1.1 },
    });
    expect(merged).toMatchObject({ EUR: 1, NGN: 1600, GHS: 15, USD: 1.1, XOF: 655.957, XAF: 655.957 });
    expect(dataModel.mergeRates({ ecb: { USD: 1.1 } })).toBeNull();
  });

  test("un corridor sans taux est signalé, jamais inventé", () => {
    const rates = dataModel.mergeRates({ primary: { USD: 1.1, NGN: 1650 } });
    const snap = dataModel.buildSnapshot("2026-12-20", rates, ["test"]);
    expect(snap.corridors["USD/NGN"].r).toBeCloseTo(1500, 4);
    expect(snap.corridors["EUR/XOF"].r).toBe(655.957);
    expect(snap.corridors["GBP/NGN"]).toBeUndefined();
    expect(snap.missing).toContain("GBP/NGN");
    expect(Object.keys(snap.corridors).length + snap.missing.length).toBe(294);
  });
});
