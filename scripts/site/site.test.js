// Tests des pages générées : copies traduites, pages corridor, guides, construction complète.
const { spawnSync } = require("child_process");
const path = require("path");
const { traduirePage, poserHreflangSource, LANGS } = require("./html-i18n");
const corridors = require("./corridors");
const guides = require("./guides");

const SOURCE = `<!DOCTYPE html>
<html lang="fr" data-i18n-page="essai">
<head>
  <title data-i18n="metaTitle">Titre FR</title>
  <meta name="description" content="Description FR">
  <link rel="canonical" href="https://xaalya.com/essai">
  <meta property="og:url" content="https://xaalya.com/essai">
  <meta property="og:title" content="Titre FR">
  <script type="application/ld+json">{"@context":"https://schema.org","@type":"FAQPage","mainEntity":[]}</script>
</head>
<body>
  <div id="translation-notice" hidden>avis</div>
  <select id="language-select"><option value="fr" selected>FR</option><option value="de">DE</option></select>
  <img src="assets/logo.png" alt="">
  <h1 data-i18n="titre">Bonjour</h1>
  <p data-i18n="intro">Un paragraphe d'introduction assez long pour servir de description à la page traduite.</p>
  <p data-i18n="lien">Lisez <a href="/guide.html" class="vert">le guide</a> puis <strong>comparez</strong>.</p>
  <p><a href="/contact.html#form">Contact</a> <a href="/data-pro.html">Data</a> <a href="/">Accueil</a> <a href="https://exemple.org/">Ext</a></p>
  <p data-i18n="bord"> espace avant</p>
  <h3 data-faq-q data-i18n="q1">Question ?</h3>
  <p data-faq-a data-i18n="a1">Réponse.</p>
  <input data-i18n-ph="ph" placeholder="Votre nom">
</body>
</html>`;

const DICT_DE = {
  metaTitle: "Titel DE",
  titre: "Hallo",
  intro: "Ein ausreichend langer Einführungsabsatz, der als Beschreibung der übersetzten Seite dienen kann.",
  lien: 'Lesen Sie <a href="https://pirate.example/">den Leitfaden</a> und <strong>vergleichen</strong> Sie. <script>alert(1)</script>',
  bord: "Leerzeichen davor",
  q1: "Frage?",
  a1: "Antwort.",
  ph: "Ihr Name",
};

function copie(lang = "de", dict = DICT_DE) {
  return traduirePage({
    html: SOURCE,
    slug: "essai",
    lang,
    sourceLang: "fr",
    langues: ["fr", "de"],
    dict,
    accueil: null,
    pagesDansLangue: new Set(["essai", "contact", "guide", ""]),
  });
}

