// Modèle xaalyaData : univers des 294 corridors, fusion des taux publics et relevé quotidien.
//
// Le relevé reprend exactement les calculs affichés sur le site :
//   - taux de référence : même fusion des sources publiques que update-rates.js (rates.json) ;
//   - coût des 11 opérateurs : même formule que xaalyaRates.js (OPERATOR_PROFILES) ;
//   - repère bancaire / SWIFT : même formule que xaalyaData.js (computeBankBenchmark).
// data-model.test.js vérifie que les deux restent identiques. Si le modèle du site change,
// changer aussi ce fichier et MODEL_VERSION : chaque relevé garde la version qui l'a produit.

export const MODEL_VERSION = "2026-12-20-site-v1";

// 7 devises d'envoi × 42 devises africaines = 294 corridors (generate-rates.js).
export const SOURCE_CURRENCIES = ["EUR", "USD", "GBP", "CHF", "AED", "CAD", "CNY"];
export const TARGET_CURRENCIES = [
  "AOA", "BIF", "BWP", "CDF", "CVE", "DJF", "DZD", "EGP", "ERN", "ETB",
  "GMD", "GHS", "GNF", "KES", "KMF", "LRD", "LSL", "LYD", "MAD", "MGA",
  "MRU", "MUR", "MWK", "MZN", "NAD", "NGN", "RWF", "SCR", "SDG", "SLE",
  "SOS", "SSP", "STN", "SZL", "TND", "TZS", "UGX", "XAF", "XOF", "ZAR",
  "ZMW", "ZWG",
];
export const CORRIDORS = SOURCE_CURRENCIES.flatMap((s) => TARGET_CURRENCIES.map((t) => `${s}/${t}`));
const CORRIDOR_SET = new Set(CORRIDORS);

export function isKnownCorridor(value) {
  return typeof value === "string" && CORRIDOR_SET.has(value);
}

// Parités fixes garanties par traité (zone franc), comme update-rates.js.
export const FIXED_EUR_PEGS = { XOF: 655.957, XAF: 655.957, KMF: 491.96775 };

// Copie de OPERATOR_PROFILES (xaalyaRates.js) : coût total = 0,6 % + décalage de l'opérateur.
export const OPERATORS = [
  { id: "nala", name: "Nala", category: "digital", costOffset: -0.0025 },
  { id: "sendwave", name: "Sendwave", category: "digital", costOffset: -0.0018 },
  { id: "taptap", name: "Taptap Send", category: "digital", costOffset: -0.0012 },
  { id: "lemfi", name: "Lemfi", category: "digital", costOffset: 0.0 },
  { id: "paysend", name: "Paysend", category: "digital", costOffset: 0.0012 },
  { id: "wise", name: "Wise", category: "digital", costOffset: 0.002 },
  { id: "remitly", name: "Remitly", category: "digital", costOffset: 0.0028 },
  { id: "worldremit", name: "WorldRemit", category: "digital", costOffset: 0.0035 },
  { id: "wu", name: "Western Union", category: "traditional", costOffset: -0.003 },
  { id: "mg", name: "MoneyGram", category: "traditional", costOffset: 0.0 },
  { id: "ria", name: "Ria Money Transfer", category: "traditional", costOffset: 0.0025 },
];

// Copie de SWIFT_BENCHMARKS et DEFAULT_SWIFT_BENCHMARK (xaalyaData.js), coût de base seulement.
const SWIFT_BASE_COST = {
  "EUR->XOF": 0.062,
  "EUR->XAF": 0.064,
  "USD->NGN": 0.072,
  "GBP->NGN": 0.074,
  "USD->XOF": 0.066,
  "GBP->XOF": 0.067,
  "EUR->MAD": 0.056,
  "USD->KES": 0.066,
  "GBP->GHS": 0.075,
  "EUR->ZAR": 0.052,
  "USD->TZS": 0.070,
  "USD->UGX": 0.069,
  "EUR->RWF": 0.068,
};
const SWIFT_DEFAULT_COST = 0.068;

// Montants indicatifs du relevé, dans la devise d'envoi (méthode Banque mondiale : 200).
export const SNAPSHOT_AMOUNTS = [100, 200, 500, 1000];

export function operatorCostPct(operator) {
  const offset = typeof operator.costOffset === "number" ? operator.costOffset : 0.01;
  return Math.max(0.1, Number(((0.006 + offset) * 100).toFixed(2)));
}

export function bankCostPct(source, target, amount) {
  const base = SWIFT_BASE_COST[`${source}->${target}`] ?? SWIFT_DEFAULT_COST;
  const amt = Math.max(1, Number(amount || 0));
  const sizeFactor = Math.max(0.7, Math.min(1.2, 500 / Math.max(1, amt)));
  const ratio = Math.max(0.015, Math.min(0.25, base * sizeFactor));
  return Number((ratio * 100).toFixed(2));
}

function positiveNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function upperKeys(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj || {})) {
    const n = positiveNumber(v);
    if (n !== null) out[String(k).toUpperCase()] = n;
  }
  return out;
}

// Même ordre de priorité que update-rates.js : secours < principale < BCE < parités fixes.
export function mergeRates({ primary = null, backup = null, ecb = null } = {}) {
  if (!primary && !backup) return null;
  const pool = { ...upperKeys(backup), ...upperKeys(primary) };
  Object.assign(pool, upperKeys(ecb));
  Object.assign(pool, FIXED_EUR_PEGS);
  pool.EUR = 1;
  return pool;
}

// Taux croisé depuis un panier en base EUR (1 EUR = rates[X] X).
export function crossRate(rates, source, target) {
  if (source === target) return 1;
  if (source === "EUR" && FIXED_EUR_PEGS[target]) return FIXED_EUR_PEGS[target];
  const s = source === "EUR" ? 1 : positiveNumber(rates && rates[source]);
  const t = target === "EUR" ? 1 : positiveNumber(rates && rates[target]);
  return s && t ? t / s : null;
}

function round(value, digits) {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}

// Relevé d'un jour, compact (≈ 40 Ko) : pour chaque corridor, le taux de référence « r »,
// le coût total des opérateurs « o » (même ordre que operators) et le repère bancaire « b »
// pour chaque montant indicatif (même ordre que amounts). Un corridor sans taux est noté
// dans « missing », jamais inventé.
export function buildSnapshot(day, rates, sources, takenAt = new Date().toISOString()) {
  const operatorCosts = OPERATORS.map(operatorCostPct);
  const corridors = {};
  const missing = [];
  for (const corridor of CORRIDORS) {
    const [source, target] = corridor.split("/");
    const r = crossRate(rates, source, target);
    if (r === null) {
      missing.push(corridor);
      continue;
    }
    corridors[corridor] = {
      r: round(r, r >= 100 ? 4 : 8),
      o: operatorCosts,
      b: SNAPSHOT_AMOUNTS.map((a) => bankCostPct(source, target, a)),
    };
  }
  return {
    day,
    takenAt,
    modelVersion: MODEL_VERSION,
    sources,
    operators: OPERATORS.map((op) => op.id),
    amounts: SNAPSHOT_AMOUNTS,
    corridors,
    missing,
  };
}

// Sources publiques ouvertes, les mêmes que update-rates.js (aucun site commercial).
export const RATE_SOURCES = {
  primary: [
    ["FawazAhmed-OpenCurrencyAPI", "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/eur.json"],
    ["FawazAhmed-CloudflareMirror", "https://latest.currency-api.pages.dev/v1/currencies/eur.json"],
  ],
  backup: ["Open-ER-API", "https://open.er-api.com/v6/latest/EUR"],
  ecb: ["ECB-Frankfurter", "https://api.frankfurter.app/latest?from=EUR"],
};

async function fetchJson(fetchImpl, url) {
  const res = await fetchImpl(url, {
    headers: { "user-agent": "Xaalya-OpenRates-Bot/1.0", accept: "application/json" },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// Interroge les sources ; renvoie le panier fusionné et la liste des sources utilisées,
// ou null si ni la source principale ni la source de secours n'a répondu.
export async function fetchPublicRates(fetchImpl = fetch) {
  const used = [];
  const failures = [];
  let primary = null;
  for (const [name, url] of RATE_SOURCES.primary) {
    try {
      const data = await fetchJson(fetchImpl, url);
      if (data && data.eur && typeof data.eur === "object") {
        primary = data.eur;
        used.push(name);
        break;
      }
      failures.push(`${name}: format`);
    } catch (err) {
      failures.push(`${name}: ${err && err.message}`);
    }
  }
  const optional = async ([name, url], pick) => {
    try {
      const value = pick(await fetchJson(fetchImpl, url));
      if (value && typeof value === "object") {
        used.push(name);
        return value;
      }
      failures.push(`${name}: format`);
    } catch (err) {
      failures.push(`${name}: ${err && err.message}`);
    }
    return null;
  };
  const backup = await optional(RATE_SOURCES.backup, (d) => d && d.rates);
  const ecb = await optional(RATE_SOURCES.ecb, (d) => d && d.rates);
  const rates = mergeRates({ primary, backup, ecb });
  if (rates) used.push("BCEAO-BEAC-FixedParity");
  return { rates, sources: used, failures };
}
