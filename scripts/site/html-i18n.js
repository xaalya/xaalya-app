// scripts/site/html-i18n.js : version statique d'une page dans une langue donnée.
//
// Google n'indexe que le texte présent dans le HTML. Les traductions appliquées par i18n.js
// (ou par le script de l'accueil) au chargement ne sont donc pas vues. Ce module produit, pour
// chaque page et chaque langue disponible, une copie déjà traduite servie sous /<langue>/.
//
// Les règles de traduction sont celles de i18n.js, à l'identique :
// - une valeur sans « < » ni « & » remplace le texte ;
// - sinon seules les balises autorisées sont gardées, sans attribut, et la n-ième balise d'un
//   type reprend les attributs de la n-ième balise de ce type du texte d'origine (un fichier de
//   traduction ne peut ni changer un lien ni injecter de code) ;
// - l'espace qui borde le texte d'origine est repris si la traduction ne l'a pas.
// L'accueil a son propre dictionnaire intégré (TRANSLATIONS) et sa propre règle : innerHTML si
// la valeur contient « < », textContent sinon.
"use strict";

const { parseHTML } = require("linkedom");
const { ecrireNoms } = require("../../pays");

const SITE = "https://xaalya.com";
const LANGS = ["fr", "en", "zu", "ln", "sn", "de", "ar", "pt", "es", "zh", "it", "sw", "am", "yo", "ha", "wo", "bm"];
const OG_LOCALES = {
  fr: "fr_FR", en: "en_US", zu: "zu_ZA", ln: "ln_CD", sn: "sn_ZW", de: "de_DE", ar: "ar_AR", pt: "pt_PT", es: "es_ES",
  zh: "zh_CN", it: "it_IT", sw: "sw_KE", am: "am_ET", yo: "yo_NG", ha: "ha_NG", wo: "wo_SN", bm: "bm_ML",
};
const BALISES_AUTORISEES = ["STRONG", "EM", "CODE", "A", "BR", "SPAN", "MARK", "SMALL", "B", "I"];
const ATTRIBUTS = [
  ["data-i18n-aria", "aria-label"],
  ["data-i18n-ph", "placeholder"],
  ["data-i18n-title", "title"],
];

/** Adresse publique d'une page : "" pour l'accueil, sinon son nom sans .html. */
function pageUrl(slug, lang) {
  const prefix = lang ? `/${lang}` : "";
  return `${SITE}${prefix}/${slug}`;
}

/** Insère valeur dans el selon les règles de i18n.js (voir l'en-tête du fichier). */
function rendreTraduction(document, el, valeur, htmlOriginal) {
  if (!/[<&]/.test(valeur)) {
    el.textContent = valeur;
    return;
  }
  const reference = document.createElement("template");
  reference.innerHTML = htmlOriginal;
  const modele = document.createElement("template");
  modele.innerHTML = valeur;
  const rangs = {};
  for (const noeud of Array.from(modele.content.querySelectorAll("*"))) {
    if (!modele.content.contains(noeud)) continue;
    const balise = noeud.tagName.toUpperCase();
    if (!BALISES_AUTORISEES.includes(balise)) {
      noeud.replaceWith(document.createTextNode(noeud.textContent));
      continue;
    }
    for (const attr of Array.from(noeud.attributes)) noeud.removeAttribute(attr.name);
    const rang = rangs[balise] || 0;
    rangs[balise] = rang + 1;
    const source = reference.content.querySelectorAll(balise.toLowerCase())[rang];
    if (source) for (const attr of Array.from(source.attributes)) noeud.setAttribute(attr.name, attr.value);
  }
  el.innerHTML = "";
  el.appendChild(modele.content);
}

