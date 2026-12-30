#!/usr/bin/env node
// scripts/build-site.js : construit les pages générées du site (npm run build:site).
//
// 1. Pages corridor, guides et page « Corridors » : HTML source en français à la racine, autres
//    langues dans i18n/<page>/<langue>.json (textes : scripts/site/corridors.js, guides.js et
//    textes/<langue>.json). Les chiffres viennent de rates.json.
// 2. Copies statiques traduites de chaque page sous /<langue>/ (fr/, en/, de/...), pour que Google
//    indexe chaque langue : texte déjà traduit, canonical propre, liens hreflang réciproques.
//    Une page n'existe dans une langue que si sa traduction existe (i18n/<page>/<langue>.json).
// 3. Bloc hreflang dans chaque page d'origine (x-default) et sitemap.xml complet.
//
// node scripts/build-site.js           écrit les fichiers
// node scripts/build-site.js --check   vérifie seulement qu'ils sont à jour (intégration continue)
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { LANGS, SITE, pageUrl, traduirePage, poserHreflangSource } = require("./site/html-i18n");
const corridors = require("./site/corridors");
const guides = require("./site/guides");
const intra = require("./site/intra");
const donneesIntra = require("./site/donnees-intra");
const langues = require("./site/langues");

const ROOT = path.resolve(__dirname, "..");
const CHECK = process.argv.includes("--check");
const ecarts = [];

// Pages produites pendant ce passage : lues en mémoire avant le disque, pour que --check ne
// dépende pas de fichiers pas encore écrits.
const memoire = new Map();

function lire(rel) {
  return memoire.has(rel) ? memoire.get(rel) : fs.readFileSync(path.join(ROOT, rel), "utf8");
}

/** Écrit un fichier (ou, en mode --check, note seulement s'il diffère). */
function ecrire(rel, contenu) {
  const abs = path.join(ROOT, rel);
  const actuel = fs.existsSync(abs) ? fs.readFileSync(abs, "utf8") : null;
  if (actuel === contenu) return;
  if (CHECK) {
    ecarts.push(rel);
    return;
  }
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, contenu);
}

const ratesJson = JSON.parse(lire("rates.json"));
const rates = ratesJson.rates;
const updatedAt = ratesJson.updatedAt;
const jour = updatedAt.slice(0, 10);

// ---------- Gabarit commun (scripts/site/gabarit.js) ----------

const gabarit = require("./site/gabarit").creer(lire("scripts/site/gabarit.html"));

// Langues des pages générées : français (source), anglais, et celles qui ont leurs textes.
const LANGUES_GENEREES = langues.languesDisponibles(LANGS);

/** textesDe(lang) donne les textes d'une langue ; le français fait la page source. */
function pageGeneree({ slug, textesDe, main, jsonld, cleTitre, cleDesc, commentaire, languesPage = LANGUES_GENEREES }) {
  const T = textesDe("fr");
  const html = gabarit.page({ slug, title: T[cleTitre], desc: T[cleDesc], pageName: T.pageName, jsonld: jsonld(T), main: main(T), cleTitre, cleDesc, commentaire });
  memoire.set(`${slug}.html`, html); // écrit avec son bloc hreflang à l'étape 2
  const cles = Object.keys(T).sort().join(",");
  for (const lang of LANGS.filter((l) => l !== "fr")) {
    const rel = `i18n/${slug}/${lang}.json`;
    if (!languesPage.includes(lang)) {
      // Traduction retirée : l'ancien dictionnaire ne doit pas créer une copie dans cette langue.
      if (fs.existsSync(path.join(ROOT, rel))) {
        if (CHECK) ecarts.push(`${rel} (à supprimer)`);
        else fs.unlinkSync(path.join(ROOT, rel));
      }
      continue;
    }
    const Tl = textesDe(lang);
    if (Object.keys(Tl).sort().join(",") !== cles) throw new Error(`${slug} (${lang}) : clés différentes du français`);
    const json = JSON.stringify(Tl, null, 1) + "\n";
    memoire.set(rel, json);
    ecrire(rel, json);
  }
  return html;
}

// ---------- 1. Pages générées ----------

