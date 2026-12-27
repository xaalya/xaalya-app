// Modèle xaalyaData : univers des 294 corridors, fusion des taux publics et relevé quotidien.
//
// Le relevé reprend exactement les calculs affichés sur le site :
//   - taux de référence : même fusion des sources publiques que update-rates.js (rates.json) ;
//   - coût des 11 opérateurs : même formule que xaalyaRates.js (OPERATOR_PROFILES) ;
//   - repère bancaire / SWIFT : même formule que xaalyaData.js (computeBankBenchmark).
// data-model.test.js vérifie que les deux restent identiques. Si le modèle du site change,
// changer aussi ce fichier et MODEL_VERSION : chaque relevé garde la version qui l'a produit.

export const MODEL_VERSION = "2026-12-27-site-v2";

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
  { id: "nala", code: "op01", name: "Nala", category: "digital", costOffset: -0.0025, rails: ["mobile_money", "banque"] },
  { id: "sendwave", code: "op02", name: "Sendwave", category: "digital", costOffset: -0.0018, rails: ["mobile_money", "banque"] },
  { id: "taptap", code: "op03", name: "Taptap Send", category: "digital", costOffset: -0.0012, rails: ["mobile_money", "banque"] },
  { id: "lemfi", code: "op04", name: "Lemfi", category: "digital", costOffset: 0.0, rails: ["mobile_money", "banque"] },
  { id: "paysend", code: "op05", name: "Paysend", category: "digital", costOffset: 0.0012, rails: ["mobile_money", "banque"] },
  { id: "wise", code: "op06", name: "Wise", category: "digital", costOffset: 0.002, rails: ["banque"] },
  { id: "remitly", code: "op07", name: "Remitly", category: "digital", costOffset: 0.0028, rails: ["mobile_money", "cash_pickup", "banque"] },
  { id: "worldremit", code: "op08", name: "WorldRemit", category: "digital", costOffset: 0.0035, rails: ["mobile_money", "cash_pickup", "banque"] },
  { id: "wu", code: "op09", name: "Western Union", category: "traditional", costOffset: -0.003, rails: ["mobile_money", "cash_pickup", "banque"] },
  { id: "mg", code: "op10", name: "MoneyGram", category: "traditional", costOffset: 0.0, rails: ["mobile_money", "cash_pickup", "banque"] },
  { id: "ria", code: "op11", name: "Ria Money Transfer", category: "traditional", costOffset: 0.0025, rails: ["mobile_money", "cash_pickup", "banque"] },
];

// « code » : identifiant stable de l'opérateur dans le journal. Ne jamais le réattribuer, même si
// l'opérateur change de nom ou disparaît du site ; un nouvel opérateur prend le code suivant.
export const RAILS = ["mobile_money", "cash_pickup", "banque"];

// Montants indicatifs du relevé, dans la devise d'envoi (méthode Banque mondiale : 200).
export const SNAPSHOT_AMOUNTS = [100, 200, 500, 1000];

