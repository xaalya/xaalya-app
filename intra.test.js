const { synthese, classement, historique } = require("./intra");

const T0 = Date.parse("2027-01-10T15:00:00Z");
const ops = Object.fromEntries(["a", "b", "c", "d"].map((id) => [id, { nom: id.toUpperCase(), statut_verification: "verifie" }]));
const releve = (operateur, montant_recu, date_heure = "2027-01-10T09:00:00Z", corridor = "x") => ({ corridor, operateur, canal: "cash", montant_envoye: 1000, montant_recu, taux_reference: 2, date_heure });

describe("Top corridors intra-africains", () => {
  test("sans relevé, rien n'est classé", () => {
    expect(classement({ operateurs: {}, observations: [] }, ["x"], T0)).toEqual([]);
  });
  test("le meilleur est celui qui fait recevoir le plus, coût rapporté au taux de référence", () => {
    const s = synthese({ operateurs: ops, observations: [releve("a", 1900), releve("b", 1960), releve("c", 1800)] }, "x", T0);
    expect(s.meilleur.operateur).toBe("b");
    expect(s.meilleur.coutPct).toBeCloseTo(2);
    expect(s.ecartPct).toBeCloseTo((1960 / 1800 - 1) * 100);
    expect(s.nbOperateurs).toBe(3);
  });
  test("moins de 3 opérateurs vérifiés le même jour : pas classé", () => {
    const observations = [releve("a", 1900), releve("b", 1960), releve("c", 1800)];
    expect(synthese({ operateurs: { ...ops, c: { nom: "C", statut_verification: "en_observation" } }, observations }, "x", T0)).toBeNull();
    expect(synthese({ operateurs: ops, observations: [releve("a", 1900), releve("b", 1960), releve("c", 1800, "2027-01-09T09:00:00Z")] }, "x", T0)).toBeNull();
  });
  test("une journée en cours de saisie ne fait pas sortir le corridor", () => {
    const observations = ["a", "b", "c"].map((o) => releve(o, 1900, "2027-01-09T15:00:00Z")).concat(releve("a", 1950));
    expect(synthese({ operateurs: ops, observations }, "x", T0).meilleur.montant_recu).toBe(1900);
  });
  test("un corridor dont le relevé dépasse 72 h sort du classement", () => {
    const d = { operateurs: ops, observations: ["a", "b", "c"].map((o) => releve(o, 1900)) };
    expect(synthese(d, "x", Date.parse("2027-01-13T08:59:00Z"))).not.toBeNull();
    expect(synthese(d, "x", Date.parse("2027-01-13T09:01:00Z"))).toBeNull();
  });
  test("score sur 100, poids 40/25/20/15", () => {
    const d = { operateurs: ops, observations: [releve("a", 2000), releve("b", 2000), releve("c", 2000)] };
    expect(synthese(d, "x", T0).score).toBe(25 + 12 + 15); // aucun écart, coût nul, 3 opérateurs sur 5, moins de 24 h
  });
  test("l'historique garde un point par jour comparable, dans l'ordre", () => {
    const observations = ["2027-01-08", "2027-01-10"].flatMap((j, i) => ["a", "b", "c"].map((o) => releve(o, 1900 + i * 10, `${j}T09:00:00Z`))).concat(releve("a", 1000, "2027-01-09T09:00:00Z"));
    expect(historique({ operateurs: ops, observations }, "x", T0)).toEqual([{ jour: "2027-01-08", recuParUnite: 1.9 }, { jour: "2027-01-10", recuParUnite: 1.91 }]);
  });
});

describe("Page Top 10 générée", () => {
  const intra = require("./scripts/site/intra");
  const { rates, updatedAt } = require("./rates.json");

  test("volumes classés du plus grand au plus petit, ex æquo au même rang", () => {
    expect(intra.PAR_VOLUME.map((c) => [intra.rangVolume(c), c.id])).toEqual([
      [1, "afrique-du-sud-zimbabwe"], [2, "niger-nigeria"], [3, "cameroun-nigeria"], [4, "ghana-nigeria"], [4, "benin-nigeria"], [6, "burkina-faso-cote-divoire"],
    ]);
  });
  test("les 10 corridors ont un lien vers leur page", () => {
    const html = intra.mainHub(intra.textesHub("fr", rates, updatedAt));
    expect(intra.CORRIDORS).toHaveLength(10);
    for (const c of intra.CORRIDORS) expect(html).toContain(`href="/${intra.slugCorridor(c)}.html"`);
  });
  test("même monnaie des deux côtés : aucun taux de change annoncé", () => {
    const c = intra.CORRIDORS.find((x) => x.de === x.vers);
    expect(intra.textesCorridor(c, "fr", rates, updatedAt).ia_taux).toMatch(/sans taux de change/);
  });
  test("chaque langue a tous les textes, sans variable oubliée", () => {
    const langues = require("fs").readdirSync("scripts/site/textes").map((f) => f.slice(0, 2));
    expect(langues).toHaveLength(15);
    const pages = [(l) => intra.textesHub(l, rates, updatedAt), ...intra.CORRIDORS.map((c) => (l) => intra.textesCorridor(c, l, rates, updatedAt))];
    for (const textes of pages) {
      const cles = Object.keys(textes("fr")).sort();
      for (const l of ["en", ...langues]) {
        const T = textes(l);
        expect([l, Object.keys(T).sort()]).toEqual([l, cles]);
        for (const [k, v] of Object.entries(T)) {
          expect([l, k, Boolean(v)]).toEqual([l, k, true]);
          if (k !== "ia_j_heures") expect([l, k, v]).toEqual([l, k, expect.not.stringMatching(/[{}]|undefined|NaN/)]);
        }
        expect(T.ia_j_heures).toContain("{h}");
      }
    }
  });
  test("volume chinois compté en centaines de millions (亿)", () => {
    expect(intra.textesHub("zh", rates, updatedAt).ia_v_cameroun_nigeria).toContain("14 亿");
  });
});
