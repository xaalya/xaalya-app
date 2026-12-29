// Worker Cloudflare : données xaalyaData et xaalyaStore, lues par le dashboard d'administration
// du site.
//   POST /              clic de la boutique (xaalyaStore.js)
//   POST /sim           simulation du comparateur (simulation-signal.js)
//   GET  /stats         clics de la boutique (jeton)
//   GET  /admin/data/*  simulations, relevés des corridors (jeton)
//   POST /click         clic vers un opérateur du comparateur (simulation-signal.js)
//   GET  /admin/data/journal  journal quotidien d'un corridor (jeton)
//   GET  /admin/data/pulse    MarketPulse d'un corridor : compteurs observés (jeton)
//   GET  /admin/data/benchmark  coûts modélisés d'un corridor (jeton)
//   POST /admin/data/snapshot  relevé immédiat (jeton) ; sinon à 2 h, 10 h et 18 h UTC (cron)
//
// Journal quotidien (jamais lissé, jamais tronqué ; le seuil k < 10 ne joue qu'à la publication) :
//   r|jour|corridor|montant_ref|départ|arrivée            recherches
//   c|jour|corridor|montant_ref|départ|arrivée|code|rail  clics sortants (code opérateur, pas son nom)
//   j|jour|heure                              relevé des 294 corridors, écrit une seule fois
//
// Confidentialité : rien d'individuel n'est enregistré. Chaque clic incrémente un compteur
// « jour × corridor × offre × partenaire × tranche de montant », chaque simulation un compteur
// « jour × corridor × tranche ». Pas d'adresse IP, pas d'heure, pas de montant exact, pas
// d'identifiant, pas de cookie. On peut lire « 124 simulations EUR/XOF, mardi, tranche
// 100-200 », jamais « tel visiteur a simulé tel montant ».
//
// Liaisons attendues :
//   STORE_AGGREGATES      Durable Object StoreAggregates (obligatoire) : tient les compteurs
//   STATS_TOKEN           secret des routes d'administration : /stats, /admin/* (obligatoire pour elles)
//   ALLOWED_ORIGINS       origines autorisées à envoyer des signaux, séparées par des virgules (facultatif)
//   RELEVEURS             secret JSON {"prénom": "jeton"} des releveurs de prix (facultatif, voir intra-releves.js)
//   COUT_PRIVE            secret JSON du coût privé (facultatif, voir coutPrive dans data-model.js)
//   SIGNAL_RATE_LIMITER   liaison « Rate Limiting » de Workers (facultative, fortement recommandée)
//   STORE_SIGNALS         ancien espace KV des relevés individuels (facultatif) : seulement pour
//                         POST /admin/migrate-legacy, qui les convertit en compteurs puis les efface

import { CORRIDORS, OPERATORS, RAILS, SNAPSHOT_AMOUNTS, ZONES, buildSnapshot, coutPrive, decalerJour, exporterSoi, fetchPublicRates, isKnownCorridor, paysDeZone, quantile, seasonality, shareOfIntent, tcr } from "./data-model.js";
import { iaRoutes, iaStockage } from "./intra-releves.js";

const DEFAULT_ALLOWED_ORIGINS = ["https://xaalya.com", "https://www.xaalya.com", "https://xaalya-app.pages.dev"];
const MAX_BODY_BYTES = 2048;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const CORRIDOR_RE = /^(ALL|[A-Z]{3}\/[A-Z]{3})$/;
const SLUG_RE = /^[A-Za-z0-9_.:-]+$/;
const BUCKET_PREFIX = "b|";
const SIM_PREFIX = "s|";
const SNAPSHOT_PREFIX = "snap|";
const SEARCH_PREFIX = "r|";
const CLICK_PREFIX = "c|";
const READING_PREFIX = "j|";
const READING_KEY_RE = /^j\|\d{4}-\d{2}-\d{2}\|([01]\d|2[0-3])[0-5]\d$/;
const LIST_PREFIXES = new Set([BUCKET_PREFIX, SIM_PREFIX, SEARCH_PREFIX, CLICK_PREFIX]);
const REFS = new Set(SNAPSHOT_AMOUNTS.map(String));
const NO_RAIL = "-"; // le visiteur n'a pas choisi de mode de réception
const OPERATOR_BY_ID = new Map(OPERATORS.map((op) => [op.id, op]));
const OPERATOR_BY_CODE = new Map(OPERATORS.map((op) => [op.code, op]));
const MAX_JOURNAL_DAYS = 31;
const BENCHMARK_AMOUNTS = [100, 200, 500, 1000, 5000, 10000];
const MAX_SNAPSHOT_BYTES = 128 * 1024;
const MAX_SERIES_DAYS = 400;
const DEFAULT_RANGE_DAYS = 365;
const STORAGE_BATCH = 128; // limite de get()/put() groupés d'un Durable Object
const LEGACY_BATCH = 200; // relevés KV migrés par appel (≈ 400 opérations KV, sous la limite de 1 000)
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

// Tranches de montant, dans la devise d'envoi du corridor (EUR pour EUR/XOF). Leurs bornes
// suivent les seuils des indices Xaalya Data : familial 30-400, pré-voyage 400-1 000 et
// 400-1 500, chantier > 1 000 et > 3 000. Ne pas les modifier sans migrer l'historique.
const AMOUNT_BANDS = [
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
const NO_AMOUNT = "none";
const BAND_LABELS = new Set([...AMOUNT_BANDS.map((b) => b[2]), NO_AMOUNT]);
// Une simulation a toujours un montant : la tranche « none » n'y est pas admise.
const SIM_BAND_LABELS = new Set(AMOUNT_BANDS.map((b) => b[2]));

function allowedOrigins(env) {
  const raw = env && typeof env.ALLOWED_ORIGINS === "string" ? env.ALLOWED_ORIGINS : "";
  const list = raw.split(",").map((o) => o.trim()).filter(Boolean);
  return new Set(list.length ? list : DEFAULT_ALLOWED_ORIGINS);
}

function corsHeaders(request, env) {
  const headers = {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "content-type, authorization, x-stats-token",
    "vary": "Origin",
  };
  const origin = request.headers.get("origin");
  if (origin && allowedOrigins(env).has(origin)) {
    headers["access-control-allow-origin"] = origin;
  }
  return headers;
}

function jsonResponse(request, env, data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: corsHeaders(request, env) });
}

