// scripts/site/donnees-intra.js : page « Données intra-africaines » (/intra-afrique/donnees), fiches
// produits, grille tarifaire et formulaire de demande, en français et en anglais (brief V3, §6 et 10).
//
// Les prix écrits ici sont ceux du brief ; le dashboard peut les changer sans redéploiement (worker,
// GET /intra/tarifs, lu par /donnees-intra.js). Aucun produit n'est encore livrable : la page
// l'annonce et propose d'être prévenu. Ne pas retirer cette mention avant le premier livrable réel.
"use strict";

const { esc } = require("./gabarit");
const { CORRIDORS, SLUG: HUB } = require("./intra");

const LANGUES = ["fr", "en"];
const SLUG = `${HUB}/donnees`;

// L'indice de coût n'est vendu qu'à l'unité : la Banque mondiale ne couvre que 4 des 10 corridors.
// Les formules à plusieurs corridors sont donc sur devis.
// prix : euros HT, null = sur devis. Même liste que IA_TARIFS (workers/intra-releves.js), un test y veille.
const TARIFS = [
  { id: "icc-1", produit: "icc", unite: "mois", prix: 149, perimetre: ["1 corridor", "1 corridor"], echantillon: ["1 corridor, 1 mois", "1 corridor, 1 month"] },
  { id: "ecart-1", produit: "ecart", unite: "mois", prix: 99, perimetre: ["1 corridor", "1 corridor"], echantillon: ["1 corridor, 1 mois", "1 corridor, 1 month"] },
  { id: "ecart-10", produit: "ecart", unite: "mois", prix: 499, perimetre: ["10 corridors", "10 corridors"], echantillon: ["1 corridor, 1 mois", "1 corridor, 1 month"] },
  { id: "alerte-1", produit: "alerte", unite: "mois_corridor", prix: 49, perimetre: ["Par corridor suivi", "Per corridor tracked"], echantillon: ["1 alerte type", "1 typical alert"] },
  { id: "fiche-1", produit: "fiche", unite: "fiche", prix: 290, perimetre: ["1 corridor, ponctuel", "1 corridor, one-off"], echantillon: ["Sommaire et 1 page", "Contents and 1 page"] },
  { id: "historique", produit: "historique", unite: "corridor", prix: null, perimetre: ["Par corridor", "Per corridor"], echantillon: ["Non", "No"] },
  { id: "sur-mesure", produit: "surmesure", unite: "corridor", prix: null, perimetre: ["1 corridor hors Top 10", "1 corridor outside the top 10"], echantillon: ["Étude de faisabilité offerte", "Free feasibility study"] },
];
const FORMULES = [
  { id: "formule-essentiel", nom: ["Essentiel", "Essential"], inclus: ["Indice de coût + Écart", "Cost index + Gap"], perimetre: ["1 corridor", "1 corridor"], cible: ["Opérateur présent sur 1 corridor", "Operator active in 1 corridor"], unite: "mois", prix: 199 },
  { id: "formule-pro", nom: ["Pro", "Pro"], inclus: ["Indice de coût + Écart + Alerte", "Cost index + Gap + Alert"], perimetre: ["4 corridors prioritaires", "4 priority corridors"], cible: ["Opérateur, banque régionale", "Operator, regional bank"], unite: "mois", prix: null },
  { id: "formule-institutionnel", nom: ["Institutionnel", "Institutional"], inclus: ["Indice de coût + Écart + Alertes + 4 fiches corridor par an", "Cost index + Gap + Alerts + 4 corridor reports a year"], perimetre: ["Top 10", "Top 10"], cible: ["Régulateur, banque centrale, organisme de développement, grand opérateur", "Regulator, central bank, development organisation, large operator"], unite: "mois", prix: null },
];

