// pays.js : pays du comparateur, un par un, au lieu de zones monétaires.
//
// Taux : côté envoi, tous les pays de la zone euro partagent une seule base, l'euro. Côté
// réception, la zone (XOF ou XAF) donne la parité fixe, et le pays ajuste le coût du transfert.
//
// Ajustement par pays : aucune collecte sur les sites des opérateurs. Il vient de l'indicateur
// public SI.RMT.COST.IB.ZS de la Banque mondiale (Remittance Prices Worldwide, CC BY 4.0) : coût
// moyen, en %, d'un envoi de 200 USD vers ce pays.
//   https://api.worldbank.org/v2/country/SEN/indicator/SI.RMT.COST.IB.ZS?format=json
// facteur = coût lissé du pays (EWMA : les années récentes pèsent plus) / moyenne des pays CFA
// mesurés, borné entre BORNES. Un pays sans donnée récente garde le facteur 1. À mettre à jour une fois par an (relevé du 2026-12-27).
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root && root.document) {
    root.XaalyaPays = api;
    api.demarrer(root);
  }
})(typeof window !== "undefined" ? window : null, function () {
  "use strict";

  const ZONES = {
    EUR: ["FR", "IT", "ES", "DE", "BE", "PT", "NL", "LU", "IE", "AT", "FI", "GR", "CY", "MT", "SI", "SK", "EE", "LV", "LT", "HR", "BG"],
    XOF: ["SN", "CI", "ML", "BJ", "TG", "BF", "NE", "GW"],
    XAF: ["CM", "GA", "CG", "TD", "CF", "GQ"]
  };

  const ANNEES_COUT = "2023–2025";
  const COUT_RPW = {
    SN: [3.97, 5.75, 5.78],
    CI: [3.93, 4.81, 4.05],
    ML: [4.02, 6.98, 10.15],
    TG: [4.02, 5.01, 3.42],
    CM: [5.34, 4.38, 3.08]
  };

  const moyenne = (liste) => liste.reduce((s, v) => s + v, 0) / liste.length;
  const LISSAGE = 0.5; // poids de l'année la plus récente à chaque pas
  const BORNES = [0.75, 1.5];
  const ewma = (serie) => serie.reduce((lisse, v) => LISSAGE * v + (1 - LISSAGE) * lisse);
  const COUT_CFA = moyenne(Object.values(COUT_RPW).map(ewma));

  /** Multiplicateur lissé et borné du coût pour un pays de réception ; 1 sans donnée. */
  function facteurCout(pays) {
    if (!aDonneeCout(pays)) return 1;
    return Number(Math.min(BORNES[1], Math.max(BORNES[0], ewma(COUT_RPW[pays]) / COUT_CFA)).toFixed(2));
  }

  /**
   * Ajuste le coût de la zone au pays de réception. C'est un modèle : la source mesure un coût
   * total (frais et marge), pas un taux de change relevé chez un opérateur.
   * delta_bps = (R_zone - R_mod) / R_zone x 10 000 ; positif = pays plus cher que sa zone.
   */
  function applyCountryFxAdjustment({ pays, coutZonePct, tauxReference }) {
    const facteur = facteurCout(pays);
    const coutPct = coutZonePct * facteur;
    const rZone = tauxReference * (1 - coutZonePct / 100);
    const rMod = tauxReference * (1 - coutPct / 100);
    return { facteur, coutPct, rZone, rMod, delta_bps: Number((((rZone - rMod) / rZone) * 10000).toFixed(1)), source_type: "modele" };
  }

  const aDonneeCout = (pays) => Object.prototype.hasOwnProperty.call(COUT_RPW, pays);

  // ---------- Listes déroulantes : value = devise, data-pays = pays ----------

  function paysChoisi(select) {
    const option = select && select.options && select.options[select.selectedIndex];
    return (option && option.getAttribute("data-pays")) || null;
  }

  /** Choisit une devise et, si possible, le pays ; false si la devise n'est pas dans la liste. */
  function choisir(select, devise, pays) {
    const options = Array.from(select.options);
    const memeDevise = options.filter((o) => o.value === devise);
    if (!memeDevise.length) return false;
    const option = memeDevise.find((o) => o.getAttribute("data-pays") === pays) || memeDevise[0];
    select.selectedIndex = options.indexOf(option);
    return true;
  }

  // ---------- Noms des pays (i18n/pays/<langue>.json) ----------

  const nomsParLangue = {};
  function chargerNoms(langue) {
    if (!/^[a-z]{2}$/.test(langue)) return Promise.resolve(null);
    if (!nomsParLangue[langue]) {
      nomsParLangue[langue] = fetch(`/i18n/pays/${langue}.json`)
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null)
        .then((noms) => {
          if (!noms) delete nomsParLangue[langue]; // nouvel essai possible
          return noms;
        });
    }
    return nomsParLangue[langue];
  }

  /** Écrit les noms dans la page ; utilisé aussi par la construction du site. */
  function ecrireNoms(document, noms) {
    for (const el of Array.from(document.querySelectorAll("[data-pays]"))) {
      const nom = noms[el.getAttribute("data-pays")];
      if (!nom) continue;
      el.textContent = el.tagName === "OPTION" ? `${nom} (${el.getAttribute("value")})` : nom;
    }
  }

  // ---------- Drapeaux simplifiés (24 × 16) ----------

  const bandes = (sens, couleurs, poids) => {
    const parts = poids || couleurs.map(() => 1);
    const total = parts.reduce((a, b) => a + b, 0);
    const long = sens === "v" ? 24 : 16;
    let pos = 0;
    return couleurs.map((c, i) => {
      const t = (long * parts[i]) / total;
      const r = sens === "v" ? `x="${+pos.toFixed(2)}" width="${+t.toFixed(2)}" height="16"` : `y="${+pos.toFixed(2)}" width="24" height="${+t.toFixed(2)}"`;
      pos += t;
      return `<rect ${r} fill="${c}"/>`;
    }).join("");
  };
  const etoile = (x, y, r, c) => {
    const pts = Array.from({ length: 10 }, (_, i) => {
      const a = (Math.PI * i) / 5 - Math.PI / 2;
      const d = i % 2 ? r * 0.4 : r;
      return `${(x + d * Math.cos(a)).toFixed(1)},${(y + d * Math.sin(a)).toFixed(1)}`;
    });
    return `<polygon points="${pts.join(" ")}" fill="${c}"/>`;
  };
  const DRAPEAUX = {
    FR: bandes("v", ["#002395", "#FFFFFF", "#ED2939"]),
    IT: bandes("v", ["#009246", "#FFFFFF", "#CE2B37"]),
    IE: bandes("v", ["#169B62", "#FFFFFF", "#FF883E"]),
    BE: bandes("v", ["#000000", "#FAE042", "#ED2939"]),
    ES: bandes("h", ["#AA151B", "#F1BF00", "#AA151B"], [1, 2, 1]),
    DE: bandes("h", ["#000000", "#DD0000", "#FFCE00"]),
    NL: bandes("h", ["#AE1C28", "#FFFFFF", "#21468B"]),
    LU: bandes("h", ["#ED2939", "#FFFFFF", "#00A1DE"]),
    AT: bandes("h", ["#ED2939", "#FFFFFF", "#ED2939"]),
    BG: bandes("h", ["#FFFFFF", "#00966E", "#D62612"]),
    EE: bandes("h", ["#0072CE", "#000000", "#FFFFFF"]),
    LV: bandes("h", ["#9E3039", "#FFFFFF", "#9E3039"], [2, 1, 2]),
    LT: bandes("h", ["#FDB913", "#006A44", "#C1272D"]),
    HR: bandes("h", ["#FF0000", "#FFFFFF", "#171796"]) + '<rect x="9.5" y="4.5" width="5" height="6" fill="#FF0000" stroke="#FFFFFF" stroke-width="0.8"/>',
    SI: bandes("h", ["#FFFFFF", "#005DA4", "#ED1C24"]) + '<rect x="4" y="3" width="4" height="5" rx="1.5" fill="#005DA4" stroke="#ED1C24" stroke-width="0.6"/>',
    SK: bandes("h", ["#FFFFFF", "#0B4EA2", "#EE1C25"]) + '<rect x="4.5" y="4" width="6" height="8" rx="2" fill="#EE1C25" stroke="#FFFFFF" stroke-width="0.8"/>',
    PT: bandes("v", ["#006600", "#FF0000"], [2, 3]) + '<circle cx="9.6" cy="8" r="2.8" fill="#FFFFFF" stroke="#FFCC00" stroke-width="1.2"/>',
    FI: '<rect width="24" height="16" fill="#FFFFFF"/><path d="M8.5,0 V16 M0,8 H24" stroke="#002F6C" stroke-width="4"/>',
    GR: bandes("h", ["#0D5EAF", "#FFFFFF", "#0D5EAF", "#FFFFFF", "#0D5EAF", "#FFFFFF", "#0D5EAF", "#FFFFFF", "#0D5EAF"]) + '<rect width="8.9" height="8.9" fill="#0D5EAF"/><path d="M4.45,0 V8.9 M0,4.45 H8.9" stroke="#FFFFFF" stroke-width="1.8"/>',
    CY: '<rect width="24" height="16" fill="#FFFFFF"/><path d="M6,7.5 L18,3.5 L14.5,9 Q10,10.5 6,7.5" fill="#D57800"/><path d="M8,11.5 Q12,14.5 16,11.5" fill="none" stroke="#4E5B31" stroke-width="1.2"/>',
    MT: bandes("v", ["#FFFFFF", "#CF142B"]) + '<path d="M4.5,1.5 V6 M2.25,3.75 H6.75" stroke="#8A9296" stroke-width="1.4"/>',
    SN: bandes("v", ["#00853F", "#FDEF42", "#E31B23"]) + etoile(12, 8, 2.8, "#00853F"),
    CI: bandes("v", ["#F77F00", "#FFFFFF", "#009E60"]),
    ML: bandes("v", ["#14B53A", "#FCD116", "#CE1126"]),
    GN: bandes("v", ["#CE1126", "#FCD116", "#009460"]),
    BJ: bandes("h", ["#FCD116", "#E8112D"]) + '<rect width="9.6" height="16" fill="#008751"/>',
    TG: bandes("h", ["#006A4E", "#FFCE00", "#006A4E", "#FFCE00", "#006A4E"]) + '<rect width="9.6" height="9.6" fill="#D21034"/>' + etoile(4.8, 4.8, 3, "#FFFFFF"),
    BF: bandes("h", ["#EF2B2D", "#009E49"]) + etoile(12, 8, 3.2, "#FCD116"),
    NE: bandes("h", ["#E05206", "#FFFFFF", "#0DB02B"]) + '<circle cx="12" cy="8" r="2" fill="#E05206"/>',
    GW: bandes("h", ["#FCD116", "#009E49"]) + '<rect width="8" height="16" fill="#CE1126"/>' + etoile(4, 8, 2.8, "#000000"),
    CM: bandes("v", ["#007A5E", "#CE1126", "#FCD116"]) + etoile(12, 8, 2.8, "#FCD116"),
    GA: bandes("h", ["#009E60", "#FCD116", "#3A75C4"]),
    CG: '<rect width="24" height="16" fill="#FBDE4A"/><polygon points="0,0 16,0 0,16" fill="#009543"/><polygon points="24,0 24,16 8,16" fill="#DC241F"/>',
    TD: bandes("v", ["#002664", "#FECB00", "#C60C30"]),
    CF: bandes("h", ["#003082", "#FFFFFF", "#289728", "#FFCE00"]) + '<rect x="10" width="4" height="16" fill="#D21034"/>' + etoile(4, 2, 1.8, "#FFCE00"),
    GQ: bandes("h", ["#3E9A00", "#FFFFFF", "#E32118"]) + '<polygon points="0,0 5,8 0,16" fill="#0073CE"/>',
    CD: '<rect width="24" height="16" fill="#007FFF"/><path d="M0,16 L24,0" stroke="#F7D618" stroke-width="5"/><path d="M0,16 L24,0" stroke="#CE1021" stroke-width="3.4"/>' + etoile(4, 4, 2.8, "#F7D618"),
    ST: bandes("h", ["#12AD2B", "#FFCE00", "#12AD2B"], [2, 3, 2]) + '<polygon points="0,0 6,8 0,16" fill="#D21034"/>' + etoile(11, 8, 1.7, "#000000") + etoile(18, 8, 1.7, "#000000")
  };

  /** SVG du drapeau, ou null si le pays n'est pas dessiné ici. */
  function drapeau(pays, classes = "inline-block w-5 h-3.5 rounded-[2px] shrink-0 shadow-xs") {
    const dessin = Object.prototype.hasOwnProperty.call(DRAPEAUX, pays) ? DRAPEAUX[pays] : null;
    return dessin ? `<svg class="${classes}" viewBox="0 0 24 16" aria-hidden="true">${dessin}</svg>` : null;
  }

  function demarrer(win) {
    const doc = win.document;
    // Copies /fr/, /de/... : les noms sont déjà dans le HTML.
    if (doc.documentElement.hasAttribute("data-lang-fixed")) return;
    let demande = 0;
    const traduire = () => {
      const n = ++demande;
      chargerNoms((doc.documentElement.lang || "fr").slice(0, 2)).then((noms) => {
        if (!noms || n !== demande) return;
        ecrireNoms(doc, noms);
        if (typeof win.xaalyaRefreshRatesI18n === "function") win.xaalyaRefreshRatesI18n();
      });
    };
    new MutationObserver(traduire).observe(doc.documentElement, { attributes: true, attributeFilter: ["lang"] });
    traduire();
  }

  return { ZONES, ANNEES_COUT, COUT_RPW, BORNES, facteurCout, applyCountryFxAdjustment, aDonneeCout, paysChoisi, choisir, chargerNoms, ecrireNoms, drapeau, demarrer };
});
