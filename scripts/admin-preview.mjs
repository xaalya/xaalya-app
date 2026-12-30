// Aperçu local du dashboard d'administration (/xaalya&dash&control/), sans rien déployer.
//
//   npm run preview:admin      (puis, dans un autre terminal : npm start)
//   ouvrir http://127.0.0.1:8000/xaalya&dash&control/  ·  jeton : demo
//
// Fait tourner le vrai code du worker (workers/store-telemetry.js) sur http://127.0.0.1:8787,
// avec un stockage en mémoire rempli de DONNÉES FICTIVES (simulations, clics, 90 jours de
// relevés à partir de rates.json). Rien n'est écrit sur disque ni envoyé au worker en ligne.
// Le bouton « Relever les taux maintenant » interroge, lui, les vraies sources publiques.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 8787;
const TOKEN = "demo";

// Le worker est un module ESM dans un paquet CommonJS : chargé comme dans les tests Jest.
function loadWorker() {
  const read = (f) => fs.readFileSync(path.join(REPO, "workers", f), "utf8");
  const model = (read("data-model.js") + "\n" + read("intra-releves.js")).replace(/^export /gm, "");
  const worker = read("store-telemetry.js")
    .replace(/^import .* from "\.\/[a-z-]+\.js";$/gm, "")
    .replace("export default", "module.exports =")
    .replace(/^export /gm, "");
  const module = { exports: {} };
  new Function("module", "exports", `${model}\n${worker}\nmodule.exports.StoreAggregates = StoreAggregates;\nmodule.exports.takeSnapshot = takeSnapshot;`)(module, module.exports);
  return module.exports;
}

const worker = loadWorker();
const data = new Map();
const storage = {
  async get(keys) {
    return new Map(keys.filter((k) => data.has(k)).map((k) => [k, data.get(k)]));
  },
  async put(a, b) {
    if (typeof a === "string") data.set(a, structuredClone(b));
    else for (const [k, v] of Object.entries(a)) data.set(k, v);
  },
  async list({ start, startAfter, end, limit = Infinity }) {
    const keys = [...data.keys()]
      .sort()
      .filter((k) => (startAfter !== undefined ? k > startAfter : k >= start))
      .filter((k) => k < end)
      .slice(0, limit);
    return new Map(keys.map((k) => [k, data.get(k)]));
  },
};
const instance = new worker.StoreAggregates({ storage });
const env = {
  STATS_TOKEN: TOKEN,
  RELEVEURS: JSON.stringify({ demo: "demo-releveur-0123456789" }),
  COUT_PRIVE: fs.existsSync(path.join(REPO, "workers/cout-prive.json")) ? fs.readFileSync(path.join(REPO, "workers/cout-prive.json"), "utf8") : undefined,
  ALLOWED_ORIGINS: "http://127.0.0.1:8000,http://localhost:8000,http://127.0.0.1:8123",
  STORE_AGGREGATES: { idFromName: (n) => n, get: () => ({ fetch: (input, init) => instance.fetch(new Request(input, init)) }) },
};

const addDays = (day, n) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

