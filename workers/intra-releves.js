// workers/intra-releves.js : saisie et lecture des prix relevés à la main sur les 10 corridors
// intra-africains (brief V3, §2 à 4). Branché par store-telemetry.js.
//
// Règles tenues ici, côté serveur :
//   - un relevé n'est jamais modifié ni effacé : une erreur s'annule (motif, auteur, date), puis on ressaisit ;
//   - le taux de référence vient de nos relevés de taux publics, jamais du releveur ;
//   - le public ne reçoit que les relevés non annulés d'opérateurs vérifiés, sans auteur ni capture.
//
// Deux rôles : « admin » (jeton STATS_TOKEN) et « releveur » (secret RELEVEURS, JSON
// {"prénom": "jeton d'au moins 20 caractères"}), qui saisit et consulte, sans rien valider ni annuler.
//
// Clés du stockage : io| fiche opérateur, ih| historique des fiches, ir| relevé, ic| capture, ix| annulation,
// it| tarifs des produits data (it|actuels, et une copie datée par changement).

// Même liste que scripts/site/intra.js (un test vérifie l'accord).
export const IA_CORRIDORS = [
  { id: "cameroun-nigeria", nom: "Cameroun → Nigeria", de: "XAF", vers: "NGN", montant: 100000 },
  { id: "nigeria-cameroun", nom: "Nigeria → Cameroun", de: "NGN", vers: "XAF", montant: 200000 },
  { id: "cote-divoire-ghana", nom: "Côte d'Ivoire → Ghana", de: "XOF", vers: "GHS", montant: 100000 },
  { id: "ghana-nigeria", nom: "Ghana → Nigeria", de: "GHS", vers: "NGN", montant: 2000 },
  { id: "nigeria-ghana", nom: "Nigeria → Ghana", de: "NGN", vers: "GHS", montant: 200000 },
  { id: "benin-nigeria", nom: "Bénin → Nigeria", de: "XOF", vers: "NGN", montant: 100000 },
  { id: "niger-nigeria", nom: "Niger → Nigeria", de: "XOF", vers: "NGN", montant: 100000 },
  { id: "burkina-faso-cote-divoire", nom: "Burkina Faso → Côte d'Ivoire", de: "XOF", vers: "XOF", montant: 100000 },
  { id: "afrique-du-sud-zimbabwe", nom: "Afrique du Sud → Zimbabwe", de: "ZAR", vers: "USD", montant: 2000 },
  { id: "kenya-ouganda", nom: "Kenya → Ouganda", de: "KES", vers: "UGX", montant: 20000 },
];
// Tarifs « à partir de » de /intra-afrique/donnees, en euros HT ; null = sur devis. Prix de départ : ceux
// du brief, comme dans scripts/site/donnees-intra.js (un test vérifie l'accord).
export const IA_TARIFS = [
  { id: "icc-1", nom: "Indice de coût, 1 corridor", unite: "mois", prix: 149 },
  { id: "ecart-1", nom: "Écart, 1 corridor", unite: "mois", prix: 99 },
  { id: "ecart-10", nom: "Écart, 10 corridors", unite: "mois", prix: 499 },
  { id: "alerte-1", nom: "Alerte variation", unite: "mois_corridor", prix: 49 },
  { id: "fiche-1", nom: "Fiche corridor pro", unite: "fiche", prix: 290 },
  { id: "historique", nom: "Historique long", unite: "corridor", prix: null },
  { id: "sur-mesure", nom: "Corridor sur mesure", unite: "corridor", prix: null },
  { id: "formule-essentiel", nom: "Formule Essentiel", unite: "mois", prix: 199 },
  { id: "formule-pro", nom: "Formule Pro", unite: "mois", prix: null },
  { id: "formule-institutionnel", nom: "Formule Institutionnel", unite: "mois", prix: null },
];
const IA_PAR_ID = new Map(IA_CORRIDORS.map((c) => [c.id, c]));
const IA_CANAUX = new Set(["mobile_money", "cash", "banque", "wallet"]);
const IA_SOURCES = new Set(["page_publique", "app", "ussd", "agence"]);
const IA_TYPES = new Set(["mobile_money", "mto", "banque", "fintech"]);
const IA_STATUTS = new Set(["verifie", "en_observation", "exclu"]);
const IA_JOURS = 31;
const IA_CAPTURE_MAX = 700000; // caractères de l'image encodée, environ 500 Ko
const IA_CORPS_MAX = IA_CAPTURE_MAX + 20000;
const IA_CAPTURE_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
const IA_CLE_RE = /^ir\|\d{4}-\d{2}-\d{2}\|[a-z-]+\|\d{4}\|[a-z0-9-]+\|[a-z_]+$/;
const IA_STOCKABLE_RE = /^i[ohrcxt]\|[A-Za-z0-9|_:.-]{1,200}$/;
const IA_VARIATION_MAX = 10; // % d'écart avec le relevé précédent
const IA_ECART_MAX = 15; // % d'écart avec le taux de référence