export function operatorCostPct(operator) {
  const offset = typeof operator.costOffset === "number" ? operator.costOffset : 0.01;
  return Math.max(0.1, Number(((0.006 + offset) * 100).toFixed(2)));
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

// Pays des trois zones monétaires, copiés de pays.js (test de synchronisation). Pour les autres
// monnaies, la devise désigne déjà le pays.
export const ZONES = {
  EUR: ["FR", "IT", "ES", "DE", "BE", "PT", "NL", "LU", "IE", "AT", "FI", "GR", "CY", "MT", "SI", "SK", "EE", "LV", "LT", "HR", "BG"],
  XOF: ["SN", "CI", "ML", "BJ", "TG", "BF", "NE", "GW"],
  XAF: ["CM", "GA", "CG", "TD", "CF", "GQ"],
};

// Pays noté au journal, ou « - » s'il n'est pas précisé. null = pays étranger à la zone : refusé.
export function paysDeZone(devise, pays) {
  if (!pays || pays === "-") return "-";
  if (!ZONES[devise]) return "-";
  return ZONES[devise].includes(pays) ? pays : null;
}

// Relevé d'un jour, compact (≈ 40 Ko) : pour chaque corridor, le taux de référence « r »,
// le coût total des opérateurs « o » (même ordre que operators) et le repère bancaire « b »
// pour chaque montant indicatif (même ordre que amounts). Un corridor sans taux est noté
// dans « missing », jamais inventé. Sans la formule privée (coutBanque), « b » reste à null.
export function buildSnapshot(day, rates, sources, takenAt = new Date().toISOString(), coutBanque = () => null) {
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
      b: SNAPSHOT_AMOUNTS.map((a) => {
        const cout = coutBanque(corridor, a);
        return cout === null ? null : round(cout * 100, 2);
      }),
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

// ---------------------------------------------------------------------------------------
// MarketPulse : indices calculés à la demande sur le journal quotidien. Entrées :
//   recherches [{ day, ref, n }], clics [{ day, ref, op, rail, n }], releves [{ day, heure, r, o }]
// Rien n'est lissé ni supprimé ici : « publiable » dit seulement si le seuil est atteint.

export const SEUIL_PUBLICATION = 10;
const SEMAINES_REFERENCE = 12;

export function decalerJour(day, n) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const somme = (rows) => rows.reduce((s, r) => s + r.n, 0);

export function quantile(values, q) {
  const v = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!v.length) return null;
  const pos = (v.length - 1) * q;
  const bas = Math.floor(pos);
  return v[bas] + (v[Math.min(bas + 1, v.length - 1)] - v[bas]) * (pos - bas);
}

// Share of Intent = clics de l'opérateur (ou du mode de réception) / clics totaux, sur les lignes déjà filtrées.
export function shareOfIntent(clics) {
  const total = somme(clics);
  const parts = (champ) => {
    const cumul = new Map();
    for (const c of clics) cumul.set(c[champ], (cumul.get(c[champ]) || 0) + c.n);
    return [...cumul].map(([v, n]) => ({ [champ]: v, clics: n, part: n / total, publiable: n >= SEUIL_PUBLICATION })).sort((a, b) => b.clics - a.clics);
  };
  return { total, publiable: total >= SEUIL_PUBLICATION, operateurs: parts("op"), rails: parts("rail") };
}

// Export publiable du Share of Intent, par pays d'envoi x pays de réception x mode de réception.
// Une cellule sous le seuil rejoint OTHER_UNDER_THRESHOLD. Si ce regroupement est lui-même sous le
// seuil, ni sa part ni le total ne sortent : le total moins les autres lignes le révélerait.
export function exporterSoi(clics) {
  const cellules = new Map();
  for (const c of clics) {
    const cle = [c.depart, c.arrivee, c.rail].join("|");
    cellules.set(cle, (cellules.get(cle) || 0) + c.n);
  }
  const total = somme(clics);
  if (total < SEUIL_PUBLICATION) return [];
  const visibles = [...cellules].filter(([, n]) => n >= SEUIL_PUBLICATION).sort((a, b) => b[1] - a[1]);
  const reste = total - visibles.reduce((s, [, n]) => s + n, 0);
  const base = reste > 0 && reste < SEUIL_PUBLICATION ? total - reste : total;
  const rows = visibles.map(([cle, n]) => {
    const [origin, dest, rail] = cle.split("|");
    return { origin, dest, rail: rail === "-" ? "non_determine" : rail, part_pct: Number(((n / base) * 100).toFixed(1)), is_grouped: false, source_type: "observe" };
  });
  if (reste >= SEUIL_PUBLICATION) {
    rows.push({ origin: "OTHER_UNDER_THRESHOLD", dest: "OTHER_UNDER_THRESHOLD", rail: "OTHER_UNDER_THRESHOLD", part_pct: Number(((reste / base) * 100).toFixed(1)), is_grouped: true, source_type: "observe" });
  } else if (reste > 0) {
    rows.push({ origin: "OTHER_UNDER_THRESHOLD", dest: "OTHER_UNDER_THRESHOLD", rail: "OTHER_UNDER_THRESHOLD", part_pct: null, is_grouped: true, source_type: "observe" });
  }
  return rows;
}

// TCR = 1 - (montant reçu converti au taux de référence / montant envoyé).
export function tcr(envoye, recu, tauxReference) {
  return envoye > 0 && tauxReference > 0 ? 1 - recu / tauxReference / envoye : null;
}

// FX Spread en points de base. Demande un vrai taux d'opérateur : le modèle du site ne sépare
// pas les frais de la marge de change, il ne peut donc pas l'alimenter.
export function fxSpreadBps(tauxOperateur, tauxReference) {
  return tauxOperateur > 0 && tauxReference > 0 ? ((tauxReference - tauxOperateur) / tauxReference) * 10000 : null;
}

// Seasonality Factor = recherches des 7 jours finissant à « fin » / moyenne des 12 semaines
// précédentes x 100. null tant que le journal n'a pas ces 12 semaines (« premierJour »).
export function seasonality(recherches, fin, premierJour) {
  const debutSemaine = decalerJour(fin, -6);
  const debutReference = decalerJour(debutSemaine, -7 * SEMAINES_REFERENCE);
  const semaine = somme(recherches.filter((r) => r.day >= debutSemaine && r.day <= fin));
  const reference = somme(recherches.filter((r) => r.day >= debutReference && r.day < debutSemaine));
  const jours = premierJour && premierJour < debutSemaine ? Math.round((Date.parse(debutSemaine) - Date.parse(premierJour)) / 86400000) : 0;
  const semaines = Math.min(SEMAINES_REFERENCE, Math.floor(jours / 7));
  const complet = semaines === SEMAINES_REFERENCE && reference > 0;
  return { semaine, semaines, facteur: complet ? (semaine / (reference / SEMAINES_REFERENCE)) * 100 : null, publiable: complet && semaine >= SEUIL_PUBLICATION };
}

// Coût privé d'un corridor : somme de termes c x montant^e, plus un plancher par corridor. Les
// coefficients ne sont pas dans le dépôt (le site publie ce fichier) : ils viennent du secret
// COUT_PRIVE du worker. Sans secret valide, pas de valeur.
export function coutPrive(params, corridor, montant) {
  if (!params || !Array.isArray(params.termes) || !params.planchers || !(montant > 0)) return null;
  const plancher = params.planchers[corridor] ?? params.planchers.defaut;
  const cout = params.termes.reduce((s, [c, e]) => s + c * montant ** e, plancher);
  return Number.isFinite(cout) ? Math.max(0, Math.min(1, cout)) : null;
}
