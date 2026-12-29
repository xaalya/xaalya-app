/* xaalyaRates.js : Modèle net journalier (00:00 GMT), taux croisés rates.json & 5 colonnes */
(function () {
  const FIXED_CFA_PER_EUR = 655.957;

  const OPERATOR_PROFILES = [
    { id: "nala", name: "Nala", category: "digital", costOffset: -0.0025, neutralBenchmark: false, url: "https://www.nala.com/" },
    { id: "sendwave", name: "Sendwave", category: "digital", costOffset: -0.0018, neutralBenchmark: false, url: "https://www.sendwave.com/fr" },
    { id: "taptap", name: "Taptap Send", category: "digital", costOffset: -0.0012, neutralBenchmark: false, url: "https://www.taptapsend.com/" },
    { id: "lemfi", name: "Lemfi", category: "digital", costOffset: 0.0000, neutralBenchmark: false, url: "https://lemfi.com/" },
    { id: "paysend", name: "Paysend", category: "digital", costOffset: 0.0012, neutralBenchmark: false, url: "https://paysend.com/" },
    { id: "wise", name: "Wise", category: "digital", costOffset: 0.0020, neutralBenchmark: false, url: "https://wise.com/us/send-money/" },
    { id: "remitly", name: "Remitly", category: "digital", costOffset: 0.0028, neutralBenchmark: false, url: "https://www.remitly.com/us/en/money-transfer" },
    { id: "worldremit", name: "WorldRemit", category: "digital", costOffset: 0.0035, neutralBenchmark: false, url: "https://www.worldremit.com/en-us" },
    { id: "wu", name: "Western Union", category: "traditional", costOffset: -0.0030, neutralBenchmark: false, url: "https://www.westernunion.com/fr/fr/web/send-money.html" },
    { id: "mg", name: "MoneyGram", category: "traditional", costOffset: 0.0000, neutralBenchmark: false, url: "https://www.moneygram.com/us/en" },
    { id: "ria", name: "Ria Money Transfer", category: "traditional", costOffset: 0.0025, neutralBenchmark: false, url: "https://www.riamoneytransfer.com/en-us/" }
  ];

  const OPERATOR_DELIVERY_PROFILES = {"nala":[{"modeKey":"mMobile","delaiKey":"dInstant"},{"modeKey":"mBank","delaiKey":"dFastDelayed"}],"sendwave":[{"modeKey":"mMobile","delaiKey":"dInstant"},{"modeKey":"mBank","delaiKey":"dFastDelayed"}],"taptap":[{"modeKey":"mMobile","delaiKey":"dInstant"},{"modeKey":"mBank","delaiKey":"dFastDelayed"}],"lemfi":[{"modeKey":"mMobile","delaiKey":"dInstant"},{"modeKey":"mBank","delaiKey":"dFastDelayed"}],"paysend":[{"modeKey":"mMobile","delaiKey":"dInstant"},{"modeKey":"mBank","delaiKey":"dFastDelayed"}],"wise":[{"modeKey":"mBank","delaiKey":"dFastDelayed"}],"remitly":[{"modeKey":"mMobile","delaiKey":"dInstant"},{"modeKey":"mBank","delaiKey":"dFastDelayed"},{"modeKey":"mCash","delaiKey":"dFastDelayed"}],"worldremit":[{"modeKey":"mMobile","delaiKey":"dInstant"},{"modeKey":"mBank","delaiKey":"dFastDelayed"},{"modeKey":"mCash","delaiKey":"dFastDelayed"}],"wu":[{"modeKey":"mCash","delaiKey":"dInstant"},{"modeKey":"mMobile","delaiKey":"dInstant"},{"modeKey":"mBank","delaiKey":"dDelayed"}],"mg":[{"modeKey":"mCash","delaiKey":"dInstant"},{"modeKey":"mMobile","delaiKey":"dInstant"},{"modeKey":"mBank","delaiKey":"dDelayed"}],"ria":[{"modeKey":"mCash","delaiKey":"dInstant"},{"modeKey":"mMobile","delaiKey":"dInstant"},{"modeKey":"mBank","delaiKey":"dDelayed"}]};

  // Mode de réception choisi par le visiteur ; null = tous.
  const RAILS = { mMobile: "mobile_money", mCash: "cash_pickup", mBank: "banque" };
  let railChoisi = null;
  const accepteRail = (profile) => !railChoisi || (OPERATOR_DELIVERY_PROFILES[profile.id] || []).some((e) => RAILS[e.modeKey] === railChoisi);

  function choixRailHtml() {
    const t = getRatesI18n();
    const boutons = Object.entries(RAILS).map(([cle, rail]) => {
      const actif = rail === railChoisi;
      return `<button type="button" data-rail-choix="${rail}" aria-pressed="${actif}" class="px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${actif ? "bg-emerald-500 text-navy-950 border-emerald-400" : "bg-navy-950 text-navy-300 border-navy-700 hover:border-navy-500"}">${t[cle]}</button>`;
    }).join("");
    return `<div role="group" aria-label="${t.colReception}" class="flex flex-wrap items-center gap-2"><span class="text-xs text-navy-400">${t.colReception}</span>${boutons}</div>`;
  }

    function getDeliveryByProfile(profile) {
      const i18n = typeof getRatesI18n === "function" ? getRatesI18n() : {};
      const id = profile && profile.id ? String(profile.id).toLowerCase() : "";
      let key = OPERATOR_DELIVERY_PROFILES[id] ? id : "";
      if (!key) {
        const name = profile && profile.name ? String(profile.name).toLowerCase() : "";
        if (name.includes("western union")) key = "wu";
        else if (name.includes("moneygram")) key = "mg";
        else if (name.includes("ria")) key = "ria";
        else if (name.includes("taptap")) key = "taptap";
      }
      const rawList = key ? OPERATOR_DELIVERY_PROFILES[key] : [];
      return rawList.map((entry) => ({
        mode: i18n[entry.modeKey] || entry.modeKey,
        delai: i18n[entry.delaiKey] || entry.delaiKey
      }));
    }

    // Part perdue d'un opérateur, à l'échelle du plus cher de la liste.
    function barreCout(item, coutMax) {
      const cout = Number(item.effectiveCostPct) || 0;
      return `<span class="barre-cout" aria-hidden="true"><span style="width:${coutMax ? ((cout / coutMax) * 100).toFixed(1) : 0}%"></span></span>`;
    }

    // Accueil : le coût moyen des opérateurs listés, à l'échelle du montant au taux de référence.
    function renderCoutEchelle(list, payload) {
      const hote = document.getElementById("cout-echelle");
      if (!hote) return;
      const couts = list.filter((e) => !(e.profile && e.profile.neutralBenchmark)).map((e) => Number(e.effectiveCostPct)).filter(Number.isFinite);
      if (!couts.length) { hote.innerHTML = ""; return; }
      const t = getRatesI18n();
      const pct = couts.reduce((a, b) => a + b, 0) / couts.length;
      const total = Number(payload.amount) * Number(payload.refRate);
      const perdu = (total * pct) / 100;
      hote.innerHTML = `
        <div class="flex flex-wrap justify-between gap-x-8 gap-y-3">
          <p><span class="block text-sm text-navy-300">${t.colReceive}</span><strong class="titre-bande text-2xl text-emerald-400">${formatMoney(total - perdu, payload.target)}</strong></p>
          <p><span class="block text-sm text-navy-300">${t.colCost} (${pct.toLocaleString(t.locale, { maximumFractionDigits: 1 })} %)</span><strong class="titre-bande text-2xl" style="color:#ff9a55">− ${formatMoney(perdu, payload.target)}</strong></p>
        </div>
        <div class="flex h-14 mt-4 rounded-xl overflow-hidden" style="background-color:#ff9a55" aria-hidden="true"><span class="block bg-emerald-500" style="width:${(100 - pct).toFixed(2)}%"></span></div>`;
    }

    function renderOrderedSections(container, payload) {
    window.__XAALYA_LAST_RENDER_ARGS__ = { container, payload };
    const { source, target, refRate, stamp, estimates, isNewDailyStamp } = payload;
    const list = (Array.isArray(estimates) ? estimates : []).filter((e) => accepteRail(e.profile));
    const bestNonNeutral = list.find((e) => !e.profile.neutralBenchmark) || list[0];
    // Lu par voice.js : les montants reçus affichés, opérateurs seulement.
    window.xaalyaDernierResultat = { montantEnvoye: Number(payload.amount), source, target, recus: list.filter((e) => !e.profile.neutralBenchmark).map((e) => e.netCentral) };

    const coutMax = Math.max(0, ...list.map((e) => Number(e.effectiveCostPct) || 0));

    const netDisplay = bestNonNeutral
      ? formatMoney(bestNonNeutral.netCentral, target)
      : "-";

    const rowsHtml = list.length
        ? list.map((item) => {
            const entries = getDeliveryByProfile(item.profile);
            const modesCell = entries.length
              ? entries.map((e) => `<div class="text-xs sm:text-xs text-navy-200 leading-snug">${e.mode}</div>`).join("")
              : '<span class="text-xs text-navy-500">-</span>';
            const delaisCell = entries.length
              ? entries.map((e) => `<div class="text-xs sm:text-xs text-navy-300 leading-snug">${e.delai}</div>`).join("")
              : '<span class="text-xs text-navy-500">-</span>';
            return `
            <tr class="${item.profile && item.profile.neutralBenchmark ? "bg-navy-950/50 text-navy-300" : "hover:bg-navy-950/60 text-white"}">
              <td class="py-2.5 px-1.5 sm:px-3 font-semibold leading-tight">${item.profile ? item.profile.name : ""}</td>
              <td class="py-2.5 px-1.5 sm:px-3 font-mono text-2xs sm:text-xs text-navy-300 leading-tight">${formatMoney(item.netMin, target)} – ${formatMoney(item.netMax, target)}</td>
              <td class="py-2.5 px-1.5 sm:px-3 font-mono text-2xs sm:text-xs text-navy-300 whitespace-nowrap">${item.effectiveCostPct} %${barreCout(item, coutMax)}</td>
              <td class="py-2.5 px-1.5 sm:px-3 font-bold text-emerald-400 whitespace-nowrap">${formatMoney(item.netCentral, target)}</td>
              <td class="py-2.5 px-1.5 sm:px-3">${modesCell}</td>
              <td class="py-2.5 px-1.5 sm:px-3">${delaisCell}</td>
              <td class="py-2.5 px-1.5 sm:px-3 text-right whitespace-nowrap">
                <a href="${item.profile ? item.profile.url : "#"}" data-operator="${item.profile ? item.profile.id : ""}" data-rail="${railChoisi || ""}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center justify-center px-2 sm:px-3 py-1 sm:py-1.5 rounded-lg text-2xs sm:text-xs font-semibold bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 border border-emerald-500/30 transition">
                  ${getRatesI18n().btnSend}
                </a>
              </td>
            </tr>`;
          }).join("")
        : `<tr><td colspan="7" class="py-4 text-center text-navy-400 text-xs">Aucun opérateur disponible pour ce corridor.</td></tr>`;

    // Sur téléphone, une carte par opérateur : toutes les colonnes du tableau restent visibles
    // sans défilement horizontal, et le bouton Envoyer est toujours à portée de pouce.
    const t = getRatesI18n();
    const deuxPoints = String(t.locale || "").startsWith("fr") ? "\u00a0: " : ": ";
    const cardsHtml = list.length
        ? list.map((item) => {
            const entries = getDeliveryByProfile(item.profile);
            const modes = entries.length
              ? entries.map((e) => `<li class="flex justify-between gap-3"><span class="text-navy-200">${e.mode}</span><span class="text-navy-300">${e.delai}</span></li>`).join("")
              : "";
            const neutral = item.profile && item.profile.neutralBenchmark;
            return `
            <li class="py-4 space-y-2 ${neutral ? "text-navy-300" : "text-white"}">
              <div class="flex items-baseline justify-between gap-3">
                <span class="font-semibold text-base">${item.profile ? item.profile.name : ""}</span>
                <span class="font-bold text-emerald-400 whitespace-nowrap">${formatMoney(item.netCentral, target)}</span>
              </div>
              <div class="text-xs text-navy-300 space-y-0.5">
                <div>${t.colCost}${deuxPoints}<span class="font-mono">${item.effectiveCostPct} %</span>${barreCout(item, coutMax)}</div>
                <div>${t.colRange}${deuxPoints}<span class="font-mono">${formatMoney(item.netMin, target)} – ${formatMoney(item.netMax, target)}</span></div>
              </div>
              ${modes ? `<ul class="text-xs space-y-0.5" aria-label="${t.colReception}">${modes}</ul>` : ""}
              <a href="${item.profile ? item.profile.url : "#"}" data-operator="${item.profile ? item.profile.id : ""}" data-rail="${railChoisi || ""}" target="_blank" rel="noopener noreferrer" class="flex w-full items-center justify-center py-2.5 rounded-lg text-sm font-semibold bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 border border-emerald-500/30 transition">
                ${t.btnSend}
              </a>
            </li>`;
          }).join("")
        : `<li class="py-4 text-center text-navy-400 text-xs">Aucun opérateur disponible pour ce corridor.</li>`;

    // Bloc Résultat détaché dans son propre conteneur au-dessus de container
    let detachedHost = document.getElementById("xaalya-result-detached-host");
    if (!detachedHost && container && container.parentNode) {
      detachedHost = document.createElement("div");
      detachedHost.id = "xaalya-result-detached-host";
      detachedHost.style.marginBottom = "2.5rem";
      container.parentNode.insertBefore(detachedHost, container);
    }

    const resultCardHtml = `
      <div id="xaalya-result-block" style="margin-bottom: 2.5rem;" class="bg-navy-900/90 border border-navy-700/80 rounded-2xl p-6 text-center space-y-2 shadow-md" data-xaalya-detached="true">
        <div class="text-xs font-semibold uppercase tracking-wider text-navy-200">
          ${getRatesI18n().netTitle}
        </div>
        <div id="xaalya-net-main" class="text-2xl sm:text-3xl font-black text-emerald-400 pt-1">
          ${netDisplay}
        </div>
        <div class="pt-2">
          <button type="button" id="xaalya-net-audio-btn" class="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-xs sm:text-sm font-semibold transition cursor-pointer" title="Écouter l'estimation nette">
            <span aria-hidden="true">🔊</span>
            <span id="xaalya-net-audio-label">${getRatesI18n().listenEstimateLabel || getRatesI18n().netTitle}</span>
          </button>
        </div>
        <div class="text-xs text-navy-400">
          ${getRatesI18n().refRateLabel} <span class="font-mono text-navy-300">1 ${source} = ${Number(refRate).toLocaleString(getRatesI18n().locale, { maximumFractionDigits: 4 })} ${target}</span>
        </div>
        ${pegNoticeHtml(source, target)}
        ${ajustementPaysHtml()}
        <p class="text-xs text-emerald-400 pt-1">
          ${getRatesI18n().verifyNotice} <a href="transparence.html#calcul-estimation" class="underline hover:text-emerald-300 font-medium">${getRatesI18n().howWeEstimateLabel}</a>
        </p>
      </div>
    `;

    if (detachedHost) {
      detachedHost.innerHTML = resultCardHtml;
    }

    container.innerHTML = `
      ${detachedHost ? "" : resultCardHtml}
      <div style="margin-top: 2.5rem;" class="space-y-6" data-xaalya-ordered="true">
        <div id="xaalya-top-operators" class="bg-navy-900/70 border border-navy-800 rounded-2xl p-3 sm:p-5 space-y-3">
          <div class="flex items-center justify-between gap-2">
            <h3 class="text-xs sm:text-sm font-bold uppercase tracking-wider text-navy-200">${getRatesI18n().topOpsTitle}</h3>
          </div>
          ${choixRailHtml()}
          <ul class="sm:hidden divide-y divide-navy-800/80">
            ${cardsHtml}
          </ul>
          <div class="hidden sm:block overflow-x-auto">
            <table class="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr class="border-b border-navy-800 text-navy-400 text-2xs sm:text-xs uppercase">
                  <th class="py-2 px-1.5 sm:px-3">${getRatesI18n().colOperator}</th>
                  <th class="py-2 px-1.5 sm:px-3">${getRatesI18n().colRange}</th>
                  <th class="py-2 px-1.5 sm:px-3">${getRatesI18n().colCost}</th>
                  <th class="py-2 px-1.5 sm:px-3">${getRatesI18n().colReceive}</th>
                  <th class="py-2 px-1.5 sm:px-3">${getRatesI18n().colReception}</th>
                  <th class="py-2 px-1.5 sm:px-3">${getRatesI18n().colDelivery}</th>
                  <th class="py-2 px-1.5 sm:px-3 text-right">${getRatesI18n().colAction}</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-navy-800/80">
                ${rowsHtml}
              </tbody>
            </table>
          </div>
          <div id="xaalya-top-operators-footer" class="pt-3 mt-2 border-t border-navy-800 text-xs text-navy-300 text-center">
            ${getRatesI18n().noCommercialTie}
          </div>
        </div>
      </div>
    `;
    renderCoutEchelle(list, payload);
    document.dispatchEvent(new CustomEvent("xaalya:rendu"));
  }

  // Un second clic sur le mode actif l'enlève. Le focus revient sur le bouton, recréé avec la liste.
  document.addEventListener("click", (e) => {
    const bouton = e.target.closest ? e.target.closest("[data-rail-choix]") : null;
    const last = window.__XAALYA_LAST_RENDER_ARGS__;
    if (!bouton || !last) return;
    const rail = bouton.getAttribute("data-rail-choix");
    railChoisi = railChoisi === rail ? null : rail;
    renderOrderedSections(last.container, last.payload);
    const recree = document.querySelector(`[data-rail-choix="${rail}"]`);
    if (recree) recree.focus();
  });

  // Taux introuvable : on n'affiche aucun montant plutôt qu'un montant faux.
  function renderRateUnavailable(container, source, target) {
    window.__XAALYA_LAST_RENDER_ARGS__ = null;
    window.xaalyaDernierResultat = null;
    const i18n = getRatesI18n();
    const message = i18n.rateUnavailable || XAALYA_RATES_I18N.en.rateUnavailable;
    const detachedHost = document.getElementById("xaalya-result-detached-host");
    if (detachedHost) detachedHost.innerHTML = "";
    container.innerHTML = `
      <div role="status" class="bg-navy-900/90 border border-amber-500/40 rounded-2xl p-6 text-center text-sm text-amber-300">
        ${message} <span class="font-mono">${source} → ${target}</span>
      </div>
    `;
  }

  
  const XAALYA_RATES_I18N = {
    fr: {
      locale: "fr-FR",
      netTitle: "Estimation nette Xaalya",
      refRateLabel: "Taux de référence :",
      verifyNotice: "Vérifier le montant réel auprès de l'opérateur avant l'envoi.",
      topOpsTitle: "Top opérateurs non sponsorisés",
      colOperator: "Opérateur",
      colRange: "Intervalle net estimé",
      colCost: "Coût moyen estimé",
      colReceive: "Montant à recevoir estimé",
        colReception: "Mode de réception",
        colDelivery: "Délai livraison",
        mMobile: "Mobile Money",
        mBank: "Banque",
        mCash: "Espèces",
        dInstant: "Instantané",
        dFastDelayed: "Rapide / Différé",
        dDelayed: "Différé",
      colAction: "Montant Réel à envoyer (Action)",
      btnSend: "Envoyer",
      pegNotice: "Parité fixe garantie par les accords monétaires de la zone franc (BCEAO / BEAC) : 1 EUR = 655,957 F CFA",
      howWeEstimateLabel: "Comment calculons-nous cette estimation ?",
      listenEstimateLabel: "Écouter l'estimation nette",
        noCommercialTie: "Xaalya n'a aucun lien commercial ou de partenariat avec aucun des opérateurs de transfert listés.",
        rateUnavailable: "Taux de change momentanément indisponible pour ce corridor :"
    },
    en: {
      locale: "en-GB",
      netTitle: "Xaalya Net Estimate",
      refRateLabel: "Reference rate:",
      verifyNotice: "Verify the actual amount with the operator before sending",
      topOpsTitle: "Top non-sponsored operators",
      colOperator: "Operator",
      colRange: "Estimated net range",
      colCost: "Estimated avg. cost",
      colReceive: "Estimated amount received",
        colReception: "Reception mode",
        colDelivery: "Delivery time",
        mMobile: "Mobile Money",
        mBank: "Bank",
        mCash: "Cash",
        dInstant: "Instant",
        dFastDelayed: "Fast / Delayed",
        dDelayed: "Delayed",
      colAction: "Actual Amount to Send (Action)",
      btnSend: "Send",
      pegNotice: "Fixed parity guaranteed by the CFA franc monetary agreements (BCEAO / BEAC): 1 EUR = 655.957 CFA francs",
      howWeEstimateLabel: "How do we calculate this estimate?",
      listenEstimateLabel: "Listen to net estimate",
        noCommercialTie: "Xaalya has no commercial or partnership ties with any of the listed transfer operators.",
        rateUnavailable: "Exchange rate temporarily unavailable for this corridor:"
    },
    es: {
      rateUnavailable: "Tipo de cambio no disponible temporalmente para este corredor:",
      locale: "es-ES",
      netTitle: "Estimación neta Xaalya",
      refRateLabel: "Tipo de referencia:",
      verifyNotice: "Verifica el monto real con el operador antes de enviar",
      topOpsTitle: "Principales operadores no patrocinados",
      colOperator: "Operador",
      colRange: "Rango neto estimado",
      colCost: "Coste medio estimado",
      colReceive: "Importe estimado a recibir",
        colReception: "Modo de recepción",
        colDelivery: "Tiempo de entrega",
        mMobile: "Dinero móvil",
        mBank: "Banco",
        mCash: "Efectivo",
        dInstant: "Instantáneo",
        dFastDelayed: "Rápido / Diferido",
        dDelayed: "Diferido",
      colAction: "Monto Real a enviar (Acción)",
      btnSend: "Enviar",
      pegNotice: "Paridad fija garantizada por los acuerdos monetarios del franco CFA (BCEAO / BEAC): 1 EUR = 655,957 F CFA",
      howWeEstimateLabel: "¿Cómo calculamos esta estimación?",
      listenEstimateLabel: "Escuchar estimación neta",
        noCommercialTie: "Xaalya no tiene vínculos comerciales ni de asociación con ninguno de los operadores de transferencia indicados."
    },
    pt: {
      rateUnavailable: "Taxa de câmbio temporariamente indisponível para este corredor:",
      locale: "pt-PT",
      netTitle: "Estimativa líquida Xaalya",
      refRateLabel: "Taxa de referência:",
      verifyNotice: "Verifique o valor real com a operadora antes de enviar",
      topOpsTitle: "Principais operadores não patrocinados",
      colOperator: "Operador",
      colRange: "Intervalo líquido estimado",
      colCost: "Custo médio estimado",
      colReceive: "Valor estimado a receber",
        colReception: "Modo de receção",
        colDelivery: "Prazo de entrega",
        mMobile: "Dinheiro móvel",
        mBank: "Banco",
        mCash: "Numerário",
        dInstant: "Instantâneo",
        dFastDelayed: "Rápido / Diferido",
        dDelayed: "Diferido",
      colAction: "Valor Real a enviar (Ação)",
      btnSend: "Enviar",
      pegNotice: "Paridade fixa garantida pelos acordos monetários do franco CFA (BCEAO / BEAC): 1 EUR = 655,957 F CFA",
      howWeEstimateLabel: "Como calculamos esta estimativa?",
      listenEstimateLabel: "Ouvir estimativa líquida",
        noCommercialTie: "A Xaalya não tem vínculos comerciais nem parcerias com nenhuma das operadoras de transferência listadas."
    },
    de: {
      rateUnavailable: "Wechselkurs für diesen Korridor vorübergehend nicht verfügbar:",
      locale: "de-DE",
      netTitle: "Xaalya-Nettoschätzung",
      refRateLabel: "Referenzkurs:",
      verifyNotice: "Prüfe den tatsächlichen Betrag vor dem Senden beim Anbieter",
      topOpsTitle: "Top nicht gesponserte Anbieter",
      colOperator: "Anbieter",
      colRange: "Geschätzter Nettobereich",
      colCost: "Geschätzte Ø-Kosten",
      colReceive: "Geschätzter Empfangsbetrag",
        colReception: "Empfangsart",
        colDelivery: "Lieferzeit",
        mMobile: "Mobile Money",
        mBank: "Bank",
        mCash: "Bargeld",
        dInstant: "Sofort",
        dFastDelayed: "Schnell / Verzögert",
        dDelayed: "Verzögert",
      colAction: "Tatsächlicher Sende-Betrag (Aktion)",
      btnSend: "Senden",
      pegNotice: "Feste Parität, garantiert durch die Währungsabkommen des CFA-Franc (BCEAO / BEAC): 1 EUR = 655,957 CFA-Franc",
      howWeEstimateLabel: "Wie berechnen wir diese Schätzung?",
      listenEstimateLabel: "Nettoschätzung anhören",
        noCommercialTie: "Xaalya hat keinerlei kommerzielle Beziehungen oder Partnerschaften mit den aufgeführten Transferanbietern."
    },
    it: {
      rateUnavailable: "Tasso di cambio temporaneamente non disponibile per questo corridoio:",
      locale: "it-IT",
      netTitle: "Stima netta Xaalya",
      refRateLabel: "Tasso di riferimento:",
      verifyNotice: "Verifica l'importo reale presso l'operatore prima dell'invio",
      topOpsTitle: "Migliori operatori non sponsorizzati",
      colOperator: "Operatore",
      colRange: "Intervallo netto stimato",
      colCost: "Costo medio stimato",
      colReceive: "Importo stimato ricevuto",
        colReception: "Modalità di ricezione",
        colDelivery: "Tempo di consegna",
        mMobile: "Mobile Money",
        mBank: "Banca",
        mCash: "Contanti",
        dInstant: "Istantaneo",
        dFastDelayed: "Veloce / Differito",
        dDelayed: "Differito",
      colAction: "Importo Reale da inviare (Azione)",
      btnSend: "Invia",
      pegNotice: "Parità fissa garantita dagli accordi monetari del franco CFA (BCEAO / BEAC): 1 EUR = 655,957 franchi CFA",
      howWeEstimateLabel: "Come calcoliamo questa stima?",
      listenEstimateLabel: "Ascolta stima netta",
        noCommercialTie: "Xaalya non ha alcun legame commerciale o di partnership con nessuno degli operatori di trasferimento elencati."
    },
    ar: {
      rateUnavailable: "سعر الصرف غير متاح مؤقتًا لهذا الممر:",
      locale: "en-GB",
      netTitle: "تقدير Xaalya الصافي",
      refRateLabel: "سعر الصرف المرجعي:",
      verifyNotice: "تحقق من المبلغ الفعلي لدى مزوّد الخدمة قبل الإرسال",
      topOpsTitle: "أفضل مزوّدي التحويل غير المموّلين",
      colOperator: "المزوّد",
      colRange: "النطاق الصافي المقدّر",
      colCost: "متوسط التكلفة المقدّر",
      colReceive: "المبلغ المقدّر استلامه",
        colReception: "طريقة الاستلام",
        colDelivery: "مدة التسليم",
        mMobile: "محفظة إلكترونية",
        mBank: "بنك",
        mCash: "نقدي",
        dInstant: "فوري",
        dFastDelayed: "سريع / مؤجل",
        dDelayed: "مؤجل",
      colAction: "المبلغ الفعلي للإرسال (إجراء)",
      btnSend: "إرسال",
      pegNotice: "سعر صرف ثابت تضمنه الاتفاقيات النقدية لفرنك CFA (BCEAO / BEAC): 1 يورو = 655.957 فرنك CFA",
      howWeEstimateLabel: "كيف نحسب هذا التقدير؟",
      listenEstimateLabel: "استمع للتقدير الصافي",
        noCommercialTie: "لا تربط Xaalya أي علاقة تجارية أو شراكة بأي من مزوّدي خدمات التحويل المدرجين."
    },
    zh: {
      rateUnavailable: "该路线的汇率暂时无法获取：",
      locale: "zh-CN",
      netTitle: "Xaalya 净额估算（ 模型）",
      refRateLabel: "参考汇率：",
      verifyNotice: "汇款前请向汇款机构核实实际金额",
      topOpsTitle: "热门非赞助汇款机构",
      colOperator: "机构",
      colRange: "预计净收款区间",
      colCost: "预计平均成本",
      colReceive: "预计收款金额",
        colReception: "收款方式",
        colDelivery: "到账时间",
        mMobile: "移动钱包",
        mBank: "银行",
        mCash: "现金",
        dInstant: "即时到账",
        dFastDelayed: "较快 / 延迟",
        dDelayed: "延迟到账",
      colAction: "实际汇款金额（操作）",
      btnSend: "汇款",
      pegNotice: "由非洲法郎（CFA）货币协定保障的固定汇率（BCEAO / BEAC）：1 欧元 = 655.957 非洲法郎",
      howWeEstimateLabel: "我们如何计算此估算？",
      listenEstimateLabel: "收听净额估算",
        noCommercialTie: "Xaalya 与所列任何汇款机构均无商业关系或合作伙伴关系。"
    },
    sw: {
      rateUnavailable: "Kiwango cha ubadilishaji hakipatikani kwa muda kwa njia hii:",
      locale: "en-GB",
      netTitle: "Makadirio halisi ya Xaalya",
      refRateLabel: "Kiwango cha marejeleo:",
      verifyNotice: "Thibitisha kiasi halisi kwa mtoa huduma kabla ya kutuma",
      topOpsTitle: "Watoa huduma bora wasiodhaminiwa",
      colOperator: "Mtoa huduma",
      colRange: "Kiwango halisi kinachokadiriwa",
      colCost: "Gharama ya wastani",
      colReceive: "Kiasi kinachokadiriwa kupokelewa",
        colReception: "Njia ya kupokea",
        colDelivery: "Muda wa kufika",
        mMobile: "Pesa ya simu",
        mBank: "Benki",
        mCash: "Taslimu",
        dInstant: "Papohapo",
        dFastDelayed: "Haraka / Baadaye",
        dDelayed: "Baadaye",
      colAction: "Kiasi Halisi cha Kutuma (Hatua)",
      btnSend: "Tuma",
      pegNotice: "Kiwango kisichobadilika kinachohakikishwa na mikataba ya kifedha ya faranga ya CFA (BCEAO / BEAC): EUR 1 = faranga 655.957 za CFA",
      howWeEstimateLabel: "Tunakadiriaje kiasi hiki?",
      listenEstimateLabel: "Sikiliza makadirio halisi",
        noCommercialTie: "Xaalya haina uhusiano wa kibiashara wala ubia na mtoa huduma yeyote wa uhamisho aliyeorodheshwa."
    },
    am: {
      rateUnavailable: "ለዚህ መስመር የምንዛሪ ተመን ለጊዜው አይገኝም፦",
      locale: "en-GB",
      netTitle: "የXaalya የተጣራ ግምት",
      refRateLabel: "የማጣቀሻ ተመን:",
      verifyNotice: "ከመላክዎ በፊት ትክክለኛውን መጠን ከአገልግሎት ሰጪው ያረጋግጡ",
      topOpsTitle: "ያልተደገፉ ዋና አገልግሎት ሰጪዎች",
      colOperator: "አገልግሎት ሰጪ",
      colRange: "የተገመተ የተጣራ ክልል",
      colCost: "አማካይ ወጪ ግምት",
      colReceive: "የሚደርስ መጠን ግምት",
        colReception: "የመቀበያ መንገድ",
        colDelivery: "የመድረሻ ጊዜ",
        mMobile: "ሞባይል ገንዘብ",
        mBank: "ባንክ",
        mCash: "ጥሬ ገንዘብ",
        dInstant: "ወዲያውኑ",
        dFastDelayed: "ፈጣን / የዘገየ",
        dDelayed: "የዘገየ",
      colAction: "የሚላክ ትክክለኛ መጠን (እርምጃ)",
      btnSend: "ላክ",
      pegNotice: "በCFA ፍራንክ የገንዘብ ስምምነቶች የተረጋገጠ ቋሚ የምንዛሪ ተመን (BCEAO / BEAC)፦ 1 EUR = 655.957 CFA ፍራንክ",
      howWeEstimateLabel: "ይህን ግምት እንዴት እናሰላለን?",
      listenEstimateLabel: "የተጣራ ግምት ያዳምጡ",
        noCommercialTie: "Xaalya ከተዘረዘሩት የገንዘብ አስተላላፊ አገልግሎት ሰጪዎች ጋር ምንም ዓይነት የንግድ ወይም የሽርክና ግንኙነት የለውም።"
    },
    yo: {
      rateUnavailable: "Oṣùwọ̀n pàṣípààrọ̀ kò sí fún ìgbà díẹ̀ fún ọ̀nà yìí:",
      locale: "en-GB",
      netTitle: "Ìṣírò àpapọ̀ Xaalya",
      refRateLabel: "Oṣùwọ̀n ìtọ́kasí:",
      verifyNotice: "Ṣàyẹ̀wò iye gidi pẹ̀lú olùpèsè kí o tó fi ránṣẹ́",
      topOpsTitle: "Àwọn olùpèsè tó dára jù láìní ìpolówó",
      colOperator: "Olùpèsè",
      colRange: "Ìwọ̀n àpapọ̀ tí a fojú bù",
      colCost: "Ìdá iye owó ìnáwó",
      colReceive: "Iye tí a fojú bù pé yóò dé",
        colReception: "Ọ̀nà gbígbà",
        colDelivery: "Àkókò ìfijiṣẹ́",
        mMobile: "Owó alágbèékà",
        mBank: "Báǹkì",
        mCash: "Owó ẹ̀yọ",
        dInstant: "Lẹ́sẹ̀kẹsẹ̀",
        dFastDelayed: "Kíákíá / Pẹ́ díẹ̀",
        dDelayed: "Pẹ́ díẹ̀",
      colAction: "Iye Gidi láti Firánṣẹ́ (Ìgbésẹ̀)",
      btnSend: "Fi ránṣẹ́",
      pegNotice: "Ìdọ́gba owó tí kò yí padà, tí àwọn àdéhùn owó franc CFA ṣe ìdánilójú rẹ̀ (BCEAO / BEAC): 1 EUR = 655.957 franc CFA",
      howWeEstimateLabel: "Báwo la ṣe ń ṣírò ìṣirò yìí?",
      listenEstimateLabel: "Gbọ́ ìṣírò àpapọ̀",
        noCommercialTie: "Xaalya kò ní àjọṣe ìṣòwò tàbí ìbákẹ́gbẹ́ pẹ̀lú èyíkéyìí nínú àwọn olùpèsè ìfiránṣẹ́ tí a tò."
    },
    ha: {
      rateUnavailable: "Ba a samun farashin canji na ɗan lokaci don wannan hanya:",
      locale: "en-GB",
      netTitle: "Ƙididdigar tsantsa ta Xaalya",
      refRateLabel: "Farashin musaya na asali:",
      verifyNotice: "Tabbatar da ainihin kuɗin wajen mai aiko da kuɗi kafin ka tura",
      topOpsTitle: "Manyan masu aiko da kuɗi ba tare da talla ba",
      colOperator: "Mai aiko",
      colRange: "Kewayon tsantsa da aka ƙiyasta",
      colCost: "Matsakaicin farashi",
      colReceive: "Adadin da aka ƙiyasta za a karɓa",
        colReception: "Hanyar karɓa",
        colDelivery: "Lokacin isarwa",
        mMobile: "Kuɗin wayar hannu",
        mBank: "Banki",
        mCash: "Tsabar kuɗi",
        dInstant: "Nan take",
        dFastDelayed: "Da sauri / Daga baya",
        dDelayed: "Daga baya",
      colAction: "Ainihin Kuɗin da za a tura (Mataki)",
      btnSend: "Tura",
      pegNotice: "Daidaiton farashi na dindindin da yarjejeniyoyin kuɗin franc CFA suka tabbatar (BCEAO / BEAC): 1 EUR = franc CFA 655.957",
      howWeEstimateLabel: "Yaya muke ƙididdige wannan kimantawa?",
      listenEstimateLabel: "Saurari ƙididdigar tsantsa",
        noCommercialTie: "Xaalya ba ta da wata alaƙar kasuwanci ko haɗin gwiwa da kowane mai ba da sabis na tura kuɗi da aka jera."
    },
    zu: {
      rateUnavailable: "Izinga lokushintshaniswa alitholakali okwesikhashana kulo mzila:",
      locale: "en-GB",
      netTitle: "Isilinganiso esiphelele se-Xaalya",
      refRateLabel: "Izinga lesithenjwa:",
      verifyNotice: "Qinisekisa inani langempela kumhlinzeki ngaphambi kokuthumela",
      topOpsTitle: "Abanikezeli abaphezulu abangaxhasiwe",
      colOperator: "Umnikezeli",
      colRange: "Ibanga elilinganiselwe",
      colCost: "Izindleko ezilinganiselwe",
      colReceive: "Imali elinganiselwe ezotholwa",
        colReception: "Indlela yokwamukela",
        colDelivery: "Isikhathi sokuletha",
        mMobile: "Imali yeselula",
        mBank: "Ibhange",
        mCash: "Ukheshi",
        dInstant: "Masinyane",
        dFastDelayed: "Ngokushesha / Kamuva",
        dDelayed: "Kamuva",
      colAction: "Inani Langempela Lokuthumela (Isenzo)",
      btnSend: "Thumela",
      pegNotice: "Inani elingaguquki eliqinisekiswa yizivumelwano zemali ze-franc CFA (BCEAO / BEAC): 1 EUR = ama-franc CFA angu-655.957",
      howWeEstimateLabel: "Silubala kanjani lolu qagelo?",
      listenEstimateLabel: "Lalela isilinganiso esiphelele",
        noCommercialTie: "I-Xaalya ayinabudlelwano bezohwebo noma ubudlelwano nanoma yimuphi umhlinzeki wokudlulisa imali obaluliwe."
    },
    sn: {
      rateUnavailable: "Mareti ekuchinjana haawanikwe parizvino panzira iyi:",
      locale: "en-GB",
      netTitle: "Fungidziro yakachena yeXaalya",
      refRateLabel: "Mutengo wekuyera:",
      verifyNotice: "Ongorora huwandu chaihwo kumupi webasa usati watumira",
      topOpsTitle: "Vanotumira mari vakasarudzika vasina kushambadzwa",
      colOperator: "Mutumiri",
      colRange: "Huwandu hunofungidzirwa",
      colCost: "Mutengo wepakati unofungidzirwa",
      colReceive: "Mari inofungidzirwa kugamuchirwa",
        colReception: "Nzira yekugamuchira",
        colDelivery: "Nguva yekusvika",
        mMobile: "Mari yenharembozha",
        mBank: "Bhanga",
        mCash: "Mari chaiyo",
        dInstant: "Pakarepo",
        dFastDelayed: "Nekukurumidza / Zvichitevera",
        dDelayed: "Zvichitevera",
      colAction: "Huwandu Chaihwo Hwekutumira (Chiito)",
      btnSend: "Tumira",
      pegNotice: "Mutengo wakasimba unovimbiswa nezvibvumirano zvemari zvefranc CFA (BCEAO / BEAC): 1 EUR = 655.957 franc CFA",
      howWeEstimateLabel: "Tinoverenga sei fungidziro iyi?",
      listenEstimateLabel: "Teerera fungidziro yakachena",
        noCommercialTie: "Xaalya haina hukama hwekutengeserana kana kudyidzana nechero chero chipi chezvikamu zvekutumira mari zvakanyorwa."
    },
    ln: {
      rateUnavailable: "Taux ya mbongo ezali te mpo na sikawa na nzela oyo:",
      locale: "fr-FR",
      netTitle: "Bokaboli ya solo ya Xaalya",
      refRateLabel: "Taux ya référence :",
      verifyNotice: "Tala malamu motango ya solo epai ya opérateur liboso ya kotinda",
      topOpsTitle: "Ba opérateurs minene bazangi sponsor",
      colOperator: "Opérateur",
      colRange: "Motuya ya pɛtɛɛ oyo ekoki kozwa",
      colCost: "Ntalo ya mwayene",
      colReceive: "Mbongo oyo ekoki kokoma",
        colReception: "Lolenge ya kozwa",
        colDelivery: "Ngonga ya kokoma",
        mMobile: "Mbongo ya telefone",
        mBank: "Banki",
        mCash: "Mbongo ya maboko",
        dInstant: "Sikoyo",
        dFastDelayed: "Noki / Na nsima",
        dDelayed: "Na nsima",
      colAction: "Motango ya Solo ya Kotinda (Mosala)",
      btnSend: "Tinda",
      pegNotice: "Ntalo oyo ebongwanaka te, endimami na boyokani ya mbongo ya franc CFA (BCEAO / BEAC): 1 EUR = 655,957 F CFA",
      howWeEstimateLabel: "Ndenge nini tosalaka calcul oyo?",
      listenEstimateLabel: "Yoká bokaboli ya solo",
        noCommercialTie: "Xaalya ezali na boyokani ya mombongo to ya boyokani te na ba opérateurs nyonso ya botindi oyo batángi."
    },
    wo: {
      rateUnavailable: "Fees bi amul fi ci saa si ngir yoon wii:",
      locale: "fr-FR",
      netTitle: "Nattub Xaalya bu leer",
      refRateLabel: "Nattub wéccoo :",
      verifyNotice: "Seetal ci opérateur bi xaalis bi nu wóor bala ngay yónnee",
      topOpsTitle: "Opérateurs yi gën te amul sponsor",
      colOperator: "Opérateur",
      colRange: "Li ñu yaakaar ci xaalis bu mat",
      colCost: "Njàggat bu ñu yaakaar",
      colReceive: "Xaalis bi ñu yaakaar mu jot",
        colReception: "Annu jot",
        colDelivery: "Waxtu yàgg",
        mMobile: "Xaalisu telefon",
        mBank: "Bànk",
        mCash: "Xaalisu kayit",
        dInstant: "Ci saa si",
        dFastDelayed: "Gàaw / Ci gannaaw",
        dDelayed: "Ci gannaaw",
      colAction: "Xaalis Bu Wóor Bu Ñuy Yónnee (Jëf)",
      btnSend: "Yónnee",
      pegNotice: "Njëg gu dul soppiku, ñu ko wóorale ci déggoo yu xaalisu franc CFA (BCEAO / BEAC): 1 EUR = 655,957 F CFA",
      howWeEstimateLabel: "Naka lanuy limale natt bii?",
      listenEstimateLabel: "Déggal nattu bu leer",
        noCommercialTie: "Xaalya amul benn lëkkaloo walla ànd ak benn opérateur bu ñu lim ci wàllu yónnee xaalis."
    }
,
    bm: {
      rateUnavailable: "Wari falen hakɛ tɛ sɔrɔ sisan nin sira in kama:",
      locale: "fr-FR",
      netTitle: "Xaalya hakɛ sɛbɛnnen",
      refRateLabel: "Sɛbɛnni sɔrɔli :",
      verifyNotice: "Wari-tindila lajɛ walasa ka hakɛ yɛrɛyɛrɛ dɔn ka sɔrɔ ka a ci.",
      topOpsTitle: "Wari-tindila ɲumanw minnu tɛ sponsor kɛ",
      colOperator: "Wari-tindila",
      colRange: "Hakɛ sɛbɛnnen min bɛ sɔrɔ",
      colCost: "Sɔrɔli hakɛ cɛmancɛ",
      colReceive: "Wari min bɛna sɔrɔ",
        colReception: "Sɔrɔli cogo",
        colDelivery: "Sɛrɛli waati",
        mMobile: "Telefɔni wari",
        mBank: "Banki",
        mCash: "Wari tɛgɛ la",
        dInstant: "Sisan",
        dFastDelayed: "Joona / Kɔfɛ",
        dDelayed: "Kɔfɛ",
      colAction: "Wari yɛrɛyɛrɛ ka ci (Kɛwale)",
      btnSend: "Ci",
      pegNotice: "Wari falen hakɛ sabatilen, min lanaya bɛ CFA wari bɛnkansɛbɛnw na (BCEAO / BEAC): 1 EUR = 655,957 F CFA",
      howWeEstimateLabel: "An bɛ hakɛ in jateminɛ cogo di?",
      listenEstimateLabel: "Hakɛ sɛbɛnnen lamɛn",
        noCommercialTie: "Xaalya tɛ jagokɛɲɛ walima jɛɲɔgɔnya kɛ ni wari-tindila si ye minnu tɔgɔ sɛbɛnna yan."
    }
  };

function extractCurrencyCode(val) {
  if (typeof window !== "undefined" && typeof window.extractCurrencyCode === "function" && window.extractCurrencyCode !== extractCurrencyCode) {
    return window.extractCurrencyCode(val);
  }
  const s = String(val || "").trim().toUpperCase();
  const match = s.match(/\b([A-Z]{3})\b/);
  return match ? match[1] : s.slice(0, 3);
}

// Badge « parité fixe » sous le taux de référence : la parité légale 1 EUR = 655,957 F CFA ne
// vaut que de l'euro vers le franc CFA (XOF, UEMOA, et XAF, CEMAC).
function pegNoticeHtml(source, target) {
  if (source !== "EUR" || (target !== "XOF" && target !== "XAF")) return "";
  const texte = getRatesI18n().pegNotice || XAALYA_RATES_I18N.en.pegNotice;
  return `<div class="pt-1"><span class="inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 rounded-full text-xs font-medium"><span aria-hidden="true">🛡️</span><span>${texte}</span></span></div>`;
}

function getRatesI18n() {
    const sel = document.getElementById("language-select");
    const raw = (sel && sel.value) || localStorage.getItem("xaalya-lang") || document.documentElement.lang || "en";
    const code = String(raw).toLowerCase().slice(0, 2);
    return XAALYA_RATES_I18N[code] || XAALYA_RATES_I18N.en;
  }

  function computeCompositeRate(source, target, ratesData) {
  if (typeof window !== "undefined" && typeof window.computeCompositeRate === "function" && window.computeCompositeRate !== computeCompositeRate) {
    return window.computeCompositeRate(source, target, ratesData);
  }
  const src = String(source || "EUR").toUpperCase();
  const tgt = String(target || "XOF").toUpperCase();
  if (src === tgt) return 1;

  const fallbackPairs = {
    "EUR->XOF": 655.957,
    "XOF->EUR": 1 / 655.957,
    "EUR->XAF": 655.957,
    "XAF->EUR": 1 / 655.957
  };

  if (ratesData && typeof ratesData === "object") {
    const direct = ratesData[src] && ratesData[src][tgt];
    if (typeof direct === "number" && Number.isFinite(direct) && direct > 0) return direct;

    const ratesObj = ratesData.rates && typeof ratesData.rates === "object" ? ratesData.rates : ratesData;
    const base = String(ratesData.base || "EUR").toUpperCase();
    if (base === src && typeof ratesObj[tgt] === "number" && ratesObj[tgt] > 0) return ratesObj[tgt];
    if (base === tgt && typeof ratesObj[src] === "number" && ratesObj[src] > 0) return 1 / ratesObj[src];
    if (typeof ratesObj[src] === "number" && ratesObj[src] > 0 && typeof ratesObj[tgt] === "number" && ratesObj[tgt] > 0) {
      return ratesObj[tgt] / ratesObj[src];
    }
  }

  // Seules les parités fixes du franc CFA sont sûres sans données ; sinon, pas de taux.
  return fallbackPairs[`${src}->${tgt}`] || null;
}
if (typeof window !== "undefined") {
  window.computeCompositeRate = computeCompositeRate;
}

function getDailyMidnightGmtStamp() {
  if (typeof window !== "undefined" && typeof window.getDailyMidnightGmtStamp === "function") {
    return window.getDailyMidnightGmtStamp();
  }
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d} 00:00 GMT`;
}

function formatMoney(val, currency) {
  if (typeof window !== "undefined" && typeof window.formatMoney === "function") {
    return window.formatMoney(val, currency);
  }
  const num = Number(val);
  if (!Number.isFinite(num)) return "-";
  const loc = (typeof getRatesI18n === "function" && getRatesI18n().locale) || "fr-FR";
  const formatted = num.toLocaleString(loc, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return currency ? `${formatted} ${currency}` : formatted;
}

// facteurPays : ajustement du coût selon le pays de réception (pays.js) ; 1 = neutre.
function estimateChowLinNetForProfile(profile, amount, refRate, corridorKey, ratesData, daySeed, facteurPays = 1) {
  if (typeof window !== "undefined" && typeof window.estimateChowLinNetForProfile === "function") {
    return window.estimateChowLinNetForProfile(profile, amount, refRate, corridorKey, ratesData, daySeed, facteurPays);
  }
  const gross = Number(amount || 300) * Number(refRate || 1);
  const offset = profile && typeof profile.costOffset === "number" ? profile.costOffset : 0.01;
  const effectiveCostPct = Math.max(0.1, Number(((0.006 + offset) * 100 * facteurPays).toFixed(2)));
  const factor = Math.max(0.85, 1 - effectiveCostPct / 100);
  const netCentral = gross * factor;
  return {
    profile,
    effectiveCostPct,
    netCentral,
    netMin: netCentral * 0.994,
    netMax: netCentral * 1.006
  };
}

  // Une seule requête partagée, même si plusieurs calculs démarrent en même temps.
  let ratesRequest = null;
  function loadRatesData() {
    if (window.__XAALYA_RATES_CACHE__) return Promise.resolve(window.__XAALYA_RATES_CACHE__);
    if (!ratesRequest) {
      ratesRequest = fetch(`/rates.json?day=${getDailyMidnightGmtStamp().slice(0, 10)}`, { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data) window.__XAALYA_RATES_CACHE__ = data;
          return data;
        })
        .catch(() => null)
        .finally(() => {
          ratesRequest = null;
        });
    }
    return ratesRequest;
  }

  // Calcul pur : réutilisé par l'accueil, la page corridor et les tests.
  // pays : pays de réception (« ML »), facultatif. Il ajuste le coût, jamais le taux de référence.
  function computeEstimates({ source, target, amount, ratesData, pays = null }) {
    const refRate = computeCompositeRate(source, target, ratesData);
    if (typeof refRate !== "number" || !Number.isFinite(refRate) || refRate <= 0) return null;

    const facteurPays = pays && window.XaalyaPays ? window.XaalyaPays.facteurCout(pays) : 1;
    const corridorKey = `${source}->${target}`;
    const daySeed = Math.floor(Date.now() / 86400000);
    const estimates = OPERATOR_PROFILES
      .map((p) => estimateChowLinNetForProfile(p, amount, refRate, corridorKey, ratesData, daySeed, facteurPays))
      .sort((a, b) => {
        if (a.profile.neutralBenchmark !== b.profile.neutralBenchmark) {
          return a.profile.neutralBenchmark ? 1 : -1;
        }
        return b.netCentral - a.netCentral;
      });
    const best = estimates.find((e) => !e.profile.neutralBenchmark) || estimates[0];
    return { corridorKey, refRate, estimates, best };
  }

function paysReception(select) {
    return window.XaalyaPays && select ? window.XaalyaPays.paysChoisi(select) : null;
  }

  // Source et valeur de l'ajustement par pays (attribution demandée par la licence CC BY 4.0).
  function ajustementPaysHtml() {
    const select = document.getElementById("targetCurrency");
    const pays = paysReception(select);
    if (!pays || !window.XaalyaPays.aDonneeCout(pays)) return "";
    const nom = select.options[select.selectedIndex].textContent.replace(/\s*\([A-Z]{3}\)\s*$/, "").trim();
    const facteur = window.XaalyaPays.facteurCout(pays).toLocaleString(getRatesI18n().locale, { minimumFractionDigits: 2 });
    return `<div class="text-xs text-navy-400">${nom} × ${facteur} · <a href="https://data.worldbank.org/indicator/SI.RMT.COST.IB.ZS" target="_blank" rel="noopener noreferrer" class="underline hover:text-emerald-300">World Bank RPW ${window.XaalyaPays.ANNEES_COUT}</a></div>`;
  }

async function runXaalyaModel() {
    const srcEl = document.getElementById("sourceCurrency");
    const tgtEl = document.getElementById("targetCurrency");
    const amtEl = document.getElementById("sendAmount");
    const container = document.getElementById("resultsContainer");
    if (!container) return;

    const source = extractCurrencyCode(srcEl?.value || "EUR") || "EUR";
    const target = extractCurrencyCode(tgtEl?.value || "XOF") || "XOF";
    const amount = Math.max(1, Number(amtEl?.value || 300));

    const ratesData = await loadRatesData();
    const model = computeEstimates({ source, target, amount, ratesData, pays: paysReception(tgtEl) });
    const midnightStamp = getDailyMidnightGmtStamp();

    const prevStamp = window.__XAALYA_LAST_MIDNIGHT_STAMP__ || "";
    const isNewDailyStamp = prevStamp !== midnightStamp;
    if (isNewDailyStamp) {
      window.__XAALYA_LAST_MIDNIGHT_STAMP__ = midnightStamp;
    }

    const lastUpdatedEl = document.getElementById("lastUpdatedInfo");
    if (lastUpdatedEl && isNewDailyStamp) {
      const selLang = document.getElementById("language-select");
      const rawLang = (selLang && selLang.value) || localStorage.getItem("xaalya-lang") || document.documentElement.lang || "en";
      const langCode = String(rawLang).toLowerCase().slice(0, 2);
      const majDict = {"fr":"Actualisé le :","en":"Updated on:","zu":"Kubuyekezwe ngomhla:","ln":"Etiamisami na mokolo ya:","sn":"Yavandudzwa musi wa:","de":"Aktualisiert am:","ar":"محدّث بتاريخ:","pt":"Atualizado em:","es":"Actualizado el:","zh":"更新日期：","it":"Aggiornato il:","sw":"Imesasishwa tarehe:","am":"የተሻሻለበት ቀን፡","yo":"A ṣe àtúnṣe rẹ̀ ní:","ha":"An sabunta a ranar:","wo":"Yeesal nañu ko ci:","bm":"A kɛra kura ye:"};
      const isoDay = String(midnightStamp || "").split(" ")[0];
      const datePart = /^\d{4}-\d{2}-\d{2}$/.test(isoDay)
        ? isoDay.split("-").reverse().join("/")
        : new Date().toLocaleDateString("en-GB");
      lastUpdatedEl.textContent = (majDict[langCode] || majDict.en) + " " + datePart;
    }

    if (!model) {
      ["sim-net-display", "sim-range-watermark", "sim-rate-display"].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.textContent = "-";
      });
      renderRateUnavailable(container, source, target);
      return;
    }
    const { corridorKey, refRate, estimates, best } = model;

    const simNetEl = document.getElementById("sim-net-display");
    if (simNetEl) simNetEl.textContent = formatMoney(best.netCentral, target);
    const simRangeEl = document.getElementById("sim-range-watermark");
    if (simRangeEl) simRangeEl.textContent = `${formatMoney(best.netMin, target)} – ${formatMoney(best.netMax, target)}`;
    const simRateEl = document.getElementById("sim-rate-display");
    if (simRateEl) simRateEl.textContent = `1 ${source} = ${refRate.toLocaleString(getRatesI18n().locale, { maximumFractionDigits: 4 })} ${target}`;

    renderOrderedSections(container, {
      corridorKey,
      source,
      target,
      amount,
      refRate,
      stamp: window.__XAALYA_LAST_MIDNIGHT_STAMP__,
      estimates,
      isNewDailyStamp
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    ["sourceCurrency", "targetCurrency", "sendAmount"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        el.addEventListener("change", runXaalyaModel);
        el.addEventListener("input", runXaalyaModel);
      }
    });
    const langEl = document.getElementById("language-select");
    if (langEl) {
      langEl.addEventListener("change", () => setTimeout(runXaalyaModel, 0));
    }
    runXaalyaModel();
  });


  function bindTopCorridors() {
    const origSelect = window.selectCorridor;
    window.selectCorridor = function (src, tgt, depart, arrivee) {
      if (typeof origSelect === "function") {
        origSelect(src, tgt, depart, arrivee);
      }
      runXaalyaModel();
    };
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bindTopCorridors);
  } else {
    bindTopCorridors();
  }
  window.XaalyaModel = {
    run: runXaalyaModel,
    profiles: OPERATOR_PROFILES,
    bindCorridors: bindTopCorridors,
    loadRates: loadRatesData,
    computeRate: computeCompositeRate,
    computeEstimates,
    formatMoney
  };

  // Relance l'affichage du dernier résultat dans la nouvelle langue.
  window.xaalyaRefreshRatesI18n = function xaalyaRefreshRatesI18n() {
    const last = window.__XAALYA_LAST_RENDER_ARGS__;
    if (last && last.container && last.payload) {
      renderOrderedSections(last.container, last.payload);
    }
  };
})();
