// donnees-intra.js : page /intra-afrique/donnees. Prix tenus à jour depuis le dashboard, produit
// présélectionné par les boutons, et message composé pour le formulaire commun (contact.js).
(function () {
  "use strict";

  /** Prix affiché : nombre en euros, ou null pour « sur devis ». */
  function textePrix(langue, prix) {
    if (prix === null) return langue === "fr" ? "Sur devis" : "On request";
    return langue === "fr" ? `À partir de ${new Intl.NumberFormat("fr-FR").format(prix)} €` : `From €${new Intl.NumberFormat("en-GB").format(prix)}`;
  }

  /** Corps du message reçu par l'équipe : une ligne par information, puis les précisions. */
  function composer(v) {
    return [`Demande : ${v.type}`, `Produit : ${v.produit}`, `Corridor : ${v.corridor}`, `Organisation : ${v.org}`, `Fonction : ${v.fonction}`].concat(v.details ? ["", v.details] : []).join("\n");
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { textePrix, composer };
    return;
  }

  const $ = (id) => document.getElementById(id);
  const langue = () => ((document.documentElement.lang || "fr").slice(0, 2) === "fr" ? "fr" : "en");
  const choisi = (id) => $(id).options[$(id).selectedIndex].textContent.trim();

  // Sans réponse du worker, la page garde les prix écrits dans son HTML.
  const LOCAL = ["127.0.0.1", "localhost"].includes(location.hostname);
  let tarifs = {};
  function afficherPrix() {
    document.querySelectorAll("[data-tarif]").forEach((zone) => {
      const prix = tarifs[zone.getAttribute("data-tarif")];
      if (prix !== null && !(typeof prix === "number" && prix > 0)) return;
      zone.firstElementChild.textContent = textePrix(langue(), prix);
      zone.querySelector("[data-unite]").classList.toggle("hidden", prix === null);
    });
  }
  fetch(`${LOCAL ? "http://127.0.0.1:8787" : "https://xaalya-store-telemetry.xaalya.workers.dev"}/intra/tarifs`, { credentials: "omit" })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null)
    .then((reponse) => {
      tarifs = (reponse && reponse.tarifs) || {};
      afficherPrix();
    });
  document.addEventListener("xaalya:langue", afficherPrix);

  document.querySelectorAll("[data-produit]").forEach((lien) => {
    lien.addEventListener("click", () => {
      $("di-produit").value = lien.getAttribute("data-produit");
      $("di-produit").dispatchEvent(new Event("change", { bubbles: true }));
    });
  });

  const OBLIGATOIRES = ["di-org", "di-fonction"];
  function erreur(id, texte) {
    $(`${id}-erreur`).textContent = texte;
    $(`${id}-erreur`).classList.toggle("hidden", !texte);
    $(id).setAttribute("aria-invalid", texte ? "true" : "false");
  }
  OBLIGATOIRES.forEach((id) => $(id).addEventListener("input", () => erreur(id, "")));

  // En phase de capture : passe avant l'envoi de contact.js, qui lit #contact-message.
  document.addEventListener("submit", (e) => {
    if (e.target.id !== "contact-form") return;
    const vides = OBLIGATOIRES.filter((id) => !$(id).value.trim());
    OBLIGATOIRES.forEach((id) => erreur(id, vides.includes(id) ? (langue() === "fr" ? "Remplissez ce champ." : "Please fill in this field.") : ""));
    if (vides.length) {
      e.preventDefault();
      e.stopPropagation();
      $(vides[0]).focus();
      return;
    }
    $("contact-message").value = composer({ type: choisi("di-type"), produit: choisi("di-produit"), corridor: choisi("di-corridor"), org: $("di-org").value.trim(), fonction: $("di-fonction").value.trim(), details: $("di-details").value.trim() });
  }, true);
})();