async function seed() {
  // Relevés : celui du jour à partir de rates.json, puis 89 jours précédents à peine décalés.
  const rates = JSON.parse(fs.readFileSync(path.join(REPO, "rates.json"), "utf8")).rates;
  const lower = Object.fromEntries(Object.entries(rates).map(([k, v]) => [k.toLowerCase(), v]));
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) =>
    String(url).includes("jsdelivr") ? new Response(JSON.stringify({ eur: lower })) : new Response("{}", { status: 503 });
  const log = console.log;
  console.log = () => {};
  await worker.takeSnapshot(env, fetch, new Date(`${new Date().toISOString().slice(0, 10)}T02:00:00Z`));
  console.log = log;
  globalThis.fetch = realFetch;

  const today = new Date().toISOString().slice(0, 10);
  const snap = data.get(`snap|${today}`);
  for (let i = 1; i < 90; i++) {
    const s = structuredClone(snap);
    s.day = addDays(today, -i);
    for (const [corridor, entry] of Object.entries(s.corridors)) {
      if (!/X[OA]F$/.test(corridor)) entry.r = entry.r * (1 - 0.0009 * i + 0.006 * Math.sin(i / 6));
    }
    data.set(`snap|${s.day}`, s);
    data.set(`j|${s.day}|0200`, { ...s, operators: data.get(`j|${today}|0200`).operators });
  }

  // Simulations et clics fictifs sur 400 jours (saison sèche, montée avant Noël).
  let state = 7;
  const rnd = () => (state = (state * 16807) % 2147483647) / 2147483647;
  const weights = { "EUR/XOF": 10, "USD/NGN": 6, "EUR/NGN": 5, "GBP/NGN": 4, "EUR/XAF": 4, "EUR/MAD": 3, "USD/GHS": 3, "CAD/XOF": 2, "USD/KES": 2, "EUR/TND": 1 };
  for (let i = 0; i < 400; i++) {
    const day = addDays(today, -i);
    const month = Number(day.slice(5, 7));
    const dry = [11, 12, 1, 2].includes(month) ? 1.6 : [6, 7, 8].includes(month) ? 0.6 : 1;
    const preXmas = i < 30 ? 1 + (30 - i) / 25 : 1;
    for (const [corridor, w] of Object.entries(weights)) {
      const add = (band, n) => {
        if (n <= 0) return;
        const key = `s|${day}|${corridor}|${band}`;
        data.set(key, (data.get(key) || 0) + n);
      };
      for (const band of ["30-100", "100-200", "200-300", "300-400"]) add(band, Math.round(w * rnd() * 1.2));
      add("400-600", Math.round(w * 0.5 * rnd() * preXmas));
      add("600-1000", Math.round(w * 0.36 * rnd() * preXmas));
      add("1000-1500", Math.round(w * 0.2 * rnd() * dry));
      add("1500-2000", Math.round(w * 0.15 * rnd() * dry));
      add("2000-3000", Math.round(w * 0.1 * rnd() * dry));
      add("3000-5000", Math.round(w * 0.05 * rnd() * dry));
      if (rnd() < 0.1) add("5000+", 1);
    }
    if (i < 120) {
      for (const ref of [100, 200, 500, 1000]) {
        data.set(`r|${day}|EUR/XOF|${ref}|FR|SN`, 3 + Math.round(rnd() * 9));
        for (const [op, rail] of [["op02", "mobile_money"], ["op03", "mobile_money"], ["op06", "banque"], ["op09", "cash_pickup"], ["op01", "-"]]) {
          const n = Math.round(rnd() * 2);
          if (n) data.set(`c|${day}|EUR/XOF|${ref}|FR|${op === "op03" ? "CI" : "SN"}|${op}|${rail}`, n);
        }
      }
      for (const item of ["besoins-sante-pharmacie", "projets-construction-materiaux", "voyage-billets"]) {
        const n = Math.round(rnd() * 4);
        if (n) data.set(`b|${day}|EUR/XOF|${item}|kimbocare|besoins_courants|-|100-200`, n);
      }
    }
  }
}

await seed();

http
  .createServer(async (req, res) => {
    try {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = chunks.length ? Buffer.concat(chunks) : undefined;
      const request = new Request(`http://127.0.0.1:${PORT}${req.url}`, {
        method: req.method,
        headers: req.headers,
        body: ["GET", "HEAD", "OPTIONS"].includes(req.method) ? undefined : body,
      });
      const response = await worker.fetch(request, env);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch (err) {
      res.writeHead(500, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: String(err && err.message) }));
    }
  })
  .on("error", (e) => {
    if (e.code !== "EADDRINUSE") throw e;
    console.error(`Le port ${PORT} est déjà pris : l'aperçu tourne sans doute déjà dans un autre terminal.`);
    console.error(`Ouvrez directement http://127.0.0.1:8000/xaalya&dash&control/ (jeton : ${TOKEN}), ou arrêtez l'autre aperçu.`);
    process.exit(1);
  })
  .listen(PORT, "127.0.0.1", () => {
    console.log(`Aperçu du worker (données fictives) : http://127.0.0.1:${PORT}`);
    console.log(`Dashboard : http://127.0.0.1:8000/xaalya&dash&control/  ·  jeton : ${TOKEN}`);
  });
