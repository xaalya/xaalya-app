// Indices xaalyaData, méthode v1 : calculs purs sur les compteurs agrégés du worker.
//
// Entrées : lignes { day, corridor, amountBand, count } (simulations du comparateur, tranches
// en équivalent euros) et entrées de relevé { r, o, b } (workers/data-model.js).
// Méthode : document « Xaalya Data Pro » (Cost, Build, Family, Travel). Le document décrit les
// composantes de chaque score sans en fixer les poids : les poids et seuils ci-dessous sont un
// premier réglage, nommés pour être ajustés en un seul endroit (WEIGHTS, THRESHOLDS).
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.XaalyaIndices = api;
})(typeof window !== "undefined" ? window : null, function () {
  "use strict";

  const BANDS = [
    [0, 30, "0-30"],
    [30, 100, "30-100"],
    [100, 200, "100-200"],
    [200, 300, "200-300"],
    [300, 400, "300-400"],
    [400, 600, "400-600"],
    [600, 1000, "600-1000"],
    [1000, 1500, "1000-1500"],
    [1500, 2000, "1500-2000"],
    [2000, 3000, "2000-3000"],
    [3000, 5000, "3000-5000"],
    [5000, Infinity, "5000+"],
  ];
  const BAND_ORDER = BANDS.map((b) => b[2]);

  // Lectures des mêmes simulations (document, § « Comment tu le calcules ») :
  const FAMILY_BANDS = ["30-100", "100-200", "200-300", "300-400"]; // 30 à 400
  const RECURRENT_BANDS = ["100-200", "200-300"]; // 100 à 300, fin / début de mois
  const TRAVEL_BANDS = ["400-600", "600-1000", "1000-1500"]; // 400 à 1 500
  const BUILD_BANDS = ["1000-1500", "1500-2000", "2000-3000", "3000-5000", "5000+"]; // > 1 000
  const SITE_BANDS = ["3000-5000", "5000+"]; // > 3 000, « le vrai chantier »

  // Sous ce nombre de simulations sur la période, aucun score n'est publié.
  const MIN_SAMPLE = 30;

  const WEIGHTS = {
    family: { regularity: 40, familyShare: 30, stability: 20, noPeaks: 10 },
    build: { share1000: 50, share3000: 20, regularity: 30 },
    travel: { volume: 40, preTravelShare: 30, timing: 30 },
  };
  const THRESHOLDS = {
    build: { share1000Full: 0.4, share3000Full: 0.15, monthMinBig: 5 },
    travel: { volumeFull: 0.5, shareGrowthFull: 1, shareFloor: 0.05, windowStartDays: 28, windowLengthDays: 10 },
    family: { peakShareFull: 0.1 },
  };

  // Départs types. Fêtes lunaires : dates estimées, à une journée près selon l'observation.
  const EVENTS = [
    { name: "Noël et fin d'année", month: 12, day: 20 },
    { name: "Vacances d'été", month: 7, day: 5 },
    { name: "Rentrée de septembre", month: 9, day: 1 },
    { name: "Korité / Aïd el-Fitr", dates: ["2026-03-20", "2027-03-10", "2028-02-27", "2029-02-14", "2030-02-04"] },
    { name: "Tabaski / Aïd el-Kébir", dates: ["2026-05-27", "2027-05-16", "2028-05-05", "2029-04-24", "2030-04-13"] },
  ];

  const clamp01 = (x) => Math.max(0, Math.min(1, x));

  function addDays(day, n) {
    const d = new Date(`${day}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }

  function daysBetween(a, b) {
    return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
  }

  function bandBounds(label) {
    const band = BANDS.find((b) => b[2] === label);
    return band ? [band[0], band[1]] : null;
  }

  const inRange = (rows, from, to) => rows.filter((r) => r.day >= from && r.day <= to);
  const inBands = (rows, labels) => rows.filter((r) => labels.includes(r.amountBand));
  const total = (rows) => rows.reduce((s, r) => s + r.count, 0);

  function countsByBand(rows) {
    const m = new Map();
    for (const r of rows) m.set(r.amountBand, (m.get(r.amountBand) || 0) + r.count);
    return m;
  }

  // Médiane d'une distribution par tranches (interpolation linéaire dans la tranche médiane).
  // Tranche ouverte « 5000+ » : renvoie sa borne basse (la médiane est « au moins 5 000 »).
  function groupedMedian(counts, labels = BAND_ORDER) {
    const ordered = BAND_ORDER.filter((l) => labels.includes(l));
    const n = ordered.reduce((s, l) => s + (counts.get(l) || 0), 0);
    if (!n) return null;
    const half = n / 2;
    let cum = 0;
    for (const label of ordered) {
      const f = counts.get(label) || 0;
      if (f > 0 && cum + f >= half) {
        const [min, max] = bandBounds(label);
        return max === Infinity ? min : min + ((half - cum) / f) * (max - min);
      }
      cum += f;
    }
    return null;
  }

  function weeklySeries(rows, end, weeks, labels = null) {
    const out = [];
    for (let i = weeks - 1; i >= 0; i--) {
      const to = addDays(end, -7 * i);
      const from = addDays(to, -6);
      const slice = inRange(rows, from, to);
      out.push({ from, to, count: total(labels ? inBands(slice, labels) : slice) });
    }
    return out;
  }

  function scoreLabel(score, labels) {
    if (score > 70) return labels[0];
    if (score >= 40) return labels[1];
    return labels[2];
  }

  // Family Index (7 derniers jours) : régularité, part familiale, stabilité du ticket, absence de pics.
  function familyIndex(rows, end) {
    const week = inRange(rows, addDays(end, -6), end);
    const prev = inRange(rows, addDays(end, -34), addDays(end, -7));
    const n = total(week);
    const weekly = weeklySeries(rows, end, 12, FAMILY_BANDS);
    if (n < MIN_SAMPLE) return { status: "insufficient", n, weekly };

    const fam = inBands(week, FAMILY_BANDS);
    const nFamily = total(fam);
    const regularity = new Set(fam.filter((r) => r.count > 0).map((r) => r.day)).size / 7;
    const familyShare = nFamily / n;
    const median = groupedMedian(countsByBand(fam), FAMILY_BANDS);
    const medianPrev = groupedMedian(countsByBand(inBands(prev, FAMILY_BANDS)), FAMILY_BANDS);
    const hasHistory = median !== null && medianPrev !== null;
    const stability = hasHistory ? clamp01(1 - Math.abs(median - medianPrev) / medianPrev) : 0.5;
    const peakShare = total(inBands(week, SITE_BANDS)) / n;
    const noPeaks = 1 - clamp01(peakShare / THRESHOLDS.family.peakShareFull);

    const w = WEIGHTS.family;
    const score = Math.round(w.regularity * regularity + w.familyShare * familyShare + w.stability * stability + w.noPeaks * noPeaks);
    const recurrentRows = inBands(fam, RECURRENT_BANDS).filter((r) => {
      const dom = Number(r.day.slice(8, 10));
      return dom >= 25 || dom <= 5;
    });
    return {
      status: "ok",
      score,
      label: scoreLabel(score, ["Très régulier", "Régulier", "Occasionnel"]),
      n,
      nFamily,
      medianTicket: median,
      medianTicketPrev: medianPrev,
      hasHistory,
      recurrentShare: nFamily ? total(recurrentRows) / nFamily : null,
      components: { regularity, familyShare, stability, noPeaks },
      weekly,
    };
  }

  function monthKey(day) {
    return day.slice(0, 7);
  }

  function lastMonths(end, count) {
    const [y, m] = end.split("-").map(Number);
    const out = [];
    for (let i = count - 1; i >= 0; i--) {
      const d = new Date(Date.UTC(y, m - 1 - i, 1));
      out.push(d.toISOString().slice(0, 7));
    }
    return out;
  }

  // Build Index (30 derniers jours) : part des gros montants, part des très gros, régularité sur 3 mois.
  function buildIndex(rows, end) {
    const m1 = inRange(rows, addDays(end, -29), end);
    const m2 = inRange(rows, addDays(end, -59), addDays(end, -30));
    const m3 = inRange(rows, addDays(end, -89), addDays(end, -60));
    const before = inRange(rows, addDays(end, -119), addDays(end, -90));
    const months = lastMonths(end, 12);
    const monthly = months.map((month) => ({
      month,
      count: total(inBands(rows.filter((r) => monthKey(r.day) === month), BUILD_BANDS)),
    }));
    const n = total(m1);
    if (n < MIN_SAMPLE) return { status: "insufficient", n, monthly };

    const big = inBands(m1, BUILD_BANDS);
    const nBig = total(big);
    const share1000 = nBig / n;
    const share3000 = total(inBands(m1, SITE_BANDS)) / n;
    const t = THRESHOLDS.build;
    const regularity = [m1, m2, m3].filter((m) => total(inBands(m, BUILD_BANDS)) >= t.monthMinBig).length / 3;
    const median = groupedMedian(countsByBand(big), BUILD_BANDS);
    const medianBefore = groupedMedian(countsByBand(inBands(before, BUILD_BANDS)), BUILD_BANDS);
    const share = (labels) => (nBig ? total(inBands(big, labels)) / nBig : null);

    const w = WEIGHTS.build;
    const score = Math.round(
      w.share1000 * clamp01(share1000 / t.share1000Full) + w.share3000 * clamp01(share3000 / t.share3000Full) + w.regularity * regularity
    );
    return {
      status: "ok",
      score,
      label: scoreLabel(score, ["Boom", "Activité normale", "Ralentissement"]),
      n,
      nBig,
      share1000,
      share3000,
      regularity,
      medianTicket: median,
      medianTicketChange: median !== null && medianBefore ? median / medianBefore - 1 : null,
      split: {
        "1000-2000": share(["1000-1500", "1500-2000"]),
        "2000-5000": share(["2000-3000", "3000-5000"]),
        "5000+": share(["5000+"]),
      },
      monthly,
    };
  }

  function nextEvent(day) {
    const year = Number(day.slice(0, 4));
    const candidates = [];
    for (const ev of EVENTS) {
      const dates = ev.dates || [year, year + 1].map((y) => `${y}-${String(ev.month).padStart(2, "0")}-${String(ev.day).padStart(2, "0")}`);
      const next = dates.filter((d) => d >= day).sort()[0];
      if (next) candidates.push({ name: ev.name, date: next, days: daysBetween(day, next), estimated: Boolean(ev.dates) });
    }
    candidates.sort((a, b) => a.days - b.days);
    return candidates[0] || null;
  }

  // Travel Signal (7 derniers jours) : volume vs 4 semaines, montée des 400-1 500, calendrier.
  function travelSignal(rows, end) {
    const week = inRange(rows, addDays(end, -6), end);
    const prev = inRange(rows, addDays(end, -34), addDays(end, -7));
    const n = total(week);
    const weekly = weeklySeries(rows, end, 12);
    const event = nextEvent(end);
    if (n < MIN_SAMPLE) return { status: "insufficient", n, weekly, event };

    const t = THRESHOLDS.travel;
    const prevTotal = total(prev);
    const prevWeeklyAvg = prevTotal / 4;
    const volumeChange = prevWeeklyAvg > 0 ? n / prevWeeklyAvg - 1 : null;
    const travelShare = total(inBands(week, TRAVEL_BANDS)) / n;
    const travelSharePrev = prevTotal > 0 ? total(inBands(prev, TRAVEL_BANDS)) / prevTotal : null;
    const weeksToEvent = event ? event.days / 7 : Infinity;
    const timing = weeksToEvent >= 4 && weeksToEvent <= 6 ? 1 : weeksToEvent >= 2 && weeksToEvent <= 8 ? 0.5 : 0;
    const volume = volumeChange === null ? 0 : clamp01(volumeChange / t.volumeFull);
    // Croissance relative de la part 400-1 500. Plancher de 5 % sur la part de référence :
    // passer de 0 % à 30 % est un signal fort, pas une division par zéro.
    const preTravelShare =
      travelSharePrev === null
        ? 0
        : clamp01((travelShare - travelSharePrev) / Math.max(travelSharePrev, t.shareFloor) / t.shareGrowthFull);

    const w = WEIGHTS.travel;
    const score = Math.round(w.volume * volume + w.preTravelShare * preTravelShare + w.timing * timing);
    const windowFrom = addDays(end, t.windowStartDays);
    return {
      status: "ok",
      score,
      label: scoreLabel(score, ["Signal fort", "Ça chauffe", "Calme"]),
      n,
      volumeChange,
      travelShare,
      travelSharePrev,
      hasHistory: prevTotal > 0,
      medianTicket: groupedMedian(countsByBand(inBands(week, TRAVEL_BANDS)), TRAVEL_BANDS),
      event,
      window: { from: windowFrom, to: addDays(windowFrom, t.windowLengthDays) },
      components: { volume, preTravelShare, timing },
      weekly,
    };
  }

  // Cost Index d'un corridor (relevé du jour) : moyenne simple des opérateurs, comme RPW.
  function costSummary(entry, amountIndex) {
    if (!entry || !Array.isArray(entry.o) || !entry.o.length) return null;
    const o = entry.o;
    return {
      mean: o.reduce((s, x) => s + x, 0) / o.length,
      best: Math.min(...o),
      worst: Math.max(...o),
      bank: Array.isArray(entry.b) ? entry.b[amountIndex] ?? null : null,
    };
  }

  function volatility(values) {
    const v = values.filter((x) => typeof x === "number" && Number.isFinite(x));
    if (!v.length) return null;
    const mean = v.reduce((s, x) => s + x, 0) / v.length;
    const sd = Math.sqrt(v.reduce((s, x) => s + (x - mean) ** 2, 0) / v.length);
    return { n: v.length, mean, sd, min: Math.min(...v), max: Math.max(...v) };
  }

  // Classement des corridors pour un indice : seulement ceux qui ont assez de données.
  function rankCorridors(rows, end, indexFn) {
    const byCorridor = new Map();
    for (const r of rows) {
      if (!byCorridor.has(r.corridor)) byCorridor.set(r.corridor, []);
      byCorridor.get(r.corridor).push(r);
    }
    const ranked = [];
    for (const [corridor, list] of byCorridor) {
      const result = indexFn(list, end);
      if (result.status === "ok") ranked.push({ corridor, ...result });
    }
    return ranked.sort((a, b) => b.score - a.score || b.n - a.n);
  }

  return {
    BANDS,
    FAMILY_BANDS,
    RECURRENT_BANDS,
    TRAVEL_BANDS,
    BUILD_BANDS,
    SITE_BANDS,
    MIN_SAMPLE,
    WEIGHTS,
    THRESHOLDS,
    EVENTS,
    addDays,
    daysBetween,
    bandBounds,
    countsByBand,
    groupedMedian,
    familyIndex,
    buildIndex,
    travelSignal,
    nextEvent,
    costSummary,
    volatility,
    rankCorridors,
  };
});
