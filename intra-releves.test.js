const fs = require("fs");
const path = require("path");
const site = require("./scripts/site/intra");
const { classement } = require("./intra");

// Même chargement que store-telemetry.test.js : modules ESM du worker évalués sans transpileur.
function charger() {
  const lire = (f) => fs.readFileSync(path.join(__dirname, "workers", f), "utf8").replace(/^import .*$/gm, "").replace("export default", "module.exports =").replace(/^export /gm, "");
  const module = { exports: {} };
  new Function("module", ["data-model.js", "intra-releves.js", "store-telemetry.js"].map(lire).join("\n") + "\nmodule.exports.StoreAggregates = StoreAggregates; module.exports.IA_CORRIDORS = IA_CORRIDORS; module.exports.IA_TARIFS = IA_TARIFS;")(module);
  return module.exports;
}
const worker = charger();
const MAINTENANT = Date.parse("2027-01-10T15:00:00Z");
const RELEVEUR = "jeton-releveur-0123456789";

let env, data;
beforeEach(() => {
  jest.useFakeTimers({ now: MAINTENANT });
  jest.spyOn(console, "error").mockImplementation(() => {});
  data = new Map([["snap|2027-01-10", { corridors: { "USD/XAF": { r: 600 }, "USD/NGN": { r: 1500 }, "USD/ZAR": { r: 20 } } }]]);
  const storage = {
    get: async (cles) => new Map(cles.filter((k) => data.has(k)).map((k) => [k, data.get(k)])),
    put: async (e) => Object.entries(e).forEach(([k, v]) => data.set(k, structuredClone(v))),
    list: async ({ start, startAfter, end, limit }) => new Map([...data].sort((a, b) => (a[0] < b[0] ? -1 : 1)).filter(([k]) => (startAfter ? k > startAfter : k >= start) && k < end).slice(0, limit)),
  };
  const objet = new worker.StoreAggregates({ storage });
  env = { STATS_TOKEN: "s3cret", RELEVEURS: JSON.stringify({ awa: RELEVEUR, court: "abc" }), STORE_AGGREGATES: { idFromName: (n) => n, get: () => ({ fetch: (u, i) => objet.fetch(new Request(u, i)) }) } };
});
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });

const appel = async (chemin, corps, jeton = "s3cret") => {
  const r = await worker.fetch(new Request(`https://w.test${chemin}`, { method: corps ? "POST" : "GET", headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, body: corps && JSON.stringify(corps) }), env);
  return { status: r.status, corps: await r.json() };
};
const fiche = (id, plus = {}) => ({ id, nom: id.toUpperCase(), type: "mto", canaux: ["cash"], corridors: ["cameroun-nigeria"], statut_verification: "verifie", preuve: "Licence et destination contrôlées", lien_sortant: "https://exemple.test/", ...plus });
const releve = (operateur, plus = {}) => ({ corridor: "cameroun-nigeria", operateur, canal: "cash", source: "app", montant_recu: 240000, date_heure: "2027-01-10T09:00:00Z", capture: "data:image/png;base64,AAAA", ...plus });
const saisir = (o, plus, jeton) => appel("/admin/intra/releve", releve(o, plus), jeton);

test("les corridors du worker sont ceux du site", () => {
  expect(worker.IA_CORRIDORS.map((c) => [c.id, c.nom, c.de, c.vers, c.montant])).toEqual(site.CORRIDORS.map((c) => [c.id, c.fr, c.de, c.vers, c.montant]));
});

test("accès : jeton requis ; le releveur saisit mais ne valide ni n'annule", async () => {
  for (const jeton of ["", "faux", "abc"]) expect((await appel("/admin/intra/etat", null, jeton)).status).toBe(401);
  await appel("/admin/intra/operateur", fiche("a"));
  expect((await appel("/admin/intra/etat", null, RELEVEUR)).corps).toMatchObject({ role: "releveur", nom: "awa" });
  const r = await saisir("a", {}, RELEVEUR);
  expect(r.status).toBe(201);
  expect(data.get(r.corps.cle).releve_par).toBe("awa");
  expect((await appel("/admin/intra/operateur", fiche("b"), RELEVEUR)).status).toBe(403);
  expect((await appel("/admin/intra/annuler", { cle: r.corps.cle, motif: "erreur" }, RELEVEUR)).status).toBe(403);
  expect((await appel("/admin/data/corridors", null, RELEVEUR)).status).toBe(401);
});

test("montant envoyé et taux de référence fixés par le serveur, preuve exigée", async () => {
  await appel("/admin/intra/operateur", fiche("a"));
  const r = await saisir("a", { montant_envoye: 1, taux_reference: 99 });
  expect(data.get(r.corps.cle)).toMatchObject({ montant_envoye: 100000, taux_reference: 2.5 });
  expect(r.corps.cout_pct).toBe(4);
  for (const plus of [{ capture: "" }, { capture: "data:text/html;base64,AAAA" }, { capture: "", capture_url: "javascript:alert(1)" }, { montant_recu: "240000" }, { montant_recu: -1 }, { canal: "x" }, { date_heure: "2027-01-07T09:00:00Z" }, { date_heure: "2027-01-10T16:00:00Z" }, { operateur: "__proto__" }, { corridor: "kenya-ouganda" }]) {
    expect((await saisir("a", { date_heure: "2027-01-10T10:00:00Z", ...plus })).status).toBe(400);
  }
});

