// Worker Cloudflare : données xaalyaData et xaalyaStore, lues par le dashboard d'administration
// du site.
//   POST /              clic de la boutique (xaalyaStore.js)
//   POST /sim           simulation du comparateur (simulation-signal.js)
//   GET  /stats         clics de la boutique (jeton)
//   GET  /admin/data/*  simulations, relevés des corridors (jeton)
//   POST /admin/data/snapshot  relevé immédiat (jeton) ; sinon chaque nuit à 2 h UTC (cron)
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
//   SIGNAL_RATE_LIMITER   liaison « Rate Limiting » de Workers (facultative, fortement recommandée)
//   STORE_SIGNALS         ancien espace KV des relevés individuels (facultatif) : seulement pour
//                         POST /admin/migrate-legacy, qui les convertit en compteurs puis les efface

import { CORRIDORS, OPERATORS, buildSnapshot, fetchPublicRates, isKnownCorridor } from "./data-model.js";

const DEFAULT_ALLOWED_ORIGINS = ["https://xaalya.com", "https://www.xaalya.com", "https://xaalya-app.pages.dev"];
const MAX_BODY_BYTES = 2048;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const CORRIDOR_RE = /^(ALL|[A-Z]{3}\/[A-Z]{3})$/;
const SLUG_RE = /^[A-Za-z0-9_.:-]+$/;
const BUCKET_PREFIX = "b|";
const SIM_PREFIX = "s|";
const SNAPSHOT_PREFIX = "snap|";
const LIST_PREFIXES = new Set([BUCKET_PREFIX, SIM_PREFIX]);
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

function isValidCounterKey(key) {
  return isValidBucketKey(key) || isValidSimKey(key);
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

async function handleSimulation(request, env) {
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

  // Seuls le corridor et la tranche sont lus ; tout autre champ (montant compris) est ignoré.
  const corridor = typeof payload.corridor === "string" ? payload.corridor.trim().toUpperCase() : "";
  const band = typeof payload.band === "string" ? payload.band.trim() : "";
  if (!isKnownCorridor(corridor) || !SIM_BAND_LABELS.has(band)) {
    return jsonResponse(request, env, { error: "Unknown corridor or band" }, 400);
  }

  try {
    await incrementBuckets(env, [{ key: simKey(day, corridor, band), n: 1 }]);
  } catch (err) {
    console.error(JSON.stringify({ event: "simulation_store_failed", day, message: String(err && err.message) }));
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

// Relevé du jour : taux publics fusionnés + modèle du site, enregistré sous « snap|jour ».
// Relancer le même jour remplace le relevé de ce jour (les taux les plus récents gagnent).
export async function takeSnapshot(env, fetchImpl = fetch) {
  const day = today();
  const { rates, sources, failures } = await fetchPublicRates(fetchImpl);
  if (!rates) {
    console.error(JSON.stringify({ event: "snapshot_no_rates", day, failures }));
    return { ok: false, day, error: "No public rate source reachable", failures };
  }
  const snapshot = buildSnapshot(day, rates, sources);
  await doJson(env, "/put", { key: SNAPSHOT_PREFIX + day, value: snapshot });
  const summary = {
    ok: true,
    day,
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

    if (url.pathname.startsWith("/admin/data/")) {
      return handleAdmin(request, env, url);
    }

    if (request.method === "POST" && url.pathname === "/sim") {
      return handleSimulation(request, env);
    }

    if (request.method === "POST") {
      return handleSignal(request, env);
    }

    return jsonResponse(request, env, { error: "Not found" }, 404);
  },

  // Relevé quotidien (cron de wrangler.toml).
  async scheduled(controller, env, ctx) {
    if (!env.STORE_AGGREGATES) {
      console.error(JSON.stringify({ event: "snapshot_skipped", reason: "Missing STORE_AGGREGATES binding" }));
      return;
    }
    ctx.waitUntil(
      takeSnapshot(env).catch((err) => {
        console.error(JSON.stringify({ event: "snapshot_failed", message: String(err && err.message) }));
      })
    );
  },
};
