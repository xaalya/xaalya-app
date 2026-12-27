/* xaalyaData.js : Socle de donnees & reperes bancaires / SWIFT pour XaalyaData */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.XaalyaData = api;
  }
})(typeof window !== "undefined" ? window : this, function () {
  const FIXED_CFA_PER_EUR = 655.957;

  // Coût banque / SWIFT par palier (part du montant), calculé hors du site. Ce fichier est public : il
  // ne contient que des résultats, jamais la formule. La même table est vérifiée par data-model.test.js.
  const PALIERS = [500, 1000, 5000, 10000];
  const COUTS_PAR_PALIER = {
    "EUR->MAD": [0.0556083, 0.0392, 0.0253205, 0.0233752],
    "EUR->RWF": [0.0640083, 0.0476, 0.0337205, 0.0317752],
    "EUR->XAF": [0.0612083, 0.0448, 0.0309205, 0.0289752],
    "EUR->XOF": [0.0598083, 0.0434, 0.0295205, 0.0275752],
    "EUR->ZAR": [0.0528083, 0.0364, 0.0225205, 0.0205752],
    "GBP->GHS": [0.0689083, 0.0525, 0.0386205, 0.0366752],
    "GBP->NGN": [0.0682083, 0.0518, 0.0379205, 0.0359752],
    "GBP->XOF": [0.0633083, 0.0469, 0.0330205, 0.0310752],
    "USD->KES": [0.0626083, 0.0462, 0.0323205, 0.0303752],
    "USD->NGN": [0.0668083, 0.0504, 0.0365205, 0.0345752],
    "USD->TZS": [0.0654083, 0.049, 0.0351205, 0.0331752],
    "USD->UGX": [0.0647083, 0.0483, 0.0344205, 0.0324752],
    "USD->XOF": [0.0626083, 0.0462, 0.0323205, 0.0303752]
  };
  const COUTS_DEFAUT = [0.0640083, 0.0476, 0.0337205, 0.0317752];

  // Entre deux paliers, interpolation ; hors des paliers, le plus proche.
  function coutBancaire(corridorKey, montant) {
    const couts = COUTS_PAR_PALIER[corridorKey] || COUTS_DEFAUT;
    const i = PALIERS.findIndex((p) => montant <= p);
    if (i === 0) return couts[0];
    if (i === -1) return couts[couts.length - 1];
    const part = Math.log(montant / PALIERS[i - 1]) / Math.log(PALIERS[i] / PALIERS[i - 1]);
    return couts[i - 1] + (couts[i] - couts[i - 1]) * part;
  }

  const SWIFT_BENCHMARKS = {
    "EUR->XOF": {
      corridor: "EUR->XOF",
      label: "Banques / SWIFT (Repere interbancaire)",
      spreadHalfWidth: 0.015,
      fixedFeeHint: "15 EUR - 35 EUR (frais emetteur + correspondants)",
      settlementDays: "2 a 5 jours ouvres"
    },
    "EUR->XAF": {
      corridor: "EUR->XAF",
      label: "Banques / SWIFT (Repere interbancaire)",
      spreadHalfWidth: 0.015,
      fixedFeeHint: "15 EUR - 35 EUR (frais emetteur + correspondants)",
      settlementDays: "2 a 5 jours ouvres"
    },
    "USD->NGN": {
      corridor: "USD->NGN",
      label: "Banques / SWIFT (Repere interbancaire)",
      spreadHalfWidth: 0.020,
      fixedFeeHint: "20 USD - 45 USD (correspondants et change)",
      settlementDays: "2 a 5 jours ouvres"
    },
    "GBP->NGN": {
      corridor: "GBP->NGN",
      label: "Banques / SWIFT (Repere interbancaire)",
      spreadHalfWidth: 0.021,
      fixedFeeHint: "15 GBP - 35 GBP (correspondants et liquidite NGN)",
      settlementDays: "2 a 5 jours ouvres"
    },
    "USD->XOF": {
      corridor: "USD->XOF",
      label: "Banques / SWIFT (Repere interbancaire)",
      spreadHalfWidth: 0.016,
      fixedFeeHint: "20 USD - 40 USD (correspondants et change EUR/USD)",
      settlementDays: "2 a 5 jours ouvres"
    },
    "GBP->XOF": {
      corridor: "GBP->XOF",
      label: "Banques / SWIFT (Repere interbancaire)",
      spreadHalfWidth: 0.017,
      fixedFeeHint: "15 GBP - 35 GBP (correspondants et change EUR/GBP)",
      settlementDays: "2 a 5 jours ouvres"
    },
    "EUR->MAD": {
      corridor: "EUR->MAD",
      label: "Banques / SWIFT (Repere interbancaire)",
      spreadHalfWidth: 0.014,
      fixedFeeHint: "15 EUR - 30 EUR (frais emetteur + correspondants)",
      settlementDays: "2 a 4 jours ouvres"
    },
    "USD->KES": {
      corridor: "USD->KES",
      label: "Banques / SWIFT (Repere interbancaire)",
      spreadHalfWidth: 0.016,
      fixedFeeHint: "20 USD - 40 USD (correspondants et change)",
      settlementDays: "2 a 5 jours ouvres"
    },
    "GBP->GHS": {
      corridor: "GBP->GHS",
      label: "Banques / SWIFT (Repere interbancaire)",
      spreadHalfWidth: 0.022,
      fixedFeeHint: "15 GBP - 35 GBP (correspondants et liquidite GHS)",
      settlementDays: "2 a 5 jours ouvres"
    },
    "EUR->ZAR": {
      corridor: "EUR->ZAR",
      label: "Banques / SWIFT (Repere interbancaire)",
      spreadHalfWidth: 0.013,
      fixedFeeHint: "15 EUR - 30 EUR (frais emetteur + correspondants)",
      settlementDays: "1 a 4 jours ouvres"
    },
    "USD->TZS": {
      corridor: "USD->TZS",
      label: "Banques / SWIFT (Repere interbancaire)",
      spreadHalfWidth: 0.018,
      fixedFeeHint: "20 USD - 40 USD (correspondants et change)",
      settlementDays: "2 a 5 jours ouvres"
    },
    "USD->UGX": {
      corridor: "USD->UGX",
      label: "Banques / SWIFT (Repere interbancaire)",
      spreadHalfWidth: 0.018,
      fixedFeeHint: "20 USD - 40 USD (correspondants et change)",
      settlementDays: "2 a 5 jours ouvres"
    },
    "EUR->RWF": {
      corridor: "EUR->RWF",
      label: "Banques / SWIFT (Repere interbancaire)",
      spreadHalfWidth: 0.017,
      fixedFeeHint: "15 EUR - 35 EUR (correspondants et change)",
      settlementDays: "2 a 5 jours ouvres"
    }
  };

  const DEFAULT_SWIFT_BENCHMARK = {
    corridor: "DEFAULT",
    label: "Banques / SWIFT (Repere interbancaire)",
    baseCostRatio: 0.068,
    spreadHalfWidth: 0.018,
    fixedFeeHint: "Variable selon banque et correspondants",
    settlementDays: "2 a 5 jours ouvres"
  };

  function extractCurrencyCode(rawVal) {
    if (!rawVal) return "";
    const match = String(rawVal).toUpperCase().match(/\b[A-Z]{3}\b/);
    return match ? match[0] : String(rawVal).trim().toUpperCase();
  }

  function getReferenceRate(source, target, ratesData) {
    const src = extractCurrencyCode(source) || "EUR";
    const tgt = extractCurrencyCode(target) || "XOF";
    if (src === tgt) return 1;
    if (src === "EUR" && (tgt === "XOF" || tgt === "XAF")) {
      return FIXED_CFA_PER_EUR;
    }

    const ratesObj = ratesData && typeof ratesData.rates === "object" ? ratesData.rates : null;
    if (ratesObj) {
      const baseCode = extractCurrencyCode(ratesData.base || "EUR") || "EUR";
      const srcRate = src === baseCode ? 1 : Number(ratesObj[src]);
      const tgtRate = tgt === baseCode ? 1 : Number(ratesObj[tgt]);
      if (Number.isFinite(srcRate) && srcRate > 0 && Number.isFinite(tgtRate) && tgtRate > 0) {
        return tgtRate / srcRate;
      }
    }

    return 1;
  }

  function getSwiftBenchmark(corridorKey) {
    return SWIFT_BENCHMARKS[corridorKey] || {
      ...DEFAULT_SWIFT_BENCHMARK,
      corridor: corridorKey || "DEFAULT"
    };
  }

  function computeBankBenchmark({ source, target, amount, ratesData, bestConsumerNet = null }) {
    const src = extractCurrencyCode(source) || "EUR";
    const tgt = extractCurrencyCode(target) || "XOF";
    const amt = Math.max(1, Number(amount || 0));
    const corridorKey = `${src}->${tgt}`;
    const bench = getSwiftBenchmark(corridorKey);
    const refRate = getReferenceRate(src, tgt, ratesData);

    const effectiveCostRatio = coutBancaire(corridorKey, amt);

    const netCentral = amt * refRate * (1 - effectiveCostRatio);
    const netMin = amt * refRate * (1 - Math.min(0.30, effectiveCostRatio + bench.spreadHalfWidth));
    const netMax = amt * refRate * (1 - Math.max(0.005, effectiveCostRatio - bench.spreadHalfWidth));

    const deltaVsBestConsumer =
      typeof bestConsumerNet === "number" && Number.isFinite(bestConsumerNet)
        ? bestConsumerNet - netCentral
        : null;

    return {
      corridor: corridorKey,
      source: src,
      target: tgt,
      amount: amt,
      refRate,
      label: bench.label,
      effectiveCostPct: Number((effectiveCostRatio * 100).toFixed(2)),
      netCentral,
      netMin,
      netMax,
      deltaVsBestConsumer,
      fixedFeeHint: bench.fixedFeeHint,
      settlementDays: bench.settlementDays
    };
  }

  
  function buildFxSnapshot({ source, target, ratesData, amount = 1000 }) {
    const src = extractCurrencyCode(source) || "EUR";
    const tgt = extractCurrencyCode(target) || "XOF";
    const pivotCurrency = extractCurrencyCode(ratesData && ratesData.base) || "EUR";
    const ratesObj = ratesData && typeof ratesData.rates === "object" ? ratesData.rates : {};

    const pivotToSourceRate = src === pivotCurrency
      ? 1
      : (Number.isFinite(Number(ratesObj[src])) && Number(ratesObj[src]) > 0 ? Number(ratesObj[src]) : null);

    const pivotToTargetRate = tgt === pivotCurrency
      ? 1
      : (Number.isFinite(Number(ratesObj[tgt])) && Number(ratesObj[tgt]) > 0 ? Number(ratesObj[tgt]) : null);

    const midMarketCrossRate = getReferenceRate(src, tgt, ratesData);
    const hasRatesPayload = Boolean(ratesData && typeof ratesData.rates === "object");
    const rateSourceLabel = ratesData && ratesData.source
      ? String(ratesData.source)
      : (hasRatesPayload ? "rates.json / fallback" : "fallback");
    const timestamp = ratesData && (ratesData.timestamp || ratesData.updatedAt || ratesData.date)
      ? String(ratesData.timestamp || ratesData.updatedAt || ratesData.date)
      : null;

    const bench = computeBankBenchmark({ source: src, target: tgt, amount, ratesData });
    const impliedNetRate = amount > 0 ? bench.netCentral / amount : midMarketCrossRate;
    const spreadRatio = midMarketCrossRate > 0 ? (midMarketCrossRate - impliedNetRate) / midMarketCrossRate : 0;
    const spreadPct = Number((spreadRatio * 100).toFixed(2));
    const spreadBps = Math.round(spreadRatio * 10000);

    return {
      pivotCurrency,
      source: src,
      target: tgt,
      pivotToSourceRate,
      pivotToTargetRate,
      midMarketCrossRate,
      impliedNetRate,
      spreadPct,
      spreadBps,
      rateSourceLabel,
      timestamp
    };
  }

  function buildDegressivityCurve({ source, target, ratesData, tiers = PALIERS }) {
    const src = extractCurrencyCode(source) || "EUR";
    const tgt = extractCurrencyCode(target) || "XOF";
    const midRate = getReferenceRate(src, tgt, ratesData);

    return tiers.map((tierAmount) => {
      const b = computeBankBenchmark({
        source: src,
        target: tgt,
        amount: tierAmount,
        ratesData
      });
      const impliedRate = tierAmount > 0 ? b.netCentral / tierAmount : midRate;
      const spreadBps = midRate > 0 ? Math.round(((midRate - impliedRate) / midRate) * 10000) : 0;
      return {
        amount: tierAmount,
        effectiveCostPct: b.effectiveCostPct,
        spreadBps,
        netCentral: b.netCentral
      };
    });
  }

  
  const CORRIDOR_PROFILES = {
    "EUR->XOF": {
      fxRegime: "Parité fixe (Zone CFA : 655,957 XOF/EUR)",
      payoutMethods: ["Mobile Money", "Compte bancaire", "Cash pickup"],
      digitalCostFactor: 0.34,
      digitalSettlement: "Instantané à 24 h ouvrées"
    },
    "EUR->XAF": {
      fxRegime: "Parité fixe (Zone CEMAC : 655,957 XAF/EUR)",
      payoutMethods: ["Compte bancaire", "Mobile Money", "Cash pickup"],
      digitalCostFactor: 0.38,
      digitalSettlement: "Instantané à 24 h ouvrées"
    },
    "USD->NGN": {
      fxRegime: "Change flottant / liquidité locale NGN",
      payoutMethods: ["Compte bancaire", "Mobile wallet", "Cash pickup"],
      digitalCostFactor: 0.42,
      digitalSettlement: "Quelques minutes à 1 jour ouvré"
    },
    "GBP->NGN": {
      fxRegime: "Change flottant / liquidité locale NGN",
      payoutMethods: ["Compte bancaire", "Mobile wallet", "Cash pickup"],
      digitalCostFactor: 0.42,
      digitalSettlement: "Quelques minutes à 1 jour ouvré"
    },
    "USD->XOF": {
      fxRegime: "Croisé USD/EUR + parité fixe XOF",
      payoutMethods: ["Mobile Money", "Compte bancaire", "Cash pickup"],
      digitalCostFactor: 0.38,
      digitalSettlement: "Instantané à 24 h ouvrées"
    },
    "GBP->XOF": {
      fxRegime: "Croisé GBP/EUR + parité fixe XOF",
      payoutMethods: ["Mobile Money", "Compte bancaire", "Cash pickup"],
      digitalCostFactor: 0.38,
      digitalSettlement: "Instantané à 24 h ouvrées"
    },
    "EUR->MAD": {
      fxRegime: "Panier géré (EUR/USD) : MAD",
      payoutMethods: ["Compte bancaire", "Cash pickup", "Wallet"],
      digitalCostFactor: 0.36,
      digitalSettlement: "Instantané à 24 h ouvrées"
    },
    "USD->KES": {
      fxRegime: "Change flottant géré : KES",
      payoutMethods: ["Mobile Money (M-Pesa)", "Compte bancaire", "Cash pickup"],
      digitalCostFactor: 0.35,
      digitalSettlement: "Instantané à 24 h ouvrées"
    },
    "GBP->GHS": {
      fxRegime: "Change flottant / liquidité locale GHS",
      payoutMethods: ["Mobile Money", "Compte bancaire", "Cash pickup"],
      digitalCostFactor: 0.44,
      digitalSettlement: "Quelques minutes à 1 jour ouvré"
    },
    "EUR->ZAR": {
      fxime: "Change flottant liquide : ZAR",
      payoutMethods: ["Compte bancaire", "Instant EFT / Wallet"],
      digitalCostFactor: 0.33,
      digitalSettlement: "Instantané à 24 h ouvrées"
    },
    "USD->TZS": {
      fxRegime: "Change flottant : TZS",
      payoutMethods: ["Mobile Money", "Compte bancaire", "Cash pickup"],
      digitalCostFactor: 0.39,
      digitalSettlement: "Instantané à 24 h ouvrées"
    },
    "USD->UGX": {
      fxRegime: "Change flottant : UGX",
      payoutMethods: ["Mobile Money", "Compte bancaire", "Cash pickup"],
      digitalCostFactor: 0.39,
      digitalSettlement: "Instantané à 24 h ouvrées"
    },
    "EUR->RWF": {
      fxRegime: "Change flottant géré : RWF",
      payoutMethods: ["Mobile Money", "Compte bancaire", "Cash pickup"],
      digitalCostFactor: 0.38,
      digitalSettlement: "Instantané à 24 h ouvrées"
    }
  };

  const DEFAULT_CORRIDOR_PROFILE = {
    fxRegime: "Change de marché / liquidité corridor",
    payoutMethods: ["Compte bancaire", "Mobile Money", "Cash pickup"],
    digitalCostFactor: 0.38,
    digitalSettlement: "Instantané à 24 h ouvrées"
  };

  function getCorridorProfile(corridorKey) {
    const raw = CORRIDOR_PROFILES[corridorKey] || DEFAULT_CORRIDOR_PROFILE;
    return {
      fxRegime: raw.fxRegime || DEFAULT_CORRIDOR_PROFILE.fxRegime,
      payoutMethods: Array.isArray(raw.payoutMethods) ? raw.payoutMethods : DEFAULT_CORRIDOR_PROFILE.payoutMethods,
      digitalCostFactor: typeof raw.digitalCostFactor === "number" ? raw.digitalCostFactor : DEFAULT_CORRIDOR_PROFILE.digitalCostFactor,
      digitalSettlement: raw.digitalSettlement || DEFAULT_CORRIDOR_PROFILE.digitalSettlement
    };
  }

  function buildChannelComparison({ source, target, amount, ratesData }) {
    const src = extractCurrencyCode(source) || "EUR";
    const tgt = extractCurrencyCode(target) || "XOF";
    const amt = Math.max(1, Number(amount || 1000));
    const corridorKey = `${src}->${tgt}`;
    const bench = computeBankBenchmark({ source: src, target: tgt, amount: amt, ratesData });
    const profile = getCorridorProfile(corridorKey);

    const digitalCostRatio = Math.max(0.006, Math.min(0.08, (bench.effectiveCostPct / 100) * profile.digitalCostFactor));
    const digitalEstimatedCostPct = Number((digitalCostRatio * 100).toFixed(2));
    const digitalEstimatedNet = amt * bench.refRate * (1 - digitalCostRatio);

    const deltaVsDigitalPct = Number((bench.effectiveCostPct - digitalEstimatedCostPct).toFixed(2));
    const deltaVsDigitalAmount = digitalEstimatedNet - bench.netCentral;

    return {
      corridor: corridorKey,
      fxRegime: profile.fxRegime,
      payoutMethods: profile.payoutMethods,
      bankEffectiveCostPct: bench.effectiveCostPct,
      bankNetCentral: bench.netCentral,
      bankSettlement: bench.settlementDays,
      digitalEstimatedCostPct,
      digitalEstimatedNet,
      digitalSettlement: profile.digitalSettlement,
      deltaVsDigitalPct,
      deltaVsDigitalAmount
    };
  }

  
  
  const INSTITUTIONAL_SOURCES = {
    bad: {
      id: "BAD",
      name: "Banque Africaine de Développement (BAD)",
      scope: "Séries macroéconomiques & financières panafricaines harmonisées (calibration Chow-Lin & comparaison inter-zones)"
    },
    bceao: {
      id: "BCEAO",
      name: "Banque Centrale des États de l'Afrique de l'Ouest (BCEAO)",
      scope: "Référentiel monétaire zone UEMOA (XOF), parité fixe 655,957 XOF/EUR & contrôle des cours de référence"
    },
    beac: {
      id: "BEAC",
      name: "Banque des États de l'Afrique Centrale (BEAC)",
      scope: "Référentiel monétaire zone CEMAC (XAF), parité fixe 655,957 XAF/EUR & contrôle des cours de référence"
    }
  };

  function getInstitutionalAnchors(source, target) {
    const s = extractCurrencyCode(source);
    const t = extractCurrencyCode(target);
    const anchors = [INSTITUTIONAL_SOURCES.bad];
    const regimeNotes = ["Ancrage panafricain BAD (variables auxiliaires macro & cohérence inter-couloirs)"];

    if (s === "XOF" || t === "XOF") {
      anchors.push(INSTITUTIONAL_SOURCES.bceao);
      regimeNotes.push("Zone UEMOA / BCEAO : parité fixe 655,957 XOF/EUR");
    }
    if (s === "XAF" || t === "XAF") {
      anchors.push(INSTITUTIONAL_SOURCES.beac);
      regimeNotes.push("Zone CEMAC / BEAC : parité fixe 655,957 XAF/EUR");
    }

    return {
      institutions: anchors,
      creditedNames: anchors.map((a) => a.id),
      regimeNotes
    };
  }

  function buildGovernanceMetadata({ source, target, ratesData }) {
    const src = extractCurrencyCode(source) || "EUR";
    const tgt = extractCurrencyCode(target) || "XOF";
    const corridorKey = `${src}->${tgt}`;
    const isFallback = Boolean(!ratesData || ratesData.__isFallback === true);
    const freshnessStatus = isFallback ? "fallback" : "live";

    return {
      schemaVersion: "1.3",
      freshnessStatus,
      freshnessLabel: isFallback ? "Repli secours (fallback)" : "En direct (rates.json)",
      privacyMode: "zero-trace",
      institutionalAnchors: getInstitutionalAnchors(source, target).creditedNames,
        institutionalDetails: getInstitutionalAnchors(source, target).regimeNotes,
        modelAssumptions: {
        methodology: "Chow-Lin econometric estimation + SWIFT corridor benchmarks",
        paliers: PALIERS,
        fixedCfaPerEur: FIXED_CFA_PER_EUR,
        corridor: corridorKey
      }
    };
  }

  
  function computeAllCorridors({ amount = 1000, ratesData } = {}) {
    const keys = Object.keys(SWIFT_BENCHMARKS || {});
    return keys.map((corridorKey) => {
      const [source, target] = corridorKey.split("->");
      const b = computeBankBenchmark({ source, target, amount, ratesData });
      return {
        corridor: corridorKey,
        source,
        target,
        refRate: b.refRate,
        effectiveCostPct: b.effectiveCostPct,
        netCentral: b.netCentral,
        netMin: b.netMin,
        netMax: b.netMax,
        settlementDays: b.settlementDays,
        fixedFeeHint: b.fixedFeeHint
      };
    });
  }

  return {
    FIXED_CFA_PER_EUR,
    INSTITUTIONAL_SOURCES,
    getInstitutionalAnchors,
    SWIFT_BENCHMARKS,
    PALIERS,
    extractCurrencyCode,
    getReferenceRate,
    getSwiftBenchmark,
    computeBankBenchmark,
    buildFxSnapshot,
    buildDegressivityCurve,
    getCorridorProfile,
    buildChannelComparison,
    buildGovernanceMetadata,
    computeAllCorridors,
    computeNeoTechEstimates
  };
});