describe("Copies traduites (html-i18n)", () => {
  const html = copie();

  test("applique le dictionnaire, le titre et les attributs", () => {
    expect(html).toContain("<title data-i18n=\"metaTitle\">Titel DE</title>");
    expect(html).toMatch(/<h1 data-i18n="titre">Hallo<\/h1>/);
    expect(html).toContain('placeholder="Ihr Name"');
    expect(html).toMatch(/<html[^>]*lang="de"/);
    expect(html).toMatch(/data-lang-fixed="de"/);
    expect(html).toMatch(/data-lang-source="fr"/);
  });

  test("une traduction ne peut ni changer un lien ni injecter de code", () => {
    expect(html).not.toContain("pirate.example");
    expect(html).not.toContain("<script>alert");
    const lien = html.match(/<a [^>]*>den Leitfaden<\/a>/)[0];
    expect(lien).toContain('href="/de/guide.html"');
    expect(lien).toContain('class="vert"');
  });

  test("reprend l'espace de bord du texte d'origine", () => {
    expect(html).toContain('data-i18n="bord"> Leerzeichen davor</p>');
  });

  test("réécrit les liens vers les copies de la même langue, garde les autres", () => {
    expect(html).toContain('href="/de/contact.html#form"');
    expect(html).toContain('href="/data-pro.html"');
    expect(html).toContain('href="/de/"');
    expect(html).toContain('href="https://exemple.org/"');
    expect(html).toContain('src="/assets/logo.png"');
  });

  test("canonical, Open Graph et hreflang réciproques", () => {
    expect(html).toContain('<link rel="canonical" href="https://xaalya.com/de/essai">');
    expect(html).toContain('content="https://xaalya.com/de/essai"');
    expect(html).toContain('content="Titel DE"');
    expect(html).toContain('hreflang="fr" href="https://xaalya.com/fr/essai"');
    expect(html).toContain('hreflang="de" href="https://xaalya.com/de/essai"');
    expect(html).toContain('hreflang="x-default" href="https://xaalya.com/essai"');
  });

  test("description tirée du premier paragraphe traduit, avis de traduction visible", () => {
    expect(html).toContain('content="Ein ausreichend langer Einführungsabsatz');
    expect(html).toMatch(/<div id="translation-notice">/);
    expect(html).toMatch(/<option (selected value="de"|value="de" selected)/);
    expect(html).not.toMatch(/<option [^>]*selected[^>]*value="fr"|<option value="fr" selected/);
  });

  test("la FAQ structurée suit le texte traduit visible", () => {
    const ld = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
    expect(ld.mainEntity).toEqual([{ "@type": "Question", name: "Frage?", acceptedAnswer: { "@type": "Answer", text: "Antwort." } }]);
  });

  test("copie dans la langue d'origine : texte inchangé, avis masqué", () => {
    const fr = copie("fr", null);
    expect(fr).toMatch(/<h1 data-i18n="titre">Bonjour<\/h1>/);
    expect(fr).toMatch(/<div id="translation-notice" hidden/);
    expect(fr).toContain('<link rel="canonical" href="https://xaalya.com/fr/essai">');
  });

  test("bloc hreflang de la page d'origine : posé une fois, remplacé ensuite", () => {
    const une = poserHreflangSource(SOURCE, "essai", ["fr", "de"]);
    const deux = poserHreflangSource(une, "essai", ["fr", "de", "en"]);
    expect(une.match(/hreflang:debut/g)).toHaveLength(1);
    expect(deux.match(/hreflang:debut/g)).toHaveLength(1);
    expect(deux).toContain('hreflang="en" href="https://xaalya.com/en/essai"');
    expect(deux).toContain('hreflang="x-default" href="https://xaalya.com/essai"');
  });
});

describe("Pages corridor", () => {
  const rates = { EUR: 1, XOF: 655.957, XAF: 655.957, GNF: 9500, CDF: 2500, GBP: 0.85, NGN: 1500, GHS: 13, USD: 1.07, KES: 140 };
  const date = "2026-12-18T18:52:22.354Z";

  test("mêmes clés en français et en anglais pour chaque corridor", () => {
    for (const c of corridors.CORRIDORS) {
      const fr = Object.keys(corridors.textesCorridor(c, "fr", rates, date).textes).sort();
      const en = Object.keys(corridors.textesCorridor(c, "en", rates, date).textes).sort();
      expect(en).toEqual(fr);
    }
  });

  test("franc CFA : parité fixe et montants calculés sur 655,957", () => {
    const ci = corridors.CORRIDORS.find((c) => c.slug === "corridor-france-cote-divoire");
    const { textes, fixe, taux } = corridors.textesCorridor(ci, "en", rates, date);
    expect(fixe).toBe(true);
    expect(taux).toBe(655.957);
    expect(textes.cp_rate_value).toBe("€1 = 655.957 XOF");
    expect(textes.cp_v_2_0).toBe("327,979"); // 500 € sans coût
    expect(textes.cp_v_2_2).toBe("318,139"); // 500 € à 3 %
  });

  test("monnaie flottante : taux croisé depuis rates.json", () => {
    const ng = corridors.CORRIDORS.find((c) => c.slug === "corridor-royaume-uni-nigeria");
    const { taux, fixe } = corridors.textesCorridor(ng, "fr", rates, date);
    expect(fixe).toBe(false);
    expect(taux).toBeCloseTo(1500 / 0.85, 6);
  });

  test("taux manquant : erreur explicite plutôt qu'une page fausse", () => {
    const ng = corridors.CORRIDORS.find((c) => c.slug === "corridor-royaume-uni-nigeria");
    expect(() => corridors.textesCorridor(ng, "fr", { EUR: 1, GBP: 0.85 }, date)).toThrow(/Taux manquant/);
  });

  test("titres et descriptions dans les longueurs recommandées", () => {
    for (const c of corridors.CORRIDORS) {
      for (const lang of ["fr", "en"]) {
        const { textes } = corridors.textesCorridor(c, lang, rates, date);
        expect(textes.cp_desc.length).toBeLessThanOrEqual(160);
        expect(textes.cp_title.length).toBeLessThanOrEqual(70);
      }
    }
  });

  test("aucun classement d'opérateurs dans la page", () => {
    const ci = corridors.CORRIDORS[0];
    const fr = corridors.textesCorridor(ci, "fr", rates, date);
    const html = corridors.mainCorridor(ci, fr.textes, fr);
    for (const op of ["Western Union", "Wise", "Remitly", "Sendwave", "Lemfi", "MoneyGram"]) expect(html).not.toContain(op);
  });
});