function plainJson(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8" } });
}

// Comparaison en temps constant, pour ne pas laisser deviner le jeton octet par octet.
function safeEqual(a, b) {
  const enc = new TextEncoder();
  const x = enc.encode(String(a));
  const y = enc.encode(String(b));
  let diff = x.length ^ y.length;
  for (let i = 0; i < x.length; i++) {
    diff |= x[i] ^ (y[i % (y.length || 1)] || 0);
  }
  return diff === 0;
}

function isAuthorized(request, env) {
  if (!env.STATS_TOKEN) return false;
  const authHeader = request.headers.get("authorization") || "";
  const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const customHeader = (request.headers.get("x-stats-token") || "").trim();
  // Le jeton n'est pas accepté dans l'URL : il finirait dans les journaux et l'historique.
  return [bearer, customHeader].some((candidate) => candidate && safeEqual(candidate, env.STATS_TOKEN));
}

function cleanString(value, maxLength, pattern = null) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().slice(0, maxLength);
  if (!trimmed) return null;
  if (pattern && !pattern.test(trimmed)) return null;
  return trimmed;
}

function amountBand(value) {
  if (value === null || value === undefined || value === "") return NO_AMOUNT;
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1e9) return NO_AMOUNT;
  const band = AMOUNT_BANDS.find(([min, max]) => amount >= min && amount < max);
  return band ? band[2] : NO_AMOUNT;
}

function weekdayOf(day) {
  const d = new Date(`${day}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : WEEKDAYS[d.getUTCDay()];
}

// Ne garde que des champs connus, typés, bornés et peu précis. Le séparateur « | » ne peut
// apparaître dans aucun champ (exclu par les motifs), la clé se relit donc sans ambiguïté.
function buildBucket(payload, day) {
  const itemId = cleanString(payload.itemId, 80, SLUG_RE);
  if (!itemId) return null;
  return {
    day,
    corridor: cleanString(String(payload.corridor || "").toUpperCase(), 7, CORRIDOR_RE) || "ALL",
    itemId,
    partnerId: cleanString(payload.partnerId, 80, SLUG_RE) || "-",
    category: cleanString(payload.category, 60, SLUG_RE) || "-",
    subVertical: cleanString(payload.subVertical, 60, SLUG_RE) || "-",
    amountBand: amountBand(payload.simulatedAmount),
  };
}

function bucketKey(b) {
  return BUCKET_PREFIX + [b.day, b.corridor, b.itemId, b.partnerId, b.category, b.subVertical, b.amountBand].join("|");
}

function parseBucketKey(key) {
  const parts = String(key).slice(BUCKET_PREFIX.length).split("|");
  if (parts.length !== 7) return null;
  const [day, corridor, itemId, partnerId, category, subVertical, band] = parts;
  if (!DAY_RE.test(day) || !CORRIDOR_RE.test(corridor) || !SLUG_RE.test(itemId) || !BAND_LABELS.has(band)) return null;
  const opt = (v) => (v === "-" ? null : v);
  return {
    day,
    weekday: weekdayOf(day),
    corridor,
    itemId,
    partnerId: opt(partnerId),
    category: opt(category),
    subVertical: opt(subVertical),
    amountBand: band,
  };
}

function isValidBucketKey(key) {
  return typeof key === "string" && key.startsWith(BUCKET_PREFIX) && key.length <= 512 && parseBucketKey(key) !== null;
}

// Simulation : « s|jour|corridor|tranche ». Le corridor fait partie des 294 connus et la
// tranche est calculée par le navigateur : le montant exact ne quitte jamais la page.
function simKey(day, corridor, band) {
  return `${SIM_PREFIX}${day}|${corridor}|${band}`;
}

function parseSimKey(key) {
  const parts = String(key).slice(SIM_PREFIX.length).split("|");
  if (parts.length !== 3) return null;
  const [day, corridor, band] = parts;
  if (!DAY_RE.test(day) || !isKnownCorridor(corridor) || !SIM_BAND_LABELS.has(band)) return null;
  return { day, weekday: weekdayOf(day), corridor, amountBand: band };
}

function isValidSimKey(key) {
  return typeof key === "string" && key.startsWith(SIM_PREFIX) && key.length <= 64 && parseSimKey(key) !== null;
}

// Recherche : « r|jour|corridor|montant_ref|départ|arrivée ». Clic : la même, plus « |code|rail ».
// Départ et arrivée : pays de la zone (FR, CI...), « - » si la page ne le précise pas.
function parseJournalKey(key) {
  const [prefix, day, corridor, ref, depart, arrivee, op, rail, ...reste] = String(key).split("|");
  if (reste.length || !DAY_RE.test(day) || !isKnownCorridor(corridor) || !REFS.has(ref)) return null;
  const [source, target] = corridor.split("/");
  if (paysDeZone(source, depart) !== depart || paysDeZone(target, arrivee) !== arrivee) return null;
  const lieu = { depart, arrivee };
  if (prefix === "r") return op === undefined ? { day, corridor, ref: Number(ref), ...lieu } : null;
  if (prefix !== "c" || !OPERATOR_BY_CODE.has(op) || !(rail === NO_RAIL || RAILS.includes(rail))) return null;
  return { day, corridor, ref: Number(ref), ...lieu, op, rail };
}

function isValidCounterKey(key) {
  return isValidBucketKey(key) || isValidSimKey(key) || (typeof key === "string" && key.length <= 64 && parseJournalKey(key) !== null);
}

function isSnapshotKey(key) {
  return typeof key === "string" && key.startsWith(SNAPSHOT_PREFIX) && DAY_RE.test(key.slice(SNAPSHOT_PREFIX.length));
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function addDays(day, n) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// La limite de débit a besoin d'une clé par visiteur : on lui donne une empreinte de l'IP,
// salée par le jour, jamais l'IP elle-même. Rien n'est enregistré par ce worker.
async function rateLimitKey(request, day) {
  const ip = request.headers.get("cf-connecting-ip") || "unknown";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${day}|${ip}`));
  return [...new Uint8Array(digest).slice(0, 12)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

function aggregatesStub(env) {
  return env.STORE_AGGREGATES.get(env.STORE_AGGREGATES.idFromName("global"));
}

async function incrementBuckets(env, increments) {
  const res = await aggregatesStub(env).fetch("https://aggregates/increment", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ increments }),
  });
  if (!res.ok) throw new Error(`aggregates increment failed: ${res.status}`);
}

