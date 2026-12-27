// xaalyaStore : un seul produit, la recharge de crédit téléphonique et le forfait data.
//
// Tant que PRODUIT.partenaire vaut null, la page affiche « Bientôt disponible » et le bouton
// compte l'intérêt. Pour ouvrir le produit, renseigner le partenaire :
//   partenaire: { id: "nom-court", url: "https://..." }
// Le bouton devient alors un lien vers son site officiel, sans autre changement.
(function (global) {
  const TELEMETRY_ENDPOINT = "https://xaalya-store-telemetry.xaalya.workers.dev";
  const STORAGE_KEY = "xaalya_store_demand_signals";

  const PRODUIT = {
    id: "recharge-credit-data",
    category: "telephonie",
    subVertical: "recharge_mobile",
    partenaire: null
  };

  /** Adresse du partenaire avec la mention de Xaalya ; null si absente ou pas en https. */
  function lienPartenaire(produit = PRODUIT) {
    if (!produit.partenaire) return null;
    try {
      const url = new URL(produit.partenaire.url);
      if (url.protocol !== "https:") return null;
      url.searchParams.set("utm_source", "xaalya");
      url.searchParams.set("utm_medium", "xaalya_store");
      url.searchParams.set("utm_campaign", produit.category);
      url.searchParams.set("utm_content", produit.id);
      return url.toString();
    } catch (_) {
      return null;
    }
  }

  function lireSignaux() {
    try {
      const liste = JSON.parse(global.localStorage.getItem(STORAGE_KEY) || "[]");
      return Array.isArray(liste) ? liste : [];
    } catch (_) {
      return [];
    }
  }

  function dejaSignale(produit = PRODUIT) {
    return lireSignaux().some((s) => s && s.itemId === produit.id);
  }

  function suiviRefuse() {
    const nav = global.navigator || {};
    return nav.globalPrivacyControl === true || nav.doNotTrack === "1";
  }

  // N'envoie que ce que le worker compte : ni horodatage, ni nom, ni identifiant de visiteur.
  function envoyer(signal) {
    if (suiviRefuse()) return;
    const corps = JSON.stringify(signal);
    try {
      const nav = global.navigator;
      if (nav && typeof nav.sendBeacon === "function") {
        if (nav.sendBeacon(TELEMETRY_ENDPOINT, new Blob([corps], { type: "application/json" }))) return;
      }
      if (typeof global.fetch === "function") {
        global.fetch(TELEMETRY_ENDPOINT, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: corps,
          keepalive: true,
          mode: "cors"
        }).catch(() => {});
      }
    } catch (_) {}
  }

  /** Compte un clic, et le garde dans ce navigateur (200 derniers au plus). */
  function signaler(produit = PRODUIT) {
    const signal = {
      itemId: produit.id,
      partnerId: produit.partenaire ? produit.partenaire.id : null,
      category: produit.category,
      subVertical: produit.subVertical,
      corridor: "ALL",
      simulatedAmount: null
    };
    try {
      const suite = lireSignaux().concat(Object.assign({ timestamp: new Date().toISOString() }, signal));
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(suite.slice(-200)));
    } catch (_) {}
    envoyer(signal);
    return signal;
  }

  function demarrer(doc, produit = PRODUIT) {
    const bouton = doc.getElementById("store-interest");
    const lien = doc.getElementById("store-link");
    const badge = doc.getElementById("store-soon");
    const merci = doc.getElementById("store-thanks");
    if (!bouton || !lien || !badge || !merci) return;

    const url = lienPartenaire(produit);
    if (url) {
      badge.hidden = true;
      bouton.hidden = true;
      lien.href = url;
      lien.classList.replace("hidden", "block");
      lien.addEventListener("click", () => signaler(produit));
      return;
    }

    const noter = () => {
      bouton.disabled = true;
      bouton.classList.remove("bg-emerald-500", "hover:bg-emerald-400", "text-navy-950");
      bouton.classList.add("bg-navy-800", "text-navy-400");
      merci.hidden = false;
    };
    if (dejaSignale(produit)) noter();
    bouton.addEventListener("click", () => {
      if (bouton.disabled) return;
      signaler(produit);
      noter();
    });
  }

  if (global.document) demarrer(global.document);
  if (typeof module !== "undefined" && module.exports) {
    module.exports = { PRODUIT, STORAGE_KEY, lienPartenaire, dejaSignale, signaler, demarrer };
  }
})(typeof globalThis !== "undefined" ? globalThis : window);