class IaErreur extends Error {
  constructor(message, status = 400, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

/** Identité portée par le jeton : { role, nom }, ou null. */
export function iaIdentite(request, env, { isAuthorized, safeEqual }) {
  if (isAuthorized(request, env)) return { role: "admin", nom: "admin" };
  const entete = request.headers.get("authorization") || "";
  const jeton = entete.startsWith("Bearer ") ? entete.slice(7).trim() : "";
  if (jeton.length < 20 || !env.RELEVEURS) return null;
  let releveurs;
  try {
    releveurs = JSON.parse(env.RELEVEURS);
  } catch {
    console.error(JSON.stringify({ event: "releveurs_invalid_json" }));
    return null;
  }
  const trouve = Object.entries(releveurs || {}).find(([, j]) => typeof j === "string" && j.length >= 20 && safeEqual(jeton, j));
  return trouve ? { role: "releveur", nom: trouve[0].slice(0, 40) } : null;
}

const iaTexte = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
function iaNombre(v, champ, { facultatif = false, zero = false } = {}) {
  if (facultatif && (v === undefined || v === null || v === "")) return null;
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || (!zero && v === 0) || v > 1e12) throw new IaErreur(`${champ} : nombre positif attendu.`);
  return v;
}
function iaLien(v, champ) {
  const texte = iaTexte(v, 500);
  if (!texte) return "";
  let url;
  try {
    url = new URL(texte);
  } catch {
    throw new IaErreur(`${champ} : adresse invalide.`);
  }
  if (url.protocol !== "https:") throw new IaErreur(`${champ} : adresse en https attendue.`);
  return url.href;
}

async function iaCorps(request) {
  if (Number(request.headers.get("content-length") || 0) > IA_CORPS_MAX) throw new IaErreur("Envoi trop lourd.", 413);
  const brut = await request.text();
  if (brut.length > IA_CORPS_MAX) throw new IaErreur("Envoi trop lourd.", 413);
  try {
    const corps = JSON.parse(brut);
    if (corps && typeof corps === "object" && !Array.isArray(corps)) return corps;
  } catch {}
  throw new IaErreur("Corps JSON invalide.");
}

const iaJourMoins = (jour, n) => new Date(Date.parse(`${jour}T00:00:00Z`) - n * 86400000).toISOString().slice(0, 10);

async function iaDonnees(outils, env, maintenant) {
  const fin = new Date(maintenant).toISOString().slice(0, 10);
  const debut = iaJourMoins(fin, IA_JOURS - 1);
  const lister = async (prefixe, de = "", a = "") => (await outils.doJson(env, `/intra/lister?${new URLSearchParams({ prefixe, de, a })}`)).lignes;
  const [fiches, releves, annulations] = await Promise.all([lister("io|"), lister("ir|", debut, fin), lister("ix|", debut, fin)]);
  const annulees = new Map(annulations.map(([cle, v]) => [cle.slice(3), v]));
  return {
    operateurs: Object.fromEntries(fiches.map(([cle, v]) => [cle.slice(3), v])),
    observations: releves.map(([cle, v]) => ({ cle, ...v, annulation: annulees.get(cle.slice(3)) || null })),
  };
}

/** Taux de référence du corridor ce jour-là, d'après nos relevés de taux (3 jours de recul au plus). */
async function iaTauxReference(outils, env, corridor, jour) {
  if (corridor.de === corridor.vers) return { taux: 1, jour };
  const jours = [0, 1, 2, 3].map((n) => iaJourMoins(jour, n));
  const { values } = await outils.doJson(env, "/get", { keys: jours.map((j) => `snap|${j}`) });
  for (const j of jours) {
    const paires = values[`snap|${j}`] && values[`snap|${j}`].corridors;
    if (!paires) continue;
    const parDollar = (devise) => (devise === "USD" ? 1 : paires[`USD/${devise}`] && paires[`USD/${devise}`].r);
    const [de, vers] = [parDollar(corridor.de), parDollar(corridor.vers)];
    if (de > 0 && vers > 0) return { taux: Number((vers / de).toPrecision(8)), jour: j };
  }
  throw new IaErreur("Aucun taux de référence récent : un administrateur doit d'abord relever les taux.", 503);
}

async function iaSaisir(outils, env, qui, corps, maintenant) {
  const corridor = IA_PAR_ID.get(corps.corridor);
  if (!corridor) throw new IaErreur("Corridor inconnu.");
  const operateur = iaTexte(corps.operateur, 40);
  const { operateurs, observations } = await iaDonnees(outils, env, maintenant);
  const fiche = Object.hasOwn(operateurs, operateur) ? operateurs[operateur] : null;
  if (!fiche || !fiche.corridors.includes(corridor.id)) throw new IaErreur("Opérateur inconnu sur ce corridor.");
  if (fiche.statut_verification === "exclu") throw new IaErreur("Opérateur exclu : aucun relevé possible.");
  if (!IA_CANAUX.has(corps.canal)) throw new IaErreur("Canal de réception inconnu.");
  if (!IA_SOURCES.has(corps.source)) throw new IaErreur("Source du relevé inconnue.");
  const date = typeof corps.date_heure === "string" ? Date.parse(corps.date_heure) : NaN;
  if (Number.isNaN(date) || date > maintenant + 300000 || date < maintenant - 2 * 86400000) throw new IaErreur("Heure du relevé : entre il y a 48 heures et maintenant.");
  const recu = iaNombre(corps.montant_recu, "Montant reçu");
  const frais = iaNombre(corps.frais, "Frais", { facultatif: true, zero: true });
  const tauxApplique = iaNombre(corps.taux_applique, "Taux appliqué", { facultatif: true });
  const capture = typeof corps.capture === "string" ? corps.capture : "";
  if (capture && (capture.length > IA_CAPTURE_MAX || !IA_CAPTURE_RE.test(capture))) throw new IaErreur("Capture : image JPEG, PNG ou WebP de 500 Ko au plus.");
  const captureUrl = iaLien(corps.capture_url, "Lien de la page");
  if (!capture && !captureUrl) throw new IaErreur("Joignez une capture, ou le lien de la page publique.");

  const iso = new Date(date).toISOString();
  const jour = iso.slice(0, 10);
  const reference = await iaTauxReference(outils, env, corridor, jour);
  const coutPct = (1 - recu / (corridor.montant * reference.taux)) * 100;
  const precedent = observations
    .filter((o) => !o.annulation && o.corridor === corridor.id && o.operateur === operateur && o.canal === corps.canal && Date.parse(o.date_heure) < date)
    .sort((a, b) => Date.parse(b.date_heure) - Date.parse(a.date_heure))[0];
  const alertes = [];
  const variation = precedent ? (recu / precedent.montant_recu - 1) * 100 : 0;
  if (Math.abs(variation) > IA_VARIATION_MAX) alertes.push({ type: "variation", pct: Number(variation.toFixed(1)), precedent: precedent.montant_recu });
  if (Math.abs(coutPct) > IA_ECART_MAX) alertes.push({ type: "ecart_reference", pct: Number((-coutPct).toFixed(1)), reference: Math.round(corridor.montant * reference.taux * 100) / 100 });
  if (alertes.length && corps.confirme !== true) throw new IaErreur("Montant inhabituel : vérifiez, puis confirmez.", 409, { alertes });

  const cle = `ir|${jour}|${corridor.id}|${iso.slice(11, 16).replace(":", "")}|${operateur}|${corps.canal}`;
  const valeur = {
    corridor: corridor.id, operateur, canal: corps.canal, montant_envoye: corridor.montant, montant_recu: recu, frais, taux_applique: tauxApplique,
    taux_reference: reference.taux, taux_reference_jour: reference.jour, date_heure: iso, delai: iaTexte(corps.delai, 60), source: corps.source,
    capture_url: captureUrl, capture: Boolean(capture), alertes, releve_par: qui.nom, saisi_le: new Date(maintenant).toISOString(),
  };
  const entrees = { [cle]: valeur };
  if (capture) entrees[`ic|${cle.slice(3)}`] = capture;
  const { ecrit } = await outils.doJson(env, "/intra/ecrire", { entrees, unique: cle });
  if (!ecrit) throw new IaErreur("Ce relevé existe déjà pour cet opérateur, ce canal et cette minute.", 409);
  return { ok: true, cle, cout_pct: Number(coutPct.toFixed(2)), alertes };
}

async function iaAnnuler(outils, env, qui, corps, maintenant) {
  const cle = typeof corps.cle === "string" && IA_CLE_RE.test(corps.cle) ? corps.cle : "";
  const motif = iaTexte(corps.motif, 200);
  if (!cle) throw new IaErreur("Relevé inconnu.");
  if (motif.length < 3) throw new IaErreur("Indiquez le motif de l'annulation.");
  if ((await outils.doJson(env, `/intra/lire?${new URLSearchParams({ cle })}`)).valeur === null) throw new IaErreur("Relevé inconnu.", 404);
  const annulation = `ix|${cle.slice(3)}`;
  const { ecrit } = await outils.doJson(env, "/intra/ecrire", { entrees: { [annulation]: { motif, par: qui.nom, le: new Date(maintenant).toISOString() } }, unique: annulation });
  if (!ecrit) throw new IaErreur("Ce relevé est déjà annulé.", 409);
  return { ok: true };
}

async function iaEnregistrerOperateur(outils, env, qui, corps, maintenant) {
  const id = iaTexte(corps.id, 40);
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) throw new IaErreur("Identifiant : minuscules, chiffres et tirets.");
  const nom = iaTexte(corps.nom, 60);
  if (!nom) throw new IaErreur("Nom de l'opérateur manquant.");
  if (!IA_TYPES.has(corps.type)) throw new IaErreur("Type d'opérateur inconnu.");
  if (!IA_STATUTS.has(corps.statut_verification)) throw new IaErreur("Statut inconnu.");
  const liste = (v, permis) => [...new Set(Array.isArray(v) ? v : [])].filter((x) => permis.has(x));
  const corridors = liste(corps.corridors, IA_PAR_ID);
  const canaux = liste(corps.canaux, IA_CANAUX);
  if (!corridors.length || !canaux.length) throw new IaErreur("Choisissez au moins un corridor et un canal.");
  const preuve = iaTexte(corps.preuve, 300);
  const lien = iaLien(corps.lien_sortant, "Lien sortant");
  if (corps.statut_verification === "verifie" && (preuve.length < 10 || !lien)) throw new IaErreur("Pour vérifier un opérateur : notez la licence et la destination contrôlées, et son lien officiel.");
  const le = new Date(maintenant).toISOString();
  const fiche = { nom, type: corps.type, pays_emission: iaTexte(corps.pays_emission, 60), canaux, plafond: iaTexte(corps.plafond, 80), lien_sortant: lien, statut_verification: corps.statut_verification, preuve, corridors, modifie_par: qui.nom, modifie_le: le };
  await outils.doJson(env, "/intra/ecrire", { entrees: { [`io|${id}`]: fiche, [`ih|${id}|${le}`]: fiche } });
  return { ok: true, id };
}