async function readBody(request) {
  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (declaredLength > MAX_BODY_BYTES) return { error: 413 };
  const body = await request.text();
  if (new TextEncoder().encode(body).length > MAX_BODY_BYTES) return { error: 413 };
  try {
    const payload = JSON.parse(body);
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return { error: 400 };
    return { payload };
  } catch {
    return { error: 400 };
  }
}

async function handleSignal(request, env) {
  if (!env.STORE_AGGREGATES) {
    return jsonResponse(request, env, { error: "Missing STORE_AGGREGATES binding" }, 500);
  }

  const origin = request.headers.get("origin");
  if (!origin || !allowedOrigins(env).has(origin)) {
    return jsonResponse(request, env, { error: "Forbidden origin" }, 403);
  }

  const day = new Date().toISOString().slice(0, 10);

  if (env.SIGNAL_RATE_LIMITER && typeof env.SIGNAL_RATE_LIMITER.limit === "function") {
    const { success } = await env.SIGNAL_RATE_LIMITER.limit({ key: await rateLimitKey(request, day) });
    if (!success) return jsonResponse(request, env, { error: "Too many requests" }, 429);
  }

  const { payload, error } = await readBody(request);
  if (error === 413) return jsonResponse(request, env, { error: "Payload too large" }, 413);
  if (error) return jsonResponse(request, env, { error: "Invalid JSON body" }, 400);

  const bucket = buildBucket(payload, day);
  if (!bucket) {
    return jsonResponse(request, env, { error: "Missing or invalid itemId" }, 400);
  }

  try {
    await incrementBuckets(env, [{ key: bucketKey(bucket), n: 1 }]);
  } catch (err) {
    console.error(JSON.stringify({ event: "signal_store_failed", day, message: String(err && err.message) }));
    return jsonResponse(request, env, { error: "Storage unavailable" }, 503);
  }
  return jsonResponse(request, env, { ok: true }, 201);
}

// kind : « sim » (recherche) ou « click » (départ vers un opérateur).
async function handleComparator(request, env, kind) {
  if (!env.STORE_AGGREGATES) {
    return jsonResponse(request, env, { error: "Missing STORE_AGGREGATES binding" }, 500);
  }
  const origin = request.headers.get("origin");
  if (!origin || !allowedOrigins(env).has(origin)) {
    return jsonResponse(request, env, { error: "Forbidden origin" }, 403);
  }

  const day = today();
  if (env.SIGNAL_RATE_LIMITER && typeof env.SIGNAL_RATE_LIMITER.limit === "function") {
    const { success } = await env.SIGNAL_RATE_LIMITER.limit({ key: await rateLimitKey(request, day) });
    if (!success) return jsonResponse(request, env, { error: "Too many requests" }, 429);
  }

  const { payload, error } = await readBody(request);
  if (error === 413) return jsonResponse(request, env, { error: "Payload too large" }, 413);
  if (error) return jsonResponse(request, env, { error: "Invalid JSON body" }, 400);

  // Seuls les champs ci-dessous sont lus ; tout autre champ (montant compris) est ignoré.
  const text = (v) => (typeof v === "string" ? v.trim() : "");
  const corridor = text(payload.corridor).toUpperCase();
  const ref = String(payload.ref ?? "");
  const [source, target] = corridor.split("/");
  const depart = paysDeZone(source, text(payload.depart).toUpperCase());
  const arrivee = paysDeZone(target, text(payload.arrivee).toUpperCase());
  if (depart === null || arrivee === null) return jsonResponse(request, env, { error: "Unknown country" }, 400);
  const keys = [];
  if (kind === "click") {
    const op = OPERATOR_BY_ID.get(text(payload.operator));
    const rail = text(payload.rail) || NO_RAIL;
    if (!isKnownCorridor(corridor) || !REFS.has(ref) || !op || !(rail === NO_RAIL || op.rails.includes(rail))) {
      return jsonResponse(request, env, { error: "Unknown corridor, ref, operator or rail" }, 400);
    }
    keys.push([CLICK_PREFIX.slice(0, 1), day, corridor, ref, depart, arrivee, op.code, rail].join("|"));
  } else {
    const band = text(payload.band);
    if (!isKnownCorridor(corridor) || !SIM_BAND_LABELS.has(band) || (ref && !REFS.has(ref))) {
      return jsonResponse(request, env, { error: "Unknown corridor or band" }, 400);
    }
    keys.push(simKey(day, corridor, band));
    if (ref) keys.push(`${SEARCH_PREFIX}${day}|${corridor}|${ref}|${depart}|${arrivee}`); // absent des pages en cache d'avant le journal
  }

  try {
    await incrementBuckets(env, keys.map((key) => ({ key, n: 1 })));
  } catch (err) {
    console.error(JSON.stringify({ event: "comparator_store_failed", kind, day, message: String(err && err.message) }));
    return jsonResponse(request, env, { error: "Storage unavailable" }, 503);
  }
  return jsonResponse(request, env, { ok: true }, 201);
}

