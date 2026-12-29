const fs = require("fs");
const path = require("path");

// Le worker est un module ESM (format Cloudflare) : on le charge dans Jest sans transpileur,
// précédé de son module data-model.js (l'import est remplacé par le code du module).
function loadWorker() {
  const read = (f) => fs.readFileSync(path.join(__dirname, "workers", f), "utf8");
  const model = (read("data-model.js") + "\n" + read("intra-releves.js")).replace(/^export /gm, "");
  const worker = read("store-telemetry.js")
    .replace(/^import .* from "\.\/[a-z-]+\.js";$/gm, "")
    .replace("export default", "module.exports =")
    .replace(/^export /gm, "");
  const module = { exports: {} };
  new Function(
    "module",
    "exports",
    `${model}\n${worker}\nmodule.exports.StoreAggregates = StoreAggregates;\nmodule.exports.takeSnapshot = takeSnapshot;`
  )(module, module.exports);
  return module.exports;
}

// Imite le stockage d'un Durable Object : get/put groupés, list() trié avec bornes.
function createFakeDoStorage() {
  const data = new Map();
  return {
    data,
    async get(keys) {
      if (keys.length > 128) throw new Error("too many keys");
      return new Map(keys.filter((k) => data.has(k)).map((k) => [k, data.get(k)]));
    },
    // Deux formes, comme le vrai stockage : put(clé, valeur) ou put({ clé: valeur, ... }).
    async put(entries, value) {
      if (typeof entries === "string") {
        data.set(entries, structuredClone(value));
        return;
      }
      if (Object.keys(entries).length > 128) throw new Error("too many keys");
      for (const [k, v] of Object.entries(entries)) data.set(k, v);
    },
    async list({ start, startAfter, end, limit = Infinity } = {}) {
      const keys = [...data.keys()]
        .sort()
        .filter((k) => (startAfter !== undefined ? k > startAfter : start === undefined || k >= start))
        .filter((k) => end === undefined || k < end)
        .slice(0, limit);
      return new Map(keys.map((k) => [k, data.get(k)]));
    },
  };
}

// Imite la liaison Durable Object : une instance par nom, appelée par fetch().
function createFakeDoNamespace(StoreAggregates) {
  const instances = new Map();
  const storage = createFakeDoStorage();
  return {
    storage,
    idFromName: (name) => name,
    get(id) {
      if (!instances.has(id)) instances.set(id, new StoreAggregates({ storage }));
      const instance = instances.get(id);
      return { fetch: (input, init) => instance.fetch(new Request(input, init)) };
    },
  };
}

function createFakeKv() {
  const store = new Map();
  return {
    store,
    async put(key, value, options = {}) {
      store.set(key, { value, metadata: options.metadata ?? null });
    },
    async get(key) {
      return store.has(key) ? store.get(key).value : null;
    },
    async delete(key) {
      store.delete(key);
    },
    async list({ prefix = "", limit = 1000 } = {}) {
      const names = [...store.keys()].filter((k) => k.startsWith(prefix)).sort();
      const slice = names.slice(0, limit);
      return {
        keys: slice.map((name) => ({ name, metadata: store.get(name).metadata })),
        list_complete: slice.length >= names.length,
      };
    },
  };
}

const ORIGIN = "https://xaalya.com";
const AUTH = { authorization: "Bearer s3cret" };
const validSignal = {
  itemId: "besoins-sante-pharmacie",
  partnerId: "kimbocare",
  partnerName: "KimboCare",
  category: "besoins_courants",
  corridor: "eur/xof",
  simulatedAmount: 150,
};