const PRODUITS = {
  icc: {
    nom: ["Indice de Coût de Corridor (ICC)", "Corridor Cost Index (CCI)"],
    libelle: ["Estimation mensuelle", "Monthly estimate"],
    contenu: ["Le coût total estimé d'un corridor, mois par mois, en % du montant envoyé. Historique de 24 mois, avec un intervalle de confiance.", "The estimated total cost of a corridor, month by month, as a % of the amount sent. 24 months of history, with a confidence interval."],
    methode: ["Les coûts trimestriels publiés par la Banque mondiale (Remittance Prices Worldwide, CC BY 4.0) sont répartis sur les mois par la méthode Chow-Lin (1971), guidée par le taux de change.", "Quarterly costs published by the World Bank (Remittance Prices Worldwide, CC BY 4.0) are spread over months with the Chow-Lin method (1971), guided by the exchange rate."],
    formule: ["(coût mois 1 + coût mois 2 + coût mois 3) ÷ 3 = coût du trimestre publié", "(month 1 cost + month 2 cost + month 3 cost) ÷ 3 = published quarterly cost"],
    limite: ["C'est le coût moyen d'un corridor, pas le prix d'un opérateur. Le modèle est testé sur les 4 derniers trimestres et son erreur moyenne est publiée. Tous les corridors ne sont pas couverts : sans donnée fiable, aucune estimation n'est donnée.", "This is the average cost of a corridor, not an operator's price. The model is tested on the last 4 quarters and its average error is published. Not every corridor is covered: without reliable data, no estimate is given."],
  },
  ecart: {
    nom: ["Écart de corridor", "Corridor gap"],
    libelle: ["Prix relevés", "Recorded prices"],
    contenu: ["L'écart entre l'opérateur qui fait recevoir le plus et celui qui fait recevoir le moins, chaque mois, par canal : mobile money, espèces ou banque.", "The gap between the operator delivering the most and the one delivering the least, every month, by channel: mobile money, cash or bank."],
    methode: ["Prix relevés à la main, datés et conservés avec leur preuve, pour un même montant envoyé le même jour. L'indice mensuel est la moyenne des jours relevés.", "Prices recorded by hand, dated and kept with evidence, for the same amount sent on the same day. The monthly index is the average of the recorded days."],
    formule: ["(montant reçu le plus élevé ÷ montant reçu le plus bas - 1) × 100", "(highest amount received ÷ lowest amount received - 1) × 100"],
    limite: ["Il faut au moins 3 opérateurs vérifiés le même jour. Aucune estimation n'entre dans cet indice.", "At least 3 verified operators on the same day are required. No estimate enters this index."],
  },
  alerte: {
    nom: ["Alerte variation", "Variation alert"],
    libelle: ["Estimation ou prix relevé, précisé dans l'alerte", "Estimate or recorded price, stated in the alert"],
    contenu: ["Un e-mail mensuel quand le coût d'un corridor suivi bouge de plus que votre seuil (5 % par défaut).", "A monthly email when the cost of a tracked corridor moves by more than your threshold (5% by default)."],
    methode: ["Le coût du mois est comparé à celui du mois précédent, toujours entre données de même nature.", "The month's cost is compared with the previous month's, always between data of the same kind."],
    formule: ["(coût du mois ÷ coût du mois précédent - 1) × 100", "(month's cost ÷ previous month's cost - 1) × 100"],
    limite: ["Un signal mensuel, pas une alerte en temps réel.", "A monthly signal, not a real-time alert."],
  },
  fiche: {
    nom: ["Fiche corridor pro", "Corridor report"],
    libelle: ["Estimations et prix relevés, présentés séparément", "Estimates and recorded prices, shown separately"],
    contenu: ["Un document PDF daté sur un corridor : indice de coût, écart entre opérateurs, opérateurs à fort volume, méthode et limites.", "A dated PDF on one corridor: cost index, gap between operators, high-volume operators, method and limits."],
    methode: ["Elle réunit l'ICC et l'Écart du même mois, avec la date du calcul et les sources utilisées.", "It combines the CCI and the Gap for the same month, with the calculation date and the sources used."],
    formule: ["Celles de l'ICC et de l'Écart de corridor, ci-dessus", "Those of the CCI and the Corridor gap, above"],
    limite: ["Une photographie à sa date : elle n'est pas mise à jour après livraison.", "A snapshot at its date: it is not updated after delivery."],
  },
  historique: { nom: ["Historique long", "Long history"], contenu: ["ICC au-delà de 24 mois, selon les données de la Banque mondiale", "CCI beyond 24 months, depending on World Bank data"] },
  surmesure: { nom: ["Corridor sur mesure", "Custom corridor"], contenu: ["Étude de faisabilité, puis ICC si les données suffisent", "Feasibility study, then CCI if data is sufficient"] },
};
const FICHES = ["icc", "ecart", "alerte", "fiche"];