async function handleStats(request, env, url) {
  if (!isAuthorized(request, env)) {
    return jsonResponse(request, env, { error: "Unauthorized" }, 401);
  }
  if (!env.STORE_AGGREGATES) {
    return jsonResponse(request, env, { error: "Missing STORE_AGGREGATES binding" }, 500);
  }

  const from = (url.searchParams.get("from") || "").trim();
  const to = (url.searchParams.get("to") || "").trim();
  const corridor = (url.searchParams.get("corridor") || "").trim().toUpperCase();
  const partnerId = (url.searchParams.get("partnerId") || "").trim();
  if ((from && !DAY_RE.test(from)) || (to && !DAY_RE.test(to))) {
    return jsonResponse(request, env, { error: "from/to must use YYYY-MM-DD" }, 400);
  }

  const query = new URLSearchParams();
  if (from) query.set("from", from);
  if (to) query.set("to", to);
  const res = await aggregatesStub(env).fetch(`https://aggregates/list?${query}`);
  if (!res.ok) {
    console.error(JSON.stringify({ event: "stats_read_failed", status: res.status }));
    return jsonResponse(request, env, { error: "Storage unavailable" }, 503);
  }
  const { buckets } = await res.json();

  const rows = [];
  let totalClicks = 0;
  for (const { key, count } of buckets) {
    const row = parseBucketKey(key);
    if (!row) continue;
    if (corridor && row.corridor !== corridor) continue;
    if (partnerId && row.partnerId !== partnerId) continue;
    rows.push({ ...row, clicks: count });
    totalClicks += count;
  }

  return jsonResponse(request, env, {
    ok: true,
    generatedAt: new Date().toISOString(),
    filters: { from, to, corridor, partnerId },
    totalClicks,
    count: rows.length,
    rows,
  });
}

// Convertit les anciens relevés individuels (KV) en compteurs, puis les efface.
// À relancer jusqu'à « remaining: false ». Les compteurs sont incrémentés avant l'effacement :
// une coupure entre les deux peut compter deux fois un lot, jamais en perdre.
async function handleMigrateLegacy(request, env) {
  if (!isAuthorized(request, env)) {
    return jsonResponse(request, env, { error: "Unauthorized" }, 401);
  }
  if (!env.STORE_AGGREGATES || !env.STORE_SIGNALS) {
    return jsonResponse(request, env, { error: "Missing STORE_AGGREGATES or STORE_SIGNALS binding" }, 500);
  }

  const page = await env.STORE_SIGNALS.list({ prefix: "signal:", limit: LEGACY_BATCH });
  const totals = new Map();
  let skipped = 0;

  for (const key of page.keys) {
    let record = key.metadata && typeof key.metadata === "object" ? key.metadata : null;
    if (!record) {
      try {
        record = JSON.parse((await env.STORE_SIGNALS.get(key.name)) || "null");
      } catch {
        record = null;
      }
    }
    const dayFromName = String(key.name).split(":")[1] || "";
    const day = record && DAY_RE.test(record.day) ? record.day : dayFromName;
    const bucket = record && DAY_RE.test(day) ? buildBucket(record, day) : null;
    if (!bucket) {
      skipped++;
      continue;
    }
    const k = bucketKey(bucket);
    totals.set(k, (totals.get(k) || 0) + 1);
  }

  const increments = [...totals].map(([key, n]) => ({ key, n }));
  if (increments.length) await incrementBuckets(env, increments);
  await Promise.all(page.keys.map((key) => env.STORE_SIGNALS.delete(key.name)));

  return jsonResponse(request, env, {
    ok: true,
    migrated: page.keys.length - skipped,
    skipped,
    deleted: page.keys.length,
    remaining: !page.list_complete,
  });
}

// ---------------------------------------------------------------------------------------
// Données xaalyaData : relevé quotidien des 294 corridors et lectures du dashboard.

async function doJson(env, path, body = null) {
  const init = body === null
    ? {}
    : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) };
  const res = await aggregatesStub(env).fetch(`https://aggregates${path}`, init);
  if (!res.ok) throw new Error(`aggregates ${path} failed: ${res.status}`);
  return res.json();
}

// Lit des relevés par jour, par lots de 128 clés (limite d'un get() groupé).
async function readSnapshots(env, days) {
  const out = new Map();
  for (let i = 0; i < days.length; i += STORAGE_BATCH) {
    const keys = days.slice(i, i + STORAGE_BATCH).map((d) => SNAPSHOT_PREFIX + d);
    const { values } = await doJson(env, "/get", { keys });
    for (const [key, value] of Object.entries(values || {})) out.set(key.slice(SNAPSHOT_PREFIX.length), value);
  }
  return out;
}

