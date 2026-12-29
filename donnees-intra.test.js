const { textePrix, composer } = require("./donnees-intra");
const page = require("./scripts/site/donnees-intra");

test("prix : jamais ferme, « à partir de » ou « sur devis », identiques dans la page et le script", () => {
  for (const lang of page.LANGUES) {
    const T = page.textes(lang);
    for (const t of [...page.TARIFS, ...page.FORMULES]) expect(T[`di_p_${t.id.replace(/-/g, "_")}`]).toBe(textePrix(lang, t.prix));
  }
  expect(textePrix("fr", 149)).toBe("À partir de 149 €");
  expect(textePrix("en", 1190)).toBe("From €1,190");
  expect(textePrix("fr", null)).toBe("Sur devis");
});

test("la page annonce que rien n'est encore livré et décrit méthode, formule et limite", () => {
  const T = page.textes("fr");
  const html = page.main(T);
  expect(html).toContain("aucun n'est encore livré");
  for (const p of ["icc", "ecart", "alerte", "fiche"]) for (const k of ["methode", "formule", "limite", "libelle"]) expect(html).toContain(`data-i18n="di_${p}_${k}"`);
  expect(html).not.toContain("undefined");
  expect(Object.keys(page.textes("en"))).toEqual(Object.keys(T));
});

test("message composé, dans la limite du serveur", () => {
  const m = composer({ type: "Un devis", produit: "ICC", corridor: "Ghana → Nigeria", org: "Banque X", fonction: "Analyste", details: "" });
  expect(m.split("\n")).toEqual(["Demande : Un devis", "Produit : ICC", "Corridor : Ghana → Nigeria", "Organisation : Banque X", "Fonction : Analyste"]);
  expect(composer({ type: "x".repeat(80), produit: "x".repeat(80), corridor: "x".repeat(80), org: "x".repeat(120), fonction: "x".repeat(100), details: "x".repeat(1500) }).length).toBeLessThan(3000);
});
