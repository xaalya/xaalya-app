// scripts/site/gabarit.js : page complète du site (en-tête, menu, bande des taux, pied de page)
// autour d'un contenu <main>, pour que les pages
// générées aient le même menu que les autres, traduit par le dictionnaire commun.
// Le gabarit lui-même est dans scripts/site/gabarit.html.
"use strict";

const { SITE } = require("./html-i18n");

function esc(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function creer(modele) {
  const shellDebut = modele.slice(modele.indexOf("<body"), modele.indexOf("<main", modele.indexOf("<body")));
  const shellFin = modele.slice(modele.indexOf("</main>") + "</main>".length, modele.indexOf("</body>"));

  function head({ slug, title, desc, jsonld = [], cleTitre, cleDesc, robots = "index, follow", ogType = "article" }) {
    const url = `${SITE}/${slug}`;
    const i18nTitre = cleTitre ? ` data-i18n="${cleTitre}"` : "";
    const i18nDesc = cleDesc ? ` data-i18n="${cleDesc}"` : "";
    const ld = jsonld.map((d) => `  <script type="application/ld+json">${JSON.stringify(d).replace(/</g, "\\u003c")}</script>`).join("\n");
    return `<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title${i18nTitre}>${esc(title)}</title>
  <meta name="description"${i18nDesc} content="${esc(desc)}">
  <meta name="robots" content="${robots}">
  <link rel="canonical" href="${url}">
  <link rel="icon" type="image/png" href="/assets/logo-optimized.png">
  <link rel="apple-touch-icon" href="/assets/logo-optimized.png">
  <meta property="og:site_name" content="Xaalya">
  <meta property="og:type" content="${ogType}">
  <meta property="og:locale" content="fr_FR">
  <meta property="og:url" content="${url}">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(desc)}">
  <meta property="og:image" content="${SITE}/assets/og-image.jpg">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${esc(title)}">
  <meta name="twitter:description" content="${esc(desc)}">
  <meta name="twitter:image" content="${SITE}/assets/og-image.jpg">
  <link rel="stylesheet" href="/dist/output.css">
${ld}
</head>`;
  }

  /** Page complète. Avec i18nPage, i18n.js charge i18n/<slug>/<langue>.json au changement de langue. */
  function page({ slug, title, desc, pageName, jsonld, main, cleTitre, cleDesc, commentaire, i18nPage = true, source = "scripts/site/", generateur = "npm run build:site" }) {
    const shell = shellDebut.replace(/(<span[^>]*data-i18n="pageName"[^>]*>)[^<]*(<\/span>)/, `$1${esc(pageName)}$2`);
    const attrPage = i18nPage ? ` data-i18n-page="${slug}"` : "";
    return `<!DOCTYPE html>
<!-- ${commentaire} Fichier généré par « ${generateur} » : modifier ${source}, pas ce fichier. -->
<html lang="fr" class="dark" id="html-root"${attrPage}>
${head({ slug, title, desc, jsonld, cleTitre, cleDesc })}
${shell}${main}
${shellFin}</body>
</html>
`;
  }

  return { head, page };
}

module.exports = { creer, esc };