function postSignal(worker, env, body, headers = {}) {
  return worker.fetch(
    new Request("https://worker.test/", {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN, "cf-connecting-ip": "203.0.113.7", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
    env
  );
}

function getStats(worker, env, query = "", headers = AUTH) {
  return worker.fetch(new Request(`https://worker.test/stats${query}`, { headers }), env);
}

describe("Worker de télémétrie de la boutique", () => {
  let worker;
  let env;
  let today;

  beforeEach(() => {
    worker = loadWorker();
    env = { STORE_AGGREGATES: createFakeDoNamespace(worker.StoreAggregates), STATS_TOKEN: "s3cret" };
    today = new Date().toISOString().slice(0, 10);
  });

  test("un clic incrémente un compteur agrégé, sans aucune donnée individuelle", async () => {
    const res = await postSignal(worker, env, validSignal);
    expect(res.status).toBe(201);
    expect(res.headers.get("access-control-allow-origin")).toBe(ORIGIN);
    expect(await res.json()).toEqual({ ok: true });

    const stored = [...env.STORE_AGGREGATES.storage.data.entries()];
    expect(stored).toEqual([[`b|${today}|EUR/XOF|besoins-sante-pharmacie|kimbocare|besoins_courants|-|100-200`, 1]]);
    const dump = JSON.stringify(stored);
    expect(dump).not.toContain("203.0.113.7");
    expect(dump).not.toContain("150");
    expect(dump).not.toContain("KimboCare");
    expect(dump).not.toMatch(/T\d{2}:\d{2}/);
  });

  test("les clics identiques s'additionnent dans le même compteur", async () => {
    await Promise.all([postSignal(worker, env, validSignal), postSignal(worker, env, { ...validSignal, simulatedAmount: 199 })]);
    await postSignal(worker, env, { ...validSignal, simulatedAmount: 600 });
    await postSignal(worker, env, { ...validSignal, simulatedAmount: null });

    const values = Object.fromEntries(
      [...env.STORE_AGGREGATES.storage.data.entries()].map(([k, v]) => [k.split("|").pop(), v])
    );
    expect(values).toEqual({ "100-200": 2, "600-1000": 1, none: 1 });
  });

  test("ramène chaque montant à sa tranche", async () => {
    const cases = [
      [10, "0-30"], [30, "30-100"], [250, "200-300"], [399.99, "300-400"], [400, "400-600"], [1000, "1000-1500"],
      [2999, "2000-3000"], [3000, "3000-5000"], [5000, "5000+"], [-3, "none"], ["beaucoup", "none"], [2e9, "none"],
    ];
    for (const [amount, band] of cases) {
      env.STORE_AGGREGATES = createFakeDoNamespace(worker.StoreAggregates);
      await postSignal(worker, env, { ...validSignal, simulatedAmount: amount });
      const [key] = env.STORE_AGGREGATES.storage.data.keys();
      expect([amount, key.split("|").pop()]).toEqual([amount, band]);
    }
  });

  test("refuse une origine inconnue ou absente", async () => {
    expect((await postSignal(worker, env, validSignal, { origin: "https://evil.example" })).status).toBe(403);
    const noOrigin = await worker.fetch(
      new Request("https://worker.test/", { method: "POST", body: JSON.stringify(validSignal) }),
      env
    );
    expect(noOrigin.status).toBe(403);
    expect(env.STORE_AGGREGATES.storage.data.size).toBe(0);
  });

  test("accepte les origines configurées par ALLOWED_ORIGINS", async () => {
    env.ALLOWED_ORIGINS = "http://127.0.0.1:8000";
    expect((await postSignal(worker, env, validSignal, { origin: "http://127.0.0.1:8000" })).status).toBe(201);
    expect((await postSignal(worker, env, validSignal)).status).toBe(403);
  });

  test("refuse un corps trop gros", async () => {
    const res = await postSignal(worker, env, { ...validSignal, padding: "x".repeat(5000) });
    expect(res.status).toBe(413);
    expect(env.STORE_AGGREGATES.storage.data.size).toBe(0);
  });

  test("refuse un JSON invalide ou sans itemId", async () => {
    expect((await postSignal(worker, env, "{pas du json")).status).toBe(400);
    expect((await postSignal(worker, env, [1, 2])).status).toBe(400);
    expect((await postSignal(worker, env, { partnerId: "kimbocare" })).status).toBe(400);
    expect((await postSignal(worker, env, { itemId: "a|b" })).status).toBe(400);
  });

  test("ignore les champs inconnus et ne laisse pas le client choisir le jour", async () => {
    await postSignal(worker, env, { ...validSignal, day: "1999-01-01", isAdmin: true, corridor: "<script>", partnerId: "x|y" });
    const [key] = env.STORE_AGGREGATES.storage.data.keys();
    expect(key).toBe(`b|${today}|ALL|besoins-sante-pharmacie|-|besoins_courants|-|100-200`);
  });

  test("limite le débit avec une empreinte de l'IP, jamais l'IP elle-même", async () => {
    const keys = [];
    env.SIGNAL_RATE_LIMITER = { limit: async ({ key }) => (keys.push(key), { success: keys.length < 2 }) };
    expect((await postSignal(worker, env, validSignal)).status).toBe(201);
    expect((await postSignal(worker, env, validSignal)).status).toBe(429);
    expect(keys[0]).toMatch(/^[0-9a-f]{24}$/);
    expect(keys[0]).toBe(keys[1]);
    expect(keys[0]).not.toContain("203");
  });

  test("répond 503 sans rien perdre de silencieux si le stockage échoue", async () => {
    env.STORE_AGGREGATES = { idFromName: () => "x", get: () => ({ fetch: async () => new Response("", { status: 500 }) }) };
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});
    expect((await postSignal(worker, env, validSignal)).status).toBe(503);
    expect(spy.mock.calls[0][0]).not.toContain("203.0.113.7");
    spy.mockRestore();
  });

  test("le Durable Object refuse des clés ou des incréments invalides", async () => {
    const stub = env.STORE_AGGREGATES.get("global");
    const send = (increments) =>
      stub.fetch("https://aggregates/increment", { method: "POST", body: JSON.stringify({ increments }) });
    expect((await send([{ key: "signal:ip:1.2.3.4", n: 1 }])).status).toBe(400);
    expect((await send([{ key: `b|${today}|EUR/XOF|a|-|-|-|100-200`, n: -5 }])).status).toBe(400);
    expect((await send([])).status).toBe(400);
    expect(env.STORE_AGGREGATES.storage.data.size).toBe(0);
  });

  test("protège /stats : jeton requis, refusé dans l'URL", async () => {
    expect((await getStats(worker, env, "", {})).status).toBe(401);
    expect((await getStats(worker, env, "", { authorization: "Bearer mauvais" })).status).toBe(401);
    expect((await getStats(worker, env, "?token=s3cret", {})).status).toBe(401);
    expect((await getStats(worker, env, "", { "x-stats-token": "s3cret" })).status).toBe(200);
  });

  test("/stats renvoie des totaux par compteur, avec le jour de la semaine, filtrés par période", async () => {
    const data = env.STORE_AGGREGATES.storage.data;
    data.set("b|2026-11-30|EUR/XOF|offre-a|susu|cat|-|100-200", 4);
    data.set("b|2026-12-01|EUR/XOF|offre-a|susu|cat|-|100-200", 124);
    data.set("b|2026-12-31|USD/NGN|offre-b|comeso|cat|sub|none", 3);
    data.set("b|2027-01-01|EUR/XOF|offre-a|susu|cat|-|100-200", 9);

    const res = await (await getStats(worker, env, "?from=2026-12-01&to=2026-12-31")).json();
    expect(res.totalClicks).toBe(127);
    expect(res.rows).toEqual([
      { day: "2026-12-01", weekday: "tuesday", corridor: "EUR/XOF", itemId: "offre-a", partnerId: "susu", category: "cat", subVertical: null, amountBand: "100-200", clicks: 124 },
      { day: "2026-12-31", weekday: "thursday", corridor: "USD/NGN", itemId: "offre-b", partnerId: "comeso", category: "cat", subVertical: "sub", amountBand: "none", clicks: 3 },
    ]);

    const filtered = await (await getStats(worker, env, "?corridor=usd/ngn&partnerId=comeso")).json();
    expect(filtered.totalClicks).toBe(3);
  });

  test("/stats lit tous les compteurs au-delà de 1 000", async () => {
    for (let i = 0; i < 1500; i++) {
      env.STORE_AGGREGATES.storage.data.set(`b|2026-12-01|EUR/XOF|offre-${String(i).padStart(4, "0")}|-|-|-|none`, 1);
    }
    const res = await (await getStats(worker, env)).json();
    expect(res.count).toBe(1500);
    expect(res.totalClicks).toBe(1500);
  });

  test("refuse des dates mal formées", async () => {
    expect((await getStats(worker, env, "?from=hier")).status).toBe(400);
  });

  test("la migration convertit les anciens relevés individuels en compteurs puis les efface", async () => {
    env.STORE_SIGNALS = createFakeKv();
    const old = { id: "1-a", receivedAt: "2026-12-01T10:12:13.000Z", day: "2026-12-01", itemId: "offre-a", partnerId: "susu", partnerName: "Susu", category: "cat", corridor: "EUR/XOF", simulatedAmount: 150 };
    await env.STORE_SIGNALS.put("signal:2026-12-01:1-a", JSON.stringify(old), { metadata: old });
    await env.STORE_SIGNALS.put("signal:2026-12-01:2-b", JSON.stringify({ ...old, simulatedAmount: 180 }));
    await env.STORE_SIGNALS.put("signal:2026-12-02:3-c", "pas du json");

    const call = () =>
      worker.fetch(new Request("https://worker.test/admin/migrate-legacy", { method: "POST", headers: AUTH }), env);
    expect((await worker.fetch(new Request("https://worker.test/admin/migrate-legacy", { method: "POST" }), env)).status).toBe(401);

    const res = await (await call()).json();
    expect(res).toEqual({ ok: true, migrated: 2, skipped: 1, deleted: 3, remaining: false });
    expect(env.STORE_SIGNALS.store.size).toBe(0);
    expect([...env.STORE_AGGREGATES.storage.data.entries()]).toEqual([["b|2026-12-01|EUR/XOF|offre-a|susu|cat|-|100-200", 2]]);
  });
});

