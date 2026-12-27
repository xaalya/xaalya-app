const pays = require("./pays.js");
const store = require("./xaalyaStore.js");
const fs = require("fs");

describe("Pays du comparateur (pays.js)", () => {
  test("zone euro, UEMOA et CEMAC complètes", () => {
    expect(pays.ZONES.EUR).toHaveLength(21);
    expect(pays.ZONES.XOF).toHaveLength(8);
    expect(pays.ZONES.XAF).toHaveLength(6);
  });

  test("ajustement par pays : 1 sans donnée, au-dessus de 1 pour un pays plus cher", () => {
    expect(pays.facteurCout("ML")).toBeGreaterThan(1.2);
    expect(pays.facteurCout("CI")).toBeLessThan(1);
    expect(pays.facteurCout("GA")).toBe(1);
    expect(pays.facteurCout("FR")).toBe(1);
  });

  test("applyCountryFxAdjustment : facteur lissé, borné, et delta_bps du bon signe", () => {
    for (const code of ["SN", "CI", "ML", "TG", "CM"]) {
      expect(pays.facteurCout(code)).toBeGreaterThanOrEqual(pays.BORNES[0]);
      expect(pays.facteurCout(code)).toBeLessThanOrEqual(pays.BORNES[1]);
    }
    expect(pays.facteurCout("ML")).toBe(1.5); // 1,55 avant la borne
    const ajuste = (code) => pays.applyCountryFxAdjustment({ pays: code, coutZonePct: 1, tauxReference: 655.957 });
    expect(ajuste("ML")).toMatchObject({ facteur: 1.5, coutPct: 1.5, delta_bps: 50.5 });
    expect(ajuste("CI").delta_bps).toBeLessThan(0);
    expect(ajuste("GA").delta_bps).toBe(0);
  });

  test("chaque langue nomme tous les pays des trois zones", () => {
    const codes = Object.values(pays.ZONES).flat();
    for (const f of fs.readdirSync("i18n/pays")) {
      const noms = JSON.parse(fs.readFileSync(`i18n/pays/${f}`, "utf8"));
      expect(codes.filter((c) => !noms[c])).toEqual([]);
    }
  });
});

describe("xaalyaStore : un seul produit", () => {
  test("pas de lien sans partenaire, et https seulement", () => {
    expect(store.PRODUIT.partenaire).toBeNull();
    expect(store.lienPartenaire()).toBeNull();
    const avec = (url) => store.lienPartenaire({ ...store.PRODUIT, partenaire: { url } });
    expect(avec("javascript:alert(1)")).toBeNull();
    expect(avec("http://exemple.com")).toBeNull();
    expect(avec("https://exemple.com/recharge")).toContain("utm_source=xaalya");
  });

  test("le lien partenaire reste masqué par sa classe, pas par l'attribut hidden que « block » annule", () => {
    const html = fs.readFileSync("store.html", "utf8");
    expect(html.match(/<a id="store-link"[^>]*>/)[0]).toMatch(/class="hidden /);
  });
});
