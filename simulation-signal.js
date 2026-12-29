// Décompte anonyme des simulations et des départs vers un opérateur, pour les indices xaalyaData.
//
// Ce qui part : le corridor (« EUR/XOF »), une tranche de montant (« 100-200 ») et le montant de
// référence le plus proche (100, 200, 500 ou 1000), et les deux pays choisis dans les listes ; pour un départ, aussi l'opérateur et le mode
// de réception choisi. Rien d'autre.
// La tranche est calculée ici, sur l'équivalent en euros du montant : le montant exact ne
// quitte jamais la page. Pas de cookie, pas de stockage local, pas d'identifiant ; le worker
// ajoute 1 à un compteur « jour × corridor × tranche » (workers/store-telemetry.js, POST /sim).
//
// Une simulation est comptée quand le comparateur reste stable 2 secondes après une saisie du
// visiteur (pas à chaque frappe, pas au chargement de la page), et une seule fois par corridor
// et tranche tant que la page reste ouverte. Rien n'est envoyé si le navigateur demande de ne
// pas être suivi (Global Privacy Control ou Do Not Track).
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root && root.document) api.start(root);
})(typeof window !== "undefined" ? window : null, function () {
  "use strict";

  const ENDPOINT = "https://xaalya-store-telemetry.xaalya.workers.dev/sim";
  const CLICK_ENDPOINT = "https://xaalya-store-telemetry.xaalya.workers.dev/click";
  const SETTLE_MS = 2000;

  // Mêmes bornes que AMOUNT_BANDS dans workers/store-telemetry.js (vérifié par les tests).
  const BANDS = [
    [0, 30, "0-30"],
    [30, 100, "30-100"],
    [100, 200, "100-200"],
    [200, 300, "200-300"],
    [300, 400, "300-400"],
    [400, 600, "400-600"],
    [600, 1000, "600-1000"],
    [1000, 1500, "1000-1500"],
    [1500, 2000, "1500-2000"],
    [2000, 3000, "2000-3000"],
    [3000, 5000, "3000-5000"],
    [5000, Infinity, "5000+"],
  ];

  function amountBand(amount) {
    const n = Number(amount);
    if (!Number.isFinite(n) || n <= 0 || n > 1e9) return null;
    const band = BANDS.find(([min, max]) => n >= min && n < max);
    return band ? band[2] : null;
  }

  // Montant de référence le plus proche ; la coupure est à mi-chemin entre deux références.
  function amountRef(amount) {
    const n = Number(amount);
    if (!Number.isFinite(n) || n <= 0 || n > 1e9) return null;
    return n < 150 ? 100 : n < 350 ? 200 : n < 750 ? 500 : 1000;
  }

  // rates.json est en base EUR : 1 EUR = rates[X] X. Sans taux, pas de conversion inventée.
  function eurEquivalent(amount, source, ratesData) {
    const n = Number(amount);
    if (!Number.isFinite(n) || n <= 0) return null;
    if (source === "EUR") return n;
    const rate = ratesData && ratesData.rates ? Number(ratesData.rates[source]) : NaN;
    return Number.isFinite(rate) && rate > 0 ? n / rate : null;
  }

  function createTracker({ send, getRates, settleMs = SETTLE_MS, setTimer = setTimeout, clearTimer = clearTimeout }) {
    let timer = null;
    let pending = null;
    let lastKey = null;

    function emit() {
      timer = null;
      const sim = pending;
      pending = null;
      if (!sim) return;
      const { source, target, amount, pays } = sim;
      if (!/^[A-Z]{3}$/.test(source) || !/^[A-Z]{3}$/.test(target)) return;
      const eur = eurEquivalent(amount, source, getRates());
      const band = amountBand(eur);
      if (!band) return;
      const corridor = `${source}/${target}`;
      const key = `${corridor}|${band}|${pays.depart}|${pays.arrivee}`;
      if (key === lastKey) return;
      lastKey = key;
      send({ corridor, band, ref: amountRef(eur), ...pays });
    }

    return {
      change(source, target, amount, pays = {}) {
        pending = { source, target, amount, pays };
        if (timer !== null) clearTimer(timer);
        timer = setTimer(emit, settleMs);
      },
      // Page quittée avant la fin du délai : la dernière simulation compte quand même.
      flush() {
        if (timer === null) return;
        clearTimer(timer);
        emit();
      },
    };
  }

  function start(win) {
    const nav = win.navigator || {};
    if (nav.globalPrivacyControl === true || nav.doNotTrack === "1" || win.doNotTrack === "1") return;
    const doc = win.document;

    const send = (payload, endpoint = ENDPOINT) => {
      try {
        win
          .fetch(endpoint, {
            method: "POST",
            mode: "cors",
            credentials: "omit",
            keepalive: true,
            headers: { "content-type": "application/json" },
            body: JSON.stringify(payload),
          })
          .catch(() => {});
      } catch (e) {}
    };
    const tracker = createTracker({ send, getRates: () => win.__XAALYA_RATES_CACHE__ || null });

    const read = (id) => {
      const el = doc.getElementById(id);
      return el ? String(el.value || "").trim() : "";
    };
    const lirePays = (id) => {
      const el = doc.getElementById(id);
      const option = el && el.selectedOptions ? el.selectedOptions[0] : null;
      return (option && option.dataset.pays) || "";
    };
    const paysChoisis = () => ({ depart: lirePays("sourceCurrency"), arrivee: lirePays("targetCurrency") });
    const onUserChange = (event) => {
      if (!event.isTrusted) return; // changements faits par le script (état restauré, bande des taux) : ignorés
      tracker.change(read("sourceCurrency").toUpperCase(), read("targetCurrency").toUpperCase(), read("sendAmount"), paysChoisis());
    };

    // Départ vers un opérateur : une fois par corridor, montant, opérateur et mode tant que la page
    // reste ouverte. Un double clic ne compte donc pas deux intentions.
    const departs = new Set();
    const onOperatorClick = (event) => {
      const lien = event.isTrusted && event.target.closest ? event.target.closest("a[data-operator]") : null;
      if (!lien) return;
      const source = read("sourceCurrency").toUpperCase();
      const ref = amountRef(eurEquivalent(read("sendAmount"), source, win.__XAALYA_RATES_CACHE__ || null));
      if (!ref) return;
      const depart = { corridor: `${source}/${read("targetCurrency").toUpperCase()}`, ref, operator: lien.dataset.operator, rail: lien.dataset.rail || "", ...paysChoisis() };
      const cle = Object.values(depart).join("|");
      if (departs.has(cle)) return;
      departs.add(cle);
      send(depart, CLICK_ENDPOINT);
    };

    const wire = () => {
      doc.addEventListener("click", onOperatorClick);
      doc.addEventListener("auxclick", onOperatorClick); // clic du milieu
      for (const id of ["sourceCurrency", "targetCurrency", "sendAmount", "sendAmountRange"]) {
        const el = doc.getElementById(id);
        if (!el) continue;
        el.addEventListener("change", onUserChange);
        el.addEventListener("input", onUserChange);
      }
      win.addEventListener("pagehide", () => tracker.flush());
    };
    if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", wire);
    else wire();
  }

  return { ENDPOINT, CLICK_ENDPOINT, BANDS, amountBand, amountRef, eurEquivalent, createTracker, start };
});
