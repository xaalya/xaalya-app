const { situation, BRIEF, CANAUX_BRIEF } = require("./releves");
const { CORRIDORS } = require("../scripts/site/intra");

const T0 = Date.parse("2027-01-10T15:00:00Z");
const operateurs = Object.fromEntries(["a", "b", "c", "d"].map((id) => [id, { nom: id, statut_verification: id === "d" ? "en_observation" : "verifie", corridors: ["x"] }]));
const o = (operateur, date_heure, annulation = null) => ({ corridor: "x", operateur, date_heure, annulation });

test("fraîcheur : annulés et non vérifiés ne comptent pas, hier reste classé pendant la saisie", () => {
  const hier = ["a", "b", "c"].map((id) => o(id, "2027-01-09T15:00:00Z"));
  const s = situation({ operateurs, observations: [...hier, o("a", "2027-01-10T09:00:00Z"), o("b", "2027-01-10T09:00:00Z", { motif: "x" }), o("d", "2027-01-10T09:00:00Z")] }, "x", T0);
  expect(s).toMatchObject({ verifies: 3, faits: 1, restants: ["b", "c"], classe: true });
  expect(situation({ operateurs, observations: hier }, "x", T0 + 72 * 3600000).classe).toBe(false);
});

test("brief : au moins 4 opérateurs par corridor connu, avec des canaux", () => {
  for (const { id } of CORRIDORS) {
    expect(BRIEF.filter((b) => b[3].includes(id)).length).toBeGreaterThanOrEqual(4);
    expect(CANAUX_BRIEF[id].length).toBeGreaterThan(0);
  }
  expect(BRIEF.flatMap((b) => b[3]).every((id) => CANAUX_BRIEF[id])).toBe(true);
});