async function iaTarifs(outils, env) {
  const { valeur } = await outils.doJson(env, "/intra/lire?cle=it%7Cactuels");
  return Object.fromEntries(IA_TARIFS.map((t) => [t.id, valeur && Object.hasOwn(valeur.prix, t.id) ? valeur.prix[t.id] : t.prix]));
}

async function iaEnregistrerTarifs(outils, env, qui, corps, maintenant) {
  const prix = {};
  for (const t of IA_TARIFS) {
    const v = corps.prix && Object.hasOwn(corps.prix, t.id) ? corps.prix[t.id] : undefined;
    if (v !== null && !(Number.isInteger(v) && v > 0 && v <= 1000000)) throw new IaErreur(`${t.nom} : nombre entier d'euros, ou vide pour « sur devis ».`);
    prix[t.id] = v;
  }
  const le = new Date(maintenant).toISOString();
  const valeur = { prix, modifie_par: qui.nom, modifie_le: le };
  await outils.doJson(env, "/intra/ecrire", { entrees: { "it|actuels": valeur, [`it|${le}`]: valeur } });
  return { ok: true, tarifs: prix };
}

/** Ce que lit la page publique : opérateurs vérifiés et leurs relevés, rien d'autre. */
export function iaPublic({ operateurs, observations }) {
  const visibles = Object.fromEntries(
    Object.entries(operateurs).filter(([, o]) => o.statut_verification === "verifie").map(([id, o]) => [id, { nom: o.nom, statut_verification: "verifie", lien_sortant: o.lien_sortant }])
  );
  return {
    operateurs: visibles,
    observations: observations
      .filter((o) => !o.annulation && Object.hasOwn(visibles, o.operateur))
      .map(({ corridor, operateur, canal, montant_envoye, montant_recu, taux_reference, date_heure, delai, source }) => ({ corridor, operateur, canal, montant_envoye, montant_recu, taux_reference, date_heure, delai, source })),
  };
}

