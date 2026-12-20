(function (global) {
  const STORE_CATEGORIES = [
    { id: "all", label: "Toutes les solutions" },
    { id: "besoins_courants", label: "Besoins courants" },
    { id: "banque_assurance", label: "Banque & Assurance" },
    { id: "immobilier", label: "Immobilier au pays" },
    { id: "compagnies_aeriennes", label: "Compagnies aériennes" },
    { id: "agences_voyage", label: "Agences de voyage" },
    { id: "education_financiere", label: "Éducation financière & Développement personnel" }
  ];

  const DEFAULT_CATALOG = [
    {
      id: "besoins-sante-pharmacie",
      title: "Santé & Pharmacie Famille",
      category: "besoins_courants",
      subVertical: "sante_pharmacie",
      actorType: "Partenaires Santé (KimboCare, Susu, COMESO, Manje Health, DiaspoCare)",
      painPoint: "Flécher l'aide médicale vers les soins et pharmacies sans risque de détournement",
      corridors: ["EUR/XOF", "EUR/XAF", "USD/NGN", "GBP/KES", "GBP/GHS", "EUR/NGN"],
      ticketIndicatif: "CPA / Partage revenus",
      monetizationStage: "level_1_demand_capture",
      placement: "store_only",
      cashOutAllowed: false,
      targetUrl: "https://www.kimbocare.com/",
        partners: [
          { id: "kimbocare", name: "KimboCare", url: "https://www.kimbocare.com/" },
          { id: "susu", name: "Susu", url: "https://www.susu.fr" },
          { id: "comeso", name: "COMESO", url: "https://mycomeso.com/" },
          { id: "manje-health", name: "Manje Health", url: "https://www.manjehealth.com" },
          { id: "diaspocare", name: "DiaspoCare", url: "https://diaspocare.com" }
        ],
      badge: "Soins & Pharmacie",
      description: "Accès aux packs soins, santé et couverture familiale auprès d'acteurs dédiés à la diaspora."
    },
    {
      id: "besoins-bons-courses-energie",
      title: "Bons Courses, Eau & Électricité",
      category: "besoins_courants",
      subVertical: "bons_factures",
      actorType: "Agrégateurs Bons & Factures (Reloadly, Ding, Bitrefill)",
      painPoint: "Couvrir l'essentiel (alimentation, eau, électricité) via des bons non convertibles en cash",
      corridors: ["EUR/XOF", "EUR/XAF", "USD/XOF", "USD/NGN", "GBP/GHS", "EUR/NGN"],
      ticketIndicatif: "Commission sur volume",
      monetizationStage: "level_1_demand_capture",
      placement: "store_only",
      cashOutAllowed: false,
      targetUrl: "https://xaalya.com/#besoins-bons-courses-energie",
      badge: "Non convertible en cash",
      description: "Bons d'achat affectés et recharges prépayées acheminés via des agrégateurs partenaires."
    },
    {
      id: "besoins-sim-connectivite-afrique",
      title: "SIM & Connectivité Afrique (Data / eSIM)",
      category: "besoins_courants",
      subVertical: "sim_connectivite",
      actorType: "Connectivité Mobile (Airalo, Holafly, Nomad)",
      painPoint: "Garder une connexion data fiable au pays sans frais d'itinérance excessifs",
      corridors: ["ALL"],
      ticketIndicatif: "10 % à 20 % par vente",
      monetizationStage: "level_1_demand_capture",
      placement: "store_only",
      cashOutAllowed: false,
      targetUrl: "https://xaalya.com/#besoins-sim-connectivite-afrique",
      badge: "Data & eSIM",
      description: "Comparaison rapide du coût par Go selon le pays de destination et accès direct aux offres."
    },
    {
      id: "banque-compte-credit-diaspora",
      title: "Compte Diaspora & Financement Immobilier",
      category: "banque_assurance",
      subVertical: "banque",
      actorType: "Banque",
      painPoint: "Ouvrir un compte au pays à distance et financer un bien sans intermédiaire informel",
      corridors: ["EUR/XOF", "EUR/XAF", "USD/NGN", "GBP/GHS", "EUR/MAD", "EUR/NGN"],
      ticketIndicatif: "Épargne & Crédit",
      monetizationStage: "level_1_demand_capture",
      placement: "store_only",
      minAmountTrigger: 2000,
      badge: "Partenaire Bancaire",
      targetUrl: "https://xaalya.com/#banque-diaspora",
      description: "Solutions bancaires dédiées aux non-résidents : compte en devise locale, transfert et crédit habitat."
    },
    {
      id: "assurance-sante-famille-rapatriement",
      title: "Assurance Santé Parents & Rapatriement",
      category: "banque_assurance",
      subVertical: "assurance",
      actorType: "Assurance",
      painPoint: "Protéger ses proches au pays contre les frais hospitaliers imprévus",
      corridors: ["EUR/XOF", "EUR/XAF", "USD/NGN", "GBP/KES", "GBP/GHS", "EUR/NGN"],
      ticketIndicatif: "Dès 19 €/mois",
      monetizationStage: "level_1_demand_capture",
      placement: "store_only",
      badge: "Couverture Famille",
      targetUrl: "https://xaalya.com/#assurance-diaspora",
      description: "Souscription en ligne depuis l'étranger avec prise en charge directe dans les cliniques agréées."
    },
    {
      id: "immobilier-programmes-verifies",
      title: "Programmes Immobiliers & Terrains Titrés",
      category: "immobilier",
      subVertical: "immobilier",
      actorType: "Immobilier",
      painPoint: "Investir dans la pierre au pays avec garanties foncières et suivi d'avancement",
      corridors: ["EUR/XOF", "EUR/XAF", "USD/NGN", "GBP/GHS", "EUR/MAD", "EUR/NGN"],
      ticketIndicatif: "Acquisition & Locatif",
      monetizationStage: "level_1_demand_capture",
      placement: "store_only",
      badge: "Foncier Sécurisé",
      targetUrl: "https://xaalya.com/#immobilier-diaspora",
      description: "Sélection de promoteurs et agences immobilières structurées pour les acheteurs de la diaspora."
    },
    {
      id: "compagnies-aeriennes-vols-directs",
      title: "Vols Directs & Multi-Destinations Diaspora",
      category: "compagnies_aeriennes",
      subVertical: "aerien",
      actorType: "Compagnie aérienne",
      painPoint: "Réserver directement auprès des compagnies desservant votre pays d'origine",
      corridors: ["ALL"],
      ticketIndicatif: "Billets & Bagages Diaspora",
      monetizationStage: "level_1_demand_capture",
      placement: "store_only",
      badge: "Compagnies Régulières",
      targetUrl: "https://xaalya.com/#compagnies-aeriennes",
      description: "Accès direct aux portails des compagnies aériennes opérant entre l'Europe, l'Amérique du Nord et l'Afrique."
    },
    {
      id: "agences-voyage-sejours-famille",
      title: "Agences de Voyage & Conciergerie Séjour",
      category: "agences_voyage",
      subVertical: "voyage",
      actorType: "Agence de voyage",
      painPoint: "Organiser les voyages familiaux, billets flexibles et accueil sur place",
      corridors: ["ALL"],
      ticketIndicatif: "Billets flexibles & Packs",
      monetizationStage: "level_1_demand_capture",
      placement: "store_only",
      badge: "Agences Spécialisées",
      targetUrl: "https://xaalya.com/#agences-voyage",
      description: "Agences spécialisées sur les lignes diaspora avec paiement échelonné et assistance bagages."
    },
    {
      id: "education-financiere-produits-numeriques",
      title: "Éducation financière & Développement personnel",
      category: "education_financiere",
      subVertical: "produits_numeriques",
      actorType: "Produits numériques Xaalya (E-books, Modèles & Mini-formations)",
      painPoint: "Structurer ses investissements, préparer son retour et optimiser ses transferts depuis la diaspora",
      corridors: ["ALL"],
      ticketIndicatif: "Produits numériques",
      monetizationStage: "level_1_demand_capture",
      placement: "store_only",
      badge: "Produits Numériques",
      targetUrl: "https://xaalya.com/#education-financiere",
      description: "Ressources pratiques et formations courtes conçues pour sécuriser vos projets financiers entre la diaspora et le pays d'origine.",
      digitalProducts: [
        {
          group: "E-books et guides pratiques",
          items: [
            "Comment investir au Sénégal depuis la France",
            "Le guide du retour au pays",
            "Créer son business dans la diaspora"
          ]
        },
        {
          group: "Modèles de documents",
          items: [
            "Business plan",
            "Modèles de lettres pour la banque",
            "Plan de trésorerie pour un projet au pays"
          ]
        },
        {
          group: "Mini-formations ou webinaires",
          items: [
            "Comprendre les taux de change en 30 minutes",
            "Optimiser ses transferts d'argent sur l'année"
          ]
        }
      ]
    }
  ];

  const state = {
    items: DEFAULT_CATALOG.slice(),
    category: "all",
    corridor: "ALL",
    query: ""
  };

  function buildPartnerRedirectUrl(item, partner, { corridor = state.corridor, simulatedAmount = null } = {}) {
    const baseUrl = partner && partner.url ? partner.url : item && item.targetUrl;
    if (!baseUrl) return "https://xaalya.com/";
    try {
      const url = new URL(baseUrl);
      url.searchParams.set("utm_source", "xaalya");
      url.searchParams.set("utm_medium", "xaalya_store");
      url.searchParams.set("utm_campaign", item.category);
      url.searchParams.set("utm_content", partner && partner.id ? (item.id + ":" + partner.id) : item.id);
      if (item.subVertical) {
        url.searchParams.set("sub_vertical", item.subVertical);
      }
      if (corridor && corridor !== "ALL" && corridor.includes("/")) {
        const [src, tgt] = corridor.split("/");
        url.searchParams.set("source", src);
        url.searchParams.set("target", tgt);
      }
      const amt = Number(simulatedAmount);
      if (Number.isFinite(amt) && amt > 0) {
        url.searchParams.set("ref_amount", String(amt));
      }
      return url.toString();
    } catch (_) {
      return baseUrl;
    }
  }
  function buildRedirectUrl(item, { corridor = state.corridor, simulatedAmount = null } = {}) {
    if (!item || !item.targetUrl) return "https://xaalya.com/";
    try {
      const url = new URL(item.targetUrl);
      url.searchParams.set("utm_source", "xaalya");
      url.searchParams.set("utm_medium", "xaalya_store");
      url.searchParams.set("utm_campaign", item.category);
      url.searchParams.set("utm_content", item.id);
      if (item.subVertical) {
        url.searchParams.set("sub_vertical", item.subVertical);
      }
      if (corridor && corridor !== "ALL" && corridor.includes("/")) {
        const [src, tgt] = corridor.split("/");
        url.searchParams.set("source", src);
        url.searchParams.set("target", tgt);
      }
      const amt = Number(simulatedAmount);
      if (Number.isFinite(amt) && amt > 0) {
        url.searchParams.set("ref_amount", String(amt));
      }
      return url.toString();
    } catch (_) {
      return item.targetUrl;
    }
  }

  function trackDemandSignal(itemId, { corridor = state.corridor, simulatedAmount = null, partnerId = null, partnerName = null } = {}) {
      const item = state.items.find((i) => i.id === itemId);
      if (!item) return null;

      const matchedPartner = Array.isArray(item.partners)
        ? item.partners.find((pt) => pt.id === partnerId || pt.name === partnerName)
        : null;

      const event = {
        partnerId: partnerId || (matchedPartner ? matchedPartner.id : null),
        partnerName: partnerName || (matchedPartner ? matchedPartner.name : null),
      itemId: item.id,
      category: item.category,
      subVertical: item.subVertical || null,
      actorType: item.actorType,
      corridor: String(corridor || "ALL").toUpperCase(),
      simulatedAmount: Number.isFinite(Number(simulatedAmount)) ? Number(simulatedAmount) : null,
      timestamp: new Date().toISOString()
    };

    try {
      if (typeof global.localStorage !== "undefined") {
        const key = "xaalya_store_demand_signals";
        const prev = JSON.parse(global.localStorage.getItem(key) || "[]");
        prev.push(event);
        global.localStorage.setItem(key, JSON.stringify(prev.slice(-200)));
      }
    } catch (_) {}

    if (typeof global.dispatchEvent === "function" && typeof global.CustomEvent === "function") {
      global.dispatchEvent(new global.CustomEvent("xaalya:store_click", { detail: event }));
    }

    return event;
  }

  function getFilteredItems({ simulatedAmount = null } = {}) {
    const q = String(state.query || "").trim().toLowerCase();
    const corr = String(state.corridor || "ALL").toUpperCase();

    return state.items
      .filter((item) => {
        const matchCat = state.category === "all" || item.category === state.category;
        const matchCorr =
          corr === "ALL" ||
          item.corridors.includes("ALL") ||
          item.corridors.includes(corr);
        const matchQuery =
          !q ||
          item.title.toLowerCase().includes(q) ||
          item.actorType.toLowerCase().includes(q) ||
          item.painPoint.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q);
        return matchCat && matchCorr && matchQuery;
      })
      .map((item) =>
        Object.assign({}, item, {
          resolvedUrl: buildRedirectUrl(item, { corridor: corr, simulatedAmount }),
            resolvedPartners: Array.isArray(item.partners)
              ? item.partners.map((partner) =>
                  Object.assign({}, partner, {
                    resolvedUrl: buildPartnerRedirectUrl(item, partner, { corridor: corr, simulatedAmount })
                  })
                )
              : []
        })
      );
  }

  function setFilter({ category, corridor, query } = {}) {
    if (typeof category === "string") state.category = category;
    if (typeof corridor === "string") state.corridor = corridor.toUpperCase();
    if (typeof query === "string") state.query = query;
    return getFilteredItems();
  }

  function getContextualSuggestions({ corridor = "ALL", amount = null, maxItems = 1 } = {}) {
    const corr = String(corridor || "ALL").toUpperCase();
    const amt = Number(amount);
    const hasAmount = Number.isFinite(amt) && amt > 0;

    return getFilteredItems({ simulatedAmount: hasAmount ? amt : null })
      .filter((item) => {
        if (item.placement !== "contextual_nudge") return false;
        const matchCorr =
          !item.corridors ||
          item.corridors.includes("ALL") ||
          item.corridors.includes(corr);
        if (!matchCorr) return false;
        if (hasAmount && Number.isFinite(Number(item.minAmountTrigger))) {
          return amt >= Number(item.minAmountTrigger);
        }
        return true;
      })
      .slice(0, Math.max(1, Number(maxItems) || 1));
  }

  const XaalyaStore = {
    getCategories: () => STORE_CATEGORIES.slice(),
    getItems: (opts) => getFilteredItems(opts),
    getFilteredItems,
    setFilter,
    buildRedirectUrl,
    trackDemandSignal,
    getContextualSuggestions
  };

  global.XaalyaStore = XaalyaStore;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = XaalyaStore;
  }
})(typeof globalThis !== "undefined" ? globalThis : window);