/** Pages en mode « page » : dictionnaire commun + dictionnaire de la page. */
function appliquerDictionnaire(document, dict) {
  for (const el of Array.from(document.querySelectorAll("[data-i18n]"))) {
    const valeur = dict[el.getAttribute("data-i18n")];
    if (typeof valeur !== "string" || !valeur.trim()) continue;
    if (el.tagName === "META") {
      el.setAttribute("content", valeur);
      continue;
    }
    if (el.tagName === "TITLE") {
      el.textContent = valeur;
      continue;
    }
    const original = el.innerHTML;
    const bord = (re) => (re.test(original) && !re.test(valeur) ? " " : "");
    rendreTraduction(document, el, bord(/^\s/) + valeur + bord(/\s$/), original);
  }
  for (const [cle, attribut] of ATTRIBUTS) {
    for (const el of Array.from(document.querySelectorAll(`[${cle}]`))) {
      const valeur = dict[el.getAttribute(cle)];
      if (typeof valeur === "string" && valeur.trim()) el.setAttribute(attribut, valeur);
    }
  }
}

/** Accueil : même règle que setLanguage() dans index.html. */
function appliquerDictionnaireAccueil(document, trad) {
  for (const el of Array.from(document.querySelectorAll("[data-i18n]"))) {
    const valeur = trad[el.getAttribute("data-i18n")];
    if (!valeur) continue;
    if (valeur.includes("<")) el.innerHTML = valeur;
    else el.textContent = valeur;
  }
}

const texte = (el) => (el ? el.textContent.replace(/\s+/g, " ").trim() : "");

/** Résumé d'au plus max caractères, coupé à un mot. */
function resume(t, max = 158) {
  if (t.length <= max) return t;
  const coupe = t.slice(0, max - 1);
  return coupe.slice(0, coupe.lastIndexOf(" ")).replace(/[\s,;:.]+$/, "") + "…";
}

/** Questions et réponses marquées data-faq-q / data-faq-a, dans l'ordre de la page. */
function lireFaq(document) {
  const items = [];
  for (const q of Array.from(document.querySelectorAll("[data-faq-q]"))) {
    const reponses = [];
    let n = q.nextElementSibling;
    while (n && !n.hasAttribute("data-faq-q")) {
      if (n.hasAttribute("data-faq-a")) reponses.push(texte(n));
      n = n.nextElementSibling;
    }
    if (reponses.length) items.push({ question: texte(q), reponse: reponses.join(" ") });
  }
  return items;
}

function faqJsonLd(items) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((it) => ({ "@type": "Question", name: it.question, acceptedAnswer: { "@type": "Answer", text: it.reponse } })),
  };
}

function ecrireJsonLd(script, data) {
  script.textContent = JSON.stringify(data).replace(/</g, "\\u003c");
}

/**
 * Met à jour les données structurées d'une copie traduite : la FAQ est relue dans la page
 * traduite (elle doit correspondre au texte visible), la langue et l'adresse suivent la copie.
 */
function majJsonLd(document, { lang, url, title, description }) {
  const faq = lireFaq(document);
  for (const script of Array.from(document.querySelectorAll('script[type="application/ld+json"]'))) {
    let data;
    try {
      data = JSON.parse(script.textContent);
    } catch {
      continue;
    }
    const noeuds = Array.isArray(data["@graph"]) ? data["@graph"] : [data];
    for (const n of noeuds) {
      if (n["@type"] === "FAQPage" && faq.length) n.mainEntity = faqJsonLd(faq).mainEntity;
      if (n["@type"] === "WebSite") n.inLanguage = lang;
      if (n["@type"] === "WebPage" || n["@type"] === "Article") {
        n.inLanguage = lang;
        n.url = url;
        if (n["@id"]) n["@id"] = `${url}#page`;
        if (title) n.name = n["@type"] === "Article" ? n.name : title;
        if (n["@type"] === "Article" && title) n.headline = title;
        if (description) n.description = description;
      }
      if (n["@type"] === "BreadcrumbList" && Array.isArray(n.itemListElement)) {
        const fil = Array.from(document.querySelectorAll("[data-breadcrumb]"));
        n.itemListElement.forEach((item, i) => {
          if (fil[i]) item.name = texte(fil[i]);
          if (typeof item.item === "string") item.item = item.item.replace(SITE + "/", `${SITE}/${lang}/`).replace(`${SITE}/${lang}/${lang}/`, `${SITE}/${lang}/`);
        });
      }
    }
    ecrireJsonLd(script, data);
  }
}