// Relevé : taux publics fusionnés + modèle du site. « snap|jour » garde le dernier du jour pour le
// dashboard ; « j|jour|heure » garde chaque relevé pour toujours, sans jamais l'écraser.
// « prevu » (heure du cron) n'est donné que par le cron : un relevé lancé à la main n'entre pas dans
// le journal, dont les relevés doivent tous tomber aux mêmes heures.
export async function takeSnapshot(env, fetchImpl = fetch, prevu = null) {
  const moment = prevu || new Date();
  const day = moment.toISOString().slice(0, 10);
  const heure = moment.toISOString().slice(11, 16).replace(":", "");
  const { rates, sources, failures } = await fetchPublicRates(fetchImpl);
  if (!rates) {
    console.error(JSON.stringify({ event: "snapshot_no_rates", day, failures }));
    return { ok: false, day, error: "No public rate source reachable", failures };
  }
  const params = readCoutPrive(env);
  const snapshot = buildSnapshot(day, rates, sources, undefined, (corridor, montant) => coutPrive(params, corridor, montant));
  await doJson(env, "/put", { key: SNAPSHOT_PREFIX + day, value: snapshot });
  let journal = { written: false };
  if (prevu) {
    // Le journal ne contient que les codes des opérateurs, jamais leur nom.
    const operators = snapshot.operators.map((id) => OPERATOR_BY_ID.get(id).code);
    journal = await doJson(env, "/append", { key: `${READING_PREFIX}${day}|${heure}`, value: { ...snapshot, operators } });
  }
  const summary = {
    ok: true,
    day,
    heure,
    journal: journal.written,
    corridors: Object.keys(snapshot.corridors).length,
    missing: snapshot.missing,
    sources,
    failures,
  };
  console.log(JSON.stringify({ event: "snapshot_stored", ...summary }));
  return summary;
}

function adminGuard(request, env) {
  if (!isAuthorized(request, env)) return jsonResponse(request, env, { error: "Unauthorized" }, 401);
  if (!env.STORE_AGGREGATES) return jsonResponse(request, env, { error: "Missing STORE_AGGREGATES binding" }, 500);
  return null;
}

function readRange(url) {
  const to = (url.searchParams.get("to") || "").trim() || today();
  const from = (url.searchParams.get("from") || "").trim() || addDays(to, -(DEFAULT_RANGE_DAYS - 1));
  if (!DAY_RE.test(from) || !DAY_RE.test(to) || from > to) return null;
  return { from, to };
}

async function handleAdminSimulations(request, env, url) {
  const range = readRange(url);
  if (!range) return jsonResponse(request, env, { error: "from/to must use YYYY-MM-DD, from <= to" }, 400);
  const corridor = (url.searchParams.get("corridor") || "").trim().toUpperCase();
  if (corridor && !isKnownCorridor(corridor)) return jsonResponse(request, env, { error: "Unknown corridor" }, 400);

  const query = new URLSearchParams({ prefix: SIM_PREFIX, from: range.from, to: range.to });
  const { buckets } = await doJson(env, `/list?${query}`);
  const rows = [];
  let total = 0;
  for (const { key, count } of buckets) {
    const row = parseSimKey(key);
    if (!row || (corridor && row.corridor !== corridor)) continue;
    rows.push({ ...row, count });
    total += count;
  }
  return jsonResponse(request, env, { ok: true, generatedAt: new Date().toISOString(), ...range, corridor, total, rows });
}

// Dernier relevé disponible (sur 8 jours), avec les taux de la veille et de J-30 pour les variations.
async function handleAdminCorridors(request, env) {
  const end = today();
  const recentDays = Array.from({ length: 8 }, (_, i) => addDays(end, -i));
  const recent = await readSnapshots(env, recentDays);
  const latestDay = recentDays.find((d) => recent.has(d));
  if (!latestDay) {
    return jsonResponse(request, env, { ok: true, latest: null, corridors: [], operators: OPERATORS.map(publicOperator) });
  }
  const latest = recent.get(latestDay);
  const previousDays = [addDays(latestDay, -1), addDays(latestDay, -30)];
  const previous = await readSnapshots(env, previousDays);
  const rateOn = (day, corridor) => {
    const snap = recent.get(day) || previous.get(day);
    const entry = snap && snap.corridors && snap.corridors[corridor];
    return entry ? entry.r : null;
  };

  const corridors = CORRIDORS.map((corridor) => {
    const entry = latest.corridors[corridor];
    return {
      corridor,
      r: entry ? entry.r : null,
      r1: rateOn(previousDays[0], corridor),
      r30: rateOn(previousDays[1], corridor),
      o: entry ? entry.o : null,
      b: entry ? entry.b : null,
    };
  });
  return jsonResponse(request, env, {
    ok: true,
    latest: {
      day: latest.day,
      takenAt: latest.takenAt,
      modelVersion: latest.modelVersion,
      sources: latest.sources,
      missing: latest.missing,
    },
    operators: latest.operators.map((id) => publicOperator(OPERATORS.find((op) => op.id === id) || { id, name: id, category: "-" })),
    amounts: latest.amounts,
    corridors,
  });
}

function publicOperator(op) {
  return { id: op.id, name: op.name, category: op.category };
}

// Historique d'un corridor : un point par jour relevé.
async function handleAdminSeries(request, env, url) {
  const corridor = (url.searchParams.get("corridor") || "").trim().toUpperCase();
  if (!isKnownCorridor(corridor)) return jsonResponse(request, env, { error: "Unknown corridor" }, 400);
  const daysParam = Number(url.searchParams.get("days") || 90);
  const span = Number.isInteger(daysParam) && daysParam > 0 ? Math.min(daysParam, MAX_SERIES_DAYS) : 90;
  const end = today();
  const days = Array.from({ length: span }, (_, i) => addDays(end, -(span - 1 - i)));
  const snaps = await readSnapshots(env, days);
  const points = [];
  for (const day of days) {
    const snap = snaps.get(day);
    const entry = snap && snap.corridors && snap.corridors[corridor];
    if (!entry) continue;
    points.push({
      day,
      modelVersion: snap.modelVersion,
      r: entry.r,
      ops: Object.fromEntries(snap.operators.map((id, i) => [id, entry.o[i]])),
      bank: Object.fromEntries(snap.amounts.map((a, i) => [a, entry.b[i]])),
    });
  }
  return jsonResponse(request, env, { ok: true, corridor, days: span, points });
}

// ---------------------------------------------------------------------------------------
// Journal quotidien et MarketPulse.

function readCoutPrive(env) {
  try {
    return env.COUT_PRIVE ? JSON.parse(env.COUT_PRIVE) : null;
  } catch {
    console.error(JSON.stringify({ event: "cout_prive_invalide" }));
    return null;
  }
}