export async function iaRoutes(request, env, url, outils) {
  const repondre = (donnees, status = 200) => outils.jsonResponse(request, env, donnees, status);
  const maintenant = Date.now();
  const route = `${request.method} ${url.pathname}`;
  try {
    if (!env.STORE_AGGREGATES) throw new IaErreur("Missing STORE_AGGREGATES binding", 500);
    if (route === "GET /intra/releves") {
      const reponse = repondre(iaPublic(await iaDonnees(outils, env, maintenant)));
      reponse.headers.set("cache-control", "public, max-age=300");
      return reponse;
    }
    if (route === "GET /intra/tarifs") {
      const reponse = repondre({ tarifs: await iaTarifs(outils, env) });
      reponse.headers.set("cache-control", "public, max-age=300");
      return reponse;
    }
    const qui = iaIdentite(request, env, outils);
    if (!qui) return repondre({ error: "Unauthorized" }, 401);
    if (route === "GET /admin/intra/etat") {
      const etat = { ...qui, corridors: IA_CORRIDORS, ...(await iaDonnees(outils, env, maintenant)) };
      if (qui.role === "admin") {
        const prix = await iaTarifs(outils, env);
        etat.tarifs = IA_TARIFS.map((t) => ({ id: t.id, nom: t.nom, unite: t.unite, prix: prix[t.id] }));
      }
      return repondre(etat);
    }
    if (route === "GET /admin/intra/capture") {
      const cle = url.searchParams.get("cle") || "";
      if (!IA_CLE_RE.test(cle)) throw new IaErreur("Relevé inconnu.");
      const { valeur } = await outils.doJson(env, `/intra/lire?${new URLSearchParams({ cle: `ic|${cle.slice(3)}` })}`);
      if (valeur === null) throw new IaErreur("Capture introuvable.", 404);
      return repondre({ capture: valeur });
    }
    if (route === "POST /admin/intra/releve") return repondre(await iaSaisir(outils, env, qui, await iaCorps(request), maintenant), 201);
    const reserve = { "POST /admin/intra/annuler": iaAnnuler, "POST /admin/intra/operateur": iaEnregistrerOperateur, "POST /admin/intra/tarifs": iaEnregistrerTarifs }[route];
    if (reserve) {
      if (qui.role !== "admin") return repondre({ error: "Réservé à l'administrateur." }, 403);
      return repondre(await reserve(outils, env, qui, await iaCorps(request), maintenant));
    }
    return repondre({ error: "Not found" }, 404);
  } catch (err) {
    if (err instanceof IaErreur) return repondre({ error: err.message, ...err.extra }, err.status);
    console.error(JSON.stringify({ event: "intra_failed", path: url.pathname, message: String(err && err.message) }));
    return repondre({ error: "Storage unavailable" }, 503);
  }
}

