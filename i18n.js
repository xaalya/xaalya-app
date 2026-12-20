// i18n.js : langue des pages secondaires.
//
// Deux modes :
//
// 1. Mode « modèle » (notre-modele, partenaires, corridor, corridor-france-senegal). Ces pages
//    appellent detecterLangueParDefaut() au chargement et setLanguage() depuis le sélecteur.
//    Les dictionnaires ont été retirés du dépôt public le 01/11/2026 : s'ils sont de nouveau
//    fournis (constante globale TRANSLATIONS_MODEL, chargée avant ce fichier), ils sont
//    appliqués ; sinon la page garde son texte et sa langue d'origine.
//
// 2. Mode « page » : <html lang="fr" data-i18n-page="transparence">. Le texte d'origine de la
//    page sert de version de référence. Chaque langue est un fichier /i18n/<page>/<langue>.json
//    chargé seulement quand on la choisit. Une clé absente laisse le texte d'origine.
//    Les traductions ne peuvent contenir que <strong>, <em>, <code>, <a>, <br>, <span>, <mark>,
//    <small>, <b> et <i>, sans attribut :
//    la n-ième balise d'un type donné reprend les attributs de la n-ième balise de ce type
//    du texte d'origine. Un fichier de traduction ne peut donc ni changer un lien ni injecter
//    de code. Le bloc #translation-notice s'affiche dès que la page n'est plus en langue d'origine.
//    Un dictionnaire commun (/i18n/commun/<langue>.json : menu, pied de page, formulaire de
//    contact) est chargé avec celui de la page ; une clé de la page l'emporte sur la clé commune.
//    Attributs traduits : data-i18n-aria (aria-label), data-i18n-ph (placeholder), data-i18n-title (title).
//
// Copies traduites (/fr/, /en/, /de/... produites par npm run build:site) : <html data-lang-fixed>.
// Le texte est déjà dans la langue de l'adresse : rien n'est réappliqué au chargement, seul le
// dictionnaire est chargé pour les messages des scripts (XaalyaI18n.texte). Choisir une autre
// langue mène à la copie de cette langue (lien hreflang de la page), ou à la page d'origine.
(function () {
  const SUPPORTED_LANGS = ["fr", "en", "zu", "ln", "sn", "de", "ar", "pt", "es", "zh", "it", "sw", "am", "yo", "ha", "wo", "bm"];
  const STORAGE_KEY = "xaalya-lang";
  const BALISES_AUTORISEES = ["STRONG", "EM", "CODE", "A", "BR", "SPAN", "MARK", "SMALL", "B", "I"];

  const racine = document.documentElement;
  const PAGE = racine.getAttribute("data-i18n-page");
  const LANGUE_FIXE = racine.getAttribute("data-lang-fixed");
  const LANGUE_SOURCE = (racine.getAttribute(LANGUE_FIXE ? "data-lang-source" : "lang") || "fr").slice(0, 2);

  function getDictionary(lang) {
    // eslint-disable-next-line no-undef
    const model = typeof TRANSLATIONS_MODEL !== "undefined" ? TRANSLATIONS_MODEL : null;
    return model && model[lang] ? model[lang] : null;
  }

  function readSavedLang() {
    try {
      return localStorage.getItem(STORAGE_KEY);
    } catch (_) {
      return null;
    }
  }

  function synchroniserSelecteur(lang, save) {
    const select = document.getElementById("language-select");
    if (select && select.value !== lang) select.value = lang;
    if (save) {
      try {
        localStorage.setItem(STORAGE_KEY, lang);
      } catch (_) {}
    }
  }

  // ---------- Mode « page » ----------

  let originaux = null;
  const dictionnairesPage = {};
  let derniereDemande = 0;

  const ATTRIBUTS = [
    ["data-i18n-aria", "aria-label"],
    ["data-i18n-ph", "placeholder"],
    ["data-i18n-title", "title"]
  ];
  let dictionnaireActif = null;

  function capturerOriginaux() {
    if (originaux) return;
    originaux = { html: new Map(), attributs: [] };
    document.querySelectorAll("[data-i18n]").forEach((el) => originaux.html.set(el, el.innerHTML));
    ATTRIBUTS.forEach(([cle, attribut]) => {
      document.querySelectorAll(`[${cle}]`).forEach((el) => originaux.attributs.push([el, cle, attribut, el.getAttribute(attribut)]));
    });
  }

  /** Insère une traduction dans el, en ne gardant que les balises autorisées et les attributs d'origine. */
  function rendreTraduction(el, valeur, htmlOriginal) {
    if (!/[<&]/.test(valeur)) {
      el.textContent = valeur;
      return;
    }
    const reference = document.createElement("template");
    reference.innerHTML = htmlOriginal;
    const modele = document.createElement("template");
    modele.innerHTML = valeur; // contenu inerte : rien ne s'exécute avant le nettoyage
    const rangs = {};
    Array.from(modele.content.querySelectorAll("*")).forEach((noeud) => {
      if (!modele.content.contains(noeud)) return; // déjà retiré avec un parent interdit
      const balise = noeud.tagName;
      if (!BALISES_AUTORISEES.includes(balise)) {
        noeud.replaceWith(document.createTextNode(noeud.textContent));
        return;
      }
      Array.from(noeud.attributes).forEach((attr) => noeud.removeAttribute(attr.name));
      const rang = rangs[balise] || 0;
      rangs[balise] = rang + 1;
      const source = reference.content.querySelectorAll(balise.toLowerCase())[rang];
      if (source) Array.from(source.attributes).forEach((attr) => noeud.setAttribute(attr.name, attr.value));
    });
    el.replaceChildren(modele.content);
  }

  function appliquerPage(lang, dict) {
    capturerOriginaux();
    const traduit = Boolean(dict) && lang !== LANGUE_SOURCE;
    originaux.html.forEach((original, el) => {
      const valeur = traduit ? dict[el.getAttribute("data-i18n")] : null;
      // L'espace qui borde le texte d'origine (ex. « <strong> le montant net</strong> ») sépare
      // l'élément de son voisin : la traduction le reprend si elle ne l'a pas, sinon les mots se
      // collent. Ses propres espaces de bord (ex. « Aucun outil : » en français) sont gardés.
      const bord = (re) => (re.test(original) && typeof valeur === "string" && !re.test(valeur) ? " " : "");
      if (typeof valeur === "string" && valeur.trim()) rendreTraduction(el, bord(/^\s/) + valeur + bord(/\s$/), original);
      else el.innerHTML = original; // texte d'origine de la page elle-même
    });
    originaux.attributs.forEach(([el, cle, attribut, original]) => {
      const valeur = traduit ? dict[el.getAttribute(cle)] : null;
      el.setAttribute(attribut, typeof valeur === "string" && valeur.trim() ? valeur : original);
    });
    dictionnaireActif = traduit ? dict : null;
    const avis = document.getElementById("translation-notice");
    if (avis) avis.hidden = !traduit;
    racine.setAttribute("lang", traduit ? lang : LANGUE_SOURCE);
    document.body.setAttribute("dir", traduit && lang === "ar" ? "rtl" : "ltr");
    document.dispatchEvent(new CustomEvent("xaalya:langue", { detail: { lang: traduit ? lang : LANGUE_SOURCE } }));
  }

  function lireJson(url) {
    return window
      .fetch(url, { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => (d && typeof d === "object" && !Array.isArray(d) ? d : null))
      .catch(() => null);
  }

  function chargerDictionnairePage(lang) {
    if (!dictionnairesPage[lang]) {
      dictionnairesPage[lang] = Promise.all([lireJson(`/i18n/commun/${lang}.json`), lireJson(`/i18n/${PAGE}/${lang}.json`)])
        .then(([commun, page]) => (commun || page ? Object.assign({}, commun, page) : null));
    }
    return dictionnairesPage[lang];
  }

  function setLanguagePage(lang) {
    const demande = ++derniereDemande;
    if (lang === LANGUE_SOURCE) {
      appliquerPage(lang, null);
      return Promise.resolve();
    }
    return chargerDictionnairePage(lang).then((dict) => {
      // Si le visiteur a changé de langue pendant le chargement, seule la dernière demande compte.
      if (demande === derniereDemande) appliquerPage(lang, dict);
    });
  }

  // ---------- Commun ----------

  function setLanguage(lang, save) {
    if (!SUPPORTED_LANGS.includes(lang)) return Promise.resolve();
    synchroniserSelecteur(lang, save);
    if (PAGE) return setLanguagePage(lang);

    const trad = getDictionary(lang);
    // Sans dictionnaire, on ne change pas lang/dir : le texte affiché n'a pas changé de langue.
    if (!trad) return Promise.resolve();

    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const value = trad[el.getAttribute("data-i18n")];
      if (!value) return;
      if (value.includes("<")) {
        el.innerHTML = value; // dictionnaire interne, jamais une saisie utilisateur
      } else {
        el.textContent = value;
      }
    });
    document.documentElement.setAttribute("lang", lang);
    document.body.setAttribute("dir", lang === "ar" ? "rtl" : "ltr");
    return Promise.resolve();
  }

  function detecterLangueParDefaut() {
    if (window.XaalyaLang) {
      window.XaalyaLang.detecter((lang) => setLanguage(lang, false));
      return;
    }
    // Repli si lang-detect.js n'est pas chargé : français si le navigateur le demande, sinon anglais.
    const navLangs = navigator.languages || [navigator.language || "en"];
    const browserLang = navLangs.some((l) => String(l || "").toLowerCase().startsWith("fr")) ? "fr" : "en";
    const saved = readSavedLang();
    setLanguage(SUPPORTED_LANGS.includes(saved) ? saved : browserLang, false);
  }

  window.setLanguage = setLanguage;
  window.detecterLangueParDefaut = detecterLangueParDefaut;
  // Texte traduit pour les scripts (contact.js...) : la valeur de la langue affichée, sinon le défaut.
  function texte(cle, defaut) {
    const valeur = dictionnaireActif && dictionnaireActif[cle];
    return typeof valeur === "string" && valeur.trim() ? valeur : defaut;
  }

  window.XaalyaI18n = { rendreTraduction, texte };

  /** Adresse de la copie dans une langue (lien hreflang de la page), sinon de la page d'origine. */
  function adressePourLangue(lang) {
    const lien = document.querySelector(`link[rel="alternate"][hreflang="${lang}"]`) || document.querySelector('link[rel="alternate"][hreflang="x-default"]');
    if (!lien) return null;
    try {
      const url = new URL(lien.getAttribute("href"), window.location.href);
      return url.pathname + window.location.search + window.location.hash;
    } catch (_) {
      return null;
    }
  }

  function demarrerLangueFixe() {
    const select = document.getElementById("language-select");
    if (select) {
      select.value = LANGUE_FIXE;
      select.addEventListener("change", () => {
        synchroniserSelecteur(select.value, true);
        const cible = adressePourLangue(select.value);
        if (cible && select.value !== LANGUE_FIXE) window.location.assign(cible);
      });
    }
    const annoncer = () => document.dispatchEvent(new CustomEvent("xaalya:langue", { detail: { lang: LANGUE_FIXE } }));
    if (PAGE && LANGUE_FIXE !== LANGUE_SOURCE) {
      chargerDictionnairePage(LANGUE_FIXE).then((dict) => {
        dictionnaireActif = dict;
        annoncer();
      });
    } else annoncer();
  }

  window.XaalyaI18n.adressePourLangue = adressePourLangue;

  if (LANGUE_FIXE) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", demarrerLangueFixe);
    else demarrerLangueFixe();
  } else if (PAGE) {
    // En mode « page », la page n'a aucun script intégré : on branche le sélecteur et la détection ici.
    const demarrer = () => {
      const select = document.getElementById("language-select");
      if (select) select.addEventListener("change", () => setLanguage(select.value, true));
      detecterLangueParDefaut();
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", demarrer);
    else demarrer();
  }
})();
