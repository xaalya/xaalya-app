/* data-pro.js : page de présentation xaalyaData · Data Pro (data-pro.html).
 *
 * 1. Exemple interactif : conversion au taux médian du jour (rates.json, base EUR), pour
 *    USD → NGN ou GBP → GHS. Aucun taux inventé : sans rates.json, la page le dit.
 * 2. Exemple chiffré du Cost Index (200 $ vers le Nigeria) recalculé au taux du jour.
 * 3. Animation des graphiques quand ils entrent à l'écran (désactivée si le visiteur a
 *    demandé moins de mouvement ; les graphiques restent visibles sans JavaScript).
 */
(function (global) {
  "use strict";

  const SYMBOLS = { USD: "$", GBP: "£", EUR: "€" };
  const COST_EXAMPLE = { amount: 200, totalCostPct: 3.61 };

  function crossRate(rates, source, target) {
    if (!rates) return null;
    const s = Number(rates[source]);
    const t = Number(rates[target]);
    return Number.isFinite(s) && Number.isFinite(t) && s > 0 && t > 0 ? t / s : null;
  }

  function formatNumber(value, digits) {
    return new Intl.NumberFormat("fr-FR", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
  }

  function formatAmount(amount, currency) {
    return `${formatNumber(amount, 0)} ${SYMBOLS[currency] || currency}`;
  }

  function costExample(rate) {
    const market = COST_EXAMPLE.amount * rate;
    const received = COST_EXAMPLE.amount * (1 - COST_EXAMPLE.totalCostPct / 100) * rate;
    return { market, received };
  }

  function liveUrl(source, target, amount) {
    const params = new URLSearchParams({ source, target, amount: String(amount) });
    return `/XaalyaData.html?${params}`;
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { crossRate, costExample, liveUrl, formatAmount };
  }
  if (typeof document === "undefined") return;

  const state = { source: "USD", target: "NGN", amount: 1000, rates: null, ratesFailed: false };

  function setText(key, text) {
    document.querySelectorAll(`[data-dp="${key}"]`).forEach((el) => {
      el.textContent = text;
    });
  }

  function render() {
    const { source, target, amount } = state;
    const pair = `${source} → ${target}`;
    const rate = crossRate(state.rates, source, target);

    setText("pair-label", pair);
    setText("live-label", `${pair}, ${formatAmount(amount, source)}`);
    const out = document.getElementById("dp-amount-out");
    if (out) out.textContent = formatAmount(amount, source);
    document.querySelectorAll("a.dp-live-link").forEach((a) => a.setAttribute("href", liveUrl(source, target, amount)));
    document.querySelectorAll("button.dp-pair").forEach((btn) => {
      const active = btn.dataset.source === source && btn.dataset.target === target;
      btn.setAttribute("aria-pressed", String(active));
      btn.classList.toggle("bg-emerald-600", active);
      btn.classList.toggle("text-white", active);
      btn.classList.toggle("text-slate-600", !active);
    });

    if (rate) {
      setText("rate", `${formatNumber(rate, rate >= 100 ? 1 : 3)} ${target}/${source}`);
      setText("converted", `${formatNumber(amount * rate, 0)} ${target}`);
      setText("rate-line", `1 ${source} = ${formatNumber(rate, 4)} ${target} · taux médian du jour`);
    } else {
      const message = state.ratesFailed ? "Taux du jour indisponible pour le moment." : "Chargement du taux du jour…";
      setText("rate", state.ratesFailed ? "n.d." : "…");
      setText("converted", state.ratesFailed ? "n.d." : "…");
      setText("rate-line", message);
    }

    const ngn = crossRate(state.rates, "USD", "NGN");
    if (ngn) {
      const ex = costExample(ngn);
      setText("cost-received", formatNumber(ex.received, 0));
      setText("cost-market", formatNumber(ex.market, 0));
      setText("cost-sentence", `${formatNumber(ex.received, 0)} NGN reçus au lieu de ${formatNumber(ex.market, 0)} au taux médian du jour`);
    } else if (state.ratesFailed) {
      setText("cost-received", "n.d.");
      setText("cost-market", "n.d.");
      setText("cost-sentence", "montant reçu calculé au taux du jour, indisponible pour le moment");
    }
  }

  function bindControls() {
    const range = document.getElementById("dp-amount");
    if (range) {
      range.addEventListener("input", () => {
        state.amount = Number(range.value) || 1000;
        render();
      });
    }
    document.querySelectorAll("button.dp-preset").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.amount = Number(btn.dataset.amount) || 1000;
        if (range) range.value = String(state.amount);
        render();
      });
    });
    document.querySelectorAll("button.dp-pair").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.source = btn.dataset.source;
        state.target = btn.dataset.target;
        render();
      });
    });
  }

  function loadRates() {
    fetch("/rates.json", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && data.rates && typeof data.rates === "object") state.rates = data.rates;
        else state.ratesFailed = true;
      })
      .catch(() => {
        state.ratesFailed = true;
      })
      .then(render);
  }

  function animateCharts() {
    const charts = document.querySelectorAll(".dp-chart");
    const reduced = global.matchMedia && global.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!charts.length || reduced || !("IntersectionObserver" in global)) return;

    document.documentElement.classList.add("dp-anim");

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        });
      },
      { threshold: 0.35 }
    );
    charts.forEach((chart) => observer.observe(chart));
  }

  function init() {
    bindControls();
    render();
    loadRates();
    animateCharts();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})(typeof globalThis !== "undefined" ? globalThis : window);