async function readCounters(env, prefix, from, to, corridor) {
  const { buckets } = await doJson(env, `/list?${new URLSearchParams({ prefix, from, to })}`);
  const rows = [];
  for (const { key, count } of buckets) {
    const row = parseJournalKey(key);
    if (row && row.corridor === corridor) rows.push({ ...row, n: count });
  }
  return rows;
}

const readReadings = async (env, from, to, corridor) =>
  (await doJson(env, `/readings?${new URLSearchParams({ from, to, corridor })}`)).readings;

const inclusiveDays = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1;

// Le journal d'un corridor, à plat. Compteurs du jour et relevés datés restent séparés : répéter
// un compteur sur chaque relevé du jour ferait additionner trois fois les mêmes clics.
async function handleAdminJournal(request, env, url) {
  const corridor = (url.searchParams.get("corridor") || "").trim().toUpperCase();
  const range = readRange(url);
  if (!isKnownCorridor(corridor)) return jsonResponse(request, env, { error: "Unknown corridor" }, 400);
  if (!range) return jsonResponse(request, env, { error: "from/to must use YYYY-MM-DD, from <= to" }, 400);
  if (inclusiveDays(range.from, range.to) > MAX_JOURNAL_DAYS) {
    return jsonResponse(request, env, { error: `At most ${MAX_JOURNAL_DAYS} days per call` }, 400);
  }
  const [recherches, clics, readings] = await Promise.all([
    readCounters(env, SEARCH_PREFIX, range.from, range.to, corridor),
    readCounters(env, CLICK_PREFIX, range.from, range.to, corridor),
    readReadings(env, range.from, range.to, corridor),
  ]);
  const nom = corridor.replace("/", "-");
  const releves = [];
  for (const rd of readings) {
    rd.operators.forEach((code, i) => {
      const op = OPERATOR_BY_CODE.get(code);
      if (!op) return;
      for (const montant of SNAPSHOT_AMOUNTS) {
        const frais = (montant * rd.o[i]) / 100;
        for (const rail of op.rails) {
          releves.push({
            date: rd.day, heure_releve: rd.heure, corridor: nom, montant_ref: montant, operateur: op.code, rail,
            frais_affiches: Number(frais.toFixed(2)), montant_recu_estime: Number(((montant - frais) * rd.r).toFixed(2)),
            taux_reference: rd.r, source_type: "modele",
          });
        }
      }
    });
  }
  return jsonResponse(request, env, {
    ok: true, corridor: nom, ...range,
    recherches: recherches.map((r) => ({ date: r.day, corridor: nom, montant_ref: r.ref, pays_depart: r.depart, pays_arrivee: r.arrivee, nb_recherches: r.n, source_type: "observe" })),
    clics: clics.map((c) => ({ date: c.day, corridor: nom, montant_ref: c.ref, pays_depart: c.depart, pays_arrivee: c.arrivee, operateur: c.op, rail: c.rail, nb_clics_sortants: c.n, source_type: "observe" })),
    releves,
  });
}

// Filtres communs aux deux lectures. Les deux sources ne se mélangent jamais dans une réponse :
// MarketPulse est observé (compteurs), le Benchmark est modélisé.
function readIndexQuery(url) {
  const get = (k) => (url.searchParams.get(k) || "").trim();
  const corridor = get("corridor").toUpperCase();
  const to = get("to") || today();
  const from = get("from") || addDays(to, -6);
  const [ref, rail, weekday] = ["ref", "rail", "weekday"].map(get);
  const [source, target] = corridor.split("/");
  const [depart, arrivee] = [get("depart").toUpperCase(), get("arrivee").toUpperCase()];
  if (!isKnownCorridor(corridor)) return { error: "Unknown corridor" };
  if (!DAY_RE.test(from) || !DAY_RE.test(to) || from > to || inclusiveDays(from, to) > DEFAULT_RANGE_DAYS) {
    return { error: "from/to must use YYYY-MM-DD, from <= to, one year at most" };
  }
  if ((ref && !REFS.has(ref)) || (rail && !RAILS.includes(rail)) || (weekday && !WEEKDAYS.includes(weekday))) {
    return { error: "Unknown ref, rail or weekday" };
  }
  if ((depart && !(ZONES[source] || []).includes(depart)) || (arrivee && !(ZONES[target] || []).includes(arrivee))) {
    return { error: "Unknown country for this corridor" };
  }
  return { corridor, from, to, filters: { ref, rail, weekday, depart, arrivee } };
}

const publicCodes = () => OPERATORS.map((op) => ({ code: op.code, name: op.name }));

// MarketPulse : part d'intention et saisonnalité, observées.
async function handleAdminPulse(request, env, url) {
  const q = readIndexQuery(url);
  if (q.error) return jsonResponse(request, env, q, 400);
  const { corridor, from, to, filters } = q;
  const debutHistorique = decalerJour(to, -6 - 84);
  const [recherches, clics, { day: premierJour }] = await Promise.all([
    readCounters(env, SEARCH_PREFIX, from < debutHistorique ? from : debutHistorique, to, corridor),
    readCounters(env, CLICK_PREFIX, from, to, corridor),
    doJson(env, "/journal-start"),
  ]);
  const perimetre = (r) =>
    (!filters.ref || r.ref === Number(filters.ref)) &&
    (!filters.depart || r.depart === filters.depart) &&
    (!filters.arrivee || r.arrivee === filters.arrivee);
  const garde = (r) => perimetre(r) && (!filters.weekday || weekdayOf(r.day) === filters.weekday);
  const clicsRetenus = clics.filter((c) => garde(c) && (!filters.rail || c.rail === filters.rail));
  return jsonResponse(request, env, {
    ok: true,
    source_type: "observe",
    corridor,
    from,
    to,
    filters,
    recherches: recherches.filter((r) => r.day >= from && garde(r)).reduce((s, r) => s + r.n, 0),
    shareOfIntent: shareOfIntent(clicsRetenus),
    exportSoi: exporterSoi(clicsRetenus),
    // Une semaine entière, sans filtre de jour : c'est la définition de l'indice.
    seasonality: seasonality(recherches.filter(perimetre), to, premierJour),
    operators: publicCodes(),
  });
}