test("réception en dollars : taux inversé ; sans taux récent, rien n'est enregistré", async () => {
  await appel("/admin/intra/operateur", fiche("a", { corridors: ["afrique-du-sud-zimbabwe", "cameroun-nigeria"] }));
  const r = await saisir("a", { corridor: "afrique-du-sud-zimbabwe", montant_recu: 97 });
  expect(data.get(r.corps.cle).taux_reference).toBe(0.05);
  data.delete("snap|2027-01-10");
  expect((await saisir("a")).status).toBe(503);
});

test("un montant inhabituel demande confirmation, un doublon est refusé", async () => {
  await appel("/admin/intra/operateur", fiche("a"));
  await saisir("a");
  expect((await saisir("a")).status).toBe(409);
  const suspect = { montant_recu: 24000, date_heure: "2027-01-10T14:00:00Z" };
  const refus = await saisir("a", suspect);
  expect(refus.status).toBe(409);
  expect(refus.corps.alertes.map((x) => x.type)).toEqual(["variation", "ecart_reference"]);
  expect((await saisir("a", { ...suspect, confirme: true })).status).toBe(201);
});

test("un opérateur n'est vérifié qu'avec une preuve et un lien ; chaque version de sa fiche est gardée", async () => {
  expect((await appel("/admin/intra/operateur", fiche("a", { preuve: "" }))).status).toBe(400);
  expect((await appel("/admin/intra/operateur", fiche("a", { lien_sortant: "http://x.test" }))).status).toBe(400);
  await appel("/admin/intra/operateur", fiche("a", { statut_verification: "en_observation" }));
  jest.setSystemTime(MAINTENANT + 1000);
  await appel("/admin/intra/operateur", fiche("a"));
  expect([...data.keys()].filter((k) => k.startsWith("ih|a|"))).toHaveLength(2);
});

test("public : seulement les vérifiés non annulés, sans auteur ni capture ; le corridor se classe puis sort", async () => {
  for (const id of ["a", "b", "c"]) await appel("/admin/intra/operateur", fiche(id));
  await appel("/admin/intra/operateur", fiche("d", { statut_verification: "en_observation" }));
  const cles = {};
  for (const id of ["a", "b", "c", "d"]) cles[id] = (await saisir(id)).corps.cle;
  const lire = async () => (await appel("/intra/releves", null, "")).corps;
  const avant = await lire();
  expect(Object.keys(avant.operateurs)).toEqual(["a", "b", "c"]);
  expect(JSON.stringify(avant)).not.toMatch(/releve_par|capture|preuve/);
  expect(classement(avant, ["cameroun-nigeria"], MAINTENANT)).toHaveLength(1);
  expect((await appel("/admin/intra/annuler", { cle: cles.a, motif: "mauvais montant" })).status).toBe(200);
  expect((await appel("/admin/intra/annuler", { cle: cles.a, motif: "mauvais montant" })).status).toBe(409);
  expect(classement(await lire(), ["cameroun-nigeria"], MAINTENANT)).toHaveLength(0);
  expect(data.has(cles.a)).toBe(true);
  expect((await appel(`/admin/intra/capture?cle=${encodeURIComponent(cles.b)}`)).corps.capture).toMatch(/^data:image/);
});

test("tarifs : ceux du site par défaut, modifiables par l'admin seul, historisés", async () => {
  const { TARIFS, FORMULES } = require("./scripts/site/donnees-intra");
  expect(worker.IA_TARIFS.map((t) => [t.id, t.unite, t.prix])).toEqual([...TARIFS, ...FORMULES].map((t) => [t.id, t.unite, t.prix]));
  const lire = async () => (await appel("/intra/tarifs", null, "")).corps.tarifs;
  const prix = await lire();
  expect(prix).toMatchObject({ "icc-1": 149, historique: null });
  expect((await appel("/admin/intra/tarifs", { prix }, RELEVEUR)).status).toBe(403);
  for (const faux of [0, -5, 1.5, "149"]) expect((await appel("/admin/intra/tarifs", { prix: { ...prix, "icc-1": faux } })).status).toBe(400);
  expect((await appel("/admin/intra/tarifs", { prix: { "icc-1": 10 } })).status).toBe(400);
  expect((await appel("/admin/intra/tarifs", { prix: { ...prix, "icc-1": 159, "ecart-1": null } })).status).toBe(200);
  expect(await lire()).toMatchObject({ "icc-1": 159, "ecart-1": null, "ecart-10": 499 });
  expect([...data.keys()].filter((k) => k.startsWith("it|"))).toHaveLength(2);
  expect((await appel("/admin/intra/etat", null, RELEVEUR)).corps.tarifs).toBeUndefined();
});