/** Liens alternatifs hreflang : chaque langue disponible + x-default (la page d'origine). */
function blocHreflang(slug, langues) {
  return [
    ...langues.map((l) => `<link rel="alternate" hreflang="${l}" href="${pageUrl(slug, l)}">`),
    `<link rel="alternate" hreflang="x-default" href="${pageUrl(slug, "")}">`,
  ];
}

function remplacerHreflang(document, slug, langues) {
  const head = document.head;
  for (const l of Array.from(head.querySelectorAll('link[rel="alternate"][hreflang]'))) l.remove();
  const ancre = head.querySelector('link[rel="canonical"]') || head.querySelector("title");
  const frag = document.createElement("template");
  frag.innerHTML = blocHreflang(slug, langues).join("");
  const liens = Array.from(frag.content.childNodes);
  let apres = ancre;
  for (const lien of liens) {
    apres.after(lien);
    apres = lien;
  }
}

function setMeta(document, selecteur, valeur) {
  const el = document.head.querySelector(selecteur);
  if (el && valeur) el.setAttribute("content", valeur);
}

/**
 * Réécrit les liens et ressources de la copie traduite :
 * - les chemins relatifs deviennent absolus (la copie vit un dossier plus bas) ;
 * - un lien vers une page qui existe dans cette langue pointe vers sa copie.
 */