// Benchmark : coût banque / SWIFT (formule privée) et TCR des opérateurs, modélisés.
async function handleAdminBenchmark(request, env, url) {
  const q = readIndexQuery(url);
  if (q.error) return jsonResponse(request, env, q, 400);
  const { corridor, from, to, filters } = q;
  const readings = await readReadings(env, from, to, corridor);
  const parOp = new Map();
  for (const rd of readings) {
    if (filters.weekday && weekdayOf(rd.day) !== filters.weekday) continue;
    rd.operators.forEach((code, i) => {
      const op = OPERATOR_BY_CODE.get(code);
      if (!op || (filters.rail && !op.rails.includes(filters.rail))) return;
      if (!parOp.has(code)) parOp.set(code, []);
      parOp.get(code).push(tcr(100, 100 * (1 - rd.o[i] / 100) * rd.r, rd.r));
    });
  }
  const params = readCoutPrive(env);
  const dernier = readings[readings.length - 1];
  return jsonResponse(request, env, {
    ok: true,
    source_type: "modele",
    corridor,
    from,
    to,
    filters,
    tauxReference: dernier ? dernier.r : null,
    tcr: { releves: readings.length, operateurs: [...parOp].map(([op, v]) => ({ op, mediane: quantile(v, 0.5) })) },
    fxSpread: { mediane: null, p25: null, p75: null, raison: "aucun taux d'opérateur relevé" },
    banque: params && dernier
      ? BENCHMARK_AMOUNTS.map((montant) => {
          const cout = coutPrive(params, corridor, montant);
          return { montant, cout, bps: cout === null ? null : Math.round(cout * 10000), net: cout === null ? null : montant * dernier.r * (1 - cout) };
        })
      : null,
    operators: publicCodes(),
  });
}

async function handleAdminSnapshot(request, env) {
  const result = await takeSnapshot(env);
  return jsonResponse(request, env, result, result.ok ? 201 : 502);
}

async function handleAdmin(request, env, url) {
  const denied = adminGuard(request, env);
  if (denied) return denied;
  try {
    if (request.method === "GET" && url.pathname === "/admin/data/simulations") return await handleAdminSimulations(request, env, url);
    if (request.method === "GET" && url.pathname === "/admin/data/corridors") return await handleAdminCorridors(request, env);
    if (request.method === "GET" && url.pathname === "/admin/data/series") return await handleAdminSeries(request, env, url);
    if (request.method === "GET" && url.pathname === "/admin/data/journal") return await handleAdminJournal(request, env, url);
    if (request.method === "GET" && url.pathname === "/admin/data/pulse") return await handleAdminPulse(request, env, url);
    if (request.method === "GET" && url.pathname === "/admin/data/benchmark") return await handleAdminBenchmark(request, env, url);
    if (request.method === "POST" && url.pathname === "/admin/data/snapshot") return await handleAdminSnapshot(request, env);
  } catch (err) {
    console.error(JSON.stringify({ event: "admin_data_failed", path: url.pathname, message: String(err && err.message) }));
    return jsonResponse(request, env, { error: "Storage unavailable" }, 503);
  }
  return jsonResponse(request, env, { error: "Not found" }, 404);
}

// Durable Object : une seule instance (« global ») tient tous les compteurs. Les incréments
// passent l'un après l'autre dans une file : lire puis écrire un compteur ne peut pas
// s'entrelacer avec un autre incrément, aucun clic n'est perdu.
export class StoreAggregates {
  constructor(state) {
    this.storage = state.storage;
    this.queue = Promise.resolve();
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (request.method === "POST" && url.pathname === "/increment") return this.increment(request);
    if (request.method === "GET" && url.pathname === "/list") return this.list(url);
    if (request.method === "POST" && url.pathname === "/put") return this.putSnapshot(request);
    if (request.method === "POST" && url.pathname === "/get") return this.getSnapshots(request);
    if (request.method === "POST" && url.pathname === "/append") return this.appendReading(request);
    if (request.method === "GET" && url.pathname === "/readings") return this.readings(url);
    if (request.method === "GET" && url.pathname === "/journal-start") return this.journalStart();
    if (url.pathname.startsWith("/intra/")) return iaStockage(this, request, url);
    return plainJson({ error: "Not found" }, 404);
  }

  async increment(request) {
    let body;
    try {
      body = await request.json();
    } catch {
      return plainJson({ error: "Invalid JSON body" }, 400);
    }
    const increments = Array.isArray(body && body.increments) ? body.increments : [];
    const valid = increments.filter(
      (inc) => inc && isValidCounterKey(inc.key) && Number.isInteger(inc.n) && inc.n > 0 && inc.n <= 10000
    );
    if (!valid.length || valid.length !== increments.length) return plainJson({ error: "Invalid increments" }, 400);

    const run = this.queue.then(() => this.applyIncrements(valid));
    this.queue = run.catch(() => {});
    await run;
    return plainJson({ ok: true });
  }

  async applyIncrements(valid) {
    for (let i = 0; i < valid.length; i += STORAGE_BATCH) {
      const batch = valid.slice(i, i + STORAGE_BATCH);
      const current = await this.storage.get(batch.map((inc) => inc.key));
      const next = {};
      for (const { key, n } of batch) {
        next[key] = (next[key] ?? (current.get(key) || 0)) + n;
      }
      await this.storage.put(next);
    }
  }