const TEXTES = {
  title: ["Données intra-africaines : indices de coût, tarifs et échantillons | Xaalya", "Intra-African data: cost indices, pricing and samples | Xaalya"],
  desc: ["Indice de coût de corridor, écart entre opérateurs, alertes et fiches pro sur les corridors intra-africains : méthode, formules et tarifs à partir de, hors taxes.", "Corridor cost index, gap between operators, alerts and reports on intra-African corridors: method, formulas and starting prices, excluding tax."],
  h1: ["Les données des corridors intra-africains", "Intra-African corridor data"],
  intro: ["Ce que coûte un corridor, combien les opérateurs s'écartent et quand cela change. Pour les opérateurs de transfert, banques, régulateurs et organismes de développement.", "What a corridor costs, how far apart operators are and when it changes. For transfer operators, banks, regulators and development organisations."],
  bientot: ["Disponible prochainement", "Coming soon"],
  bientot_txt: ["Ces produits sont en préparation : aucun n'est encore livré. Laissez votre adresse et nous vous écrirons dès que le vôtre sera prêt.", "These products are in preparation: none is delivered yet. Leave your address and we will write to you as soon as yours is ready."],
  prevenir: ["Être prévenu", "Notify me"],
  voir_tarifs: ["Voir les tarifs", "See pricing"],
  retour: ["Top 10 des corridors intra-africains", "Top 10 intra-African corridors"],
  fiches: ["Les produits", "The products"],
  l_methode: ["Méthode", "Method"], l_formule: ["Formule", "Formula"], l_limite: ["Limite", "Limit"],
  tarifs: ["Grille tarifaire", "Pricing"],
  tarifs_txt: ["Prix de lancement en euros, hors taxes. Livraison en PDF et CSV par e-mail.", "Launch prices in euros, excluding tax. Delivered as PDF and CSV by email."],
  c_indice: ["Indice", "Index"], c_perimetre: ["Périmètre", "Scope"], c_prix: ["Prix HT", "Price excl. tax"], c_ech: ["Échantillon gratuit", "Free sample"],
  formules: ["Formules", "Packages"], c_formule: ["Formule", "Package"], c_inclus: ["Indices inclus", "Indices included"], c_cible: ["Pour qui", "For whom"],
  annuel: ["Engagement de 12 mois : 15 % de moins sur le prix mensuel, quelle que soit la formule.", "12-month commitment: 15% off the monthly price, for any package."],
  cond: ["Conditions", "Terms"],
  cond1: ["Prix hors taxes ; la TVA dépend du pays du client. Paiement par virement.", "Prices exclude tax; VAT depends on the client's country. Payment by bank transfer."],
  cond2: ["Chaque livraison indique son mois de référence, la date du calcul et les sources utilisées.", "Each delivery states its reference month, the calculation date and the sources used."],
  cond3: ["Un échantillon gratuit par produit et par organisation, marqué « échantillon », envoyé par e-mail.", "One free sample per product and per organisation, marked \"sample\", sent by email."],
  cond4: ["Usage interne : pas de republication des séries sans accord écrit. Tout chiffre rendu public cite « Source : XaalyaData ».", "Internal use: series may not be republished without written consent. Any figure made public must cite \"Source: XaalyaData\"."],
  demande: ["Votre demande", "Your request"],
  demande_txt: ["Nous répondons par e-mail. Aucun paiement n'est demandé ici.", "We reply by email. No payment is requested here."],
  f_type: ["Vous souhaitez", "You would like"],
  t_prevenir: ["Être prévenu de la disponibilité", "To be notified when available"], t_echantillon: ["Un échantillon gratuit, dès qu'il est prêt", "A free sample, as soon as it is ready"], t_devis: ["Un devis", "A quote"],
  f_produit: ["Produit ou formule", "Product or package"], f_corridor: ["Corridor visé", "Corridor of interest"], f_plusieurs: ["Plusieurs corridors", "Several corridors"], f_autre: ["Autre corridor (à préciser)", "Another corridor (please specify)"],
  f_org: ["Organisation", "Organisation"], f_fonction: ["Fonction", "Job title"], f_nom: ["Nom", "Name"], f_email: ["Adresse e-mail", "Email address"], f_details: ["Précisions (facultatif)", "Details (optional)"],
  f_piege: ["Ne pas remplir", "Do not fill in"],
  f_accord: ["J'accepte que Xaalya utilise mon nom, mon adresse e-mail, mon organisation, ma fonction et ma demande uniquement pour y répondre. Détails et droits : <a>politique de confidentialité</a>.", "I agree that Xaalya may use my name, email address, organisation, job title and request solely to reply to it. Details and rights: <a>privacy policy</a>."],
  f_envoyer: ["Envoyer le message", "Send message"],
  u_mois: ["/ mois", "/ month"], u_mois_corridor: ["/ mois / corridor", "/ month / corridor"], u_fiche: ["/ fiche", "/ report"], u_corridor: ["/ corridor", "/ corridor"],
};