function reecrireLiens(document, lang, pagesDansLangue) {
  const relatif = (v) => v && !/^(?:[a-z][a-z0-9+.-]*:|\/|#|\?)/i.test(v);
  for (const [sel, attr] of [["[src]", "src"], ["link[href]", "href"], ["source[srcset]", "srcset"]]) {
    for (const el of Array.from(document.querySelectorAll(sel))) {
      const v = el.getAttribute(attr);
      if (relatif(v)) el.setAttribute(attr, "/" + v.replace(/^\.\//, ""));
    }
  }
  for (const a of Array.from(document.querySelectorAll("a[href]"))) {
    let href = a.getAttribute("href");
    if (relatif(href)) href = "/" + href.replace(/^\.\//, "");
    const m = href.match(/^\/([^?#]*)([?#].*)?$/);
    if (!m) {
      a.setAttribute("href", href);
      continue;
    }
    const chemin = m[1];
    const suite = m[2] || "";
    const slug = chemin.replace(/\.html$/, "").replace(/^index$/, "");
    if (pagesDansLangue.has(slug)) a.setAttribute("href", `/${lang}/${chemin === "index.html" ? "" : chemin}${suite}`);
    else a.setAttribute("href", href);
  }
}

/**
 * Produit la copie statique d'une page dans une langue.
 * @param {object} o
 * @param {string} o.html            HTML source de la page
 * @param {string} o.slug            "" pour l'accueil, sinon nom sans .html
 * @param {string} o.lang            langue de la copie
 * @param {string} o.sourceLang      langue du HTML source
 * @param {string[]} o.langues       langues dans lesquelles la page existe
 * @param {object|null} o.dict       dictionnaire (commun + page) pour les pages en mode « page »
 * @param {object|null} o.accueil    { trad, heroTitle, nomsPays } pour l'accueil
 * @param {Set<string>} o.pagesDansLangue  slugs des pages qui existent dans cette langue
 */
function traduirePage({ html, slug, lang, sourceLang, langues, dict, accueil, pagesDansLangue }) {
  const { document } = parseHTML(html);
  const racine = document.documentElement;
  const traduit = lang !== sourceLang;

  if (accueil) {
    appliquerDictionnaireAccueil(document, accueil.trad);
    const hero = document.getElementById("dynamic-hero-title");
    if (hero && accueil.heroTitle) hero.textContent = accueil.heroTitle;
    if (accueil.nomsPays) ecrireNoms(document, accueil.nomsPays);
  } else if (traduit && dict) {
    appliquerDictionnaire(document, dict);
  }

  // Blocs commerciaux écrits en français seulement : absents des copies traduites.
  if (lang !== "fr") document.querySelectorAll("[data-fr-seul]").forEach((n) => n.remove());

  const avis = document.getElementById("translation-notice");
  if (avis) {
    if (traduit) avis.removeAttribute("hidden");
    else avis.setAttribute("hidden", "");
  }
  racine.setAttribute("lang", lang);
  racine.setAttribute("data-lang-fixed", lang);
  racine.setAttribute("data-lang-source", sourceLang);
  if (document.body) document.body.setAttribute("dir", lang === "ar" ? "rtl" : "ltr");
  const select = document.getElementById("language-select");
  if (select) {
    for (const o of Array.from(select.querySelectorAll("option"))) {
      if (o.getAttribute("value") === lang) o.setAttribute("selected", "");
      else o.removeAttribute("selected");
    }
  }

  reecrireLiens(document, lang, pagesDansLangue);

  // Titre et description : ceux de la page traduite. Sans description traduite, on reprend le
  // début du premier paragraphe traduit qui suit le titre principal.
  let title = texte(document.querySelector("title"));
  const metaDesc = document.head.querySelector('meta[name="description"]');
  let description = metaDesc ? metaDesc.getAttribute("content") : "";
  const titre = document.querySelector("title");
  if (!accueil && traduit && titre && !titre.hasAttribute("data-i18n")) {
    // Page sans titre traduit : le titre principal traduit, suivi du nom du site.
    const h1 = texte(document.querySelector("h1"));
    if (h1) {
      title = /xaalya/i.test(h1) ? h1 : `${h1} | Xaalya`;
      titre.textContent = title;
    }
  }
  if (accueil) {
    title = accueil.title || title;
    description = accueil.description || description;
    document.querySelector("title").textContent = title;
  } else if (traduit && metaDesc && !metaDesc.hasAttribute("data-i18n")) {
    const h1 = document.querySelector("h1");
    let p = null;
    if (h1) {
      const suivants = Array.from(document.querySelectorAll("main p[data-i18n], p[data-i18n]"));
      p = suivants.find((x) => h1.compareDocumentPosition(x) & 4 && texte(x).length > 40) || null;
    }
    if (p) description = resume(texte(p));
  }
  if (metaDesc && description) metaDesc.setAttribute("content", description);

  const url = pageUrl(slug, lang);
  const canonical = document.head.querySelector('link[rel="canonical"]');
  if (canonical) canonical.setAttribute("href", url);
  setMeta(document, 'meta[property="og:url"]', url);
  setMeta(document, 'meta[property="og:locale"]', OG_LOCALES[lang]);
  setMeta(document, 'meta[property="og:title"]', title);
  setMeta(document, 'meta[property="og:description"]', description);
  setMeta(document, 'meta[name="twitter:title"]', title);
  setMeta(document, 'meta[name="twitter:description"]', description);
  remplacerHreflang(document, slug, langues);
  majJsonLd(document, { lang, url, title, description });

  return "<!DOCTYPE html>\n" + racine.outerHTML + "\n";
}

/** Ajoute (ou remplace) le bloc hreflang dans une page d'origine, sans toucher au reste. */
function poserHreflangSource(html, slug, langues) {
  const debut = "<!-- hreflang:debut (généré par npm run build:site) -->";
  const fin = "<!-- hreflang:fin -->";
  const bloc = [debut, ...blocHreflang(slug, langues), fin];
  const re = /[ \t]*<!-- hreflang:debut[^>]*-->[\s\S]*?<!-- hreflang:fin -->\n?/;
  const sansBloc = html.replace(re, "");
  const m = sansBloc.match(/\n([ \t]*)<link rel="canonical"[^>]*>\n/);
  if (!m) throw new Error(`Pas de <link rel="canonical"> dans la page « ${slug || "index"} »`);
  const indent = m[1];
  const insertion = bloc.map((l) => indent + l).join("\n") + "\n";
  const pos = sansBloc.indexOf(m[0]) + m[0].length;
  return sansBloc.slice(0, pos) + insertion + sansBloc.slice(pos);
}

module.exports = {
  SITE,
  LANGS,
  OG_LOCALES,
  pageUrl,
  traduirePage,
  poserHreflangSource,
  lireFaq,
  faqJsonLd,
  resume,
};