/** Partie Durable Object : lecture et écriture des seules clés de ce module. */
export async function iaStockage(objet, request, url) {
  const json = (donnees, status = 200) => new Response(JSON.stringify(donnees), { status, headers: { "content-type": "application/json; charset=utf-8" } });
  if (request.method === "GET" && url.pathname === "/intra/lire") {
    const cle = url.searchParams.get("cle") || "";
    if (!IA_STOCKABLE_RE.test(cle)) return json({ error: "Invalid key" }, 400);
    return json({ valeur: (await objet.storage.get([cle])).get(cle) ?? null });
  }
  if (request.method === "GET" && url.pathname === "/intra/lister") {
    const [prefixe, de, a] = ["prefixe", "de", "a"].map((k) => url.searchParams.get(k) || "");
    if (!["io|", "ir|", "ix|"].includes(prefixe)) return json({ error: "Invalid prefix" }, 400);
    const end = prefixe + (a ? `${a}|}` : "}");
    const lignes = [];
    let options = { start: prefixe + de, end, limit: 1000 };
    for (;;) {
      const page = await objet.storage.list(options);
      lignes.push(...page);
      if (page.size < 1000) return json({ lignes });
      options = { startAfter: lignes[lignes.length - 1][0], end, limit: 1000 };
    }
  }
  if (request.method === "POST" && url.pathname === "/intra/ecrire") {
    const { entrees, unique } = await request.json();
    if (!entrees || !Object.keys(entrees).length || !Object.keys(entrees).every((c) => IA_STOCKABLE_RE.test(c))) return json({ error: "Invalid keys" }, 400);
    const travail = objet.queue.then(async () => {
      if (unique && (await objet.storage.get([unique])).size) return false;
      await objet.storage.put(entrees);
      return true;
    });
    objet.queue = travail.catch(() => {});
    return json({ ecrit: await travail });
  }
  return json({ error: "Not found" }, 404);
}