const generees = [];
for (const c of corridors.CORRIDORS) {
  const fr = corridors.textesCorridor(c, "fr", rates, updatedAt);
  pageGeneree({
    slug: c.slug,
    textesDe: (lang) => corridors.textesCorridor(c, lang, rates, updatedAt).textes,
    main: (T) => corridors.mainCorridor(c, T, fr),
    jsonld: (T) => corridors.jsonLdCorridor(c, T),
    cleTitre: "cp_title",
    cleDesc: "cp_desc",
    commentaire: `Page corridor ${corridors.libelleCorridor(c, "fr")}.`,
  });
  generees.push(c.slug);
}
for (const g of guides.GUIDES) {
  pageGeneree({ slug: g.slug, textesDe: (lang) => guides.textesGuide(g, lang), main: (T) => guides.mainGuide(g, T), jsonld: (T) => guides.jsonLdGuide(g, T, "2026-12-20"), cleTitre: "g_title", cleDesc: "g_desc", commentaire: `Guide « ${g.fr.title} ».` });
  generees.push(g.slug);
}
{
  pageGeneree({ slug: "corridors", textesDe: (lang) => guides.textesHub(lang, rates, updatedAt), main: (T) => guides.mainHub(T), jsonld: () => [], cleTitre: "h_title", cleDesc: "h_desc", commentaire: "Page Corridors." });
  generees.push("corridors");
}

// Corridors intra-africains : toutes les langues ; la page de données (professionnels), en français et en anglais.
{
  const commun = { cleTitre: "ia_title", cleDesc: "ia_desc" };
  pageGeneree({ ...commun, slug: intra.SLUG, textesDe: (lang) => intra.textesHub(lang, rates, updatedAt), main: (T) => intra.mainHub(T), jsonld: (T) => intra.jsonLdHub(T), commentaire: "Top corridors intra-africains." });
  generees.push(intra.SLUG);
  for (const c of intra.CORRIDORS) {
    pageGeneree({ ...commun, slug: intra.slugCorridor(c), textesDe: (lang) => intra.textesCorridor(c, lang, rates, updatedAt), main: (T) => intra.mainCorridor(c, T, rates), jsonld: (T) => intra.jsonLdCorridor(c, T), commentaire: `Corridor intra-africain ${c.fr}.` });
    generees.push(intra.slugCorridor(c));
  }
  const d = donneesIntra;
  pageGeneree({ slug: d.SLUG, languesPage: d.LANGUES, cleTitre: "di_title", cleDesc: "di_desc", textesDe: d.textes, main: d.main, jsonld: d.jsonLd, commentaire: "Données intra-africaines : fiches produits, tarifs, demande." });
  generees.push(d.SLUG);
}

// ---------- 2. Copies traduites ----------

// Pages concernées : toutes les pages publiques traduisibles. data-pro (pas de dictionnaire),
// corridor.html (modèle hors index) et le dashboard n'ont pas de copies.
const PAGES = [
  { slug: "", fichier: "index.html", accueil: true },
  ...["confidentialite", "contact", "notre-modele", "partenaires", "store", "transparence", "XaalyaData", ...generees].map((slug) => ({ slug, fichier: `${slug}.html` })),
];

// Dictionnaire intégré de l'accueil (const TRANSLATIONS = {...};)
const accueilHtml = lire("index.html");
const debutTrad = accueilHtml.indexOf("const TRANSLATIONS = {");
const finTrad = accueilHtml.indexOf("\n};", debutTrad);
const TRANSLATIONS = vm.runInNewContext("(" + accueilHtml.slice(debutTrad + "const TRANSLATIONS = ".length, finTrad + 2) + ")");

const commun = {};
for (const l of LANGS) {
  const f = path.join(ROOT, "i18n", "commun", `${l}.json`);
  commun[l] = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : {};
}

