const fs = require("fs");
const path = require("path");
const X = require("./indices.js");

const END = "2026-12-20";
const C = "EUR/XOF";

// n simulations par jour sur les jours [from, to] (décalages par rapport à END), dans une tranche.
function fill(rows, fromOffset, toOffset, band, perDay, corridor = C) {
  for (let i = fromOffset; i <= toOffset; i++) rows.push({ day: X.addDays(END, -i), corridor, amountBand: band, count: perDay });
  return rows;
}

describe("Indices xaalyaData (méthode v1)", () => {
  test("mêmes tranches que le worker", () => {
    const worker = fs.readFileSync(path.join(__dirname, "../workers/store-telemetry.js"), "utf8");
    const labels = [...worker.match(/const AMOUNT_BANDS = \[([\s\S]*?)\];/)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    expect(X.BANDS.map((b) => b[2])).toEqual(labels);
  });

  test("médiane par tranches : interpolée, bornée sur la tranche ouverte, nulle sans données", () => {
    expect(X.groupedMedian(new Map([["100-200", 10]]))).toBe(150);
    expect(X.groupedMedian(new Map([["100-200", 5], ["200-300", 5]]))).toBe(200);
    expect(X.groupedMedian(new Map([["5000+", 3]]))).toBe(5000);
    expect(X.groupedMedian(new Map())).toBeNull();
    expect(X.groupedMedian(new Map([["100-200", 4], ["3000-5000", 9]]), X.FAMILY_BANDS)).toBe(150);
  });

  test("aucun score publié sous 30 simulations", () => {
    const rows = fill([], 0, 6, "100-200", 4); // 28
    expect(X.familyIndex(rows, END)).toMatchObject({ status: "insufficient", n: 28 });
    expect(X.travelSignal(rows, END).status).toBe("insufficient");
    expect(X.buildIndex(rows, END).status).toBe("insufficient");
  });

  test("Family : corridor familial régulier et stable → score élevé", () => {
    const rows = fill([], 0, 34, "100-200", 6);
    const r = X.familyIndex(rows, END);
    expect(r.status).toBe("ok");
    expect(r.components).toEqual({ regularity: 1, familyShare: 1, stability: 1, noPeaks: 1 });
    expect(r.score).toBe(100);
    expect(r.label).toBe("Très régulier");
    expect(r.medianTicket).toBe(150);
    expect(r.weekly).toHaveLength(12);
    // Jours 25 → 5 parmi les 7 derniers jours (14 → 20 décembre) : aucun.
    expect(r.recurrentShare).toBe(0);
  });

  test("Family : envois occasionnels et gros montants → score bas", () => {
    const rows = [];
    fill(rows, 0, 0, "3000-5000", 20);
    fill(rows, 3, 3, "100-200", 10);
    const r = X.familyIndex(rows, END);
    expect(r.score).toBeLessThan(40);
    expect(r.label).toBe("Occasionnel");
    expect(r.hasHistory).toBe(false);
  });

  test("Build : forte part de gros montants réguliers sur 3 mois → boom", () => {
    const rows = [];
    fill(rows, 0, 89, "1500-2000", 1);
    fill(rows, 0, 29, "3000-5000", 1);
    fill(rows, 0, 29, "100-200", 1);
    const r = X.buildIndex(rows, END);
    expect(r.status).toBe("ok");
    expect(r.share1000).toBeCloseTo(2 / 3, 5);
    expect(r.regularity).toBe(1);
    expect(r.score).toBe(100);
    expect(r.label).toBe("Boom");
    expect(r.split["1000-2000"]).toBeCloseTo(0.5, 5);
    expect(r.split["2000-5000"]).toBeCloseTo(0.5, 5);
    expect(r.monthly).toHaveLength(12);
    expect(r.monthly[11].month).toBe("2026-12");
  });

  test("Travel : volume et part 400-1 500 en hausse avant une fête", () => {
    const rows = [];
    fill(rows, 7, 34, "100-200", 2); // 4 semaines calmes : 14 / semaine
    fill(rows, 0, 6, "600-1000", 5); // semaine en cours : 35, toutes pré-voyage
    const end = "2026-11-15"; // Noël (départs types le 20/12) dans 5 semaines
    const shifted = rows.map((r) => ({ ...r, day: X.addDays(r.day, X.daysBetween(END, end)) }));
    const r = X.travelSignal(shifted, end);
    expect(r.status).toBe("ok");
    expect(r.event.name).toBe("Noël et fin d'année");
    expect(r.components).toEqual({ volume: 1, preTravelShare: 1, timing: 1 });
    expect(r.score).toBe(100);
    expect(r.window).toEqual({ from: "2026-12-13", to: "2026-12-23" });
  });

  test("Travel : part 400-1 500 stable → aucun point de croissance", () => {
    const rows = [];
    fill(rows, 0, 34, "400-600", 3);
    fill(rows, 0, 34, "100-200", 3);
    expect(X.travelSignal(rows, END).components.preTravelShare).toBe(0);
  });

  test("prochain événement du calendrier, fêtes lunaires marquées comme estimées", () => {
    expect(X.nextEvent("2026-12-21")).toMatchObject({ name: "Korité / Aïd el-Fitr", date: "2027-03-10", estimated: true });
    expect(X.nextEvent("2026-06-10")).toMatchObject({ name: "Vacances d'été", date: "2026-07-05", days: 25, estimated: false });
  });

  test("Cost Index : moyenne simple des opérateurs, meilleur, banque au montant choisi", () => {
    const s = X.costSummary({ r: 655.957, o: [1, 2, 3], b: [8, 7.44, 6.2, 4.34] }, 1);
    expect(s).toEqual({ mean: 2, best: 1, worst: 3, bank: 7.44 });
    expect(X.costSummary(null, 0)).toBeNull();
    expect(X.volatility([3.2, 4.1, 3.6])).toMatchObject({ n: 3, min: 3.2, max: 4.1 });
    expect(X.volatility([])).toBeNull();
  });

  test("classement : seulement les corridors avec assez de données, du plus haut au plus bas", () => {
    const rows = [];
    fill(rows, 0, 34, "100-200", 6, "EUR/XOF");
    fill(rows, 0, 6, "3000-5000", 6, "USD/NGN");
    fill(rows, 0, 2, "100-200", 1, "GBP/GHS");
    const ranked = X.rankCorridors(rows, END, X.familyIndex);
    expect(ranked.map((r) => r.corridor)).toEqual(["EUR/XOF", "USD/NGN"]);
  });
});