(function (global) {
  const TELEMETRY_ENDPOINT = "https://xaalya-store-telemetry.xaalya.workers.dev";

  // N'envoie que ce que le worker compte : ni horodatage, ni nom, ni identifiant de visiteur.
  // Le montant est ramené à une tranche par le worker, qui ne le garde pas.
  function sendSignalToWorker(detail) {
    if (!detail || !TELEMETRY_ENDPOINT) return;
    const payload = JSON.stringify({
      itemId: detail.itemId,
      partnerId: detail.partnerId,
      category: detail.category,
      subVertical: detail.subVertical,
      corridor: detail.corridor,
      simulatedAmount: detail.simulatedAmount
    });

    try {
      if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
        const blob = new Blob([payload], { type: "application/json" });
        if (navigator.sendBeacon(TELEMETRY_ENDPOINT, blob)) return;
      }
      if (typeof fetch === "function") {
        fetch(TELEMETRY_ENDPOINT, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: payload,
          keepalive: true,
          mode: "cors"
        }).catch(() => {});
      }
    } catch (_) {}
  }

  if (typeof global.addEventListener === "function") {
    global.addEventListener("xaalya:store_click", function (e) {
      sendSignalToWorker(e && e.detail);
    });
  }
})(typeof globalThis !== "undefined" ? globalThis : window);