// ---------------------------------------------------------------------------------------
// Données xaalyaData : simulations du comparateur, relevé quotidien, lectures du dashboard.

const RATES_FIXTURE = JSON.parse(fs.readFileSync(path.join(__dirname, "rates.json"), "utf8")).rates;

function postSim(worker, env, body, headers = {}) {
  return worker.fetch(
    new Request("https://worker.test/sim", {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN, "cf-connecting-ip": "198.51.100.4", ...headers },
      body: JSON.stringify(body),
    }),
    env
  );
}

function adminGet(worker, env, pathAndQuery, headers = AUTH) {
  return worker.fetch(new Request(`https://worker.test${pathAndQuery}`, { headers: { origin: ORIGIN, ...headers } }), env);
}

// Sources publiques simulées : chaque URL répond ce que la table indique (objet, statut ou erreur).
function fakeRateFetch(table) {
  const calls = [];
  const impl = async (url) => {
    calls.push(String(url));
    const entry = Object.entries(table).find(([part]) => String(url).includes(part));
    const reply = entry ? entry[1] : 404;
    if (reply instanceof Error) throw reply;
    if (typeof reply === "number") return new Response("{}", { status: reply });
    return new Response(JSON.stringify(reply), { status: 200, headers: { "content-type": "application/json" } });
  };
  impl.calls = calls;
  return impl;
}

