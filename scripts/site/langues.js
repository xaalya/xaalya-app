// scripts/site/langues.js : textes des pages générées dans les langues autres que le français et
// l'anglais (scripts/site/textes/<langue>.json).
//
// Le français et l'anglais sont écrits dans corridors.js et guides.js, avec leurs tournures propres
// (« de France vers la Côte d'Ivoire »). Les autres langues utilisent des modèles avec des variables
// ({libelle}, {rate}, {date}...) remplies par le générateur : les chiffres restent calculés, jamais
// recopiés dans les traductions. Les phrases évitent l'accord des noms de pays (article, cas) en
// nommant le corridor « France → Mali » ou la monnaie.
"use strict";

const fs = require("fs");
const path = require("path");

const DOSSIER = path.join(__dirname, "textes");
const LOCALES_DE_BASE = { fr: "fr-FR", en: "en-US" };

const cache = new Map();

/** Textes d'une langue (null pour fr et en, écrits dans le code). */
function textes(lang) {
  if (lang === "fr" || lang === "en") return null;
  if (!cache.has(lang)) {
    const f = path.join(DOSSIER, `${lang}.json`);
    cache.set(lang, fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null);
  }
  return cache.get(lang);
}

/** Langues disposant de textes pour les pages générées (fr et en compris). */
function languesDisponibles(toutes) {
  return toutes.filter((l) => l === "fr" || l === "en" || textes(l));
}

function locale(lang) {
  return LOCALES_DE_BASE[lang] || (textes(lang) && textes(lang).locale) || "en-US";
}

/** Remplit un modèle ; une variable inconnue est une erreur (faute de frappe dans une traduction). */
function remplir(modele, vars, ou = "") {
  if (typeof modele !== "string") throw new Error(`Texte manquant ${ou}`);
  return modele.replace(/\{(\w+)\}/g, (_, k) => {
    if (!(k in vars)) throw new Error(`Variable {${k}} inconnue ${ou}`);
    return vars[k];
  });
}

/**
 * Langue dont les textes attendent la relecture d'un locuteur natif ("relu": false dans son
 * fichier) : ses pages générées existent, mais restent hors de l'index des moteurs (noindex, ni
 * hreflang ni sitemap) jusqu'à la relecture. Passer "relu" à true, puis npm run build:site.
 */
function aRelire(lang) {
  const P = textes(lang);
  return Boolean(P && P.relu === false);
}

function pct(lang, n) {
  if (lang === "fr") return `${n} %`;
  if (lang === "en") return `${n}%`;
  return remplir(textes(lang).pct, { n }, `(${lang}, pct)`);
}

module.exports = { textes, languesDisponibles, locale, remplir, pct, aRelire };
