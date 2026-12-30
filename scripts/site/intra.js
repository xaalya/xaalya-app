// scripts/site/intra.js : pages « Top corridors intra-africains » générées dans les 17 langues.
//
// Le français et l'anglais sont écrits ici ; les autres langues, dans le bloc « intra » de
// scripts/site/textes/<langue>.json.
//
// Les pages ne contiennent aucun prix d'opérateur : ceux-ci viennent d'intra-releves.json, lu et classé
// par /intra.js. Ici : les 10 corridors suivis, le taux de référence (rates.json) et la méthode.
// Les noms d'opérateurs du brief ne sont pas publiés tant que leur licence et leur destination ne
// sont pas vérifiées.
"use strict";

const { esc } = require("./gabarit");
const L = require("./langues");

const SLUG = "intra-afrique";

// Volume : estimations modélisées 2024 du Center for Global Development, en milliards de dollars.
const SOURCE_VOLUMES = "https://afridigest.com/the-25-billion-africa-sends-itself-top-intra-african-remittance-corridors/";
const CORRIDORS = [
  { id: "cameroun-nigeria", pays: ["CM", "NG"], fr: "Cameroun → Nigeria", en: "Cameroon → Nigeria", de: "XAF", vers: "NGN", montant: 100000, volume: 1.4 },
  { id: "nigeria-cameroun", pays: ["NG", "CM"], fr: "Nigeria → Cameroun", en: "Nigeria → Cameroon", de: "NGN", vers: "XAF", montant: 200000 },
  { id: "cote-divoire-ghana", pays: ["CI", "GH"], fr: "Côte d'Ivoire → Ghana", en: "Côte d'Ivoire → Ghana", de: "XOF", vers: "GHS", montant: 100000 },
  { id: "ghana-nigeria", pays: ["GH", "NG"], fr: "Ghana → Nigeria", en: "Ghana → Nigeria", de: "GHS", vers: "NGN", montant: 2000, volume: 0.8 },
  { id: "nigeria-ghana", pays: ["NG", "GH"], fr: "Nigeria → Ghana", en: "Nigeria → Ghana", de: "NGN", vers: "GHS", montant: 200000 },
  { id: "benin-nigeria", pays: ["BJ", "NG"], fr: "Bénin → Nigeria", en: "Benin → Nigeria", de: "XOF", vers: "NGN", montant: 100000, volume: 0.8 },
  { id: "niger-nigeria", pays: ["NE", "NG"], fr: "Niger → Nigeria", en: "Niger → Nigeria", de: "XOF", vers: "NGN", montant: 100000, volume: 1.5 },
  { id: "burkina-faso-cote-divoire", pays: ["BF", "CI"], fr: "Burkina Faso → Côte d'Ivoire", en: "Burkina Faso → Côte d'Ivoire", de: "XOF", vers: "XOF", montant: 100000, volume: 0.7 },
  { id: "afrique-du-sud-zimbabwe", pays: ["ZA", "ZW"], fr: "Afrique du Sud → Zimbabwe", en: "South Africa → Zimbabwe", de: "ZAR", vers: "USD", montant: 2000, volume: 2.3 },
  { id: "kenya-ouganda", pays: ["KE", "UG"], fr: "Kenya → Ouganda", en: "Kenya → Uganda", de: "KES", vers: "UGX", montant: 20000 },
];
// Classement par volume : une seule compilation, jamais mélangée à une autre. Même volume, même rang.
const PAR_VOLUME = CORRIDORS.filter((c) => c.volume).sort((a, b) => b.volume - a.volume);
const SANS_VOLUME = CORRIDORS.filter((c) => !c.volume);
const rangVolume = (c) => 1 + PAR_VOLUME.filter((x) => x.volume > c.volume).length;
const slugCorridor = (c) => `${SLUG}/${c.id}`;
const cle = (c) => c.id.replace(/-/g, "_");