describe("Guides", () => {
  test("mêmes clés en français et en anglais", () => {
    for (const g of guides.GUIDES) {
      expect(Object.keys(guides.textesGuide(g, "en")).sort()).toEqual(Object.keys(guides.textesGuide(g, "fr")).sort());
    }
  });

  test("tableau du franc CFA calculé sur la parité fixe", () => {
    const g = guides.GUIDES.find((x) => x.slug === "guide-franc-cfa-marge");
    const T = guides.textesGuide(g, "fr");
    const valeurs = Object.values(T).join(" ");
    expect(valeurs).toMatch(/196\s787/); // 300 € sans marge
    expect(valeurs).toMatch(/\b1\s968\b/); // perdu à 1 %
  });
});

describe("Construction du site", () => {
  test("les fichiers générés commités sont à jour", () => {
    const r = spawnSync(process.execPath, [path.join(__dirname, "..", "build-site.js"), "--check"], { encoding: "utf8" });
    expect(r.stderr).toBe("");
    expect(r.status).toBe(0);
  }, 60000);

  test("17 langues prises en charge", () => {
    expect(LANGS).toHaveLength(17);
  });
});

describe("Pages générées dans toutes les langues", () => {
  const { LANGS } = require("./html-i18n");
  const corridors = require("./corridors");
  const guides = require("./guides");
  const L = require("./langues");
  const rates = { EUR: 1, GBP: 0.85, USD: 1.1, NGN: 1500, GHS: 15, KES: 140, GNF: 9500, CDF: 3100 };
  const cles = (o) => Object.keys(o).sort().join(",");

  test("chaque langue a ses textes, avec les mêmes clés que le français", () => {
    expect(L.languesDisponibles(LANGS)).toEqual(LANGS);
    for (const c of corridors.CORRIDORS) {
      const fr = cles(corridors.textesCorridor(c, "fr", rates, "2026-12-18T00:00:00Z").textes);
      for (const lang of LANGS) expect([lang, cles(corridors.textesCorridor(c, lang, rates, "2026-12-18T00:00:00Z").textes)]).toEqual([lang, fr]);
    }
    for (const g of guides.GUIDES) {
      const fr = cles(guides.textesGuide(g, "fr"));
      for (const lang of LANGS) expect([lang, cles(guides.textesGuide(g, lang))]).toEqual([lang, fr]);
    }
    const hub = cles(guides.textesHub("fr", rates, "2026-12-18T00:00:00Z"));
    for (const lang of LANGS) expect([lang, cles(guides.textesHub(lang, rates, "2026-12-18T00:00:00Z"))]).toEqual([lang, hub]);
  });

  test("les chiffres viennent du calcul, pas des traductions", () => {
    const ng = corridors.CORRIDORS.find((c) => c.slug === "corridor-royaume-uni-nigeria");
    const de = corridors.textesCorridor(ng, "de", rates, "2026-12-18T00:00:00Z").textes;
    expect(de.cp_rate_value).toMatch(/^1\s£ = 1\.764,71 NGN$/); // 1500 / 0,85
    expect(de.cp_v_2_0).toBe("882.353"); // 500 £ sans coût
    expect(de.pageName).toBe("Großbritannien → Nigeria");
    const ar = corridors.textesCorridor(ng, "ar", rates, "2026-12-18T00:00:00Z").textes;
    expect(ar.pageName).toContain("←"); // sens de lecture de droite à gauche
  });

  test("une variable inconnue dans une traduction est une erreur", () => {
    expect(() => L.remplir("Taux {tuax}", { taux: "1" }, "(test)")).toThrow(/\{tuax\} inconnue/);
    expect(L.remplir("{a} et {b}", { a: "1", b: "2" })).toBe("1 et 2");
  });

  test("France → Sénégal est une page corridor comme les autres", () => {
    const sn = corridors.CORRIDORS.find((c) => c.slug === "corridor-france-senegal");
    expect(sn).toMatchObject({ src: "FR", dst: "XOF", iso: "SN" });
    const T = corridors.textesCorridor(sn, "fr", rates, "2026-12-18T00:00:00Z").textes;
    expect(T.cp_rate_value).toMatch(/^1\s€ = 655,957 XOF$/);
    const html = corridors.mainCorridor(sn, T, { devise: "EUR" });
    expect(html).not.toMatch(/Lemfi|Wise|Western Union|Taux relevés le/);
  });
});

