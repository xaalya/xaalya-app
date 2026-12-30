// xaalya Dashboard : administration des données xaalyaData (simulations, relevés des 294
// corridors, indices) et des clics xaalyaStore. Lit le worker avec le jeton d'administration.
//
// Sécurité : le jeton reste en sessionStorage (effacé à la fermeture de l'onglet) et ne part
// que dans l'en-tête Authorization vers le worker. Toutes les données sont insérées avec
// textContent / createTextNode, jamais en HTML.
(function () {
  "use strict";

  // En local (npm start), le dashboard lit l'aperçu de scripts/admin-preview.mjs : vrai code du
  // worker, données fictives. En ligne, toujours le worker publié (seul autorisé par _headers).
  const LOCAL_PREVIEW = ["127.0.0.1", "localhost"].includes(location.hostname);
  const API = LOCAL_PREVIEW ? "http://127.0.0.1:8787" : "https://xaalya-store-telemetry.xaalya.workers.dev";
  const TOKEN_KEY = "xaalya-admin-token";
  const HISTORY_DAYS = 730; // deux ans : la période la plus longue (12 mois) et la précédente
  const AMOUNTS = [100, 200, 500, 1000];
  const TOP12 = ["EUR/XOF", "EUR/NGN", "GBP/NGN", "EUR/XAF", "EUR/MAD", "USD/GHS", "EUR/KES", "USD/KES", "USD/NGN", "USD/XOF", "CAD/XOF", "EUR/TND"];
  const WEEKDAYS = [
    ["monday", "Lundi"], ["tuesday", "Mardi"], ["wednesday", "Mercredi"], ["thursday", "Jeudi"],
    ["friday", "Vendredi"], ["saturday", "Samedi"], ["sunday", "Dimanche"],
  ];
  // Charte xaalyaData (fond clair) : une couleur par indice, comme sur la page Data Pro.
  // Toutes dépassent 3:1 de contraste sur blanc (validateur dataviz) ; une seule série par graphique.
  const C = { grid: "#e2e8f0", tick: "#64748b", surface: "#ffffff", secondary: "#475569" };
  const HUES = {
    cost: { fill: "#059669", hover: "#10b981" }, // émeraude
    build: { fill: "#0d9488", hover: "#14b8a6" }, // sarcelle
    family: { fill: "#0891b2", hover: "#06b6d4" }, // cyan
    travel: { fill: "#0284c7", hover: "#0ea5e9" }, // bleu ciel
  };
  const SECTION_TITLES = {
    overview: "Vue d'ensemble",
    corridors: "Corridors",
    indices: "Indices",
    simulations: "Simulations",
    pulse: "MarketPulse",
    benchmark: "Benchmark Corridors",
    releves: "Relevés Afrique",
    store: "xaalyaStore",
    method: "Méthode",
  };

  const X = window.XaalyaIndices;
  const state = {
    token: null,
    role: "admin", // « releveur » : ne voit que la saisie des prix
    period: 30,
    corridor: "",
    amountIdx: 1,
    tab: "overview",
    corridors: null,
    sims: [],
    store: [],
    series: new Map(),
    corridorSort: { key: "sims", dir: -1 },
    corridorSearch: "",
    top12Only: false,
    rail: "",
    weekday: "",
    depart: "",
    arrivee: "",
  };

  const $ = (id) => document.getElementById(id);

  // ---------------------------------------------------------------------------------------
  // DOM et formats

  function h(tag, attrs, ...children) {
    const el = document.createElement(tag);
    setAttrs(el, attrs);
    appendAll(el, children);
    return el;
  }

  function svg(tag, attrs, ...children) {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    setAttrs(el, attrs);
    appendAll(el, children);
    return el;
  }

  function setAttrs(el, attrs) {
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === "class") el.setAttribute("class", v);
      else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? "" : String(v));
    }
  }

  function appendAll(el, children) {
    for (const c of children.flat(Infinity)) {
      if (c === null || c === undefined || c === false) continue;
      el.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
  }

  const numberFormats = new Map();
  function nf(digits) {
    if (!numberFormats.has(digits)) {
      numberFormats.set(digits, new Intl.NumberFormat("fr-FR", { minimumFractionDigits: digits, maximumFractionDigits: digits }));
    }
    return numberFormats.get(digits);
  }
  const NA = "n.d.";
  const fmtInt = (n) => (n === null || n === undefined ? NA : nf(0).format(n));
  const fmtPct = (x, d = 2) => (x === null || x === undefined || !Number.isFinite(x) ? NA : `${nf(d).format(x)} %`);
  const fmtShare = (x) => (x === null || x === undefined || !Number.isFinite(x) ? NA : `${nf(0).format(x * 100)} %`);
  const fmtRate = (r) => (r === null || r === undefined ? NA : nf(r >= 100 ? 2 : 4).format(r));
  const fmtSigned = (x, d = 2, unit = " %") => {
    if (x === null || x === undefined || !Number.isFinite(x)) return NA;
    const sign = x > 0 ? "+" : x < 0 ? "−" : "±";
    return `${sign}${nf(d).format(Math.abs(x))}${unit}`;
  };
  const fmtEur = (x) => (x === null || x === undefined ? NA : `${nf(0).format(x)} €`);
  const fmtDay = (day) =>
    new Date(`${day}T00:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const fmtDayShort = (day) =>
    new Date(`${day}T00:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" });
  const fmtMonth = (month) =>
    new Date(`${month}-01T00:00:00Z`).toLocaleDateString("fr-FR", { month: "short", year: "2-digit", timeZone: "UTC" });

  const today = () => new Date().toISOString().slice(0, 10);

  // ---------------------------------------------------------------------------------------
  // Accès au worker

  class ApiError extends Error {
    constructor(message, status) {
      super(message);
      this.status = status;
    }
  }

  async function api(path, method = "GET", body = null) {
    let res;
    try {
      res = await fetch(API + path, {
        method,
        headers: { authorization: `Bearer ${state.token}`, ...(body ? { "content-type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        cache: "no-store",
        credentials: "omit",
      });
    } catch {
      throw new ApiError("Le worker ne répond pas. Vérifiez la connexion, ou que le worker est bien déployé.", 0);
    }
    if (res.status === 401) throw new ApiError("Jeton refusé.", 401);
    let answer = null;
    try {
      answer = await res.json();
    } catch {}
    if (!res.ok) {
      const err = new ApiError(answer && answer.error ? `Erreur du worker : ${answer.error}` : `Erreur du worker (${res.status}).`, res.status);
      err.body = answer;
      throw err;
    }
    return answer;
  }

  async function loadAll() {
    const to = today();
    const from = X.addDays(to, -(HISTORY_DAYS - 1));
    const [corridors, sims, store] = await Promise.all([
      api("/admin/data/corridors"),
      api(`/admin/data/simulations?from=${from}&to=${to}`),
      api(`/stats?from=${from}&to=${to}`),
    ]);
    state.corridors = corridors;
    state.sims = Array.isArray(sims.rows) ? sims.rows : [];
    state.store = Array.isArray(store.rows) ? store.rows : [];
    state.series.clear();
  }

  async function loadSeries(corridor) {
    if (!state.series.has(corridor)) {
      state.series.set(corridor, api(`/admin/data/series?corridor=${encodeURIComponent(corridor)}&days=90`).then((r) => r.points || []));
    }
    try {
      return await state.series.get(corridor);
    } catch (err) {
      state.series.delete(corridor);
      throw err;
    }
  }

  // ---------------------------------------------------------------------------------------
  // Messages

  let noticeTimer = null;
  function notice(kind, text) {
    const el = $("notice");
    const styles = {
      info: "border-slate-300 bg-white text-slate-800",
      success: "border-emerald-200 bg-emerald-50 text-emerald-900",
      error: "border-red-200 bg-red-50 text-red-900",
    };
    el.className = `px-4 py-3 rounded-xl border text-sm ${styles[kind] || styles.info}`;
    el.textContent = text;
    clearTimeout(noticeTimer);
    if (kind === "success") noticeTimer = setTimeout(() => el.classList.add("hidden"), 8000);
  }

  function handleError(err) {
    if (err && err.status === 401) {
      logout("Session expirée ou jeton changé : reconnectez-vous.");
      return;
    }
    notice("error", (err && err.message) || "Erreur inattendue.");
  }

  // ---------------------------------------------------------------------------------------
  // Connexion

  function showApp() {
    if (LOCAL_PREVIEW) notice("info", "Aperçu local : données fictives générées par scripts/admin-preview.mjs, rien ne vient du site en ligne.");
    $("login").classList.add("hidden");
    $("app").classList.remove("hidden");
    $("session-bar").classList.remove("hidden");
    $("btn-menu").classList.remove("hidden");
    applyRole();
    renderAll();
  }

  // Le worker refuse de toute façon les autres données à un releveur ; ici, on ne les lui propose pas.
  function applyRole() {
    const recorder = state.role === "releveur";
    for (const tab of document.querySelectorAll('[role="tab"]')) tab.classList.toggle("hidden", recorder && tab.id !== "tab-releves");
    for (const button of document.querySelectorAll('[data-action="refresh"], [data-action="snapshot"]')) button.classList.toggle("hidden", recorder);
    if (recorder) state.selectTab("releves");
    else fillCorridorFilter();
  }

  function logout(message) {
    try {
      sessionStorage.removeItem(TOKEN_KEY);
    } catch {}
    state.token = null;
    if (state.role === "releveur") {
      state.role = "admin";
      state.selectTab("overview");
    }
    window.XaalyaReleves.oublier();
    state.corridors = null;
    state.sims = [];
    state.store = [];
    state.series.clear();
    $("app").classList.add("hidden");
    $("session-bar").classList.add("hidden");
    $("btn-menu").classList.add("hidden");
    setMenu(false, false);
    $("login").classList.remove("hidden");
    $("notice").classList.add("hidden");
    $("token").value = "";
    retirerVerification();
    $("login-error").textContent = message || "";
    $("token").focus();
  }

  // Même parcours que le formulaire de contact : jeton saisi → vérification Turnstile affichée →
  // vérification validée → bouton actif. Contrôle d'interface seulement : l'accès aux données
  // reste protégé par le jeton, que le worker vérifie à chaque requête.
  const verif = { widget: null, valide: false, enCours: false };

  function majBoutonConnexion() {
    $("login-submit").disabled = verif.enCours || !$("token").value.trim() || !verif.valide;
    $("login-submit").textContent = verif.enCours ? "Connexion…" : "Se connecter";
  }

  function erreurVerification(texte) {
    $("login-verification-erreur").textContent = texte;
    $("login-verification-erreur").classList.toggle("hidden", !texte);
  }

  function changerVerification(valide) {
    verif.valide = valide;
    if (valide) erreurVerification("");
    majBoutonConnexion();
  }

  function afficherVerification(essais) {
    if (!$("token").value.trim() || verif.widget !== null) return;
    const zone = $("login-turnstile");
    zone.classList.remove("hidden");
    if (!window.turnstile) {
      // Le script de Cloudflare se charge à part : on l'attend 10 secondes au plus.
      if (essais > 0) setTimeout(() => afficherVerification(essais - 1), 250);
      else erreurVerification("La vérification ne se charge pas. Vérifiez la connexion, puis rechargez la page.");
      return;
    }
    erreurVerification("");
    verif.widget = window.turnstile.render(zone, {
      // En local, clé d'essai de Cloudflare : la clé du site n'accepte que ses propres domaines.
      sitekey: LOCAL_PREVIEW ? "1x00000000000000000000AA" : zone.dataset.sitekey,
      theme: "light",
      callback: () => changerVerification(true),
      "expired-callback": () => changerVerification(false),
      "timeout-callback": () => changerVerification(false),
      "error-callback": () => {
        changerVerification(false);
        erreurVerification("La vérification a échoué. Rechargez la page, puis réessayez.");
      },
    });
  }

  function retirerVerification() {
    if (verif.widget !== null) window.turnstile.remove(verif.widget);
    verif.widget = null;
    $("login-turnstile").classList.add("hidden");
    erreurVerification("");
    changerVerification(false);
  }

  function suivreJeton() {
    if (!$("token").value.trim()) retirerVerification();
    else if (verif.widget === null) afficherVerification(40);
    majBoutonConnexion();
  }

  async function login(token) {
    state.token = token;
    state.role = "admin";
    try {
      await loadAll();
    } catch (err) {
      if (err.status !== 401) throw err;
      const me = await api("/admin/intra/etat").catch(() => null);
      if (!me || me.role !== "releveur") throw err;
      state.role = "releveur";
    }
    try {
      sessionStorage.setItem(TOKEN_KEY, token);
    } catch {}
    showApp();
  }

  function wireLogin() {
    const caps = (event) => {
      if (typeof event.getModifierState === "function") $("caps-warning").classList.toggle("hidden", !event.getModifierState("CapsLock"));
    };
    $("token").addEventListener("keydown", caps);
    $("token").addEventListener("keyup", caps);
    $("token").addEventListener("input", suivreJeton);
    $("token").addEventListener("change", suivreJeton); // saisie par un gestionnaire de mots de passe
    if (LOCAL_PREVIEW) {
      const hint = $("preview-hint");
      hint.textContent = "Aperçu local (npm run preview:admin) : jeton « demo » déjà saisi.";
      hint.classList.remove("hidden");
      // Jeton de démonstration de scripts/admin-preview.mjs, sans valeur hors de cette machine.
      // Jamais pré-rempli sur le site en ligne : LOCAL_PREVIEW n'y est jamais vrai.
      $("token").value = "demo";
    }
    $("login-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const token = $("token").value.trim();
      const error = $("login-error");
      if (!token) {
        error.textContent = "Saisissez le jeton.";
        return;
      }
      if (verif.enCours || !verif.valide) return;
      verif.enCours = true;
      majBoutonConnexion();
      error.textContent = "";
      try {
        await login(token);
      } catch (err) {
        state.token = null;
        error.textContent = err.status === 401 ? "Jeton refusé." : err.message;
      } finally {
        verif.enCours = false;
        // Une vérification ne sert qu'une fois : la suivante repart de zéro.
        retirerVerification();
        if (!state.token) suivreJeton();
      }
    });
  }

  // ---------------------------------------------------------------------------------------
  // Filtres, onglets, actions

  function fillCorridorFilter() {
    const select = $("f-corridor");
    if (select.options.length) return;
    const all = (state.corridors && state.corridors.corridors ? state.corridors.corridors.map((c) => c.corridor) : []).filter(Boolean);
    const others = all.filter((c) => !TOP12.includes(c)).sort();
    select.append(
      h("option", { value: "" }, "Tous les corridors"),
      h("optgroup", { label: "Top 12 du comparateur" }, TOP12.map((c) => h("option", { value: c }, c))),
      others.length ? h("optgroup", { label: `Autres corridors (${others.length})` }, others.map((c) => h("option", { value: c }, c))) : null
    );
  }

  // Menu latéral : toujours visible sur grand écran, tiroir sur mobile (fermé = inerte, hors focus).
  const desktop = window.matchMedia("(min-width: 1024px)");
  const menuOpen = () => !desktop.matches && !$("sidebar").classList.contains("-translate-x-full");

  // Menu réduit (grand écran) : simple préférence d'affichage, gardée sur ce navigateur.
  const COLLAPSE_KEY = "xaalya-admin-menu";

  function setCollapsed(collapsed, remember = true) {
    const sidebar = $("sidebar");
    const button = $("btn-collapse");
    const label = collapsed ? "Déplier le menu" : "Réduire le menu";
    sidebar.classList.toggle("is-collapsed", collapsed);
    button.setAttribute("aria-expanded", String(!collapsed));
    button.setAttribute("aria-label", label);
    button.title = label;
    // Icônes seules : le nom de la section s'affiche au survol.
    for (const tab of sidebar.querySelectorAll('[role="tab"]')) {
      if (collapsed) tab.title = tab.textContent.trim();
      else tab.removeAttribute("title");
    }
    if (!remember) return;
    try {
      if (collapsed) localStorage.setItem(COLLAPSE_KEY, "collapsed");
      else localStorage.removeItem(COLLAPSE_KEY);
    } catch {
      // Stockage indisponible (navigation privée stricte) : le choix vaut pour la page en cours.
    }
  }

  function savedCollapsed() {
    try {
      return localStorage.getItem(COLLAPSE_KEY) === "collapsed";
    } catch {
      return false;
    }
  }

  function setMenu(open, moveFocus = true) {
    const sidebar = $("sidebar");
    const mobileOpen = open && !desktop.matches;
    sidebar.classList.toggle("-translate-x-full", !mobileOpen);
    sidebar.inert = !desktop.matches && !mobileOpen;
    $("sidebar-overlay").classList.toggle("hidden", !mobileOpen);
    $("btn-menu").setAttribute("aria-expanded", String(mobileOpen));
    document.body.classList.toggle("overflow-hidden", mobileOpen);
    if (!moveFocus) return;
    if (mobileOpen) sidebar.querySelector('[role="tab"][aria-selected="true"]').focus();
    else $("btn-menu").focus();
  }

  function wireControls() {
    $("f-period").addEventListener("change", (e) => {
      state.period = Number(e.target.value);
      renderAll();
    });
    $("f-corridor").addEventListener("change", (e) => {
      state.corridor = e.target.value;
      renderAll();
    });
    $("f-amount").addEventListener("change", (e) => {
      state.amountIdx = Number(e.target.value);
      renderAll();
    });

    const tabs = [...document.querySelectorAll('[role="tab"]')];
    const select = (tab, focus) => {
      for (const t of tabs) {
        const on = t === tab;
        t.setAttribute("aria-selected", String(on));
        t.tabIndex = on ? 0 : -1;
        $(t.getAttribute("aria-controls")).classList.toggle("hidden", !on);
      }
      state.tab = tab.id.replace("tab-", "");
      $("section-title").textContent = SECTION_TITLES[state.tab];
      $("filters").classList.toggle("hidden", state.tab === "releves"); // période, corridor et montant n'y servent pas
      if (menuOpen()) {
        setMenu(false, false);
        $(tab.getAttribute("aria-controls")).focus();
      } else if (focus) tab.focus();
      renderAll();
    };
    for (const tab of tabs) {
      tab.addEventListener("click", () => select(tab, false));
      tab.addEventListener("keydown", (e) => {
        const shown = tabs.filter((t) => !t.classList.contains("hidden"));
        const i = shown.indexOf(tab);
        const next = { ArrowDown: i + 1, ArrowRight: i + 1, ArrowUp: i - 1, ArrowLeft: i - 1, Home: 0, End: shown.length - 1 }[e.key];
        if (next === undefined) return;
        e.preventDefault();
        select(shown[(next + shown.length) % shown.length], true);
      });
    }
    state.selectTab = (name) => select($(`tab-${name}`), true);

    $("btn-collapse").addEventListener("click", () => setCollapsed(!$("sidebar").classList.contains("is-collapsed")));
    setCollapsed(savedCollapsed(), false);
    $("btn-menu").addEventListener("click", () => setMenu(true));
    $("btn-menu-close").addEventListener("click", () => setMenu(false));
    $("sidebar-overlay").addEventListener("click", () => setMenu(false));
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && menuOpen()) setMenu(false);
    });
    desktop.addEventListener("change", () => setMenu(false, false));
    setMenu(false, false);

    // Mêmes actions dans l'en-tête (grand écran) et dans le menu (mobile).
    const actions = { logout: () => logout(""), refresh: (b) => refresh(b), snapshot: (b) => takeSnapshot(b) };
    for (const button of document.querySelectorAll("[data-action]")) {
      button.addEventListener("click", () => {
        if (button.dataset.action !== "logout" && menuOpen()) setMenu(false, false);
        actions[button.dataset.action](button);
      });
    }
  }

  async function withBusy(action, busyLabel, task) {
    const buttons = [...document.querySelectorAll(`[data-action="${action}"]`)];
    const labels = buttons.map((b) => b.textContent);
    for (const b of buttons) {
      b.disabled = true;
      b.textContent = busyLabel;
    }
    $("panels").classList.add("opacity-60"); // le cadre reste en place pendant le rechargement
    try {
      await task();
    } catch (err) {
      handleError(err);
    } finally {
      buttons.forEach((b, i) => {
        b.disabled = false;
        b.textContent = labels[i];
      });
      $("panels").classList.remove("opacity-60");
    }
  }

  function refresh() {
    return withBusy("refresh", "Actualisation…", async () => {
      await loadAll();
      renderAll();
      notice("success", "Données actualisées.");
    });
  }

  function takeSnapshot() {
    return withBusy("snapshot", "Relevé en cours…", async () => {
      try {
        const result = await api("/admin/data/snapshot", "POST");
        await loadAll();
        renderAll();
        const missing = result.missing && result.missing.length ? `, ${result.missing.length} sans taux (${result.missing.join(", ")})` : "";
        notice("success", `Relevé du ${fmtDay(result.day)} enregistré : ${result.corridors} corridors${missing}. Sources : ${result.sources.join(", ")}.`);
      } catch (err) {
        if (err.status === 502 && err.body) {
          notice("error", `Aucune source de taux n'a répondu : rien n'a été enregistré. ${(err.body.failures || []).join(" ; ")}`);
          return;
        }
        throw err;
      }
    });
  }

  // ---------------------------------------------------------------------------------------
  // Sélections de données

  function periodRange(offset = 0) {
    const end = X.addDays(today(), -offset * state.period);
    return { from: X.addDays(end, -(state.period - 1)), to: end };
  }

  const inRange = (rows, { from, to }) => rows.filter((r) => r.day >= from && r.day <= to);
  const forCorridor = (rows) => (state.corridor ? rows.filter((r) => r.corridor === state.corridor) : rows);
  const sum = (rows, key = "count") => rows.reduce((s, r) => s + (r[key] || 0), 0);

  function groupSum(rows, keyFn, key = "count") {
    const m = new Map();
    for (const r of rows) {
      const k = keyFn(r);
      m.set(k, (m.get(k) || 0) + (r[key] || 0));
    }
    return m;
  }

  // Un point par jour ; au-delà de 92 jours, un point par semaine (lisible et assez fin).
  function timeSeries(rows, range, key = "count") {
    const byDay = groupSum(rows, (r) => r.day, key);
    const span = X.daysBetween(range.from, range.to) + 1;
    const step = span > 92 ? 7 : 1;
    const points = [];
    for (let start = range.from; start <= range.to; start = X.addDays(start, step)) {
      const end = step === 1 ? start : [X.addDays(start, step - 1), range.to].sort()[0];
      let value = 0;
      for (let d = start; d <= end; d = X.addDays(d, 1)) value += byDay.get(d) || 0;
      points.push({
        key: start,
        label: fmtDayShort(start),
        title: step === 1 ? fmtDay(start) : `Semaine du ${fmtDayShort(start)} au ${fmtDay(end)}`,
        value,
      });
    }
    return { points, unit: step === 1 ? "jour" : "semaine" };
  }

  function latestEntry(corridor) {
    const list = state.corridors && state.corridors.corridors;
    return list ? list.find((c) => c.corridor === corridor) || null : null;
  }

  function operatorName(index) {
    const ops = state.corridors && state.corridors.operators;
    return ops && ops[index] ? ops[index].name : `#${index + 1}`;
  }

  // ---------------------------------------------------------------------------------------
  // Composants

  // Liseré de couleur en haut des cartes d'indice, comme les cartes de la page Data Pro.
  const ACCENTS = { cost: "border-t-4 border-t-emerald-500", build: "border-t-4 border-t-teal-500", family: "border-t-4 border-t-cyan-500", travel: "border-t-4 border-t-sky-500" };
  const SCORE_TEXT = { cost: "text-emerald-700", build: "text-teal-700", family: "text-cyan-700", travel: "text-sky-700" };

  function accentCard(index, title, subtitle, ...body) {
    const el = card(title, subtitle, ...body);
    el.className += ` ${ACCENTS[index]}`;
    return el;
  }

  function card(title, subtitle, ...body) {
    return h(
      "div",
      { class: "bg-white border border-slate-200 rounded-2xl p-5 space-y-4 min-w-0 shadow-sm" },
      h("div", { class: "space-y-1" }, h("h2", { class: "text-base font-bold text-slate-900" }, title), subtitle ? h("p", { class: "text-xs text-slate-600" }, subtitle) : null),
      ...body
    );
  }

  function statTile(label, value, delta, hint) {
    let deltaEl = null;
    if (delta) {
      const color = delta.value > 0 ? "text-emerald-700" : delta.value < 0 ? "text-red-700" : "text-slate-600";
      const arrow = delta.value > 0 ? "▲" : delta.value < 0 ? "▼" : "■";
      deltaEl = h("p", { class: `text-xs ${color}` }, h("span", { "aria-hidden": "true" }, `${arrow} `), delta.text);
    }
    return h(
      "div",
      { class: "bg-white border border-slate-200 rounded-2xl p-5 space-y-1 min-w-0" },
      h("p", { class: "text-xs text-slate-600" }, label),
      h("p", { class: "text-3xl font-semibold text-slate-900 break-words" }, value),
      deltaEl,
      hint ? h("p", { class: "text-2xs text-slate-500" }, hint) : null
    );
  }

  function changeVs(current, previous, label) {
    if (!previous) return current ? { value: 1, text: `nouveau sur ${label}` } : null;
    const change = (current / previous - 1) * 100;
    return { value: change, text: `${fmtSigned(change, 0)} vs ${label}` };
  }

  function emptyState(text, action) {
    return h("div", { class: "rounded-2xl border border-dashed border-slate-300 p-8 text-center space-y-3" }, h("p", { class: "text-sm text-slate-600" }, text), action || null);
  }

  function badge(text, tone) {
    const tones = {
      measured: "border-emerald-200 bg-emerald-50 text-emerald-800",
      model: "border-sky-200 bg-sky-50 text-sky-800",
      muted: "border-slate-300 bg-white text-slate-600",
    };
    return h("span", { class: `inline-block shrink-0 self-start px-2 py-0.5 rounded-full border text-2xs font-semibold ${tones[tone] || tones.muted}` }, text);
  }

  // Tableau trié, entêtes cliquables (aria-sort), lignes facultativement actionnables.
  function dataTable({ columns, rows, sort, onSort, caption, maxHeight }) {
    const sorted = [...rows];
    if (sort) {
      const col = columns.find((c) => c.key === sort.key);
      const val = col && (col.sortValue || ((r) => r[col.key]));
      if (val) {
        sorted.sort((a, b) => {
          const x = val(a);
          const y = val(b);
          if (x === null || x === undefined) return 1;
          if (y === null || y === undefined) return -1;
          return (x < y ? -1 : x > y ? 1 : 0) * sort.dir;
        });
      }
    }
    const head = h(
      "tr",
      null,
      columns.map((col) => {
        const active = sort && sort.key === col.key;
        const ariaSort = active ? (sort.dir > 0 ? "ascending" : "descending") : onSort && col.sortable !== false ? "none" : null;
        const label = onSort && col.sortable !== false
          ? h(
              "button",
              {
                type: "button",
                class: `inline-flex items-center gap-1 font-semibold hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 rounded ${col.align === "right" ? "flex-row-reverse" : ""}`,
                onclick: () => onSort({ key: col.key, dir: active ? -sort.dir : col.defaultDir || 1 }),
              },
              col.label,
              h("span", { "aria-hidden": "true", class: "text-slate-400" }, active ? (sort.dir > 0 ? "↑" : "↓") : "↕")
            )
          : col.label;
        return h("th", { scope: "col", "aria-sort": ariaSort, class: `sticky top-0 bg-slate-50 px-3 py-2 text-2xs uppercase tracking-wider text-slate-600 ${col.align === "right" ? "text-right" : "text-left"}` }, label);
      })
    );
    const body = sorted.map((row) =>
      h(
        "tr",
        { class: "border-t border-slate-200 hover:bg-slate-50" },
        columns.map((col) => {
          const content = col.format ? col.format(row) : row[col.key];
          return h("td", { class: `px-3 py-2 text-sm ${col.align === "right" ? "text-right tabular-nums" : "text-left"} ${col.class || ""}` }, content === null || content === undefined ? NA : content);
        })
      )
    );
    return h(
      "div",
      { class: `overflow-auto rounded-xl border border-slate-200 ${maxHeight ? "max-h-[70vh]" : ""}` },
      h("table", { class: "w-full border-collapse" }, caption ? h("caption", { class: "sr-only" }, caption) : null, h("thead", null, head), h("tbody", null, body))
    );
  }

  function csvCell(value) {
    if (value === null || value === undefined) return "";
    let text = String(value);
    // Une cellule qui commence par = + - @ serait lue comme une formule par le tableur.
    if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return /[",;\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  }

  function downloadCsv(filename, header, rows) {
    const text = [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\ufeff", text], { type: "text/csv;charset=utf-8" }));
    const a = h("a", { href: url, download: filename, class: "hidden" });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function csvButton(label, onClick) {
    return h(
      "button",
      { type: "button", class: "px-3 py-2 rounded-lg border border-slate-300 text-sm font-semibold text-slate-800 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500", onclick: onClick },
      label
    );
  }

  function valuesTable(points, valueLabel, format) {
    return h(
      "details",
      { class: "text-sm" },
      h("summary", { class: "cursor-pointer text-slate-600 hover:text-slate-900 w-fit" }, "Tableau des valeurs"),
      h(
        "div",
        { class: "mt-2 max-h-64 overflow-auto rounded-lg border border-slate-200" },
        h(
          "table",
          { class: "w-full" },
          h("thead", null, h("tr", null, h("th", { scope: "col", class: "px-3 py-1.5 text-left text-2xs uppercase text-slate-600" }, "Période"), h("th", { scope: "col", class: "px-3 py-1.5 text-right text-2xs uppercase text-slate-600" }, valueLabel))),
          h("tbody", null, points.map((p) => h("tr", { class: "border-t border-slate-200" }, h("td", { class: "px-3 py-1" }, p.title), h("td", { class: "px-3 py-1 text-right tabular-nums" }, format(p.value)))))
        )
      )
    );
  }

  // ---------------------------------------------------------------------------------------
  // Graphiques SVG : une série, survol + clavier (flèches), tableau des valeurs dessous.

  function niceMax(max) {
    if (max <= 0) return 1;
    const pow = 10 ** Math.floor(Math.log10(max));
    const step = [1, 2, 2.5, 5, 10].find((s) => s * pow >= max / 4) * pow;
    return Math.ceil(max / step) * step;
  }

  function chartShell(ariaLabel, draw, points, valueLabel, format) {
    const wrapper = h("div", { class: "relative" });
    const tooltip = h("div", { class: "pointer-events-none absolute z-10 hidden rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg", role: "presentation" });
    const holder = h("div", { class: "w-full" });
    wrapper.append(holder, tooltip);
    let width = 0;
    const redraw = () => {
      const w = Math.max(280, Math.floor(holder.clientWidth));
      if (w === width) return;
      width = w;
      holder.replaceChildren(draw(w, tooltip, ariaLabel));
    };
    requestAnimationFrame(redraw);
    if (typeof ResizeObserver === "function") new ResizeObserver(() => redraw()).observe(holder);
    return h("div", { class: "space-y-3" }, wrapper, valuesTable(points, valueLabel, format));
  }

  function showTooltip(tooltip, x, y, width, value, label) {
    tooltip.replaceChildren(h("p", { class: "font-semibold text-slate-900 tabular-nums" }, value), h("p", { class: "text-slate-600" }, label));
    tooltip.classList.remove("hidden");
    const left = Math.min(Math.max(0, x - 70), Math.max(0, width - 160));
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${Math.max(0, y - 58)}px`;
  }

  function axisY(g, max, top, plotH, left, right, format) {
    for (let i = 0; i <= 4; i++) {
      const v = (max / 4) * i;
      const y = top + plotH - (v / max) * plotH;
      g.append(
        svg("line", { x1: left, x2: right, y1: y, y2: y, stroke: C.grid, "stroke-width": 1, "shape-rendering": "crispEdges" }),
        svg("text", { x: left - 8, y: y + 4, "text-anchor": "end", fill: C.tick, "font-size": 12, class: "tabular-nums" }, format(v))
      );
    }
  }

  function barChart({ points, ariaLabel, valueLabel, format = fmtInt, height = 220, hue = HUES.cost }) {
    const draw = (width, tooltip) => {
      const m = { top: 12, right: 12, bottom: 28, left: 48 };
      const plotW = width - m.left - m.right;
      const plotH = height - m.top - m.bottom;
      const max = niceMax(Math.max(0, ...points.map((p) => p.value)));
      const slot = plotW / Math.max(1, points.length);
      const barW = Math.max(1, Math.min(24, slot - 2));
      const root = svg("svg", { width, height, viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": ariaLabel, tabindex: 0, class: "focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 rounded" });
      const g = svg("g");
      axisY(g, max, m.top, plotH, m.left, width - m.right, (v) => fmtInt(v));
      const base = m.top + plotH;
      const bars = points.map((p, i) => {
        const bh = (p.value / max) * plotH;
        const x = m.left + i * slot + (slot - barW) / 2;
        const y = base - bh;
        const r = Math.min(4, barW / 2, bh);
        const d = bh <= 0 ? "" : `M${x},${base} V${y + r} Q${x},${y} ${x + r},${y} H${x + barW - r} Q${x + barW},${y} ${x + barW},${y + r} V${base} Z`;
        return svg("path", { d, fill: hue.fill });
      });
      g.append(...bars);
      const every = Math.max(1, Math.ceil(points.length / Math.max(2, Math.min(6, Math.floor(plotW / 90)))));
      points.forEach((p, i) => {
        if (i % every !== 0) return;
        g.append(svg("text", { x: m.left + i * slot + slot / 2, y: height - 8, "text-anchor": "middle", fill: C.tick, "font-size": 12 }, p.label));
      });
      let active = -1;
      const activate = (i) => {
        if (active >= 0 && bars[active]) bars[active].setAttribute("fill", hue.fill);
        active = i;
        if (i < 0) {
          tooltip.classList.add("hidden");
          return;
        }
        bars[i].setAttribute("fill", hue.hover);
        const p = points[i];
        showTooltip(tooltip, m.left + i * slot + slot / 2, base - (p.value / max) * plotH, width, format(p.value), p.title);
      };
      // Zones de survol : toute la hauteur de chaque colonne, plus large que la barre.
      points.forEach((p, i) => {
        g.append(svg("rect", { x: m.left + i * slot, y: m.top, width: slot, height: plotH, fill: "transparent", onpointerenter: () => activate(i), onpointermove: () => activate(i) }));
      });
      root.addEventListener("pointerleave", () => activate(-1));
      root.addEventListener("focus", () => activate(active >= 0 ? active : points.length - 1));
      root.addEventListener("blur", () => activate(-1));
      root.addEventListener("keydown", (e) => {
        const next = { ArrowRight: active + 1, ArrowLeft: active - 1, Home: 0, End: points.length - 1 }[e.key];
        if (next === undefined) return;
        e.preventDefault();
        activate(Math.max(0, Math.min(points.length - 1, next)));
      });
      root.append(g);
      return root;
    };
    return chartShell(ariaLabel, draw, points, valueLabel, format);
  }

  function lineChart({ points, ariaLabel, valueLabel, format, height = 220, hue = HUES.cost }) {
    const draw = (width, tooltip) => {
      const m = { top: 14, right: 16, bottom: 28, left: 64 };
      const plotW = width - m.left - m.right;
      const plotH = height - m.top - m.bottom;
      const values = points.map((p) => p.value);
      let lo = Math.min(...values);
      let hi = Math.max(...values);
      if (hi === lo) {
        const pad = Math.abs(hi) * 0.01 || 1;
        lo -= pad;
        hi += pad;
      }
      const pad = (hi - lo) * 0.1;
      lo -= pad;
      hi += pad;
      const xAt = (i) => m.left + (points.length === 1 ? plotW / 2 : (i / (points.length - 1)) * plotW);
      const yAt = (v) => m.top + plotH - ((v - lo) / (hi - lo)) * plotH;
      const root = svg("svg", { width, height, viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": ariaLabel, tabindex: 0, class: "focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 rounded" });
      const g = svg("g");
      for (let i = 0; i <= 4; i++) {
        const v = lo + ((hi - lo) / 4) * i;
        const y = yAt(v);
        g.append(
          svg("line", { x1: m.left, x2: width - m.right, y1: y, y2: y, stroke: C.grid, "stroke-width": 1, "shape-rendering": "crispEdges" }),
          svg("text", { x: m.left - 8, y: y + 4, "text-anchor": "end", fill: C.tick, "font-size": 12, class: "tabular-nums" }, format(v))
        );
      }
      const line = points.map((p, i) => `${i ? "L" : "M"}${xAt(i)},${yAt(p.value)}`).join(" ");
      const base = m.top + plotH;
      g.append(
        svg("path", { d: `${line} L${xAt(points.length - 1)},${base} L${xAt(0)},${base} Z`, fill: hue.fill, "fill-opacity": 0.1 }),
        svg("path", { d: line, fill: "none", stroke: hue.fill, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" })
      );
      const last = points.length - 1;
      g.append(svg("circle", { cx: xAt(last), cy: yAt(points[last].value), r: 4, fill: hue.fill, stroke: C.surface, "stroke-width": 2 }));
      const every = Math.max(1, Math.ceil(points.length / Math.max(2, Math.min(6, Math.floor(plotW / 90)))));
      points.forEach((p, i) => {
        if (i % every !== 0 && i !== last) return;
        if (i !== last && last - i < every / 2) return;
        g.append(svg("text", { x: xAt(i), y: height - 8, "text-anchor": i === last ? "end" : "middle", fill: C.tick, "font-size": 12 }, p.label));
      });
      const cross = svg("line", { y1: m.top, y2: base, stroke: C.secondary, "stroke-width": 1, visibility: "hidden" });
      const dot = svg("circle", { r: 4, fill: hue.fill, stroke: C.surface, "stroke-width": 2, visibility: "hidden" });
      g.append(cross, dot);
      let active = -1;
      const activate = (i) => {
        active = i;
        if (i < 0) {
          cross.setAttribute("visibility", "hidden");
          dot.setAttribute("visibility", "hidden");
          tooltip.classList.add("hidden");
          return;
        }
        const x = xAt(i);
        const y = yAt(points[i].value);
        cross.setAttribute("x1", x);
        cross.setAttribute("x2", x);
        cross.setAttribute("visibility", "visible");
        dot.setAttribute("cx", x);
        dot.setAttribute("cy", y);
        dot.setAttribute("visibility", "visible");
        showTooltip(tooltip, x, y, width, format(points[i].value), points[i].title);
      };
      // Le réticule trouve le jour le plus proche : pas besoin de viser la ligne.
      const hit = svg("rect", { x: m.left, y: m.top, width: plotW, height: plotH, fill: "transparent" });
      hit.addEventListener("pointermove", (e) => {
        const rect = root.getBoundingClientRect();
        const x = ((e.clientX - rect.left) / rect.width) * width;
        const i = points.length === 1 ? 0 : Math.round(((x - m.left) / plotW) * (points.length - 1));
        activate(Math.max(0, Math.min(last, i)));
      });
      g.append(hit);
      root.addEventListener("pointerleave", () => activate(-1));
      root.addEventListener("focus", () => activate(active >= 0 ? active : last));
      root.addEventListener("blur", () => activate(-1));
      root.addEventListener("keydown", (e) => {
        const next = { ArrowRight: active + 1, ArrowLeft: active - 1, Home: 0, End: last }[e.key];
        if (next === undefined) return;
        e.preventDefault();
        activate(Math.max(0, Math.min(last, next)));
      });
      root.append(g);
      return root;
    };
    return chartShell(ariaLabel, draw, points, valueLabel, format);
  }

  // ---------------------------------------------------------------------------------------
  // Rendu

  function renderAll() {
    if (!state.token || (!state.corridors && state.role !== "releveur")) return;
    const latest = state.corridors && state.corridors.latest;
    const status = state.role === "releveur" ? "Saisie des prix" : latest
      ? `Dernier relevé : ${fmtDay(latest.day)} · ${state.corridors.corridors.filter((c) => c.r !== null).length}/294 corridors`
      : "Aucun relevé de taux pour l'instant";
    $("snapshot-status").textContent = status;
    $("snapshot-status-mobile").textContent = status;
    const renderers = {
      overview: renderOverview,
      corridors: renderCorridors,
      indices: renderIndices,
      simulations: renderSimulations,
      pulse: renderPulse,
      benchmark: renderBenchmark,
      releves: (panel) => window.XaalyaReleves.render(panel, { h, api, card, dataTable, badge, emptyState, notice, handleError, fmtInt, fmtPct }),
      store: renderStore,
      method: renderMethod,
    };
    const panel = $(`panel-${state.tab}`);
    panel.replaceChildren();
    renderers[state.tab](panel);
  }

  function scopeLabel() {
    const period = { 7: "7 derniers jours", 30: "30 derniers jours", 90: "90 derniers jours", 365: "12 derniers mois" }[state.period];
    return `${state.corridor || "Tous les corridors"} · ${period}`;
  }

  function renderOverview(panel) {
    const range = periodRange(0);
    const prevRange = periodRange(1);
    const sims = forCorridor(state.sims);
    const store = forCorridor(state.store);
    const nSims = sum(inRange(sims, range));
    const nStore = sum(inRange(store, range), "clicks");
    const latest = state.corridors.latest;
    const firstDay = state.sims.length ? state.sims.reduce((min, r) => (r.day < min ? r.day : min), state.sims[0].day) : null;
    const prevLabel = "la période précédente";

    panel.append(
      h(
        "div",
        { class: "grid gap-4 sm:grid-cols-2 xl:grid-cols-4" },
        statTile("Simulations du comparateur", fmtInt(nSims), changeVs(nSims, sum(inRange(sims, prevRange)), prevLabel), scopeLabel()),
        statTile("Clics xaalyaStore", fmtInt(nStore), changeVs(nStore, sum(inRange(store, prevRange), "clicks"), prevLabel), scopeLabel()),
        statTile(
          "Dernier relevé des taux",
          latest ? fmtDay(latest.day) : "Aucun",
          null,
          latest ? `${state.corridors.corridors.filter((c) => c.r !== null).length}/294 corridors · ${latest.sources.join(", ")}` : "Premier relevé cette nuit à 2 h UTC, ou maintenant avec le bouton en haut."
        ),
        statTile("Historique des simulations", firstDay ? `${fmtInt(X.daysBetween(firstDay, today()) + 1)} j` : "0 j", null, firstDay ? `Depuis le ${fmtDay(firstDay)}` : "Le décompte démarre avec la mise en ligne du site.")
      )
    );

    const series = timeSeries(inRange(sims, range), range);
    panel.append(
      card(
        `Simulations par ${series.unit}`,
        scopeLabel(),
        nSims
          ? barChart({ points: series.points, ariaLabel: `Simulations par ${series.unit}, ${scopeLabel()}`, valueLabel: "Simulations" })
          : emptyState("Aucune simulation sur cette période. Elles sont comptées dès qu'un visiteur utilise le comparateur du site publié.")
      )
    );

    const byCorridor = [...groupSum(inRange(state.sims, range), (r) => r.corridor)].sort((a, b) => b[1] - a[1]).slice(0, 10);
    panel.append(
      h(
        "div",
        { class: "grid gap-6 xl:grid-cols-2" },
        card(
          "Corridors les plus simulés",
          "Tous corridors, sur la période choisie",
          byCorridor.length
            ? dataTable({
                columns: [
                  { key: "corridor", label: "Corridor", format: (r) => corridorButton(r.corridor) },
                  { key: "count", label: "Simulations", align: "right", format: (r) => fmtInt(r.count) },
                  { key: "share", label: "Part", align: "right", format: (r) => fmtShare(r.share) },
                ],
                rows: byCorridor.map(([corridor, count]) => ({ corridor, count, share: count / Math.max(1, sum(inRange(state.sims, range))) })),
                caption: "Corridors les plus simulés",
              })
            : emptyState("Pas encore de simulations.")
        ),
        card(
          "Provenance des données",
          "Ce qui est mesuré, et ce qui vient du modèle du site",
          h(
            "ul",
            { class: "space-y-3 text-sm" },
            h("li", { class: "flex gap-3" }, badge("Mesuré", "measured"), h("span", null, "Taux de référence des 294 corridors, relevés chaque nuit dans les sources publiques ouvertes", latest ? ` (${latest.sources.join(", ")})` : "", ".")),
            h("li", { class: "flex gap-3" }, badge("Mesuré", "measured"), h("span", null, "Simulations du comparateur et clics xaalyaStore : compteurs agrégés par jour, corridor et tranche de montant.")),
            h(
              "li",
              { class: "flex gap-3" },
              badge("Modèle", "model"),
              h("span", null, "Coût des 11 opérateurs et repère bancaire / SWIFT : calculés par le modèle du site", latest ? ` (version ${latest.modelVersion})` : "", ". Ils ne changent pas d'un jour à l'autre tant que le modèle ne change pas : ce ne sont pas des prix observés chez les opérateurs.")
            )
          )
        )
      )
    );
  }

  function corridorButton(corridor) {
    return h(
      "button",
      {
        type: "button",
        class: "font-semibold text-slate-900 hover:text-emerald-700 underline-offset-4 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 rounded",
        onclick: () => {
          state.corridor = corridor;
          $("f-corridor").value = corridor;
          state.selectTab("indices");
        },
      },
      corridor
    );
  }

  function corridorRows() {
    const range = periodRange(0);
    const simsByCorridor = groupSum(inRange(state.sims, range), (r) => r.corridor);
    return state.corridors.corridors.map((c) => {
      const cost = X.costSummary(c, state.amountIdx);
      const bestIdx = c.o ? c.o.indexOf(Math.min(...c.o)) : -1;
      return {
        corridor: c.corridor,
        top12: TOP12.includes(c.corridor),
        r: c.r,
        var1: c.r && c.r1 ? (c.r / c.r1 - 1) * 100 : null,
        var30: c.r && c.r30 ? (c.r / c.r30 - 1) * 100 : null,
        mean: cost ? cost.mean : null,
        best: cost ? cost.best : null,
        bestName: bestIdx >= 0 ? operatorName(bestIdx) : null,
        bank: cost ? cost.bank : null,
        sims: simsByCorridor.get(c.corridor) || 0,
      };
    });
  }

  function renderCorridors(panel) {
    if (!state.corridors.latest) {
      panel.append(emptyState("Aucun relevé des taux pour l'instant. Le worker relève les 294 corridors chaque nuit à 2 h UTC.", csvButton("Relever les taux maintenant", () => takeSnapshot())));
      return;
    }
    const amount = AMOUNTS[state.amountIdx];
    const search = h("input", {
      type: "search",
      id: "corridor-search",
      value: state.corridorSearch,
      placeholder: "EUR/XOF, NGN…",
      class: "bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 w-48 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500",
    });
    const top12 = h("input", { type: "checkbox", id: "corridor-top12", class: "accent-emerald-600 w-4 h-4" });
    top12.checked = state.top12Only;
    const tableHolder = h("div");
    const count = h("p", { class: "text-xs text-slate-600", "aria-live": "polite" });

    const allRows = corridorRows();
    const columns = [
      { key: "corridor", label: "Corridor", format: (r) => h("span", { class: "inline-flex items-center gap-2" }, corridorButton(r.corridor), r.top12 ? badge("Top 12", "muted") : null) },
      { key: "r", label: "Taux de référence", align: "right", defaultDir: -1, format: (r) => fmtRate(r.r) },
      { key: "var1", label: "Var. 1 j", align: "right", defaultDir: -1, format: (r) => fmtSigned(r.var1) },
      { key: "var30", label: "Var. 30 j", align: "right", defaultDir: -1, format: (r) => fmtSigned(r.var30) },
      { key: "mean", label: "Cost Index", align: "right", format: (r) => fmtPct(r.mean) },
      { key: "bestName", label: "Meilleur opérateur", format: (r) => (r.bestName ? `${r.bestName} · ${fmtPct(r.best)}` : NA) },
      { key: "bank", label: "Banque / SWIFT", align: "right", format: (r) => fmtPct(r.bank) },
      { key: "sims", label: "Simulations", align: "right", defaultDir: -1, format: (r) => fmtInt(r.sims) },
    ];
    const visibleRows = () => {
      const q = state.corridorSearch.trim().toUpperCase();
      return allRows.filter((r) => (!state.top12Only || r.top12) && (!q || r.corridor.includes(q)));
    };
    const drawTable = () => {
      const rows = visibleRows();
      count.textContent = `${rows.length} corridor${rows.length > 1 ? "s" : ""} affiché${rows.length > 1 ? "s" : ""} sur 294`;
      tableHolder.replaceChildren(
        rows.length
          ? dataTable({
              columns,
              rows,
              sort: state.corridorSort,
              onSort: (sort) => {
                state.corridorSort = sort;
                drawTable();
              },
              caption: "Corridors",
              maxHeight: true,
            })
          : emptyState("Aucun corridor ne correspond.")
      );
    };
    search.addEventListener("input", () => {
      state.corridorSearch = search.value;
      drawTable();
    });
    top12.addEventListener("change", () => {
      state.top12Only = top12.checked;
      drawTable();
    });

    panel.append(
      h(
        "div",
        { class: "flex flex-wrap items-end justify-between gap-3" },
        h(
          "div",
          { class: "flex flex-wrap items-end gap-4" },
          h("div", null, h("label", { for: "corridor-search", class: "block text-2xs font-semibold text-slate-500 uppercase tracking-wider mb-1" }, "Rechercher"), search),
          h("label", { for: "corridor-top12", class: "inline-flex items-center gap-2 text-sm text-slate-700 pb-2" }, top12, "Top 12 seulement")
        ),
        csvButton("Exporter en CSV", () =>
          downloadCsv(
            `xaalya-corridors-${state.corridors.latest.day}-${amount}.csv`,
            ["corridor", "taux_reference", "variation_1j_pct", "variation_30j_pct", "cost_index_pct", "meilleur_operateur", "meilleur_cout_pct", "banque_swift_pct", "simulations_periode"],
            visibleRows().map((r) => [r.corridor, r.r, r.var1, r.var30, r.mean, r.bestName, r.best, r.bank, r.sims])
          )
        )
      ),
      h("p", { class: "text-xs text-slate-500" }, `Relevé du ${fmtDay(state.corridors.latest.day)}. Cost Index : moyenne simple des 11 opérateurs (modèle). Banque / SWIFT pour un envoi de ${fmtInt(amount)} dans la devise d'envoi. Simulations : ${scopeLabel().split(" · ")[1]}.`),
      count,
      tableHolder
    );
    drawTable();
  }

  function insufficient(result, what) {
    return h(
      "div",
      { class: "rounded-xl border border-dashed border-slate-300 p-4 space-y-1" },
      h("p", { class: "text-sm font-semibold text-slate-800" }, "Échantillon insuffisant"),
      h("p", { class: "text-xs text-slate-600" }, `${fmtInt(result.n)} simulation${result.n > 1 ? "s" : ""} ${what} ; il en faut au moins ${X.MIN_SAMPLE} pour publier un score.`)
    );
  }

  function scoreBlock(result, title, index) {
    return h(
      "div",
      { class: "flex items-end gap-3" },
      h("p", { class: `text-5xl font-semibold ${SCORE_TEXT[index]}` }, String(result.score), h("span", { class: "text-xl text-slate-600" }, " / 100")),
      h("div", { class: "pb-1" }, h("p", { class: "text-sm font-semibold text-slate-900" }, result.label), h("p", { class: "text-2xs text-slate-500" }, `${title} · n = ${fmtInt(result.n)}`))
    );
  }

  function factList(items) {
    return h(
      "dl",
      { class: "grid grid-cols-2 gap-3" },
      items.map(([label, value]) => h("div", { class: "rounded-xl bg-slate-50 border border-slate-200 p-3 flex flex-col-reverse" }, h("dt", { class: "text-2xs text-slate-500" }, label), h("dd", { class: "text-base font-semibold text-slate-900 tabular-nums" }, value)))
    );
  }

  function notMeasured(items) {
    return h(
      "ul",
      { class: "space-y-1 text-xs text-slate-500" },
      items.map(([what, why]) => h("li", null, h("span", { class: "font-semibold text-slate-600" }, `${what} : `), why))
    );
  }

  function renderIndices(panel) {
    const end = today();
    if (!state.corridor) {
      panel.append(h("div", { class: "rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-700" }, "Choisissez un corridor dans le filtre « Corridor » pour voir le détail de ses quatre indices. Les classements ci-dessous couvrent tous les corridors."));
    } else {
      const rows = state.sims.filter((r) => r.corridor === state.corridor);
      const costHolder = h("div", { class: "min-w-0" }, card("Xaalya Cost Index", `${state.corridor} · chargement de l'historique…`));
      panel.append(costHolder);
      renderCostCard(costHolder);
      panel.append(
        h(
          "div",
          { class: "grid gap-6 xl:grid-cols-3" },
          renderFamilyCard(X.familyIndex(rows, end)),
          renderBuildCard(X.buildIndex(rows, end)),
          renderTravelCard(X.travelSignal(rows, end))
        )
      );
    }
    panel.append(renderRankings(end));
  }

  async function renderCostCard(holder) {
    const corridor = state.corridor;
    const entry = latestEntry(corridor);
    const latest = state.corridors.latest;
    const amount = AMOUNTS[state.amountIdx];
    const [source, target] = corridor.split("/");
    if (!latest || !entry || entry.r === null) {
      holder.replaceChildren(card("Xaalya Cost Index", corridor, emptyState(latest ? "Pas de taux pour ce corridor dans le dernier relevé." : "Aucun relevé des taux pour l'instant.")));
      return;
    }
    let points = [];
    let seriesError = null;
    try {
      points = await loadSeries(corridor);
    } catch (err) {
      if (err.status === 401) return handleError(err);
      seriesError = err.message;
    }
    if (state.corridor !== corridor || state.tab !== "indices") return; // filtre changé entre-temps

    const cost = X.costSummary(entry, state.amountIdx);
    const meanOf = (p) => {
      const v = Object.values(p.ops || {});
      return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
    };
    const pointOn = (day) => points.find((p) => p.day === day);
    const prev1 = pointOn(X.addDays(latest.day, -1));
    const prev30 = pointOn(X.addDays(latest.day, -30));
    const last30 = points.filter((p) => p.day > X.addDays(latest.day, -30));
    const costVol = X.volatility(last30.map(meanOf));
    const rateVol = X.volatility(last30.map((p) => p.r));
    const received = (pct) => amount * entry.r * (1 - pct / 100);
    const recvFmt = (v) => `${nf(v >= 1000 ? 0 : 2).format(v)} ${target}`;

    const opRows = entry.o.map((pct, i) => ({ name: operatorName(i), category: state.corridors.operators[i] ? state.corridors.operators[i].category : "-", pct, received: received(pct), bank: false }));
    if (cost.bank !== null) opRows.push({ name: "Banque / SWIFT (repère)", category: "banque", pct: cost.bank, received: received(cost.bank), bank: true });

    const deltas = [
      ["vs veille", prev1 ? cost.mean - meanOf(prev1) : null],
      ["vs J-30", prev30 ? cost.mean - meanOf(prev30) : null],
    ]
      .map(([label, d]) => `${d === null ? NA : fmtSigned(d, 2, " pt")} ${label}`)
      .join(" · ");

    holder.replaceChildren(
      accentCard(
        "cost",
        "Xaalya Cost Index",
        `${corridor} · envoi de ${fmtInt(amount)} ${source} · relevé du ${fmtDay(latest.day)}`,
        h(
          "div",
          { class: "grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]" },
          h(
            "div",
            { class: "space-y-4 min-w-0" },
            h("div", null, h("p", { class: "text-6xl font-semibold text-emerald-700" }, fmtPct(cost.mean)), h("p", { class: "text-xs text-slate-600 mt-1" }, "Coût total moyen des 11 opérateurs (moyenne simple, comme RPW)"), h("p", { class: "text-xs text-slate-600" }, deltas)),
            factList([
              ["Meilleur opérateur", `${opRows.filter((r) => !r.bank).sort((a, b) => a.pct - b.pct)[0].name} · ${fmtPct(cost.best)}`],
              ["Banque / SWIFT", fmtPct(cost.bank)],
              ["Écart banque − moyenne", fmtSigned(cost.bank === null ? null : cost.bank - cost.mean, 2, " pt")],
              ["Taux de référence", `${fmtRate(entry.r)} ${target}`],
              ["Volatilité 30 j du coût", costVol ? `σ ${nf(2).format(costVol.sd)} pt · ${fmtPct(costVol.min)} à ${fmtPct(costVol.max)}` : NA],
              ["Taux sur 30 j", rateVol ? `${fmtRate(rateVol.min)} à ${fmtRate(rateVol.max)}` : NA],
            ]),
            h("div", { class: "space-y-1" }, h("p", { class: "text-2xs font-semibold uppercase tracking-wider text-slate-500" }, "Pas encore mesuré"), notMeasured([
              ["Frais vs marge FX", "le modèle actuel donne un coût total par opérateur, sans séparer frais affichés et marge de change."],
              ["Indice pondéré par les simulations", "il faudrait compter les clics vers chaque opérateur, ce qui n'est pas fait."],
            ]))
          ),
          h(
            "div",
            { class: "space-y-4 min-w-0" },
            dataTable({
              columns: [
                { key: "name", label: "Opérateur", sortable: false, format: (r) => h("span", { class: r.bank ? "text-slate-600" : "text-slate-900" }, r.name) },
                { key: "pct", label: "Coût total", align: "right", sortable: false, format: (r) => fmtPct(r.pct) },
                { key: "received", label: "Reçu estimé", align: "right", sortable: false, format: (r) => recvFmt(r.received) },
              ],
              rows: opRows.sort((a, b) => a.pct - b.pct),
              caption: `Coût par opérateur, ${corridor}`,
            }),
            points.length >= 2
              ? h("div", { class: "space-y-2" }, h("h3", { class: "text-sm font-semibold text-slate-900" }, "Taux de référence, 90 derniers jours"), lineChart({
                  points: points.map((p) => ({ key: p.day, label: fmtDayShort(p.day), title: fmtDay(p.day), value: p.r })),
                  ariaLabel: `Taux de référence ${corridor} sur 90 jours`,
                  valueLabel: `Taux (${target} pour 1 ${source})`,
                  format: fmtRate,
                }))
              : h("p", { class: "text-xs text-slate-500" }, seriesError ? `Historique indisponible : ${seriesError}` : "La courbe apparaît à partir de deux relevés.")
          )
        )
      )
    );
  }

  function renderFamilyCard(r) {
    const body = [];
    if (r.status !== "ok") body.push(insufficient(r, "sur les 7 derniers jours"));
    else {
      body.push(
        scoreBlock(r, "7 derniers jours", "family"),
        factList([
          ["Ticket familial médian", `≈ ${fmtEur(r.medianTicket)}`],
          ["Récurrent (100-300, du 25 au 5)", fmtShare(r.recurrentShare)],
          ["Part familiale (30-400)", fmtShare(r.components.familyShare)],
          ["Jours avec simulations", `${Math.round(r.components.regularity * 7)} / 7`],
        ])
      );
      if (!r.hasHistory) body.push(h("p", { class: "text-2xs text-slate-500" }, "Pas d'historique sur les 4 semaines précédentes : la stabilité du ticket compte pour moitié."));
    }
    if (r.weekly.some((w) => w.count)) {
      body.push(barChart({ points: r.weekly.map((w) => ({ key: w.from, label: fmtDayShort(w.from), title: `Semaine du ${fmtDayShort(w.from)} au ${fmtDay(w.to)}`, value: w.count })), ariaLabel: "Simulations familiales (30-400) par semaine, 12 semaines", valueLabel: "Simulations 30-400", height: 160, hue: HUES.family }));
    }
    body.push(notMeasured([
      ["Carte de réception", "la ville de destination n'est pas collectée."],
      ["Pics saisonniers", "lisibles après une année d'historique."],
    ]));
    return accentCard("family", "Xaalya Family Index", "Régularité du soutien familial · 30 à 400 € (équivalent)", ...body);
  }

  function renderBuildCard(r) {
    const body = [];
    if (r.status !== "ok") body.push(insufficient(r, "sur les 30 derniers jours"));
    else {
      body.push(
        scoreBlock(r, "30 derniers jours", "build"),
        factList([
          ["Ticket chantier médian", `≈ ${fmtEur(r.medianTicket)}${r.medianTicketChange === null ? "" : ` (${fmtSigned(r.medianTicketChange * 100, 0)} vs il y a 3 mois)`}`],
          ["Simulations > 1 000 €", fmtShare(r.share1000)],
          ["Simulations > 3 000 €", fmtShare(r.share3000)],
          ["Régularité sur 3 mois", `${Math.round(r.regularity * 3)} / 3 mois`],
          ["1 000-2 000 €", fmtShare(r.split["1000-2000"])],
          ["2 000-5 000 € / ≥ 5 000 €", `${fmtShare(r.split["2000-5000"])} / ${fmtShare(r.split["5000+"])}`],
        ])
      );
    }
    if (r.monthly.some((m) => m.count)) {
      body.push(barChart({ points: r.monthly.map((m) => ({ key: m.month, label: fmtMonth(m.month), title: fmtMonth(m.month), value: m.count })), ariaLabel: "Simulations de plus de 1 000 € par mois, 12 mois", valueLabel: "Simulations > 1 000 €", height: 160, hue: HUES.build }));
    }
    body.push(notMeasured([
      ["Construction progressive", "suppose de suivre les envois d'une même personne d'un mois à l'autre : exclu par principe."],
      ["Zones chaudes", "la ville de destination n'est pas collectée."],
    ]));
    return accentCard("build", "Xaalya Build Index", "Envois destinés à la construction · plus de 1 000 € (équivalent)", ...body);
  }

  function renderTravelCard(r) {
    const body = [];
    if (r.status !== "ok") body.push(insufficient(r, "sur les 7 derniers jours"));
    else {
      body.push(
        scoreBlock(r, "7 derniers jours", "travel"),
        factList([
          ["Volume vs 4 semaines", fmtSigned(r.volumeChange === null ? null : r.volumeChange * 100, 0)],
          ["Part 400-1 500 €", `${fmtShare(r.travelShare)} (avant : ${fmtShare(r.travelSharePrev)})`],
          ["Ticket pré-voyage médian", `≈ ${fmtEur(r.medianTicket)}`],
          ["Fenêtre de départs estimée", `${fmtDayShort(r.window.from)} au ${fmtDayShort(r.window.to)}`],
        ])
      );
    }
    if (r.event) {
      const when = r.event.days === 0 ? "aujourd'hui" : r.event.days === 1 ? "demain" : `dans ${fmtInt(r.event.days)} jours`;
      body.push(h("p", { class: "text-xs text-slate-600" }, `Prochain événement : ${r.event.name}, ${fmtDay(r.event.date)}${r.event.estimated ? " (date estimée)" : ""}, ${when}.`));
    }
    if (r.weekly.some((w) => w.count)) {
      body.push(barChart({ points: r.weekly.map((w) => ({ key: w.from, label: fmtDayShort(w.from), title: `Semaine du ${fmtDayShort(w.from)} au ${fmtDay(w.to)}`, value: w.count })), ariaLabel: "Simulations par semaine, 12 semaines", valueLabel: "Simulations", height: 160, hue: HUES.travel }));
    }
    body.push(notMeasured([["Prix des billets", "pas de source publique branchée pour l'instant."]]));
    return accentCard("travel", "Xaalya Travel Signal", "Préparation de voyage · 400 à 1 500 € (équivalent)", ...body);
  }

  function renderRankings(end) {
    const rank = (fn) => X.rankCorridors(state.sims, end, fn).slice(0, 10);
    const table = (title, ranked, extra) =>
      card(
        title,
        "Corridors avec au moins 30 simulations sur la fenêtre",
        ranked.length
          ? dataTable({
              columns: [
                { key: "corridor", label: "Corridor", format: (r) => corridorButton(r.corridor) },
                { key: "score", label: "Score", align: "right", format: (r) => `${r.score}` },
                extra,
                { key: "n", label: "n", align: "right", format: (r) => fmtInt(r.n) },
              ],
              rows: ranked,
              caption: title,
            })
          : emptyState("Aucun corridor n'a encore assez de simulations.")
      );
    return h(
      "div",
      { class: "grid gap-6 xl:grid-cols-3" },
      table("Classement Family", rank(X.familyIndex), { key: "medianTicket", label: "Ticket", align: "right", format: (r) => `≈ ${fmtEur(r.medianTicket)}` }),
      table("Classement Build", rank(X.buildIndex), { key: "share1000", label: "> 1 000 €", align: "right", format: (r) => fmtShare(r.share1000) }),
      table("Classement Travel", rank(X.travelSignal), { key: "volumeChange", label: "Volume", align: "right", format: (r) => fmtSigned(r.volumeChange === null ? null : r.volumeChange * 100, 0) })
    );
  }

  function renderSimulations(panel) {
    const range = periodRange(0);
    const rows = inRange(forCorridor(state.sims), range);
    const total = sum(rows);
    const bands = X.countsByBand(rows);
    const median = X.groupedMedian(bands);

    panel.append(
      h(
        "div",
        { class: "flex flex-wrap items-end justify-between gap-3" },
        h("p", { class: "text-xs text-slate-500" }, `${scopeLabel()}. Tranches de montant en équivalent euros, calculées dans le navigateur : le montant exact n'est jamais transmis.`),
        csvButton("Exporter en CSV", () =>
          downloadCsv(`xaalya-simulations-${range.from}-${range.to}.csv`, ["jour", "jour_semaine", "corridor", "tranche_eur", "simulations"], rows.map((r) => [r.day, r.weekday, r.corridor, r.amountBand, r.count]))
        )
      ),
      h(
        "div",
        { class: "grid gap-4 sm:grid-cols-3" },
        statTile("Simulations", fmtInt(total), null, scopeLabel()),
        statTile("Corridors simulés", fmtInt(new Set(rows.map((r) => r.corridor)).size), null, "sur 294"),
        statTile("Montant médian estimé", median === null ? NA : `≈ ${fmtEur(median)}`, null, "Médiane interpolée dans les tranches")
      )
    );
    if (!total) {
      panel.append(emptyState("Aucune simulation sur cette période."));
      return;
    }
    const series = timeSeries(rows, range);
    panel.append(card(`Simulations par ${series.unit}`, scopeLabel(), barChart({ points: series.points, ariaLabel: `Simulations par ${series.unit}, ${scopeLabel()}`, valueLabel: "Simulations" })));

    const byWeekday = groupSum(rows, (r) => r.weekday);
    const byCorridor = [...groupSum(rows, (r) => r.corridor)].sort((a, b) => b[1] - a[1]).slice(0, 20);
    panel.append(
      h(
        "div",
        { class: "grid gap-6 xl:grid-cols-3" },
        card(
          "Par tranche de montant",
          "Équivalent euros",
          dataTable({
            columns: [
              { key: "band", label: "Tranche", format: (r) => `${r.band.replace("-", " à ").replace("+", " et plus")} €` },
              { key: "count", label: "Simulations", align: "right", format: (r) => fmtInt(r.count) },
              { key: "share", label: "Part", align: "right", format: (r) => fmtShare(r.share) },
            ],
            rows: X.BANDS.map((b) => b[2]).filter((b) => bands.get(b)).map((band) => ({ band, count: bands.get(band), share: bands.get(band) / total })),
            caption: "Simulations par tranche",
          })
        ),
        card(
          "Par jour de la semaine",
          "Jours en temps universel",
          dataTable({
            columns: [
              { key: "label", label: "Jour" },
              { key: "count", label: "Simulations", align: "right", format: (r) => fmtInt(r.count) },
              { key: "share", label: "Part", align: "right", format: (r) => fmtShare(r.share) },
            ],
            rows: WEEKDAYS.map(([key, label]) => ({ label, count: byWeekday.get(key) || 0, share: (byWeekday.get(key) || 0) / total })),
            caption: "Simulations par jour de la semaine",
          })
        ),
        card(
          "Par corridor",
          state.corridor ? state.corridor : "20 premiers",
          dataTable({
            columns: [
              { key: "corridor", label: "Corridor", format: (r) => corridorButton(r.corridor) },
              { key: "count", label: "Simulations", align: "right", format: (r) => fmtInt(r.count) },
              { key: "share", label: "Part", align: "right", format: (r) => fmtShare(r.share) },
            ],
            rows: byCorridor.map(([corridor, count]) => ({ corridor, count, share: count / total })),
            caption: "Simulations par corridor",
          })
        )
      )
    );
  }

  // ---------------------------------------------------------------------------------------
  // MarketPulse (observé) et Benchmark (modélisé)

  const RAIL_LABELS = [["", "Tous les modes"], ["mobile_money", "Mobile Money"], ["cash_pickup", "Espèces"], ["banque", "Banque"]];
  function selectField(id, label, options, value, onChange) {
    return h(
      "div",
      null,
      h("label", { for: id, class: "block text-2xs font-semibold text-slate-500 uppercase tracking-wider mb-1" }, label),
      h(
        "select",
        { id, class: "bg-white border border-slate-300 rounded-lg pl-3 pr-9 py-2 text-sm text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500", onchange: (e) => onChange(e.target.value) },
        options.map(([v, text]) => h("option", { value: v, selected: v === value }, text))
      )
    );
  }

  const refilter = (key, id) => (value) => {
    state[key] = value;
    renderAll();
    $(id).focus();
  };

  // MarketPulse et Benchmark restent deux produits : mêmes filtres, jamais les mêmes chiffres.
  // « draw » ne reçoit que la réponse de sa propre source.
  let indexRequest = 0;
  async function renderIndexPanel(panel, { path, intro, fields, params, draw }) {
    const request = ++indexRequest;
    const corridor = state.corridor || "EUR/XOF";
    const range = periodRange(0);
    const content = h("div", { class: "space-y-6", "aria-live": "polite" }, emptyState("Chargement…"));
    panel.append(
      h("p", { class: "text-sm text-slate-600" }, state.corridor ? intro : `${intro} Lecture corridor par corridor : EUR/XOF tant qu'aucun n'est choisi.`),
      h("div", { class: "flex flex-wrap items-end gap-4" }, fields),
      content
    );
    const query = new URLSearchParams({ corridor, from: range.from, to: range.to });
    for (const [k, v] of Object.entries(params)) if (v) query.set(k, v);
    try {
      const r = await api(`${path}?${query}`);
      if (request !== indexRequest) return; // un filtre a changé entre-temps
      const name = (code) => (r.operators.find((o) => o.code === code) || { name: code }).name;
      content.replaceChildren(...draw(r, name, `${corridor} · du ${fmtDay(r.from)} au ${fmtDay(r.to)}`));
    } catch (err) {
      if (request !== indexRequest) return;
      content.replaceChildren(emptyState("Les données n'ont pas pu être chargées."));
      handleError(err);
    }
  }

  const railField = () => selectField("f-rail", "Mode de réception", RAIL_LABELS, state.rail, refilter("rail", "f-rail"));
  const weekdayField = () => selectField("f-weekday", "Jour de semaine", [["", "Tous les jours"], ...WEEKDAYS], state.weekday, refilter("weekday", "f-weekday"));
  const panelLink = (tab, text) => h("button", { type: "button", class: "text-sm font-semibold text-emerald-700 underline", onclick: () => state.selectTab(tab) }, text);

  function countryField(key, label, currency) {
    const codes = window.XaalyaPays && window.XaalyaPays.ZONES[currency];
    if (!codes || !codes.includes(state[key])) state[key] = "";
    if (!codes) return null;
    const names = new Intl.DisplayNames("fr", { type: "region" });
    return selectField(`f-${key}`, label, [["", "Tous les pays"], ...codes.map((c) => [c, names.of(c)])], state[key], refilter(key, `f-${key}`));
  }

  function renderPulse(panel) {
    const [source, target] = (state.corridor || "EUR/XOF").split("/");
    const amount = AMOUNTS[state.amountIdx];
    const fields = [countryField("depart", "Pays d'envoi", source), countryField("arrivee", "Pays de réception", target), railField(), weekdayField()];
    return renderIndexPanel(panel, {
      path: "/admin/data/pulse",
      intro: "Qui gagne l'intention des envoyeurs ? Données observées.",
      fields,
      params: { ref: amount, rail: state.rail, weekday: state.weekday, depart: state.depart, arrivee: state.arrivee },
      draw: (r, name, scope) => {
        const soi = r.shareOfIntent;
        const season = r.seasonality;
        const publication = (ok) => badge(ok ? "Publiable" : "Interne : moins de 10", ok ? "measured" : "muted");
        const shares = (title, key, label, rows) =>
          card(
            title,
            `${scope} · ${fmtInt(amount)} ${source}`,
            rows.length
              ? dataTable({
                  columns: [
                    { key, label, format: (o) => (key === "op" ? name(o.op) : (RAIL_LABELS.find(([v]) => v === o.rail) || ["", "Non déterminé"])[1]) },
                    { key: "part", label: "Part d'intention", align: "right", format: (o) => fmtShare(o.part) },
                    { key: "clics", label: "Clics", align: "right", format: (o) => fmtInt(o.clics) },
                    { key: "publiable", label: "Publication", format: (o) => publication(o.publiable) },
                  ],
                  rows,
                  caption: title,
                })
              : emptyState("Aucun clic sortant sur cette sélection.")
          );
        return [
          h(
            "div",
            { class: "grid gap-4 sm:grid-cols-2 xl:grid-cols-4" },
            statTile("Recherches", fmtInt(r.recherches), null, "tous modes de réception"),
            statTile("Départs vers un opérateur", fmtInt(soi.total), null, "clics sortants"),
            statTile("Seasonality Factor", season.facteur === null ? NA : fmtInt(season.facteur), null, season.facteur === null ? `${season.semaines} semaine(s) de référence sur 12` : "100 = moyenne des 12 semaines précédentes")
          ),
          shares("Share of Intent par opérateur", "op", "Opérateur", soi.operateurs),
          shares("Share of Intent par mode de réception", "rail", "Mode", soi.rails),
          csvButton("Exporter l'échantillon publiable (seuil de 10)", () => {
            if (!r.exportSoi.length) return notice("info", "Moins de 10 clics sur cette sélection : rien n'est publiable.");
            const cols = ["origin", "dest", "rail", "part_pct", "is_grouped", "source_type"];
            downloadCsv(`market-pulse-${r.from}-${r.to}.csv`, ["corridor", "montant_ref", "du", "au", ...cols], r.exportSoi.map((l) => [r.corridor, amount, r.from, r.to, ...cols.map((c) => l[c] ?? "")]));
          }),
          panelLink("benchmark", "Vous cherchez un repère de coût ? Voir le Benchmark"),
        ];
      },
    });
  }

  function renderBenchmark(panel) {
    const [source, target] = (state.corridor || "EUR/XOF").split("/");
    return renderIndexPanel(panel, {
      path: "/admin/data/benchmark",
      intro: "Combien coûte réellement un corridor, en repère banques / SWIFT ? Données modélisées.",
      fields: [countryField("arrivee", "Pays de réception", target), railField()],
      params: { rail: state.rail },
      draw: (r, name, scope) => {
        const adjust = (o) => window.XaalyaPays.applyCountryFxAdjustment({ pays: state.arrivee, coutZonePct: o.mediane * 100, tauxReference: r.tauxReference });
        return [
        card(
          "Coût banque / SWIFT par montant",
          `${scope} · dernier relevé, formule privée`,
          r.banque
            ? dataTable({
                columns: [
                  { key: "montant", label: "Montant", align: "right", format: (b) => `${fmtInt(b.montant)} ${source}` },
                  { key: "cout", label: "Coût total", align: "right", format: (b) => fmtPct(b.cout === null ? null : b.cout * 100) },
                  { key: "bps", label: "Écart (bps)", align: "right", format: (b) => fmtInt(b.bps) },
                  { key: "net", label: "Net central", align: "right", format: (b) => (b.net === null ? NA : `${fmtInt(b.net)} ${target}`) },
                ],
                rows: r.banque,
                caption: "Coût bancaire par montant",
              })
            : emptyState("Secret COUT_PRIVE absent du worker, ou aucun relevé sur la période.")
        ),
        card(
          "TCR des opérateurs",
          `${scope} · médiane de ${fmtInt(r.tcr.releves)} relevés, coûts du modèle`,
          r.tcr.operateurs.length
            ? dataTable({
                columns: [
                  { key: "op", label: "Opérateur", format: (o) => name(o.op) },
                  { key: "mediane", label: "TCR médian, zone", align: "right", format: (o) => fmtPct(o.mediane * 100) },
                  ...(state.arrivee ? [
                    { key: "pays", label: "TCR ajusté au pays", align: "right", format: (o) => fmtPct(adjust(o).coutPct) },
                    { key: "delta", label: "delta_bps", align: "right", format: (o) => fmtSigned(adjust(o).delta_bps, 1, "") },
                  ] : []),
                ],
                rows: [...r.tcr.operateurs].sort((a, b) => a.mediane - b.mediane),
                caption: "TCR médian par opérateur",
              })
            : emptyState("Aucun relevé sur cette période."),
          h("p", { class: "text-xs text-slate-500" }, `FX Spread : ${NA} (${r.fxSpread.raison}).`)
        ),
        panelLink("pulse", "Vous cherchez qui gagne l'intention des envoyeurs ? Voir MarketPulse"),
        ];
      },
    });
  }

  function renderStore(panel) {
    const range = periodRange(0);
    const rows = inRange(forCorridor(state.store), range);
    const total = sum(rows, "clicks");
    const byItem = new Map();
    for (const r of rows) {
      const key = [r.itemId, r.partnerId, r.category, r.subVertical].join("|");
      const cur = byItem.get(key) || { itemId: r.itemId, partnerId: r.partnerId, category: r.category, subVertical: r.subVertical, clicks: 0 };
      cur.clicks += r.clicks;
      byItem.set(key, cur);
    }
    panel.append(
      h(
        "div",
        { class: "flex flex-wrap items-end justify-between gap-3" },
        h("p", { class: "text-xs text-slate-500" }, `${scopeLabel()}. Clics sur les offres de la page xaalyaStore.`),
        csvButton("Exporter en CSV", () =>
          downloadCsv(
            `xaalya-store-${range.from}-${range.to}.csv`,
            ["jour", "jour_semaine", "corridor", "categorie", "sous_vertical", "offre", "partenaire", "tranche_montant", "clics"],
            rows.map((r) => [r.day, r.weekday, r.corridor, r.category, r.subVertical, r.itemId, r.partnerId, r.amountBand, r.clicks])
          )
        )
      ),
      h("div", { class: "grid gap-4 sm:grid-cols-2" }, statTile("Clics", fmtInt(total), null, scopeLabel()), statTile("Offres cliquées", fmtInt(byItem.size), null, "offre × partenaire"))
    );
    if (!total) {
      panel.append(emptyState("Aucun clic sur cette période."));
      return;
    }
    const series = timeSeries(rows, range, "clicks");
    panel.append(
      card(`Clics par ${series.unit}`, scopeLabel(), barChart({ points: series.points, ariaLabel: `Clics xaalyaStore par ${series.unit}`, valueLabel: "Clics" })),
      card(
        "Par offre",
        "Du plus cliqué au moins cliqué",
        dataTable({
          columns: [
            { key: "itemId", label: "Offre" },
            { key: "partnerId", label: "Partenaire" },
            { key: "category", label: "Catégorie" },
            { key: "clicks", label: "Clics", align: "right", format: (r) => fmtInt(r.clicks) },
          ],
          rows: [...byItem.values()].sort((a, b) => b.clicks - a.clicks),
          caption: "Clics par offre",
        })
      )
    );
  }

  function renderMethod(panel) {
    const w = X.WEIGHTS;
    const t = X.THRESHOLDS;
    const p = (...c) => h("p", { class: "text-sm text-slate-700" }, ...c);
    const list = (items) => h("ul", { class: "list-disc pl-5 space-y-1 text-sm text-slate-700" }, items.map((i) => h("li", null, i)));
    panel.append(
      h(
        "div",
        { class: "grid gap-6 xl:grid-cols-2" },
        card(
          "Données collectées",
          "Agrégées dès la réception : rien d'individuel n'est stocké",
          list([
            "Taux de référence : chaque nuit à 2 h UTC, mêmes sources publiques et même fusion que rates.json (Fawaz Ahmed, Open ER-API, BCE, parités BCEAO / BEAC).",
            "Coût des 11 opérateurs et repère bancaire : modèle du site, enregistré avec sa version dans chaque relevé.",
            "Simulations : +1 sur « jour × corridor × tranche » quand le comparateur reste stable 2 s après une saisie, une fois par corridor et tranche par page. Non envoyé si le navigateur demande de ne pas être suivi.",
            `Seuil de publication : ${X.MIN_SAMPLE} simulations au moins sur la fenêtre d'un indice.`,
          ])
        ),
        card(
          "Xaalya Cost Index",
          "Coût total = (frais + marge FX) / montant × 100",
          p("Moyenne simple des 11 opérateurs pour le corridor, au relevé du jour, comme la méthode RPW de la Banque mondiale (envoi standard de 200). Le classement compare chaque opérateur et le repère bancaire / SWIFT au montant choisi."),
          p("Volatilité : écart-type, minimum et maximum du Cost Index sur les 30 derniers relevés.")
        ),
        card(
          "Xaalya Family Index",
          "7 derniers jours · tranches 30 à 400 €",
          list([
            `Régularité (${w.family.regularity} pts) : jours avec des simulations familiales, sur 7.`,
            `Part familiale (${w.family.familyShare} pts) : simulations 30-400 / toutes les simulations.`,
            `Stabilité (${w.family.stability} pts) : écart du ticket médian avec les 4 semaines précédentes.`,
            `Absence de pics (${w.family.noPeaks} pts) : 0 point dès ${fmtShare(t.family.peakShareFull)} de simulations au-dessus de 3 000 €.`,
            "Récurrent : simulations 100-300 € faites entre le 25 et le 5 du mois.",
          ])
        ),
        card(
          "Xaalya Build Index",
          "30 derniers jours · tranches au-dessus de 1 000 €",
          list([
            `Part > 1 000 € (${w.build.share1000} pts, maximum à ${fmtShare(t.build.share1000Full)}).`,
            `Part > 3 000 € (${w.build.share3000} pts, maximum à ${fmtShare(t.build.share3000Full)}).`,
            `Régularité (${w.build.regularity} pts) : mois sur les 3 derniers avec au moins ${t.build.monthMinBig} simulations > 1 000 €.`,
            "Ticket chantier : médiane interpolée dans les tranches > 1 000 €, comparée à la même fenêtre 3 mois plus tôt.",
          ])
        ),
        card(
          "Xaalya Travel Signal",
          "7 derniers jours · tranches 400 à 1 500 €",
          list([
            `Volume (${w.travel.volume} pts) : simulations de la semaine vs moyenne des 4 précédentes, maximum à ${fmtSigned(t.travel.volumeFull * 100, 0)}.`,
            `Montée du pré-voyage (${w.travel.preTravelShare} pts) : croissance de la part 400-1 500 €, maximum quand elle double.`,
            `Calendrier (${w.travel.timing} pts) : prochain événement dans 4 à 6 semaines (moitié des points de 2 à 8 semaines).`,
            `Fenêtre de départs : de J+${t.travel.windowStartDays} à J+${t.travel.windowStartDays + t.travel.windowLengthDays}.`,
            `Événements : ${X.EVENTS.map((e) => e.name).join(", ")} (fêtes lunaires : dates estimées).`,
          ])
        ),
        card(
          "Réglage",
          "Le document Data Pro décrit les composantes, pas les poids",
          p("Les poids et seuils ci-dessus sont un premier réglage. Ils se modifient en un seul endroit, xaalya&dash&control/indices.js (WEIGHTS et THRESHOLDS), et les tests vérifient les cas types."),
          p("Tranches en équivalent euros : un envoi de 8 000 CNY compte comme environ 1 000 €, pour que les seuils aient le même sens sur tous les corridors.")
        )
      )
    );
  }

  // ---------------------------------------------------------------------------------------
  // Démarrage

  async function start() {
    if (!X) {
      $("login-error").textContent = "Le module des indices n'a pas pu être chargé.";
      return;
    }
    wireLogin();
    wireControls();
    let saved = null;
    try {
      saved = sessionStorage.getItem(TOKEN_KEY);
    } catch {}
    if (!saved) {
      suivreJeton(); // champ déjà rempli : aperçu local ou navigateur qui restaure la page
      $("token").focus();
      return;
    }
    // Session déjà ouverte dans cet onglet : pas de nouvelle vérification au rechargement.
    verif.enCours = true;
    majBoutonConnexion();
    try {
      await login(saved);
    } catch (err) {
      logout(err.status === 401 ? "Jeton refusé : reconnectez-vous." : err.message);
    } finally {
      verif.enCours = false;
      majBoutonConnexion();
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