const cle = (id) => id.replace(/-/g, "_");
const texteAccord = (t) => t.replace("<a>", '<a href="/confidentialite.html" class="font-semibold text-emerald-400 underline">');
function textePrix(lang, prix) {
  if (prix === null) return lang === "fr" ? "Sur devis" : "On request";
  return lang === "fr" ? `À partir de ${new Intl.NumberFormat("fr-FR").format(prix)} €` : `From €${new Intl.NumberFormat("en-GB").format(prix)}`;
}

function textes(lang) {
  const i = LANGUES.indexOf(lang);
  const T = { pageName: ["Données intra-africaines", "Intra-African data"][i] };
  for (const [k, v] of Object.entries(TEXTES)) T[`di_${k}`] = k === "f_accord" ? texteAccord(v[i]) : v[i];
  for (const [p, fiche] of Object.entries(PRODUITS)) for (const [k, v] of Object.entries(fiche)) T[`di_${p}_${k}`] = v[i];
  for (const t of [...TARIFS, ...FORMULES]) {
    T[`di_p_${cle(t.id)}`] = textePrix(lang, t.prix);
    for (const k of ["perimetre", "echantillon", "nom", "inclus", "cible"]) if (t[k]) T[`di_${k}_${cle(t.id)}`] = t[k][i];
  }
  for (const c of CORRIDORS) T[`di_c_${cle(c.id)}`] = c[lang];
  return T;
}