function languesDe(page, html) {
  if (page.accueil) return LANGS.filter((l) => TRANSLATIONS[l]);
  const source = (html.match(/<html[^>]*\blang="([a-z]{2})/) || [])[1] || "fr";
  return LANGS.filter((l) => l === source || memoire.has(`i18n/${page.slug}/${l}.json`) || fs.existsSync(path.join(ROOT, "i18n", page.slug, `${l}.json`)));
}

const infos = PAGES.map((page) => {
  const html = lire(page.fichier);
  const source = page.accueil ? "en" : (html.match(/<html[^>]*\blang="([a-z]{2})/) || [])[1] || "fr";
  const langs = languesDe(page, html);
  // Langues proposées aux moteurs : pour les pages générées, pas celles en attente de relecture.
  const indexees = generees.includes(page.slug) ? langs.filter((l) => !langues.aRelire(l)) : langs;
  return { ...page, html, source, langues: langs, indexees };
});
const pagesParLangue = Object.fromEntries(LANGS.map((l) => [l, new Set(infos.filter((p) => p.langues.includes(l)).map((p) => p.slug))]));

const attendus = new Set();
for (const p of infos) {
  // Page d'origine : bloc hreflang (la page d'origine est la version x-default).
  const avecHreflang = poserHreflangSource(p.html, p.slug, p.indexees);
  ecrire(p.fichier, avecHreflang);
  for (const lang of p.langues) {
    let dict = null;
    let accueil = null;
    if (p.accueil) {
      const trad = Object.assign({}, TRANSLATIONS.en, TRANSLATIONS[lang]);
      const heroTitle = trad.heroTitleTpl.replace("{amount}", "300").replace("{symbol}", "€");
      const nomsPays = JSON.parse(lire(`i18n/pays/${lang}.json`));
      accueil = lang === p.source ? { trad, heroTitle, nomsPays } : { trad, heroTitle, nomsPays, title: `Xaalya | ${heroTitle}`, description: trad.heroSub };
    } else if (lang !== p.source) {
      const page = JSON.parse(lire(`i18n/${p.slug}/${lang}.json`));
      dict = Object.assign({}, commun[lang], page);
    }
    let sortie = traduirePage({ html: avecHreflang, slug: p.slug, lang, sourceLang: p.source, langues: p.indexees, dict, accueil, pagesDansLangue: pagesParLangue[lang] });
    if (!p.indexees.includes(lang)) {
      const avant = sortie;
      sortie = sortie.replace('<meta name="robots" content="index, follow">', '<meta name="robots" content="noindex, follow">');
      if (sortie === avant) throw new Error(`${lang}/${p.fichier} : balise robots introuvable pour le noindex`);
    }
    const rel = `${lang}/${p.fichier}`;
    attendus.add(rel);
    ecrire(rel, sortie);
  }
}

// Fichiers devenus inutiles dans les dossiers de langue (page supprimée, traduction retirée).
for (const l of LANGS) {
  const dossier = path.join(ROOT, l);
  if (!fs.existsSync(dossier)) continue;
  for (const f of fs.readdirSync(dossier)) {
    const rel = `${l}/${f}`;
    if (f.endsWith(".html") && !attendus.has(rel)) {
      if (CHECK) ecarts.push(`${rel} (à supprimer)`);
      else fs.unlinkSync(path.join(dossier, f));
    }
  }
}

// ---------- 3. Sitemap ----------

const PRIORITES = { "": "1.0", "data-pro": "0.9", corridors: "0.8", XaalyaData: "0.8", store: "0.7", contact: "0.4", confidentialite: "0.3", transparence: "0.4", "notre-modele": "0.5", partenaires: "0.5" };
const priorite = (slug) => PRIORITES[slug] || (slug.startsWith("corridor-") ? "0.8" : slug.startsWith("guide-") ? "0.7" : "0.5");
const urls = [];
const alternatives = (p) => [...p.indexees.map((l) => `    <xhtml:link rel="alternate" hreflang="${l}" href="${pageUrl(p.slug, l)}"/>`), `    <xhtml:link rel="alternate" hreflang="x-default" href="${pageUrl(p.slug, "")}"/>`].join("\n");
for (const p of infos) {
  for (const loc of [pageUrl(p.slug, ""), ...p.indexees.map((l) => pageUrl(p.slug, l))]) {
    urls.push(`  <url>\n    <loc>${loc}</loc>\n    <lastmod>${jour}</lastmod>\n    <priority>${loc === pageUrl(p.slug, "") ? priorite(p.slug) : (Number(priorite(p.slug)) - 0.1).toFixed(1)}</priority>\n${alternatives(p)}\n  </url>`);
  }
}
// Rapports trimestriels publiés (npm run rapport) : une seule langue.
const dossierRapports = path.join(ROOT, "rapports");
if (fs.existsSync(dossierRapports)) {
  for (const f of fs.readdirSync(dossierRapports).filter((x) => x.endsWith(".html")).sort()) {
    urls.push(`  <url>\n    <loc>${SITE}/rapports/${f.replace(/\.html$/, "")}</loc>\n    <lastmod>${jour}</lastmod>\n    <priority>0.7</priority>\n  </url>`);
  }
}
urls.push(`  <url>\n    <loc>${SITE}/data-pro</loc>\n    <lastmod>${jour}</lastmod>\n    <priority>0.9</priority>\n  </url>`);
urls.push(`  <url>\n    <loc>${SITE}/XaalyaDataPro/MarketPulse</loc>\n    <lastmod>${jour}</lastmod>\n    <priority>0.8</priority>\n  </url>`);
ecrire("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<!-- Généré par « npm run build:site ». -->\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join("\n")}\n</urlset>\n`);

if (CHECK) {
  if (ecarts.length) {
    console.error(`Pages générées pas à jour (${ecarts.length}) : lancez « npm run build:site » et commitez le résultat.`);
    for (const e of ecarts.slice(0, 30)) console.error("  " + e);
    process.exit(1);
  }
  console.log(`Pages générées à jour (${infos.length} pages, ${attendus.size} copies traduites).`);
} else {
  console.log(`Site construit : ${generees.length} pages générées, ${attendus.size} copies traduites, ${urls.length} adresses dans le sitemap.`);
}
