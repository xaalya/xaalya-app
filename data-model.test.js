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
    const list = (id) => {
      const select = html.match(new RegExp(`<select[^>]*id="${id}"[\\s\\S]*?</select>`))[0];
      return [...new Set([...select.matchAll(/<option[^>]*\bvalue="([A-Z]{3})"/g)].map((m) => m[1]))];
    };
    expect(list("targetCurrency").length).toBeGreaterThan(10);
    for (const code of list("targetCurrency")) expect(dataModel.TARGET_CURRENCIES).toContain(code);
    expect(list("sourceCurrency").sort()).toEqual([...dataModel.SOURCE_CURRENCIES].sort());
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

  test("Benchmark public : chiffres du document de présentation (EUR → XOF)", () => {
    const at = (amount) => computeBankBenchmark({ source: "EUR", target: "XOF", amount, ratesData });
    expect([500, 1000, 5000, 10000].map((a) => at(a).effectiveCostPct)).toEqual([5.98, 4.34, 2.95, 2.76]);
    expect(at(1000).netCentral).toBeCloseTo(627488.47, 1);
    expect(at(1000).netMin).toBeCloseTo(617649.11, 1);
    expect(at(1000).netMax).toBeCloseTo(637327.82, 1);
  });

  // Le fichier privé n'existe que sur le poste de travail : en intégration continue, test sauté.
  const prive = path.join(__dirname, "workers/cout-prive.json");
  (fs.existsSync(prive) ? test : test.skip)("table publique = formule privée, aux 4 paliers", () => {
    const src = fs.readFileSync(path.join(__dirname, "workers/data-model.js"), "utf8").replace(/^export /gm, "");
    const { coutPrive } = new Function(`${src}\nreturn { coutPrive };`)();
    const params = JSON.parse(fs.readFileSync(prive, "utf8"));
    const { SWIFT_BENCHMARKS, PALIERS } = require("./xaalyaData.js");
    for (const key of Object.keys(SWIFT_BENCHMARKS)) {
      const [source, target] = key.split("->");
      for (const amount of PALIERS) {
        const pct = computeBankBenchmark({ source, target, amount, ratesData }).effectiveCostPct;
        expect(pct).toBe(Number((coutPrive(params, `${source}/${target}`, amount) * 100).toFixed(2)));
      }
    }
  });

  test("pays du journal identiques à ceux du comparateur", () => {
    const src = fs.readFileSync(path.join(__dirname, "workers/data-model.js"), "utf8").replace(/^export /gm, "");
    const { ZONES, paysDeZone } = new Function(`${src}\nreturn { ZONES, paysDeZone };`)();
    expect(ZONES).toEqual(require("./pays.js").ZONES);
    expect([paysDeZone("XOF", "SN"), paysDeZone("XOF", ""), paysDeZone("NGN", "NG"), paysDeZone("XOF", "CM")]).toEqual(["SN", "-", "-", null]);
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

describe("Indices MarketPulse", () => {
  const M = (() => {
    const src = fs.readFileSync(path.join(__dirname, "workers/data-model.js"), "utf8").replace(/^export /gm, "");
    return new Function(`${src}\nreturn { OPERATORS, tcr, fxSpreadBps, quantile, seasonality, coutPrive, decalerJour };`)();
  })();

  test("codes opérateurs figés, et modes de réception identiques à ceux du site", () => {
    expect(Object.fromEntries(M.OPERATORS.map((o) => [o.id, o.code]))).toEqual({
      nala: "op01", sendwave: "op02", taptap: "op03", lemfi: "op04", paysend: "op05", wise: "op06",
      remitly: "op07", worldremit: "op08", wu: "op09", mg: "op10", ria: "op11",
    });
    const src = fs.readFileSync(path.join(__dirname, "xaalyaRates.js"), "utf8");
    const site = JSON.parse(src.match(/OPERATOR_DELIVERY_PROFILES = (\{.*\});/)[1]);
    const rails = { mMobile: "mobile_money", mCash: "cash_pickup", mBank: "banque" };
    for (const op of M.OPERATORS) expect([...op.rails].sort()).toEqual(site[op.id].map((e) => rails[e.modeKey]).sort());
  });

  test("TCR, FX Spread et quartiles", () => {
    expect(M.tcr(200, 200 * 655.957 * 0.97, 655.957)).toBeCloseTo(0.03, 10);
    expect(M.fxSpreadBps(990, 1000)).toBeCloseTo(100, 10);
    expect(M.fxSpreadBps(null, 1000)).toBeNull();
    expect([0.25, 0.5, 0.75].map((q) => M.quantile([4, 1, 3, 2, 5], q))).toEqual([2, 3, 4]);
    expect(M.quantile([], 0.5)).toBeNull();
  });

  test("export publiable : regroupement sous 10, et aucun petit nombre déductible", () => {
    const { exporterSoi } = new Function(`${fs.readFileSync(path.join(__dirname, "workers/data-model.js"), "utf8").replace(/^export /gm, "")}\nreturn { exporterSoi };`)();
    const c = (arrivee, n) => ({ depart: "FR", arrivee, rail: "banque", n });
    expect(exporterSoi([c("SN", 9)])).toEqual([]);
    const groupe = exporterSoi([c("SN", 80), c("CI", 8), c("ML", 12), c("BJ", 5)]);
    expect(groupe.map((r) => [r.dest, r.part_pct, r.is_grouped])).toEqual([["SN", 76.2, false], ["ML", 11.4, false], ["OTHER_UNDER_THRESHOLD", 12.4, true]]);
    const masque = exporterSoi([c("SN", 90), c("CI", 3)]);
    expect(masque.map((r) => [r.dest, r.part_pct])).toEqual([["SN", 100], ["OTHER_UNDER_THRESHOLD", null]]);
  });

  test("Seasonality : semaine / moyenne des 12 précédentes, null avant 12 semaines", () => {
    const fin = "2026-12-27";
    const rows = Array.from({ length: 91 }, (_, i) => ({ day: M.decalerJour(fin, -i), n: i < 7 ? 2 : 1 }));
    expect(M.seasonality(rows, fin, M.decalerJour(fin, -90)).facteur).toBeCloseTo(200, 10);
    expect(M.seasonality(rows, fin, M.decalerJour(fin, -60)).facteur).toBeNull();
  });

  test("coût privé : null sans paramètres, plancher par défaut, borné", () => {
    const p = { termes: [[10, -1]], planchers: { "EUR/XOF": 0.01, defaut: 0.02 } };
    expect(M.coutPrive(p, "EUR/XOF", 100)).toBeCloseTo(0.11, 10);
    expect(M.coutPrive(p, "USD/NGN", 100)).toBeCloseTo(0.12, 10);
    expect(M.coutPrive(p, "EUR/XOF", 1)).toBe(1);
    expect(M.coutPrive(null, "EUR/XOF", 100)).toBeNull();
  });
});
