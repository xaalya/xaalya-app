// intra.js : Top corridors intra-africains (/intra-afrique et /intra-afrique/<corridor>).
//
// Seuls des prix RELEVÉS comptent ici : saisis à la main dans le dashboard, datés, jamais écrasés,
// servis par le worker (workers/intra-releves.js) ; intra-releves.json sert de repli.
// Aucune estimation Chow-Lin n'entre dans ce classement. Un corridor est classé quand au moins
// 3 opérateurs vérifiés ont été relevés le même jour, il y a 72 h au plus ; sinon il reste en
// « couverture en cours ». Le calcul se fait à l'affichage : un corridor périmé sort tout seul.
(function () {
  "use strict";

  const HEURE = 3600000;
  const MIN_OPERATEURS = 3;
  const borne = (x) => Math.max(0, Math.min(1, x));

  /** Relevés valables d'un corridor, regroupés par jour (UTC), du plus récent au plus ancien. */
  function joursReleves(donnees, corridor) {
    const jours = new Map();
    for (const o of donnees.observations || []) {
      const op = (donnees.operateurs || {})[o.operateur];
      if (o.corridor !== corridor || !op || op.statut_verification !== "verifie") continue;
      const date = Date.parse(o.date_heure);
      if (!(o.montant_recu > 0) || !(o.montant_envoye > 0) || !(o.taux_reference > 0) || Number.isNaN(date)) continue;
      const jour = new Date(date).toISOString().slice(0, 10);
      if (!jours.has(jour)) jours.set(jour, []);
      jours.get(jour).push({ ...o, nom: op.nom, lien: op.lien_sortant, date, coutPct: (1 - o.montant_recu / (o.montant_envoye * o.taux_reference)) * 100 });
    }
    return Array.from(jours.entries()).sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([jour, releves]) => {
      // Un opérateur relevé deux fois le même jour sur le même canal : le dernier relevé compte.
      const derniers = new Map();
      releves.sort((a, b) => a.date - b.date).forEach((r) => derniers.set(`${r.operateur}|${r.canal}`, r));
      const offres = Array.from(derniers.values()).sort((a, b) => b.montant_recu / b.montant_envoye - a.montant_recu / a.montant_envoye);
      return { jour, offres, nbOperateurs: new Set(offres.map((r) => r.operateur)).size };
    });
  }

  /** Synthèse d'un corridor, ou null s'il n'est pas classable. */
  function synthese(donnees, corridor, maintenant) {
    // Le dernier jour complet : une journée en cours de saisie ne fait pas sortir le corridor.
    const dernier = joursReleves(donnees, corridor).find((j) => j.nbOperateurs >= MIN_OPERATEURS);
    if (!dernier) return null;
    // La fraîcheur est celle du relevé le plus ancien du groupe comparé.
    const ageHeures = (maintenant - Math.min(...dernier.offres.map((r) => r.date))) / HEURE;
    if (ageHeures > 72) return null;
    const parUnite = dernier.offres.map((r) => r.montant_recu / r.montant_envoye);
    const ecartPct = (Math.max(...parUnite) / Math.min(...parUnite) - 1) * 100;
    const coutMoyen = dernier.offres.reduce((s, r) => s + r.coutPct, 0) / dernier.offres.length;
    // Poids du brief : écart 40, coût 25, nombre d'opérateurs 20, fraîcheur 15. Pleins points à 10 %
    // d'écart, 0 % de coût (zéro point à 15 %), 5 opérateurs et moins de 24 h.
    const score = 40 * borne(ecartPct / 10) + 25 * borne(1 - coutMoyen / 15) + 20 * borne(dernier.nbOperateurs / 5) + 15 * (ageHeures < 24 ? 1 : 0.5);
    return { corridor, meilleur: dernier.offres[0], offres: dernier.offres, nbOperateurs: dernier.nbOperateurs, ecartPct, coutMoyen, ageHeures, score: Math.round(score) };
  }

  function classement(donnees, corridors, maintenant) {
    return corridors.map((c) => synthese(donnees, c, maintenant)).filter(Boolean).sort((a, b) => b.score - a.score || a.coutMoyen - b.coutMoyen);
  }

  /** Meilleur montant reçu de chaque jour comparable, sur 30 jours, du plus ancien au plus récent. */
  function historique(donnees, corridor, maintenant) {
    return joursReleves(donnees, corridor)
      .filter((j) => j.nbOperateurs >= MIN_OPERATEURS && maintenant - Date.parse(j.jour) <= 30 * 24 * HEURE)
      .map((j) => ({ jour: j.jour, recuParUnite: j.offres[0].montant_recu / j.offres[0].montant_envoye }))
      .reverse();
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { joursReleves, synthese, classement, historique };
    return;
  }

  // ---------- Affichage ----------

  const FR = (document.documentElement.lang || "fr").slice(0, 2) === "fr";
  const LOCALE = FR ? "fr-FR" : "en-GB";
  const T = FR
    ? { envoi: "Montant envoyé", recu: "Meilleur montant reçu", op: "Opérateur et canal", cout: "Coût total", ecart: "Écart entre opérateurs", nb: "Opérateurs relevés", releve: "Dernier relevé", score: "Score", heures: (h) => `il y a ${h} h`, detail: "Voir le corridor", classe: "Classé", relevePrix: "prix relevé", estimation: "estimation, au prorata du relevé", recuCol: "Montant reçu", delai: "Délai", envoyer: "Voir l'offre", canal: { mobile_money: "mobile money", cash: "espèces", banque: "banque", wallet: "portefeuille" } }
    : { envoi: "Amount sent", recu: "Best amount received", op: "Operator and channel", cout: "Total cost", ecart: "Gap between operators", nb: "Operators recorded", releve: "Last recorded", score: "Score", heures: (h) => `${h}h ago`, detail: "View corridor", classe: "Ranked", relevePrix: "recorded price", estimation: "estimate, pro rata to the recorded price", recuCol: "Amount received", delai: "Delivery time", envoyer: "View offer", canal: { mobile_money: "mobile money", cash: "cash", banque: "bank", wallet: "wallet" } };
  const nombre = (v, dec = 0) => new Intl.NumberFormat(LOCALE, { maximumFractionDigits: dec }).format(v);
  const pct = (v) => `${nombre(v, 1)} %`;

  function el(balise, classe, contenu) {
    const n = document.createElement(balise);
    if (classe) n.className = classe;
    [].concat(contenu === undefined ? [] : contenu).forEach((c) => n.append(c));
    return n;
  }
  const canal = (r) => T.canal[r.canal] || r.canal;

  function badgeFraicheur(heures) {
    const couleur = heures < 24 ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/30" : "bg-amber-500/10 text-amber-300 border-amber-500/30";
    return el("span", `inline-block text-xs font-semibold px-2 py-0.5 rounded border ${couleur}`, T.heures(Math.max(1, Math.round(heures))));
  }

  function afficherClassement(donnees, maintenant) {
    const zone = document.getElementById("ia-classement");
    if (!zone) return;
    const cartes = new Map(Array.from(document.querySelectorAll("[data-corridor-intra]")).map((n) => [n.getAttribute("data-corridor-intra"), n]));
    const liste = classement(donnees, Array.from(cartes.keys()), maintenant);
    if (!liste.length) return;
    zone.replaceChildren(el("ol", "space-y-4", liste.map((s, i) => {
      const c = cartes.get(s.corridor);
      const ligne = (titre, valeur) => el("div", "", [el("dt", "text-xs text-navy-300", titre), el("dd", "font-semibold text-white tabular-nums", valeur)]);
      const contenu = [
        el("div", "flex flex-wrap items-baseline justify-between gap-3", [
          el("h3", "text-lg font-bold text-white", `${i + 1}. ${c.querySelector("h3").textContent}`),
          el("span", "text-sm font-semibold text-emerald-400 tabular-nums", `${T.score} ${s.score}/100`),
        ]),
        el("dl", "grid grid-cols-2 lg:grid-cols-4 gap-4 text-sm", [
          ligne(T.envoi, `${nombre(s.meilleur.montant_envoye)} ${c.getAttribute("data-envoi")}`),
          ligne(T.recu, `${nombre(s.meilleur.montant_recu)} ${c.getAttribute("data-reception")}`),
          ligne(T.op, `${s.meilleur.nom} · ${canal(s.meilleur)}`),
          ligne(T.cout, pct(s.meilleur.coutPct)),
          ligne(T.ecart, pct(s.ecartPct)),
          ligne(T.nb, String(s.nbOperateurs)),
          ligne(T.releve, badgeFraicheur(s.ageHeures)),
        ]),
      ];
      const lien = c.querySelector("a[href]");
      if (lien) {
        const a = el("a", "inline-block text-sm font-semibold text-emerald-400 hover:underline", `${T.detail} →`);
        a.href = lien.getAttribute("href");
        contenu.push(a);
      }
      const statut = c.querySelector("[data-statut]");
      if (statut) statut.textContent = T.classe;
      return el("li", "bg-navy-900/80 border border-navy-800 rounded-2xl p-5 space-y-4", contenu);
    })));
  }

  function courbe(points, montant, devise) {
    const v = points.map((p) => p.recuParUnite * montant);
    const min = Math.min(...v);
    const max = Math.max(...v);
    const x = (i) => 10 + (i * 580) / (v.length - 1);
    const y = (n) => (max === min ? 60 : 105 - ((n - min) / (max - min)) * 90);
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 600 120");
    svg.setAttribute("class", "w-full h-auto");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", `${T.recu} : ${nombre(v[0])} → ${nombre(v[v.length - 1])} ${devise}`);
    const trace = document.createElementNS(svg.namespaceURI, "polyline");
    trace.setAttribute("points", v.map((n, i) => `${x(i).toFixed(1)},${y(n).toFixed(1)}`).join(" "));
    trace.setAttribute("fill", "none");
    trace.setAttribute("stroke", "#34d399");
    trace.setAttribute("stroke-width", "3");
    svg.append(trace);
    return el("figure", "space-y-2", [svg, el("figcaption", "text-xs text-navy-300 tabular-nums", `${points[0].jour} → ${points[points.length - 1].jour} · min ${nombre(min)} · max ${nombre(max)} ${devise}`)]);
  }

  function afficherFiche(donnees, maintenant) {
    const fiche = document.getElementById("ia-fiche");
    if (!fiche) return;
    const champ = document.getElementById("ia-montant");
    const reference = document.getElementById("ia-reference");
    const zone = document.getElementById("ia-offres");
    const taux = Number(fiche.getAttribute("data-taux"));
    const devise = fiche.getAttribute("data-reception");
    const corridor = fiche.getAttribute("data-corridor-intra");
    const s = donnees && synthese(donnees, corridor, maintenant);

    function maj() {
      const montant = Number(champ.value);
      const valide = Number.isFinite(montant) && montant > 0;
      reference.textContent = valide ? `${nombre(montant * taux)} ${devise}` : "-";
      if (!s || !valide) return;
      zone.replaceChildren(el("ol", "space-y-3", s.offres.map((r) => {
        const exact = montant === r.montant_envoye;
        const li = el("li", "bg-navy-900/80 border border-navy-800 rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-3 items-center gap-4", [
          el("div", "", [el("p", "font-bold text-white", r.nom), el("p", "text-xs text-navy-300", [canal(r), r.delai ? ` · ${T.delai} : ${r.delai}` : ""].join(""))]),
          el("div", "", [el("p", "text-xl font-bold text-emerald-400 tabular-nums", `${nombre((r.montant_recu * montant) / r.montant_envoye)} ${devise}`), el("p", "text-xs text-navy-300", `${exact ? T.relevePrix : T.estimation} · ${T.cout} ${pct(r.coutPct)} · ${new Date(r.date).toLocaleString(LOCALE, { dateStyle: "short", timeStyle: "short" })}`)]),
        ]);
        if (/^https:\/\//.test(r.lien || "")) {
          const a = el("a", "justify-self-start sm:justify-self-end px-4 py-2.5 rounded-xl text-sm font-semibold bg-emerald-500 hover:bg-emerald-400 text-navy-950 transition", T.envoyer);
          a.href = r.lien;
          a.target = "_blank";
          a.rel = "noopener noreferrer";
          li.append(a);
        }
        return li;
      })));
      const points = historique(donnees, corridor, maintenant);
      if (points.length > 1) document.getElementById("ia-historique").replaceChildren(courbe(points, montant, devise));
    }
    champ.addEventListener("input", maj);
    maj();
  }

  // Sans relevés (fichier absent, réseau coupé), la page garde son texte « couverture en cours ».
  const LOCAL = ["127.0.0.1", "localhost"].includes(location.hostname);
  const WORKER = LOCAL ? "http://127.0.0.1:8787" : "https://xaalya-store-telemetry.xaalya.workers.dev";
  const lire = (adresse) => fetch(adresse, { credentials: "omit" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  lire(`${WORKER}/intra/releves`)
    .then((donnees) => donnees || lire("/intra-releves.json"))
    .then((donnees) => {
      const maintenant = Date.now();
      if (donnees) afficherClassement(donnees, maintenant);
      afficherFiche(donnees, maintenant);
    });
})();