const lowerRates = Object.fromEntries(Object.entries(RATES_FIXTURE).map(([k, v]) => [k.toLowerCase(), v]));
const ALL_SOURCES_OK = {
  "cdn.jsdelivr.net": { date: "2026-12-20", eur: lowerRates },
  "open.er-api.com": { result: "success", rates: RATES_FIXTURE },
  "api.frankfurter.app": { base: "EUR", rates: { USD: RATES_FIXTURE.USD, GBP: RATES_FIXTURE.GBP } },
};

describe("Worker : données xaalyaData", () => {
  let worker;
  let env;
  let today;
  const realFetch = globalThis.fetch;

  beforeEach(() => {
    worker = loadWorker();
    env = { STORE_AGGREGATES: createFakeDoNamespace(worker.StoreAggregates), STATS_TOKEN: "s3cret" };
    today = new Date().toISOString().slice(0, 10);
  });

  afterEach(() => {
    globalThis.fetch = realFetch;
    jest.restoreAllMocks();
  });

  test("une simulation incrémente « jour × corridor × tranche », sans montant ni IP", async () => {
    const res = await postSim(worker, env, { corridor: "eur/xof", band: "200-300", amount: 250, ip: "x" });
    expect(res.status).toBe(201);
    await postSim(worker, env, { corridor: "EUR/XOF", band: "200-300" });

    const stored = [...env.STORE_AGGREGATES.storage.data.entries()];
    expect(stored).toEqual([[`s|${today}|EUR/XOF|200-300`, 2]]);
    const dump = JSON.stringify(stored);
    expect(dump).not.toContain("250");
    expect(dump).not.toContain("198.51.100.4");
  });

  test("refuse un corridor hors des 294, une tranche inconnue ou une origine étrangère", async () => {
    expect((await postSim(worker, env, { corridor: "EUR/USD", band: "200-300" })).status).toBe(400);
    expect((await postSim(worker, env, { corridor: "EUR/XOF", band: "none" })).status).toBe(400);
    expect((await postSim(worker, env, { corridor: "EUR/XOF", band: "250" })).status).toBe(400);
    expect((await postSim(worker, env, { corridor: "EUR/XOF|x", band: "200-300" })).status).toBe(400);
    expect((await postSim(worker, env, { corridor: "EUR/XOF", band: "200-300" }, { origin: "https://evil.test" })).status).toBe(403);
    expect(env.STORE_AGGREGATES.storage.data.size).toBe(0);
  });

  test("les simulations partagent la limite de débit des clics", async () => {
    env.SIGNAL_RATE_LIMITER = { limit: async () => ({ success: false }) };
    expect((await postSim(worker, env, { corridor: "EUR/XOF", band: "200-300" })).status).toBe(429);
  });

  test("/admin/data/simulations : jeton requis, lignes avec jour de semaine, filtres", async () => {
    const data = env.STORE_AGGREGATES.storage.data;
    data.set("s|2026-12-15|EUR/XOF|100-200", 4); // mardi
    data.set("s|2026-12-16|USD/NGN|1000-1500", 2);
    data.set("s|2026-11-01|EUR/XOF|30-100", 9);
    data.set("b|2026-12-15|EUR/XOF|item|-|-|-|100-200", 7); // clic boutique : jamais mêlé

    expect((await adminGet(worker, env, "/admin/data/simulations", {})).status).toBe(401);

    const res = await adminGet(worker, env, "/admin/data/simulations?from=2026-12-01&to=2026-12-31");
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe(ORIGIN);
    const body = await res.json();
    expect(body.total).toBe(6);
    expect(body.rows).toEqual([
      { day: "2026-12-15", weekday: "tuesday", corridor: "EUR/XOF", amountBand: "100-200", count: 4 },
      { day: "2026-12-16", weekday: "wednesday", corridor: "USD/NGN", amountBand: "1000-1500", count: 2 },
    ]);

    const filtered = await (await adminGet(worker, env, "/admin/data/simulations?from=2026-11-01&to=2026-12-31&corridor=eur/xof")).json();
    expect(filtered.total).toBe(13);
    expect((await adminGet(worker, env, "/admin/data/simulations?corridor=EUR/USD")).status).toBe(400);
    expect((await adminGet(worker, env, "/admin/data/simulations?from=2026-12-31&to=2026-12-01")).status).toBe(400);

    const stats = await (await getStats(worker, env)).json();
    expect(stats.totalClicks).toBe(7);
  });

  test("le relevé du jour couvre les 294 corridors avec le modèle du site", async () => {
    jest.spyOn(console, "log").mockImplementation(() => {});
    const fetchImpl = fakeRateFetch(ALL_SOURCES_OK);
    globalThis.fetch = fetchImpl;
    const summary = await worker.takeSnapshot(env);

    expect(summary.ok).toBe(true);
    expect(summary.sources).toEqual(["FawazAhmed-OpenCurrencyAPI", "Open-ER-API", "ECB-Frankfurter", "BCEAO-BEAC-FixedParity"]);
    const snap = env.STORE_AGGREGATES.storage.data.get(`snap|${today}`);
    expect(Object.keys(snap.corridors).length + snap.missing.length).toBe(294);
    expect(summary.corridors).toBe(Object.keys(snap.corridors).length);
    expect(snap.corridors["EUR/XOF"].r).toBe(655.957);
    expect(snap.corridors["USD/NGN"].r).toBeCloseTo(RATES_FIXTURE.NGN / RATES_FIXTURE.USD, 3);
    expect(snap.operators).toHaveLength(11);
    expect(snap.corridors["EUR/XOF"].o).toHaveLength(11);
    expect(snap.amounts).toEqual([100, 200, 500, 1000]);
    expect(JSON.stringify(snap).length).toBeLessThan(128 * 1024);
  });

  test("le relevé bascule sur le miroir, et n'écrit rien si aucune source ne répond", async () => {
    jest.spyOn(console, "log").mockImplementation(() => {});
    const errors = jest.spyOn(console, "error").mockImplementation(() => {});
    globalThis.fetch = fakeRateFetch({
      "cdn.jsdelivr.net": new Error("timeout"),
      "currency-api.pages.dev": { eur: lowerRates },
      "open.er-api.com": 500,
      "api.frankfurter.app": 500,
    });
    const ok = await worker.takeSnapshot(env);
    expect(ok.ok).toBe(true);
    expect(ok.sources).toEqual(["FawazAhmed-CloudflareMirror", "BCEAO-BEAC-FixedParity"]);
    expect(ok.failures).toHaveLength(3);

    env.STORE_AGGREGATES.storage.data.clear();
    globalThis.fetch = fakeRateFetch({});
    const ko = await worker.takeSnapshot(env);
    expect(ko.ok).toBe(false);
    expect(env.STORE_AGGREGATES.storage.data.size).toBe(0);
    expect(JSON.parse(errors.mock.calls[0][0]).event).toBe("snapshot_no_rates");
  });

  test("/admin/data/snapshot lance le relevé (jeton requis) ; le cron aussi", async () => {
    jest.spyOn(console, "log").mockImplementation(() => {});
    globalThis.fetch = fakeRateFetch(ALL_SOURCES_OK);
    const post = (headers) =>
      worker.fetch(new Request("https://worker.test/admin/data/snapshot", { method: "POST", headers: { origin: ORIGIN, ...headers } }), env);

    expect((await post({})).status).toBe(401);
    const res = await post(AUTH);
    expect(res.status).toBe(201);
    expect((await res.json()).day).toBe(today);

    env.STORE_AGGREGATES.storage.data.clear();
    const pending = [];
    await worker.scheduled({ cron: "0 2 * * *" }, env, { waitUntil: (p) => pending.push(p) });
    await Promise.all(pending);
    expect(env.STORE_AGGREGATES.storage.data.has(`snap|${today}`)).toBe(true);
  });

  test("/admin/data/corridors : dernier relevé, taux de la veille et de J-30", async () => {
    jest.spyOn(console, "log").mockImplementation(() => {});
    globalThis.fetch = fakeRateFetch(ALL_SOURCES_OK);
    await worker.takeSnapshot(env);
    const data = env.STORE_AGGREGATES.storage.data;
    const snap = data.get(`snap|${today}`);
    const shift = (days) => {
      const d = new Date(`${today}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() + days);
      return d.toISOString().slice(0, 10);
    };
    const older = (factor) => ({ ...snap, corridors: { "USD/NGN": { ...snap.corridors["USD/NGN"], r: snap.corridors["USD/NGN"].r * factor } } });
    data.set(`snap|${shift(-1)}`, older(0.99));
    data.set(`snap|${shift(-30)}`, older(0.9));

    expect((await adminGet(worker, env, "/admin/data/corridors", {})).status).toBe(401);
    const body = await (await adminGet(worker, env, "/admin/data/corridors")).json();
    expect(body.latest.day).toBe(today);
    expect(body.corridors).toHaveLength(294);
    expect(body.operators.map((o) => o.name)).toContain("Western Union");
    const ngn = body.corridors.find((c) => c.corridor === "USD/NGN");
    expect(ngn.r1).toBeCloseTo(ngn.r * 0.99, 2);
    expect(ngn.r30).toBeCloseTo(ngn.r * 0.9, 2);
    expect(body.corridors.find((c) => c.corridor === "EUR/XOF").r1).toBeNull();
  });

  test("/admin/data/corridors sans aucun relevé renvoie un état vide, pas une erreur", async () => {
    const body = await (await adminGet(worker, env, "/admin/data/corridors")).json();
    expect(body).toMatchObject({ ok: true, latest: null, corridors: [] });
  });

  test("/admin/data/series : un point par jour relevé, dans l'ordre", async () => {
    env.COUT_PRIVE = JSON.stringify({ termes: [[10, -1]], planchers: { defaut: 0.01 } }); // coefficients fictifs
    jest.spyOn(console, "log").mockImplementation(() => {});
    globalThis.fetch = fakeRateFetch(ALL_SOURCES_OK);
    await worker.takeSnapshot(env);
    const data = env.STORE_AGGREGATES.storage.data;
    const snap = data.get(`snap|${today}`);
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 3);
    data.set(`snap|${d.toISOString().slice(0, 10)}`, snap);

    const body = await (await adminGet(worker, env, "/admin/data/series?corridor=eur/xof&days=7")).json();
    expect(body.points.map((p) => p.day)).toEqual([d.toISOString().slice(0, 10), today]);
    expect(body.points[1].ops.wu).toBe(0.3);
    expect(body.points[1].bank["200"]).toBe(6);
    expect((await adminGet(worker, env, "/admin/data/series?corridor=EUR/USD")).status).toBe(400);
  });

  test("le Durable Object refuse des relevés ou des lectures invalides", async () => {
    const stub = env.STORE_AGGREGATES.get("global");
    const call = (p, body) => stub.fetch(`https://aggregates${p}`, { method: "POST", body: JSON.stringify(body) });
    expect((await call("/put", { key: "snap|hier", value: {} })).status).toBe(400);
    expect((await call("/put", { key: "b|2026-12-20", value: {} })).status).toBe(400);
    expect((await call("/put", { key: "snap|2026-12-20", value: { big: "x".repeat(140000) } })).status).toBe(413);
    expect((await call("/get", { keys: ["b|2026-12-20"] })).status).toBe(400);
    expect((await call("/get", { keys: Array.from({ length: 129 }, () => "snap|2026-12-20") })).status).toBe(400);
    expect((await stub.fetch("https://aggregates/list?prefix=snap|")).status).toBe(400);
    expect((await call("/increment", { increments: [{ key: "s|2026-12-20|EUR/USD|100-200", n: 1 }] })).status).toBe(400);
  });

  describe("journal quotidien et MarketPulse", () => {
    const click = (body) =>
      worker.fetch(
        new Request("https://worker.test/click", { method: "POST", headers: { "content-type": "application/json", origin: ORIGIN, "cf-connecting-ip": "198.51.100.4" }, body: JSON.stringify(body) }),
        env
      );
    const at = (iso) => new Date(iso);
    const data = () => env.STORE_AGGREGATES.storage.data;
    const pulse = async (query) => (await adminGet(worker, env, `/admin/data/pulse?${query}`)).json();

    beforeEach(() => {
      jest.spyOn(console, "log").mockImplementation(() => {});
      globalThis.fetch = fakeRateFetch(ALL_SOURCES_OK);
    });

    test("recherche et clic : des compteurs, avec le code de l'opérateur et jamais son nom", async () => {
      await postSim(worker, env, { corridor: "EUR/XOF", band: "200-300", ref: 200 });
      expect((await click({ corridor: "EUR/XOF", ref: 200, operator: "wise", rail: "banque", depart: "FR", arrivee: "SN" })).status).toBe(201);
      await click({ corridor: "EUR/XOF", ref: 200, operator: "sendwave", rail: "" });
      expect([...data().keys()].sort()).toEqual([
        `c|${today}|EUR/XOF|200|-|-|op02|-`,
        `c|${today}|EUR/XOF|200|FR|SN|op06|banque`,
        `r|${today}|EUR/XOF|200|-|-`,
        `s|${today}|EUR/XOF|200-300`,
      ]);
    });

    test("refuse un opérateur inconnu, un montant libre ou un mode que l'opérateur n'a pas", async () => {
      for (const bad of [{ operator: "inconnu" }, { ref: 250 }, { rail: "cash_pickup" }, { corridor: "EUR/USD" }, { arrivee: "CM" }]) {
        expect((await click({ corridor: "EUR/XOF", ref: 200, operator: "wise", rail: "", ...bad })).status).toBe(400);
      }
      expect(data().size).toBe(0);
    });

    test("un relevé tarifaire n'est jamais écrasé ; un relevé manuel n'entre pas au journal", async () => {
      await worker.takeSnapshot(env, globalThis.fetch, at("2026-12-26T02:00:00Z"));
      const first = structuredClone(data().get("j|2026-12-26|0200"));
      globalThis.fetch = fakeRateFetch({ ...ALL_SOURCES_OK, "open.er-api.com": 500 });
      const again = await worker.takeSnapshot(env, globalThis.fetch, at("2026-12-26T02:00:00Z"));
      expect(again.journal).toBe(false);
      expect(data().get("j|2026-12-26|0200")).toEqual(first);
      await worker.takeSnapshot(env, globalThis.fetch, at("2026-12-26T10:00:00Z"));
      await worker.takeSnapshot(env);
      expect([...data().keys()].filter((k) => k.startsWith("j|"))).toEqual(["j|2026-12-26|0200", "j|2026-12-26|1000"]);
      expect(first.operators[0]).toBe("op01");
      expect(JSON.stringify(first)).not.toMatch(/wise|sendwave|remitly/i);
    });

    test("journal : jeton requis, 31 jours au plus, relevés datés et compteurs séparés", async () => {
      await worker.takeSnapshot(env, globalThis.fetch, at("2026-12-26T02:00:00Z"));
      data().set("c|2026-12-26|EUR/XOF|200|FR|CI|op06|banque", 3);
      const url = "/admin/data/journal?corridor=EUR/XOF&from=2026-12-26&to=2026-12-26";
      expect((await adminGet(worker, env, url, {})).status).toBe(401);
      expect((await adminGet(worker, env, "/admin/data/journal?corridor=EUR/XOF&from=2026-01-01&to=2026-12-26")).status).toBe(400);
      const body = await (await adminGet(worker, env, url)).json();
      expect(body.clics).toEqual([{ date: "2026-12-26", corridor: "EUR-XOF", montant_ref: 200, pays_depart: "FR", pays_arrivee: "CI", operateur: "op06", rail: "banque", nb_clics_sortants: 3, source_type: "observe" }]);
      const line = body.releves.find((l) => l.operateur === "op06" && l.montant_ref === 200);
      expect(line).toMatchObject({ date: "2026-12-26", heure_releve: "0200", taux_reference: 655.957, source_type: "modele", rail: "banque" });
      expect(line.montant_recu_estime).toBeCloseTo((200 - line.frais_affiches) * 655.957, 0);
    });

    test("SOI sur 200 €, Mobile Money, les lundis ; k < 10 signalé mais pas supprimé", async () => {
      data().set("c|2026-12-21|EUR/XOF|200|FR|SN|op02|mobile_money", 12); // lundi
      data().set("c|2026-12-21|EUR/XOF|200|FR|CI|op03|mobile_money", 4);
      data().set("c|2026-12-21|EUR/XOF|200|FR|CI|op06|banque", 50);
      data().set("c|2026-12-21|EUR/XOF|500|FR|CI|op03|mobile_money", 50);
      data().set("c|2026-12-22|EUR/XOF|200|FR|CI|op03|mobile_money", 50); // mardi
      const r = await pulse("corridor=EUR/XOF&from=2026-12-15&to=2026-12-27&ref=200&rail=mobile_money&weekday=monday");
      expect(r.shareOfIntent).toEqual({
        total: 16,
        publiable: true,
        operateurs: [
          { op: "op02", clics: 12, part: 0.75, publiable: true },
          { op: "op03", clics: 4, part: 0.25, publiable: false },
        ],
        rails: [{ rail: "mobile_money", clics: 16, part: 1, publiable: true }],
      });
      // MarketPulse n'expose aucun chiffre modélisé.
      expect(r.source_type).toBe("observe");
      expect(Object.keys(r)).not.toEqual(expect.arrayContaining(["tcr"]));
      expect(JSON.stringify(r)).not.toMatch(/"(tcr|banque|net|cout|fxSpread)":/);
      const ci = await pulse("corridor=EUR/XOF&from=2026-12-15&to=2026-12-27&ref=200&rail=mobile_money&weekday=monday&arrivee=CI");
      expect(ci.shareOfIntent.total).toBe(4);
    });

    test("Benchmark : coût privé absent sans secret, calculé avec, et réservé au jeton", async () => {
      await worker.takeSnapshot(env, globalThis.fetch, at("2026-12-26T02:00:00Z"));
      const query = "corridor=EUR/XOF&from=2026-12-26&to=2026-12-26";
      const benchmark = async () => (await adminGet(worker, env, `/admin/data/benchmark?${query}`)).json();
      expect((await benchmark()).banque).toBeNull();
      expect(data().get("j|2026-12-26|0200").corridors["EUR/XOF"].b).toEqual([null, null, null, null]);
      env.COUT_PRIVE = JSON.stringify({ termes: [[10, -1]], planchers: { "EUR/XOF": 0.01, defaut: 0.02 } }); // coefficients fictifs
      const at200 = (await benchmark()).banque.find((b) => b.montant === 200);
      expect(at200.cout).toBeCloseTo(0.06, 10);
      expect(at200.net).toBeCloseTo(200 * 655.957 * 0.94, 4);
      expect((await adminGet(worker, env, `/admin/data/benchmark?${query}`, {})).status).toBe(401);
    });
  });
});