function main(T) {
  const t = (k, balise = "span", classe = "") => `<${balise} data-i18n="di_${k}"${classe ? ` class="${classe}"` : ""}>${esc(T[`di_${k}`])}</${balise}>`;
  const prix = (x) => `<span data-tarif="${x.id}" class="font-semibold text-white tabular-nums">${t(`p_${cle(x.id)}`)} <span data-unite data-i18n="di_u_${x.unite}"${x.prix === null ? ' class="hidden"' : ""}>${esc(T[`di_u_${x.unite}`])}</span></span>`;
  const bouton = (produit, classe) => `<a href="#demande" data-produit="${produit}" class="${classe}">${t("prevenir")}<span class="sr-only"> : ${t(`${produit}_nom`)}</span></a>`;
  const VERT = "inline-flex justify-center items-center px-4 py-2.5 rounded-xl text-sm font-semibold bg-emerald-500 hover:bg-emerald-400 text-navy-950 transition";
  const fiches = FICHES.map((p) => {
    const depart = TARIFS.find((x) => x.produit === p);
    const ligne = (k) => `<div>${t(`l_${k}`, "dt", "text-xs font-semibold text-navy-300")}${t(`${p}_${k}`, "dd", k === "formule" ? "font-semibold text-white" : "text-navy-200")}</div>`;
    return `        <article id="${p}" class="bg-navy-900/80 border border-navy-800 rounded-2xl p-5 sm:p-6 flex flex-col gap-4">
          <div class="space-y-2">
            ${t(`${p}_nom`, "h3", "text-xl font-bold text-white")}
            ${t(`${p}_libelle`, "p", "text-sm font-semibold text-emerald-400")}
            ${t(`${p}_contenu`, "p", "text-navy-200")}
          </div>
          <dl class="space-y-3 text-sm">${["methode", "formule", "limite"].map(ligne).join("")}</dl>
          <div class="mt-auto pt-2 flex flex-wrap items-center justify-between gap-3"><p class="text-sm">${prix(depart)}</p>${bouton(p, VERT)}</div>
        </article>`;
  }).join("\n");
  const cellule = (col, contenu) => `<td role="cell" data-label="${esc(T[`di_${col}`])}" class="py-3 pr-3 align-top">${contenu}</td>`;
  const entete = (cols) => `<thead role="rowgroup"><tr role="row" class="border-b border-navy-800 text-xs text-navy-300">${cols.map((c) => t(c, "th").replace("<th ", '<th scope="col" role="columnheader" class="py-2.5 pr-3" ')).join("")}</tr></thead>`;
  const table = (titre, cols, lignes) => `      <table class="mp-table w-full text-left border-collapse text-sm text-navy-200" role="table">
        <caption class="sr-only" data-i18n="di_${titre}">${esc(T[`di_${titre}`])}</caption>
        ${entete(cols)}
        <tbody role="rowgroup" class="divide-y divide-navy-800/70">
${lignes.join("\n")}
        </tbody>
      </table>`;
  const tete = (col, contenu) => `          <tr role="row"><th scope="row" role="rowheader" data-label="${esc(T[`di_${col}`])}" class="py-3 pr-3 align-top font-semibold text-white">${contenu}</th>`;
  const lignesTarifs = TARIFS.map((x) => `${tete("c_indice", t(`${x.produit}_nom`) + (FICHES.includes(x.produit) ? "" : t(`${x.produit}_contenu`, "span", "block font-normal text-navy-300")))}${cellule("c_perimetre", t(`perimetre_${cle(x.id)}`))}${cellule("c_prix", prix(x))}${cellule("c_ech", t(`echantillon_${cle(x.id)}`))}</tr>`);
  const lignesFormules = FORMULES.map((x) => `${tete("c_inclus", t(`inclus_${cle(x.id)}`))}${cellule("c_formule", t(`nom_${cle(x.id)}`))}${cellule("c_perimetre", t(`perimetre_${cle(x.id)}`))}${cellule("c_prix", prix(x))}${cellule("c_cible", t(`cible_${cle(x.id)}`))}</tr>`);

  const CHAMP = "w-full rounded-lg border border-navy-700 bg-navy-900 text-white px-3 py-2.5 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/30";
  const ERREUR = "hidden mt-1 text-sm text-red-400";
  const label = (id, k) => t(k, "label", "block text-sm font-semibold mb-1.5").replace("<label ", `<label for="${id}" `);
  const saisie = (id, k, attrs) => `<div>${label(id, k)}<input id="${id}" ${attrs} required aria-describedby="${id}-erreur" class="${CHAMP}"><p id="${id}-erreur" class="${ERREUR}"></p></div>`;
  const option = (valeur, k) => t(k, "option").replace("<option ", `<option value="${valeur}" `);
  const liste = (id, k, options) => `<div>${label(id, k)}<select id="${id}" class="${CHAMP}">${options.join("")}</select></div>`;

  return `  <main class="w-full mx-auto px-4 sm:px-8 lg:px-12 py-10 space-y-10 flex-grow">
    <section class="space-y-4">
      <p><a href="/${HUB}.html" class="text-sm font-semibold text-emerald-400 hover:underline"><span aria-hidden="true">←</span> ${t("retour")}</a></p>
      ${t("h1", "h1", "text-3xl sm:text-4xl font-extrabold text-white tracking-tight")}
      ${t("intro", "p", "text-navy-200 max-w-3xl")}
      <div class="bg-navy-900/80 border border-navy-800 rounded-2xl p-5 space-y-1">
        ${t("bientot", "p", "font-bold text-white")}
        ${t("bientot_txt", "p", "text-navy-200")}
      </div>
      <p class="flex flex-wrap items-center gap-4"><a href="#demande" class="${VERT}">${t("prevenir")}</a><a href="#tarifs" class="text-sm font-semibold text-emerald-300 underline">${t("voir_tarifs")}</a></p>
    </section>
    <section class="space-y-4" aria-labelledby="di-fiches">
      ${t("fiches", "h2", "text-2xl font-bold text-white").replace("<h2 ", '<h2 id="di-fiches" ')}
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
${fiches}
      </div>
    </section>
    <section id="tarifs" class="bg-navy-900/80 border border-navy-800 rounded-2xl p-5 sm:p-6 space-y-6" aria-labelledby="di-tarifs">
      <div class="space-y-1">
        ${t("tarifs", "h2", "text-2xl font-bold text-white").replace("<h2 ", '<h2 id="di-tarifs" ')}
        ${t("tarifs_txt", "p", "text-navy-200")}
      </div>
${table("tarifs", ["c_indice", "c_perimetre", "c_prix", "c_ech"], lignesTarifs)}
      ${t("formules", "h3", "text-xl font-bold text-white")}
${table("formules", ["c_inclus", "c_formule", "c_perimetre", "c_prix", "c_cible"], lignesFormules)}
      ${t("annuel", "p", "text-navy-200")}
      ${t("cond", "h3", "text-xl font-bold text-white")}
      <ul class="list-disc pl-5 space-y-2 text-navy-200">${[1, 2, 3, 4].map((n) => t(`cond${n}`, "li")).join("")}</ul>
    </section>
    <section id="demande" class="w-full max-w-3xl mx-auto space-y-4" aria-labelledby="di-demande">
      ${t("demande", "h2", "text-2xl font-bold text-white").replace("<h2 ", '<h2 id="di-demande" ')}
      ${t("demande_txt", "p", "text-navy-200")}
      <form id="contact-form" class="bg-navy-900/80 border border-navy-800 rounded-2xl p-5 sm:p-8 space-y-5" novalidate>
        <div class="grid sm:grid-cols-2 gap-5">
          ${liste("di-type", "f_type", ["prevenir", "echantillon", "devis"].map((v) => option(v, `t_${v}`)))}
          ${liste("di-produit", "f_produit", [...Object.keys(PRODUITS).map((p) => option(p, `${p}_nom`)), ...FORMULES.map((f) => option(f.id, `nom_${cle(f.id)}`))])}
          ${liste("di-corridor", "f_corridor", [...CORRIDORS.map((c) => option(c.id, `c_${cle(c.id)}`)), option("plusieurs", "f_plusieurs"), option("autre", "f_autre")])}
          ${saisie("di-org", "f_org", 'type="text" maxlength="120" autocomplete="organization"')}
          ${saisie("di-fonction", "f_fonction", 'type="text" maxlength="100" autocomplete="organization-title"')}
          ${saisie("contact-nom", "f_nom", 'name="nom" type="text" maxlength="100" autocomplete="name"')}
          ${saisie("contact-email", "f_email", 'name="email" type="email" maxlength="254" autocomplete="email"')}
        </div>
        <div>${label("di-details", "f_details")}<textarea id="di-details" rows="4" maxlength="1500" class="${CHAMP}"></textarea></div>
        <!-- Champs lus par contact.js : le sujet est fixe, le message est composé par donnees-intra.js. -->
        <input id="contact-sujet" type="hidden" value="donnees"><textarea id="contact-message" class="hidden" aria-hidden="true" tabindex="-1"></textarea>
        <div class="hidden" aria-hidden="true">${label("contact-site", "f_piege")}<input id="contact-site" name="site" type="text" tabindex="-1" autocomplete="off"></div>
        <div class="flex items-start gap-3">
          <input id="contact-consentement" type="checkbox" required class="mt-1 h-5 w-5 shrink-0 accent-emerald-600" aria-describedby="contact-consentement-erreur">
          <label for="contact-consentement" data-i18n="di_f_accord" class="text-sm">${T.di_f_accord}</label>
        </div>
        <p id="contact-consentement-erreur" class="${ERREUR}"></p>
        <div class="flex flex-col items-center">
          <!-- Affichée par contact.js une fois le consentement coché, comme sur Contact. -->
          <div id="contact-turnstile" class="hidden" data-sitekey="0x4AAAAAAHJbhmuydn6Vtngi" data-theme="light"></div>
          <p id="contact-verification-erreur" class="${ERREUR}"></p>
        </div>
        <div class="flex justify-center"><button id="contact-envoyer" type="submit" disabled data-i18n="di_f_envoyer" class="${VERT} disabled:bg-navy-700 disabled:text-navy-300 disabled:cursor-not-allowed">${esc(T.di_f_envoyer)}</button></div>
        <div id="contact-statut" role="status" aria-live="polite" class="hidden rounded-lg p-4 text-sm"></div>
      </form>
    </section>
  </main>
  <script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" async defer></script>
  <script src="/contact.js" defer></script>
  <script src="/donnees-intra.js" defer></script>`;
}

const jsonLd = (T) => [{
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: [["Xaalya", ""], [T.di_retour, HUB], [T.pageName, SLUG]].map(([name, chemin], i) => ({ "@type": "ListItem", position: i + 1, name, item: `https://xaalya.com/${chemin}` })),
}];

module.exports = { LANGUES, SLUG, TARIFS, FORMULES, PRODUITS, textes, main, jsonLd };