// --- Chow-Lin H2 Calibration Hook (2026-11-29) ---

  function computeNeoTechEstimates({ source, target, amount, liveRefRate = null, ratesData = null } = {}) {
    const srcCode = String(source || "").toUpperCase();
    const tgtCode = String(target || "").toUpperCase();
    const corridor = srcCode + "/" + tgtCode;
    const amt = Number(amount);
    const estFn = (__chowlinH2 && typeof __chowlinH2.estimateNeoTechNet === "function")
      ? __chowlinH2.estimateNeoTechNet
      : null;

    let refRate = Number(liveRefRate);
    if (!Number.isFinite(refRate) || refRate <= 1) {
      if ((!Number.isFinite(refRate) || refRate <= 0) && __chowlinH2 && __chowlinH2.CHOWLIN_H2_PARAMS && __chowlinH2.CHOWLIN_H2_PARAMS.corridors && __chowlinH2.CHOWLIN_H2_PARAMS.corridors[corridor]) {
        refRate = Number(__chowlinH2.CHOWLIN_H2_PARAMS.corridors[corridor].ref_rate);
      }
    }

    const operators = ["lemfi", "nala", "taptapsend", "sendwave", "paysend"];
    const paramsObj = (__chowlinH2 && __chowlinH2.CHOWLIN_H2_PARAMS) ? __chowlinH2.CHOWLIN_H2_PARAMS : {};
    const corrCfg = (paramsObj.corridors && paramsObj.corridors[corridor]) ? paramsObj.corridors[corridor] : null;

    return operators.map((op) => {
      const opCfg = (corrCfg && corrCfg.operators && corrCfg.operators[op]) ? corrCfg.operators[op] : null;
      const defaultOp = (paramsObj.defaults_by_operator && paramsObj.defaults_by_operator[op]) ? paramsObj.defaults_by_operator[op] : { alpha_src: 0 };
      const alphaSrc = opCfg ? opCfg.alpha_src : defaultOp.alpha_src;
      const rawSourceSum = amt + Number(alphaSrc || 0);
      const clampedSourceAmount = Math.max(0, rawSourceSum);
      const isClamped = rawSourceSum <= 0;
      const isCalibratedCorridor = Boolean(opCfg);
      const netEstimated = estFn
        ? estFn(corridor, op, amt, Number.isFinite(refRate) && refRate > 0 ? refRate : null, paramsObj)
        : (Number.isFinite(refRate) && refRate > 0 ? refRate * clampedSourceAmount : null);
      const effectiveRate = (Number.isFinite(netEstimated) && amt > 0) ? (netEstimated / amt) : null;

      return {
        corridor,
        source: srcCode,
        target: tgtCode,
        operator: op,
        amount: amt,
        alphaSrc: Number(alphaSrc || 0),
        netEstimated,
        effectiveRate,
        refRate: Number.isFinite(refRate) && refRate > 0 ? refRate : null,
        clampedSourceAmount,
        isClamped,
        isCalibratedCorridor
      };
    });
  }

const __chowlinH2 = (typeof require === "function")
  ? (() => { try { return require("./chowlin_h2_params.js"); } catch (_) { return globalThis.XaalyaChowLinH2 || null; } })()
  : (globalThis.XaalyaChowLinH2 || null);
if (__chowlinH2) {
  if (typeof module === "object" && module.exports) {
    module.exports.chowlinH2 = __chowlinH2;
  }
}