const locale = (lang) => (lang === "en" ? "en-GB" : L.locale(lang));
/** Nom d'un corridor : « pays → pays » dans la langue demandée. */
function nomCorridor(c, lang) {
  const P = L.textes(lang);
  if (!P) return c[lang];
  const [de, vers] = c.pays.map((code) => P.pays[code] || P.intra.pays[code]);
  if (!de || !vers) throw new Error(`Nom de pays manquant (${lang}) pour ${c.id}`);
  return `${de} ${P.fleche || "→"} ${vers}`;
}
const remplirTout = (modeles, vars, ou) => Object.fromEntries(Object.entries(modeles).map(([k, v]) => [k, L.remplir(v, vars, `(${ou}, ${k})`)]));

const nb = (lang, v, dec = 0) => new Intl.NumberFormat(locale(lang), { maximumFractionDigits: dec }).format(v);
const dateLongue = (lang, iso) => new Intl.DateTimeFormat(locale(lang), { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(iso));

function taux(rates, c) {
  if (!(rates[c.de] > 0) || !(rates[c.vers] > 0)) throw new Error(`Taux manquant pour ${c.id}`);
  return rates[c.vers] / rates[c.de];
}
// Dans une page en arabe, une égalité se lit quand même de gauche à droite : sans cet isolement
// (U+2066 … U+2069), le navigateur en mélange les termes.
const egalite = (lang, texte) => (lang === "ar" ? `\u2066${texte}\u2069` : texte);
const phraseReference = (lang, c, rates) => egalite(lang, `${nb(lang, c.montant)} ${c.de} ≈ ${nb(lang, c.montant * taux(rates, c))} ${c.vers}`);

const COMMUN = {
  fr: {
    ia_statut: "Couverture en cours",
    ia_donnees: "Professionnels : indices de coût, tarifs et échantillons",
    ia_ref_titre: "Au taux de référence, avant frais",
    ia_methode_titre: "Comment le classement est fait",
    ia_m1: "Le classement porte sur le montant reçu pour un même montant envoyé, jamais sur les frais seuls.",
    ia_m2: "Les prix sont relevés à la main et datés. Tous les opérateurs d'un corridor sont relevés le même jour. Aucune collecte automatique chez les opérateurs.",
    ia_m3: "Seuls les opérateurs dont la licence et la destination sont vérifiées entrent dans le classement. Il en faut au moins 3 par corridor.",
    ia_m4: "Un relevé de plus de 72 heures sort du classement.",
    ia_m5: "Score sur 100 : écart entre opérateurs 40, coût total moyen 25, nombre d'opérateurs 20, fraîcheur du relevé 15.",
    ia_m6: "Aucune place n'est à vendre : pas de classement sponsorisé, et jamais d'estimation mélangée aux prix relevés.",
  },
  en: {
    ia_statut: "Coverage in progress",
    ia_donnees: "Professionals: cost indices, pricing and samples",
    ia_ref_titre: "At the reference rate, before fees",
    ia_methode_titre: "How the ranking works",
    ia_m1: "The ranking is based on the amount received for the same amount sent, never on fees alone.",
    ia_m2: "Prices are recorded by hand and dated. All operators in a corridor are recorded on the same day. No automated collection from operators.",
    ia_m3: "Only operators whose licence and destination have been verified enter the ranking. Each corridor needs at least 3.",
    ia_m4: "A price recorded more than 72 hours ago leaves the ranking.",
    ia_m5: "Score out of 100: gap between operators 40, average total cost 25, number of operators 20, freshness 15.",
    ia_m6: "No place is for sale: no sponsored ranking, and estimates are never mixed with recorded prices.",
  },
};

// Textes affichés par /intra.js quand des prix sont relevés ({h} : nombre d'heures).
const SCRIPT = {
  fr: { envoi: "Montant envoyé", recu: "Meilleur montant reçu", op: "Opérateur et canal", cout: "Coût total", ecart: "Écart entre opérateurs", nb: "Opérateurs relevés", releve: "Dernier relevé", score: "Score", heures: "il y a {h} h", classe: "Classé", releve_prix: "prix relevé", estimation: "estimation, au prorata du relevé", delai: "Délai", envoyer: "Voir l'offre", cash: "espèces", banque: "banque", wallet: "portefeuille" },
  en: { envoi: "Amount sent", recu: "Best amount received", op: "Operator and channel", cout: "Total cost", ecart: "Gap between operators", nb: "Operators recorded", releve: "Last recorded", score: "Score", heures: "{h}h ago", classe: "Ranked", releve_prix: "recorded price", estimation: "estimate, pro rata to the recorded price", delai: "Delivery time", envoyer: "View offer", cash: "cash", banque: "bank", wallet: "wallet" },
};
const CLES_SCRIPT = Object.keys(SCRIPT.fr);
function textesScript(lang) {
  const S = SCRIPT[lang] || L.textes(lang).intra.script;
  return Object.fromEntries(CLES_SCRIPT.map((k) => [`ia_j_${k}`, S[k]]));
}
const blocScript = (T) => `  <div id="ia-textes" hidden>${CLES_SCRIPT.map((k) => `<span data-i18n="ia_j_${k}">${esc(T[`ia_j_${k}`])}</span>`).join("")}</div>
  <script src="/intra.js" defer></script>`;

function textesParCorridor(lang, rates, phraseVolume) {
  const T = {};
  for (const c of CORRIDORS) {
    T[`ia_n_${cle(c)}`] = nomCorridor(c, lang);
    T[`ia_r_${cle(c)}`] = phraseReference(lang, c, rates);
    if (c.volume) T[`ia_v_${cle(c)}`] = phraseVolume(c.volume);
  }
  return T;
}

function textesHub(lang, rates, updatedAt) {
  const P = L.textes(lang);
  if (P) {
    const vars = { date: dateLongue(lang, updatedAt), liste: SANS_VOLUME.map((c) => nomCorridor(c, lang)).join(P.intra.separateur || ", ") };
    // {v} : milliards de dollars ; {v100m} : centaines de millions (le chinois compte en 亿).
    const volume = (v) => L.remplir(P.intra.volume, { v: nb(lang, v, 1), v100m: nb(lang, v * 10, 0) }, `(${lang}, volume)`);
    return { ...P.intra.commun, ...textesScript(lang), ...remplirTout(P.intra.hub, vars, lang), ...textesParCorridor(lang, rates, volume) };
  }
  const F = lang === "fr";
  return {
    ...textesScript(lang),
    ...COMMUN[lang],
    ia_title: F ? "Top corridors intra-africains : envoyer de l'argent d'un pays d'Afrique à l'autre" : "Top intra-African corridors: sending money between African countries",
    ia_desc: F ? "Les 10 corridors intra-africains suivis par Xaalya, classés sur le montant réellement reçu : prix relevés à la main, datés, opérateurs vérifiés." : "The 10 intra-African corridors tracked by Xaalya, ranked on the amount actually received: hand-recorded, dated prices from verified operators.",
    pageName: F ? "Intra-Afrique" : "Intra-Africa",
    ia_h1: F ? "Top 10 des corridors intra-africains" : "Top 10 intra-African corridors",
    ia_intro: F ? "Du Cameroun au Nigeria, du Kenya à l'Ouganda : combien votre proche reçoit vraiment quand l'argent reste en Afrique." : "From Cameroon to Nigeria, from Kenya to Uganda: how much your loved one really receives when money stays in Africa.",
    ia_volc_titre: F ? "Les corridors où passe le plus d'argent" : "The corridors that carry the most money",
    ia_volc_conf: F ? "Confiance B : estimation modélisée" : "Confidence B: modelled estimate",
    ia_volc_sans: F ? `Suivis aussi, sans volume publié dans cette source, donc sans rang : ${SANS_VOLUME.map((c) => c.fr).join(", ")}.` : `Also tracked, with no volume published in this source and therefore unranked: ${SANS_VOLUME.map((c) => c.en).join(", ")}.`,
    ia_volc_lire: F ? "Confiance A : donnée officielle. B : estimation d'une source reconnue. C : donnée partielle. Le volume dit où l'argent circule, pas quel envoi coûte le moins cher." : "Confidence A: official data. B: estimate from a recognised source. C: partial data. Volume shows where money flows, not which transfer is cheapest.",
    ia_class_titre: F ? "Le classement sur le montant reçu" : "The ranking on amount received",
    ia_class_vide: F ? "Aucun corridor n'est encore classé. Un corridor entre au classement dès que 3 opérateurs vérifiés ont été relevés le même jour. En attendant, voici les corridors suivis et leur taux de référence." : "No corridor is ranked yet. A corridor enters the ranking once 3 verified operators have been recorded on the same day. Meanwhile, here are the corridors we track and their reference rate.",
    ia_liste_titre: F ? "Les 10 corridors suivis" : "The 10 corridors we track",
    ia_liste_note: F ? `Taux de référence du ${dateLongue(lang, updatedAt)}. Ce n'est pas un prix d'opérateur : c'est le maximum théorique, avant frais et marge de change.` : `Reference rates as of ${dateLongue(lang, updatedAt)}. This is not an operator price: it is the theoretical maximum, before fees and exchange margin.`,
    ia_voir: F ? "Voir le corridor" : "View corridor",
    ia_vol_note: F ? "Volumes : estimations modélisées 2024 du Center for Global Development, citées par <a>Afridigest</a>. Ce ne sont pas des transferts mesurés, et l'argent envoyé hors des circuits officiels y est sans doute sous-estimé. Les corridors sans volume n'ont pas d'estimation dans cette source." : "Volumes: 2024 modelled estimates from the Center for Global Development, cited by <a>Afridigest</a>. They are not recorded transfers, and informal channels are likely undercounted. Corridors without a volume have no estimate in this source.",
    ...textesParCorridor(lang, rates, (v) => (F ? `Volume estimé 2024 : ${nb(lang, v, 1)} Md$ par an` : `Estimated 2024 volume: $${nb(lang, v, 1)}bn a year`)),
  };
}

const LISTE_METHODE = (T) => `    <section class="bg-navy-900 border border-navy-800 rounded-2xl p-5 sm:p-6 space-y-4" aria-labelledby="ia-methode">
      <h2 id="ia-methode" data-i18n="ia_methode_titre" class="text-2xl font-bold text-white">${esc(T.ia_methode_titre)}</h2>
      <ul class="list-disc pl-5 space-y-2 text-navy-200 max-w-3xl">
${[1, 2, 3, 4, 5, 6].map((i) => `        <li data-i18n="ia_m${i}">${esc(T[`ia_m${i}`])}</li>`).join("\n")}
      </ul>
      <p><a href="/${SLUG}/donnees.html" class="font-semibold text-emerald-400 underline"><span data-i18n="ia_donnees">${esc(T.ia_donnees)}</span></a></p>
    </section>`;

function mainHub(T) {
  const volumes = PAR_VOLUME.map((c) => {
    const k = cle(c);
    return `        <li value="${rangVolume(c)}" class="bg-navy-900/80 border border-navy-800 rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-3 items-center gap-4">
          <p class="font-bold text-white"><span class="text-emerald-400 tabular-nums">${rangVolume(c)}.</span> <a href="/${slugCorridor(c)}.html" class="hover:underline" data-i18n="ia_n_${k}">${esc(T[`ia_n_${k}`])}</a></p>
          <p data-i18n="ia_v_${k}" class="text-sm text-navy-200 tabular-nums">${esc(T[`ia_v_${k}`])}</p>
          <p data-i18n="ia_volc_conf" class="text-xs text-navy-300">${esc(T.ia_volc_conf)}</p>
        </li>`;
  }).join("\n");
  const cartes = CORRIDORS.map((c) => {
    const k = cle(c);
    return `        <li data-corridor-intra="${c.id}" data-envoi="${c.de}" data-reception="${c.vers}" class="flex flex-col gap-2 bg-navy-900/80 border border-navy-800 rounded-2xl p-5">
          <h3 data-i18n="ia_n_${k}" class="font-bold text-white">${esc(T[`ia_n_${k}`])}</h3>
          <p data-i18n="ia_r_${k}" class="text-sm text-navy-200 tabular-nums">${esc(T[`ia_r_${k}`])}</p>
${c.volume ? `          <p data-i18n="ia_v_${k}" class="text-xs text-navy-300">${esc(T[`ia_v_${k}`])}</p>\n` : ""}          <div class="mt-auto pt-2 flex flex-wrap items-center justify-between gap-3">
            <span data-statut data-i18n="ia_statut" class="text-xs font-semibold px-2 py-0.5 rounded border bg-navy-950 border-navy-700 text-navy-200">${esc(T.ia_statut)}</span>
            <a href="/${slugCorridor(c)}.html" class="text-sm font-semibold text-emerald-400 hover:underline"><span data-i18n="ia_voir">${esc(T.ia_voir)}</span><span class="sr-only" data-i18n="ia_n_${k}">${esc(T[`ia_n_${k}`])}</span> <span aria-hidden="true">→</span></a>
          </div>
        </li>`;
  }).join("\n");
  return `  <main class="w-full mx-auto px-4 sm:px-8 lg:px-12 py-10 space-y-10 flex-grow">
    <section class="text-center space-y-3">
      <h1 data-i18n="ia_h1" class="text-3xl sm:text-4xl font-extrabold text-white tracking-tight">${esc(T.ia_h1)}</h1>
      <p data-i18n="ia_intro" class="text-navy-200 max-w-2xl mx-auto">${esc(T.ia_intro)}</p>
    </section>
    <section class="space-y-4" aria-labelledby="ia-volumes">
      <h2 id="ia-volumes" data-i18n="ia_volc_titre" class="text-2xl font-bold text-white">${esc(T.ia_volc_titre)}</h2>
      <p data-i18n="ia_volc_lire" class="text-sm text-navy-300 max-w-3xl">${esc(T.ia_volc_lire)}</p>
      <ol class="space-y-3">
${volumes}
      </ol>
      <p data-i18n="ia_volc_sans" class="text-sm text-navy-200 max-w-3xl">${esc(T.ia_volc_sans)}</p>
      <p data-i18n="ia_vol_note" class="text-xs text-navy-300 max-w-3xl">${T.ia_vol_note.replace("<a>", `<a href="${SOURCE_VOLUMES}" target="_blank" rel="noopener noreferrer" class="underline hover:text-white">`)}</p>
    </section>
    <section class="space-y-4" aria-labelledby="ia-class">
      <h2 id="ia-class" data-i18n="ia_class_titre" class="text-2xl font-bold text-white">${esc(T.ia_class_titre)}</h2>
      <div id="ia-classement"><p data-i18n="ia_class_vide" class="bg-navy-900/80 border border-navy-800 rounded-2xl p-5 text-navy-200">${esc(T.ia_class_vide)}</p></div>
    </section>
    <section class="space-y-4" aria-labelledby="ia-liste">
      <h2 id="ia-liste" data-i18n="ia_liste_titre" class="text-2xl font-bold text-white">${esc(T.ia_liste_titre)}</h2>
      <p data-i18n="ia_liste_note" class="text-sm text-navy-300 max-w-3xl">${esc(T.ia_liste_note)}</p>
      <ul class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
${cartes}
      </ul>
    </section>
${LISTE_METHODE(T)}
  </main>
${blocScript(T)}`;
}

function textesCorridor(c, lang, rates, updatedAt) {
  const nom = nomCorridor(c, lang);
  const memeMonnaie = c.de === c.vers;
  const P = L.textes(lang);
  if (P) {
    const vars = { nom, de: c.de, date: dateLongue(lang, updatedAt) };
    const texte = (k) => L.remplir(P.intra[k], vars, `(${lang}, ${k})`);
    return {
      ...P.intra.commun,
      ...textesScript(lang),
      ...remplirTout(P.intra.corridor, vars, lang),
      pageName: nom,
      ...(memeMonnaie ? { ia_intro: texte("intro_meme") } : {}),
      ia_taux: memeMonnaie ? texte("taux_meme") : `${egalite(lang, `1 ${c.de} = ${nb(lang, taux(rates, c), 4)} ${c.vers}`)} · ${texte("taux_date")}`,
    };
  }
  const F = lang === "fr";
  const introMemeMonnaie = F ? "Même monnaie au départ et à l'arrivée : aucun change. Seuls les frais de l'opérateur réduisent le montant reçu." : "Same currency on both sides: no exchange. Only the operator's fees reduce the amount received.";
  const tauxMemeMonnaie = F ? `Envoi et réception en ${c.de}, sans taux de change` : `Sent and received in ${c.de}, with no exchange rate`;
  return {
    ...COMMUN[lang],
    ...textesScript(lang),
    ia_title: F ? `${nom} : combien reçoit votre proche ? | Xaalya` : `${nom}: how much does your loved one receive? | Xaalya`,
    ia_desc: memeMonnaie ? (F ? `Envoyer de l'argent ${nom} : même monnaie des deux côtés, montant reçu et méthode de comparaison des opérateurs vérifiés.` : `Sending money ${nom}: same currency on both sides, amount received and how verified operators are compared.`) : F ? `Envoyer de l'argent ${nom} : taux de référence ${c.de} vers ${c.vers}, montant reçu et méthode de comparaison des opérateurs vérifiés.` : `Sending money ${nom}: ${c.de} to ${c.vers} reference rate, amount received and how verified operators are compared.`,
    pageName: nom,
    ia_retour: F ? "Tous les corridors intra-africains" : "All intra-African corridors",
    ia_intro: memeMonnaie ? introMemeMonnaie : F ? "Entrez un montant : le résultat au taux de référence est le maximum théorique. Plus un opérateur s'en approche, moins l'envoi coûte." : "Enter an amount: the result at the reference rate is the theoretical maximum. The closer an operator gets to it, the less the transfer costs.",
    ia_montant: F ? `Montant envoyé (${c.de})` : `Amount sent (${c.de})`,
    ia_taux: memeMonnaie ? tauxMemeMonnaie : F ? `1 ${c.de} = ${nb(lang, taux(rates, c), 4)} ${c.vers}, taux de référence du ${dateLongue(lang, updatedAt)}` : `1 ${c.de} = ${nb(lang, taux(rates, c), 4)} ${c.vers}, reference rate as of ${dateLongue(lang, updatedAt)}`,
    ia_offres_titre: F ? "Prix relevés chez les opérateurs" : "Prices recorded from operators",
    ia_offres_vide: F ? "Couverture en cours : les opérateurs de ce corridor sont en cours de vérification. Leurs prix s'afficheront ici dès que 3 d'entre eux auront été relevés le même jour." : "Coverage in progress: operators in this corridor are being verified. Their prices will appear here once 3 of them have been recorded on the same day.",
    ia_histo_titre: F ? "Meilleur montant reçu sur 30 jours" : "Best amount received over 30 days",
    ia_histo_vide: F ? "La courbe s'affichera à partir de deux jours de relevés." : "The chart will appear after two days of recorded prices.",
  };
}

function mainCorridor(c, T, rates) {
  return `  <main class="w-full mx-auto px-4 sm:px-8 lg:px-12 py-10 space-y-10 flex-grow">
    <section class="space-y-3">
      <p><a href="/${SLUG}.html" class="text-sm font-semibold text-emerald-400 hover:underline"><span aria-hidden="true">←</span> <span data-i18n="ia_retour">${esc(T.ia_retour)}</span></a></p>
      <h1 data-i18n="pageName" class="text-3xl sm:text-4xl font-extrabold text-white tracking-tight">${esc(T.pageName)}</h1>
      <p data-i18n="ia_intro" class="text-navy-200 max-w-2xl">${esc(T.ia_intro)}</p>
    </section>
    <section id="ia-fiche" data-corridor-intra="${c.id}" data-taux="${taux(rates, c)}" data-reception="${c.vers}" class="bg-navy-900/90 border border-navy-800 rounded-2xl p-5 sm:p-6 grid grid-cols-1 sm:grid-cols-2 gap-6">
      <div class="space-y-2">
        <label for="ia-montant" data-i18n="ia_montant" class="block text-sm font-semibold text-navy-200">${esc(T.ia_montant)}</label>
        <input id="ia-montant" type="number" inputmode="decimal" min="1" step="any" value="${c.montant}" class="w-full bg-navy-950 border border-navy-700 text-white rounded-xl px-4 py-3 text-lg font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400">
      </div>
      <div class="space-y-2">
        <p data-i18n="ia_ref_titre" class="text-sm font-semibold text-navy-200">${esc(T.ia_ref_titre)}</p>
        <p id="ia-reference" class="text-3xl font-black text-emerald-400 tabular-nums" aria-live="polite">${esc(nb("fr", c.montant * taux(rates, c)))} ${c.vers}</p>
        <p data-i18n="ia_taux" class="text-xs text-navy-300 tabular-nums">${esc(T.ia_taux)}</p>
      </div>
    </section>
    <section class="space-y-4" aria-labelledby="ia-prix">
      <h2 id="ia-prix" data-i18n="ia_offres_titre" class="text-2xl font-bold text-white">${esc(T.ia_offres_titre)}</h2>
      <div id="ia-offres"><p data-i18n="ia_offres_vide" class="bg-navy-900/80 border border-navy-800 rounded-2xl p-5 text-navy-200">${esc(T.ia_offres_vide)}</p></div>
    </section>
    <section class="space-y-4" aria-labelledby="ia-histo">
      <h2 id="ia-histo" data-i18n="ia_histo_titre" class="text-2xl font-bold text-white">${esc(T.ia_histo_titre)}</h2>
      <div id="ia-historique"><p data-i18n="ia_histo_vide" class="text-navy-300">${esc(T.ia_histo_vide)}</p></div>
    </section>
${LISTE_METHODE(T)}
  </main>
${blocScript(T)}`;
}

function jsonLd(etapes) {
  return [{
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: etapes.map(([name, chemin], i) => ({ "@type": "ListItem", position: i + 1, name, item: `https://xaalya.com/${chemin}` })),
  }];
}
const jsonLdHub = (T) => [
  ...jsonLd([["Xaalya", ""], [T.ia_h1, SLUG]]),
  {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: T.ia_liste_titre,
    itemListOrder: "https://schema.org/ItemListUnordered",
    numberOfItems: CORRIDORS.length,
    itemListElement: CORRIDORS.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: T[`ia_n_${cle(c)}`], url: `https://xaalya.com/${slugCorridor(c)}` })),
  },
];
const jsonLdCorridor = (c, T) => jsonLd([["Xaalya", ""], ["Intra-Afrique", SLUG], [T.pageName, slugCorridor(c)]]);

module.exports = { SLUG, CORRIDORS, PAR_VOLUME, nomCorridor, rangVolume, slugCorridor, taux, textesHub, mainHub, jsonLdHub, textesCorridor, mainCorridor, jsonLdCorridor };
