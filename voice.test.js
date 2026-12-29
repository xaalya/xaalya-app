const fs = require("fs");
const path = require("path");
const vm = require("vm");

const lire = (f) => fs.readFileSync(path.join(__dirname, f), "utf8");
const accueil = lire("index.html");
const ctx = vm.createContext({ window: {}, document: { addEventListener() {} }, console });
vm.runInContext(accueil.slice(accueil.indexOf("const CURRENCY_SPOKEN_NAMES"), accueil.indexOf("// Langue au premier affichage")).replace(/\n[^\n]*$/, ""), ctx);
vm.runInContext(lire("voice.js"), ctx);
const appel = (code, args) => { ctx.args = args; return vm.runInContext(code, ctx); };
const message = (langue, recus, pays, localeChiffres = "fr-FR") =>
  JSON.parse(JSON.stringify(appel("composerMessage(args)", { langue, pays, localeChiffres, resultat: { montantEnvoye: 500, source: "EUR", target: "XOF", recus } })));
const texte = (m) => m.map((x) => x.texte).join(" ");

describe("Message audio du résultat", () => {
  test("français, avec un écart : l'exemple du cahier des charges", () => {
    expect(texte(message("fr", [326995.4, 325500, 324863.2], "le Sénégal"))).toBe(
      "Bienvenue sur Saalia, votre comparateur de transfert d'argent vers l'Afrique. Pour 500 euros vers le Sénégal, votre proche reçoit jusqu'à 326 995 francs CFA, soit 2 132 francs CFA de plus que l'opérateur le moins avantageux. Vérifiez avant d'envoyer. À bientôt !");
  });
  test("écart nul ou d'une unité : pas de phrase sur l'écart", () => {
    expect(texte(message("fr", [326995, 326994], "le Sénégal"))).toBe("Bienvenue sur Saalia. Pour 500 euros vers le Sénégal, votre proche reçoit jusqu'à 326 995 francs CFA. Vérifiez avant d'envoyer. À bientôt !");
  });
  test("anglais : virgule pour les milliers", () => {
    expect(texte(message("en", [326995, 324863], "Senegal", "en-US"))).toContain("up to 326,995 CFA francs, that is 2,132 CFA francs more");
  });
  test("swahili : les montants sont des morceaux à part, lus par la voix anglaise", () => {
    const m = message("sw", [326995, 324863], "Senegali", "en-US");
    expect(m.filter((x) => x.chiffres).map((x) => x.texte)).toEqual(["500 euros", "326,995 CFA francs", "2,132 CFA francs"]);
  });
  test("les 17 langues : Saalia, aucune balise restante, jamais « Xaalya »", () => {
    const langues = JSON.parse(vm.runInContext("JSON.stringify(Object.keys(MESSAGES_AUDIO))", ctx));
    expect(langues).toHaveLength(17);
    for (const l of langues) {
      for (const recus of [[2000, 1000], [2000, 2000]]) {
        const t = texte(message(l, recus, "Mali"));
        expect(t).toMatch(/Saalia|ساليا|ሳሊያ/);
        expect(t).not.toMatch(/[{}]|Xaalya|undefined|NaN/);
      }
    }
  });
  test("article du pays en français, nom traduit quand la voix change de langue", () => {
    expect(appel("paysParle(...args)", ["DZ", "Algérie", "fr", "fr"])).toBe("l'Algérie");
    expect(appel("paysParle(...args)", ["SN", "Senegali", "fr", "bm"])).toBe("le Sénégal");
    expect(appel("paysParle(...args)", ["CD", "RD Kongo", "fr", "ln"])).toBe("la RD Congo");
    expect(appel("paysParle(...args)", ["MG", "Madagascar", "fr", "fr"])).toBe("Madagascar");
  });
});