describe("Contrôle des taux avant publication", () => {
  const { verifier, REQUISES } = require("../verifier-taux");
  const base = () => {
    const rates = { EUR: 1, XOF: 655.957, XAF: 655.957, KMF: 491.96775 };
    for (const c of REQUISES) if (!rates[c]) rates[c] = 2;
    for (let i = 0; i < 120; i++) rates[`Q${i}`] = 1;
    return { base: "EUR", updatedAt: "2026-12-20T05:15:00Z", rates, previousRates: { ...rates } };
  };
  const maintenant = new Date("2026-12-20T06:00:00Z");

  test("un relevé complet passe", () => expect(verifier(base(), maintenant)).toEqual({ erreurs: [], avertissements: [] }));
  test("devise manquante, parité CFA faussée, saut aberrant et vieux relevé sont refusés", () => {
    const r = base();
    delete r.rates.NGN;
    r.rates.XOF = 650;
    r.rates.KES = 4; // + 100 % en un passage
    r.updatedAt = "2026-12-01T00:00:00Z";
    r.sourceSpread = { NGN: 0.2, ETB: 0.09 };
    const { erreurs, avertissements } = verifier(r, maintenant);
    const e = erreurs.join(" | ");
    expect(e).toMatch(/sources divergent de 20\.0 % sur NGN/);
    expect(avertissements.join(" | ")).toMatch(/ETB/); // devise hors pages corridor : simple avertissement
    expect(e).toMatch(/NGN manquant/);
    expect(e).toMatch(/parité fixe XOF/);
    expect(e).toMatch(/KES varie de 100/);
    expect(e).toMatch(/trop éloignée/);
  });
});

describe("Variation forte acceptée à la main", () => {
  const { verifier, REQUISES } = require("../verifier-taux");
  test("au-delà de 15 % : refus, sauf avec accepterVariation", () => {
    const rates = { EUR: 1, XOF: 655.957, XAF: 655.957, KMF: 491.96775 };
    for (const c of REQUISES) if (!rates[c]) rates[c] = 2;
    for (let i = 0; i < 120; i++) rates[`Q${i}`] = 1;
    const r = { base: "EUR", updatedAt: "2026-12-20T05:15:00Z", rates: { ...rates, NGN: 2.4 }, previousRates: rates };
    const quand = new Date("2026-12-20T06:00:00Z");
    expect(verifier(r, quand).erreurs.join()).toMatch(/NGN varie de 20/);
    const force = verifier(r, quand, { accepterVariation: true });
    expect(force.erreurs).toEqual([]);
    expect(force.avertissements.join()).toMatch(/NGN varie de 20/);
  });
});