  async list(url) {
    const prefix = url.searchParams.get("prefix") || BUCKET_PREFIX;
    if (!LIST_PREFIXES.has(prefix)) return plainJson({ error: "Invalid prefix" }, 400);
    const from = url.searchParams.get("from") || "";
    const to = url.searchParams.get("to") || "";
    const start = prefix + (DAY_RE.test(from) ? from : "");
    // « } » suit tous les caractères possibles d'une clé : la borne inclut tout le jour « to ».
    const end = prefix + (DAY_RE.test(to) ? `${to}|}` : "}");

    const buckets = [];
    let startAfter;
    for (;;) {
      const options = { end, limit: 1000 };
      if (startAfter) options.startAfter = startAfter;
      else options.start = start;
      const page = await this.storage.list(options);
      for (const [key, count] of page) {
        buckets.push({ key, count });
        startAfter = key;
      }
      if (page.size < 1000) break;
    }
    return plainJson({ buckets });
  }

  async putSnapshot(request) {
    let body;
    try {
      body = await request.json();
    } catch {
      return plainJson({ error: "Invalid JSON body" }, 400);
    }
    if (!body || !isSnapshotKey(body.key) || !body.value || typeof body.value !== "object") {
      return plainJson({ error: "Invalid snapshot" }, 400);
    }
    if (new TextEncoder().encode(JSON.stringify(body.value)).length > MAX_SNAPSHOT_BYTES) {
      return plainJson({ error: "Snapshot too large" }, 413);
    }
    await this.storage.put(body.key, body.value);
    return plainJson({ ok: true });
  }

  // Relevé tarifaire : la première écriture à une heure donnée est définitive.
  async appendReading(request) {
    let body;
    try {
      body = await request.json();
    } catch {
      return plainJson({ error: "Invalid JSON body" }, 400);
    }
    if (!body || typeof body.key !== "string" || !READING_KEY_RE.test(body.key) || !body.value || typeof body.value !== "object") {
      return plainJson({ error: "Invalid reading" }, 400);
    }
    if (new TextEncoder().encode(JSON.stringify(body.value)).length > MAX_SNAPSHOT_BYTES) {
      return plainJson({ error: "Reading too large" }, 413);
    }
    const run = this.queue.then(async () => {
      if ((await this.storage.get([body.key])).size) return false;
      await this.storage.put(body.key, body.value);
      return true;
    });
    this.queue = run.catch(() => {});
    return plainJson({ ok: true, written: await run });
  }

  // Un seul corridor est extrait ici, page par page : un an de relevés complets ne tiendrait pas
  // dans une réponse.
  async readings(url) {
    const [from, to, corridor] = ["from", "to", "corridor"].map((k) => url.searchParams.get(k) || "");
    if (!DAY_RE.test(from) || !DAY_RE.test(to) || !isKnownCorridor(corridor)) return plainJson({ error: "Invalid range" }, 400);
    const readings = [];
    const end = `${READING_PREFIX}${to}|}`;
    let options = { start: READING_PREFIX + from, end, limit: 50 };
    for (;;) {
      const page = await this.storage.list(options);
      for (const [key, value] of page) {
        const [, day, heure] = key.split("|");
        const entry = value.corridors && value.corridors[corridor];
        if (entry) readings.push({ day, heure, operators: value.operators, r: entry.r, o: entry.o });
        options = { startAfter: key, end, limit: 50 };
      }
      if (page.size < 50) break;
    }
    return plainJson({ readings });
  }

  // Premier jour où une recherche a été comptée, tous corridors confondus.
  async journalStart() {
    const [key] = (await this.storage.list({ start: SEARCH_PREFIX, end: `${SEARCH_PREFIX}}`, limit: 1 })).keys();
    return plainJson({ day: key ? key.split("|")[1] : null });
  }

  async getSnapshots(request) {
    let body;
    try {
      body = await request.json();
    } catch {
      return plainJson({ error: "Invalid JSON body" }, 400);
    }
    const keys = Array.isArray(body && body.keys) ? body.keys : [];
    if (!keys.length || keys.length > STORAGE_BATCH || !keys.every(isSnapshotKey)) {
      return plainJson({ error: "Invalid keys" }, 400);
    }
    const found = await this.storage.get(keys);
    return plainJson({ values: Object.fromEntries(found) });
  }
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(request, env) });
    }

    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/stats") {
      return handleStats(request, env, url);
    }

    if (request.method === "POST" && url.pathname === "/admin/migrate-legacy") {
      return handleMigrateLegacy(request, env);
    }

    if (url.pathname === "/intra/releves" || url.pathname === "/intra/tarifs" || url.pathname.startsWith("/admin/intra/")) {
      return iaRoutes(request, env, url, { jsonResponse, doJson, isAuthorized, safeEqual });
    }

    if (url.pathname.startsWith("/admin/data/")) {
      return handleAdmin(request, env, url);
    }

    if (request.method === "POST" && url.pathname === "/sim") {
      return handleComparator(request, env, "sim");
    }

    if (request.method === "POST" && url.pathname === "/click") {
      return handleComparator(request, env, "click");
    }

    if (request.method === "POST") {
      return handleSignal(request, env);
    }

    return jsonResponse(request, env, { error: "Not found" }, 404);
  },

  // Relevés à heures fixes (cron de wrangler.toml) ; l'heure notée est celle prévue, pas celle du départ réel.
  async scheduled(controller, env, ctx) {
    if (!env.STORE_AGGREGATES) {
      console.error(JSON.stringify({ event: "snapshot_skipped", reason: "Missing STORE_AGGREGATES binding" }));
      return;
    }
    ctx.waitUntil(
      takeSnapshot(env, fetch, new Date(controller.scheduledTime || Date.now())).catch((err) => {
        console.error(JSON.stringify({ event: "snapshot_failed", message: String(err && err.message) }));
      })
    );
  },
};
