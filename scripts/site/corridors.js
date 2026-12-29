// scripts/site/corridors.js : pages « corridor » générées (une par pays d'envoi et de réception).
//
// Ce qui est publié est mesuré ou calculé, jamais inventé :
// - le taux de référence vient de rates.json (agrégat de sources publiques ouvertes, parité fixe
//   pour le franc CFA) ;
// - le tableau montre ce que reçoit le destinataire pour un coût total donné (0, 1, 3, 5, 8 %),
//   simple calcul sur ce taux ;
// - aucun classement d'opérateurs : le modèle du site donne aux opérateurs des coûts fixes qui ne
//   sont pas des prix relevés. Le classement reste dans le comparateur, avec ses mentions.
// La page source est en français ; i18n/<page>/<langue>.json porte les autres langues (anglais
// écrit ici, autres langues à partir des modèles de scripts/site/textes/, voir langues.js).
"use strict";

const { faqJsonLd } = require("./html-i18n");
const L = require("./langues");

const PEG_EUR = { XOF: 655.957, XAF: 655.957 };
const MONTANTS = [100, 200, 500, 1000];
const COUTS = [0, 1, 3, 5, 8];
const ILLUSTRE = 2; // montant (500) et coût (3 %) de la comparaison en barres, réglable ensuite au curseur
const COUT_ILLUSTRE = 2;
const RPW = {
  url: "https://remittanceprices.worldbank.org/sites/default/files/rpw_main_report_and_annex_q125_1_0.pdf",
  ssa: 8.78,
  monde: 6.49,
};

// Pays d'envoi
const SOURCES = {
  FR: { devise: "EUR", fr: { de: "de France", nom: "France" }, en: { de: "from France", nom: "France" } },
  UK: { devise: "GBP", fr: { de: "du Royaume-Uni", nom: "Royaume-Uni" }, en: { de: "from the UK", nom: "UK" } },
  US: { devise: "USD", fr: { de: "des États-Unis", nom: "États-Unis" }, en: { de: "from the US", nom: "US" } },
};

// Monnaies de réception : une phrase de contexte vérifiable, sans nom d'opérateur.
const MONNAIES = {
  XOF: {
    fr: (p) => `${p.fr.sujet} utilise le franc CFA ouest-africain (XOF), émis par la BCEAO pour les pays de l'UEMOA. Son taux face à l'euro est fixe depuis 1999 : 1 € = 655,957 F CFA. Un taux annoncé en dessous contient donc une marge de change.`,
    en: (p) => `${p.en.sujet} uses the West African CFA franc (XOF), issued by the BCEAO for the WAEMU countries. Its euro rate has been fixed since 1999: €1 = 655.957 CFA francs. Any lower rate therefore includes an exchange margin.`,
  },
  XAF: {
    fr: (p) => `${p.fr.sujet} utilise le franc CFA d'Afrique centrale (XAF), émis par la BEAC pour les six pays de la CEMAC. Son taux face à l'euro est fixe depuis 1999 : 1 € = 655,957 F CFA. Un taux annoncé en dessous contient donc une marge de change.`,
    en: (p) => `${p.en.sujet} uses the Central African CFA franc (XAF), issued by the BEAC for the six CEMAC countries. Its euro rate has been fixed since 1999: €1 = 655.957 CFA francs. Any lower rate therefore includes an exchange margin.`,
  },
  GNF: {
    fr: () => "La Guinée utilise le franc guinéen (GNF), une monnaie à taux flottant : son cours face à l'euro change chaque jour. Le taux de référence est le cours moyen du marché, entre l'achat et la vente, relevé dans des sources publiques ouvertes.",
    en: () => "Guinea uses the Guinean franc (GNF), a floating currency: its euro rate changes every day. The reference rate is the mid-market rate, halfway between buying and selling, taken from open public sources.",
  },
  CDF: {
    fr: () => "La RD Congo utilise le franc congolais (CDF), une monnaie à taux flottant, et le dollar américain y circule aussi largement. Vérifiez dans quelle devise votre proche sera payé avant d'envoyer.",
    en: () => "The DR Congo uses the Congolese franc (CDF), a floating currency, and the US dollar also circulates widely. Check which currency your recipient will be paid in before sending.",
  },
  NGN: {
    fr: () => "Le Nigeria utilise le naira (NGN), une monnaie à taux flottant depuis l'unification des taux de change décidée par la Banque centrale du Nigeria en 2023. Le cours bouge chaque jour : comparez le jour même de l'envoi.",
    en: () => "Nigeria uses the naira (NGN), a floating currency since the Central Bank of Nigeria unified its exchange rates in 2023. The rate moves every day: compare on the day you send.",
  },
  GHS: {
    fr: () => "Le Ghana utilise le cedi (GHS), une monnaie à taux flottant : son cours face à la livre change chaque jour. Comparez le jour même de l'envoi.",
    en: () => "Ghana uses the cedi (GHS), a floating currency: its rate against the pound changes every day. Compare on the day you send.",
  },
  KES: {
    fr: () => "Le Kenya utilise le shilling kényan (KES), une monnaie à taux flottant. Une grande partie des fonds reçus au Kenya arrive sur un portefeuille mobile, M-Pesa en tête : vérifiez que l'opérateur choisi verse sur ce mode de réception.",
    en: () => "Kenya uses the Kenyan shilling (KES), a floating currency. Much of the money received in Kenya lands in a mobile wallet, M-Pesa first among them: check that your provider pays out to it.",
  },
};

// Corridors publiés. « sujet » ouvre la phrase de contexte ; « vers » complète « envoyer de l'argent ».
const CORRIDORS = [
  { slug: "corridor-france-cote-divoire", iso: "CI", src: "FR", dst: "XOF", fr: { pays: "Côte d'Ivoire", vers: "vers la Côte d'Ivoire", sujet: "La Côte d'Ivoire" }, en: { pays: "Côte d'Ivoire", vers: "to Côte d'Ivoire", sujet: "Côte d'Ivoire" } },
  { slug: "corridor-france-mali", iso: "ML", src: "FR", dst: "XOF", fr: { pays: "Mali", vers: "vers le Mali", sujet: "Le Mali" }, en: { pays: "Mali", vers: "to Mali", sujet: "Mali" } },
  { slug: "corridor-france-cameroun", iso: "CM", src: "FR", dst: "XAF", fr: { pays: "Cameroun", vers: "vers le Cameroun", sujet: "Le Cameroun" }, en: { pays: "Cameroon", vers: "to Cameroon", sujet: "Cameroon" } },
  { slug: "corridor-france-guinee", iso: "GN", src: "FR", dst: "GNF", fr: { pays: "Guinée", vers: "vers la Guinée", sujet: "La Guinée" }, en: { pays: "Guinea", vers: "to Guinea", sujet: "Guinea" } },
  { slug: "corridor-france-benin", iso: "BJ", src: "FR", dst: "XOF", fr: { pays: "Bénin", vers: "vers le Bénin", sujet: "Le Bénin" }, en: { pays: "Benin", vers: "to Benin", sujet: "Benin" } },
  { slug: "corridor-france-togo", iso: "TG", src: "FR", dst: "XOF", fr: { pays: "Togo", vers: "vers le Togo", sujet: "Le Togo" }, en: { pays: "Togo", vers: "to Togo", sujet: "Togo" } },
  { slug: "corridor-france-rd-congo", iso: "CD", src: "FR", dst: "CDF", fr: { pays: "RD Congo", vers: "vers la RD Congo", sujet: "La RD Congo" }, en: { pays: "DR Congo", vers: "to the DR Congo", sujet: "The DR Congo" } },
  { slug: "corridor-royaume-uni-nigeria", iso: "NG", src: "UK", dst: "NGN", fr: { pays: "Nigeria", vers: "vers le Nigeria", sujet: "Le Nigeria" }, en: { pays: "Nigeria", vers: "to Nigeria", sujet: "Nigeria" } },
  { slug: "corridor-royaume-uni-ghana", iso: "GH", src: "UK", dst: "GHS", fr: { pays: "Ghana", vers: "vers le Ghana", sujet: "Le Ghana" }, en: { pays: "Ghana", vers: "to Ghana", sujet: "Ghana" } },
  { slug: "corridor-etats-unis-kenya", iso: "KE", src: "US", dst: "KES", fr: { pays: "Kenya", vers: "vers le Kenya", sujet: "Le Kenya" }, en: { pays: "Kenya", vers: "to Kenya", sujet: "Kenya" } },
  { slug: "corridor-france-senegal", iso: "SN", src: "FR", dst: "XOF", fr: { pays: "Sénégal", vers: "vers le Sénégal", sujet: "Le Sénégal" }, en: { pays: "Senegal", vers: "to Senegal", sujet: "Senegal" } },
];

function nombre(lang, v, decimales = 0) {
  return new Intl.NumberFormat(L.locale(lang), { minimumFractionDigits: decimales, maximumFractionDigits: decimales }).format(v);
}
function argent(lang, v, devise) {
  return new Intl.NumberFormat(L.locale(lang), { style: "currency", currency: devise, maximumFractionDigits: 0 }).format(v);
}
function decimalesTaux(t) {
  if (t >= 1000) return 2;
  if (t >= 100) return 2;
  if (t >= 10) return 3;
  return 4;
}
function dateLongue(lang, iso) {
  return new Intl.DateTimeFormat(L.locale(lang), { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(iso));
}

/** Taux 1 unité de la devise d'envoi = t unités de la devise de réception. */
function tauxReference(rates, src, dst) {
  if (src === "EUR" && PEG_EUR[dst]) return PEG_EUR[dst];
  const a = rates[src];
  const b = rates[dst];
  if (!(a > 0) || !(b > 0)) throw new Error(`Taux manquant pour ${src}/${dst} dans rates.json`);
  return b / a;
}

function libelleCorridor(c, lang) {
  const P = L.textes(lang);
  if (P) return `${P.pays[c.src]} ${P.fleche || "→"} ${P.pays[c.iso]}`;
  return `${SOURCES[c.src][lang].nom} → ${c[lang].pays}`;
}

/** Tous les textes d'un corridor dans une langue, plus les valeurs calculées. */
function textesCorridor(c, lang, rates, updatedAt) {
  const s = SOURCES[c.src];
  const devise = s.devise;
  const t = tauxReference(rates, devise, c.dst);
  const fixe = devise === "EUR" && Boolean(PEG_EUR[c.dst]);
  const dec = fixe ? 3 : decimalesTaux(t);
  const un = argent(lang, 1, devise);
  const tauxTxt = `${un} = ${nombre(lang, t, dec)} ${c.dst}`;
  const date = dateLongue(lang, updatedAt);
  const recu = (montant, cout) => Math.round(montant * (1 - cout / 100) * t);
  const parPoint = Math.round(500 * 0.01 * t);
  const tauxMarge = t * 0.99;
  const m500 = argent(lang, 500, devise);
  const lien = (txt) => `<a>${txt}</a>`;
  const f = c[lang] || c.en; // objets fr et en construits pour toutes les langues, un seul gardé
  const libelle = libelleCorridor(c, lang);
  const n = (v) => `${nombre(lang, v)} ${c.dst}`;

  const fr = {
    cp_title: `Envoyer de l'argent ${libelle} : taux et coût réel`,
    cp_desc: `Envoyer de l'argent ${s.fr.de} ${f.vers} : taux ${devise}/${c.dst} du ${date}, montant reçu selon le coût et calcul de la marge cachée.`,
    pageName: libelle,
    cp_crumb_home: "Accueil",
    cp_crumb_hub: "Corridors",
    cp_h1: `Envoyer de l'argent ${s.fr.de} ${f.vers}`,
    cp_intro: `Le taux de référence du jour, ce que votre proche reçoit vraiment selon le coût de l'envoi, et comment repérer la marge cachée sur le taux.`,
    cp_rate_title: "Taux de référence",
    cp_rate_value: tauxTxt,
    cp_rate_kind: fixe ? "Taux fixe : parité garantie entre l'euro et le franc CFA." : "Cours moyen du marché, entre l'achat et la vente, relevé dans des sources publiques ouvertes.",
    cp_rate_date: `Relevé du ${date}.`,
    cp_currency: MONNAIES[c.dst].fr(c),
    cp_table_title: "Ce que votre proche reçoit vraiment",
    cp_table_sub: `Montant reçu en ${c.dst} selon le coût total de l'envoi, frais et marge de change compris. À 0 %, c'est le montant au taux de référence, sans aucun coût.`,
    cp_th_amount: "Vous envoyez",
    cp_point: `Sur un envoi de ${m500}, chaque point de coût retire <strong>${n(parPoint)}</strong> à votre proche.`,
    cp_rpw: `Pour comparer : au 1er trimestre 2025, la Banque mondiale mesurait un coût moyen de ${nombre(lang, RPW.ssa, 2)} % pour envoyer 200 $ vers l'Afrique subsaharienne, contre ${nombre(lang, RPW.monde, 2)} % en moyenne mondiale (${lien("rapport Remittance Prices Worldwide")}). L'objectif des Nations unies est de passer sous 3 % d'ici 2030.`,
    cp_margin_title: "Repérer la marge cachée sur le taux",
    cp_margin_p1: "Le coût d'un envoi a deux parts : les frais affichés, et la marge de change, c'est-à-dire l'écart entre le taux de référence et le taux que l'opérateur vous applique. Un envoi « sans frais » peut donc coûter cher.",
    cp_margin_p2: `Le calcul : marge = (taux de référence − taux appliqué) ÷ taux de référence. Exemple : un opérateur qui annonce ${un} = ${nombre(lang, tauxMarge, dec)} ${c.dst} prend 1 % de marge, soit ${n(parPoint)} de moins sur ${m500}.`,
    cp_check_title: "Avant d'envoyer",
    cp_check_1: "Comparez le montant reçu, pas les frais affichés.",
    cp_check_2: "Vérifiez le mode de réception : compte bancaire, portefeuille mobile ou retrait en espèces.",
    cp_check_3: "Regardez le délai annoncé et les plafonds d'envoi.",
    cp_check_4: "Gardez le reçu et le numéro de transaction jusqu'à ce que votre proche ait reçu l'argent.",
    cp_cta_title: "Comparer les opérateurs",
    cp_cta_text: "Le comparateur Xaalya estime, pour votre montant exact, ce que votre proche recevrait chez chaque opérateur. Gratuit.",
    cp_cta_btn: `Comparer ${libelle}`,
    cp_faq_title: "Questions fréquentes",
    cp_faq_q1: fixe ? "Quel est le taux euro - franc CFA aujourd'hui ?" : `Quel est le taux ${devise}/${c.dst} aujourd'hui ?`,
    cp_faq_a1: fixe
      ? "Il ne change pas : 1 € = 655,957 F CFA, une parité fixe depuis 1999. Un opérateur qui vous applique un taux plus bas prend une marge."
      : `Le ${date}, le cours moyen du marché était de ${tauxTxt}. Ce cours change chaque jour : vérifiez-le le jour de l'envoi.`,
    cp_faq_q2: "Comment savoir si un opérateur prend une marge sur le taux ?",
    cp_faq_a2: `Comparez son taux au taux de référence. Chaque écart de 1 % sur ${m500} représente ${n(parPoint)} de moins pour votre proche.`,
    cp_faq_q3: `Combien coûte un envoi de ${m500} ${f.vers} ?`,
    cp_faq_a3: `Cela dépend de l'opérateur. Au taux de référence, ${m500} font ${n(recu(500, 0))}. Avec un coût total de 3 %, l'objectif des Nations unies, votre proche reçoit ${n(recu(500, 3))} ; avec 8 %, ${n(recu(500, 8))}.`,
    cp_links_title: "Autres corridors",
    cp_more_title: "Pour aller plus loin",
    cp_more_guide: "Le vrai coût d'un transfert d'argent vers l'Afrique",
    cp_more_cfa: "Franc CFA : repérer la marge cachée sur le taux",
    cp_more_hub: "Tous les corridors",
    cp_more_data: "xaalyaData : le coût des corridors mesuré chaque jour (professionnels)",
  };

  const en = {
    cp_title: `Send money ${libelle}: rate and real cost`,
    cp_desc: `Sending money ${s.en.de} ${f.vers}: ${devise}/${c.dst} rate on ${date}, amount received by cost, and how to spot the hidden margin.`,
    pageName: libelle,
    cp_crumb_home: "Home",
    cp_crumb_hub: "Corridors",
    cp_h1: `Send money ${s.en.de} ${f.vers}`,
    cp_intro: "Today's reference rate, what your recipient really gets depending on the transfer cost, and how to spot the hidden margin on the rate.",
    cp_rate_title: "Reference rate",
    cp_rate_value: tauxTxt,
    cp_rate_kind: fixe ? "Fixed rate: guaranteed parity between the euro and the CFA franc." : "Mid-market rate, halfway between buying and selling, taken from open public sources.",
    cp_rate_date: `As of ${date}.`,
    cp_currency: MONNAIES[c.dst].en(c),
    cp_table_title: "What your recipient really gets",
    cp_table_sub: `Amount received in ${c.dst} by total transfer cost, fees and exchange margin included. At 0%, it is the amount at the reference rate, with no cost at all.`,
    cp_th_amount: "You send",
    cp_point: `On a ${m500} transfer, each point of cost takes <strong>${n(parPoint)}</strong> away from your recipient.`,
    cp_rpw: `For comparison: in Q1 2025, the World Bank measured an average cost of ${nombre(lang, RPW.ssa, 2)}% to send $200 to Sub-Saharan Africa, against ${nombre(lang, RPW.monde, 2)}% worldwide (${lien("Remittance Prices Worldwide report")}). The United Nations target is below 3% by 2030.`,
    cp_margin_title: "Spotting the hidden margin on the rate",
    cp_margin_p1: "A transfer has two costs: the fee you see, and the exchange margin, the gap between the reference rate and the rate the provider gives you. A \"zero fee\" transfer can still be expensive.",
    cp_margin_p2: `The formula: margin = (reference rate − applied rate) ÷ reference rate. Example: a provider quoting ${un} = ${nombre(lang, tauxMarge, dec)} ${c.dst} takes a 1% margin, that is ${n(parPoint)} less on ${m500}.`,
    cp_check_title: "Before you send",
    cp_check_1: "Compare the amount received, not the fee shown.",
    cp_check_2: "Check the payout method: bank account, mobile wallet or cash pickup.",
    cp_check_3: "Look at the stated delivery time and the sending limits.",
    cp_check_4: "Keep the receipt and transaction number until your recipient has the money.",
    cp_cta_title: "Compare providers",
    cp_cta_text: "The Xaalya comparator estimates, for your exact amount, what your recipient would get with each provider. Free of charge.",
    cp_cta_btn: `Compare ${libelle}`,
    cp_faq_title: "Frequently asked questions",
    cp_faq_q1: fixe ? "What is the euro to CFA franc rate today?" : `What is the ${devise}/${c.dst} rate today?`,
    cp_faq_a1: fixe
      ? "It does not change: €1 = 655.957 CFA francs, a fixed parity since 1999. A provider giving you a lower rate is taking a margin."
      : `On ${date}, the mid-market rate was ${tauxTxt}. It changes every day: check it on the day you send.`,
    cp_faq_q2: "How can I tell if a provider takes a margin on the rate?",
    cp_faq_a2: `Compare its rate with the reference rate. Each 1% gap on ${m500} means ${n(parPoint)} less for your recipient.`,
    cp_faq_q3: `How much does it cost to send ${m500} ${f.vers}?`,
    cp_faq_a3: `It depends on the provider. At the reference rate, ${m500} is ${n(recu(500, 0))}. At a 3% total cost, the United Nations target, your recipient gets ${n(recu(500, 3))}; at 8%, ${n(recu(500, 8))}.`,
    cp_links_title: "Other corridors",
    cp_more_title: "Further reading",
    cp_more_guide: "The real cost of sending money to Africa",
    cp_more_cfa: "CFA franc: spotting the hidden margin on the rate",
    cp_more_hub: "All corridors",
    cp_more_data: "xaalyaData: corridor costs measured daily (for professionals)",
  };

  const P = L.textes(lang);
  const textes = lang === "fr" ? fr : lang === "en" ? en : textesAutreLangue(P, lang, {
    libelle, cur: devise, dcur: c.dst, rate: tauxTxt, date, m500, one: un,
    perPoint: n(parPoint), rateMargin: nombre(lang, tauxMarge, dec),
    r0: n(recu(500, 0)), r3: n(recu(500, 3)), r8: n(recu(500, 8)),
    ssa: L.pct(lang, nombre(lang, RPW.ssa, 2)), world: L.pct(lang, nombre(lang, RPW.monde, 2)),
    p0: L.pct(lang, nombre(lang, 0)), p1: L.pct(lang, nombre(lang, 1)), p3: L.pct(lang, nombre(lang, 3)), p8: L.pct(lang, nombre(lang, 8)),
    peg: nombre(lang, 655.957, 3),
  }, fixe, c);
  // Tableau : en-têtes de coût, montants envoyés, montants reçus (une clé par cellule pour que
  // chaque langue ait ses séparateurs de milliers).
  COUTS.forEach((cout, j) => {
    if (P) textes[`cp_th_c${j}`] = cout === 0 ? P.corridor.th_nocost : L.remplir(P.corridor.th_cost, { p: L.pct(lang, nombre(lang, cout)) }, `(${lang}, th_cost)`);
    else textes[`cp_th_c${j}`] = cout === 0 ? (lang === "fr" ? "Sans coût" : "No cost") : lang === "fr" ? `Coût ${nombre(lang, cout)} %` : `${cout}% cost`;
  });
  MONTANTS.forEach((m, i) => {
    textes[`cp_amt_${i}`] = argent(lang, m, devise);
    COUTS.forEach((cout, j) => {
      textes[`cp_v_${i}_${j}`] = nombre(lang, recu(m, cout));
    });
  });
  for (const autre of CORRIDORS) textes[`cp_link_${autre.slug}`] = libelleCorridor(autre, lang);
  textes.cp_crumb_aria = P ? P.corridor.crumb_aria : lang === "fr" ? "Fil d'Ariane" : "Breadcrumb";
  return { textes, devise, taux: t, fixe };
}

// Clés d'une page corridor remplies depuis les modèles d'une langue (scripts/site/textes/).
const CLES_SIMPLES = ["title", "desc", "crumb_home", "crumb_hub", "h1", "intro", "rate_title", "rate_date", "table_title", "table_sub", "th_amount", "point", "rpw", "margin_title", "margin_p1", "margin_p2", "check_title", "check_1", "check_2", "check_3", "check_4", "cta_title", "cta_text", "cta_btn", "faq_title", "faq_q2", "faq_a2", "faq_q3", "faq_a3", "links_title", "more_title", "more_guide", "more_cfa", "more_hub", "more_data"];

function textesAutreLangue(P, lang, vars, fixe, c) {
  const C = P.corridor;
  const r = (cle) => L.remplir(C[cle], vars, `(${lang}, corridor.${cle})`);
  const T = { pageName: vars.libelle, cp_rate_value: vars.rate };
  for (const cle of CLES_SIMPLES) T[`cp_${cle}`] = r(cle);
  T.cp_rate_kind = r(fixe ? "rate_kind_fixed" : "rate_kind_float");
  T.cp_currency = L.remplir(P.monnaie[c.dst], vars, `(${lang}, monnaie.${c.dst})`);
  T.cp_faq_q1 = r(fixe ? "faq_q1_fixed" : "faq_q1_float");
  T.cp_faq_a1 = r(fixe ? "faq_a1_fixed" : "faq_a1_float");
  return T;
}

function esc(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Contenu HTML (balise <main>) d'une page corridor, en français, avec les clés data-i18n. */
function mainCorridor(c, T, { devise, taux }) {
  const recuSansCout = Number((MONTANTS[ILLUSTRE] * taux).toFixed(4));
  const k = (cle, balise = "span", attrs = "") => `<${balise} data-i18n="${cle}"${attrs ? " " + attrs : ""}>${T[cle]}</${balise}>`;
  const lignes = MONTANTS.map((m, i) => {
    const cellules = COUTS.map((_, j) => `<td class="py-3 px-4 text-right tabular-nums ${j === 0 ? "font-bold text-white" : "text-navy-200"}" data-i18n="cp_v_${i}_${j}">${T[`cp_v_${i}_${j}`]}</td>`).join("");
    return `            <tr class="hover:bg-navy-800/30"><th scope="row" class="py-3 px-4 text-left font-semibold text-white" data-i18n="cp_amt_${i}">${T[`cp_amt_${i}`]}</th>${cellules}</tr>`;
  }).join("\n");
  const entetes = COUTS.map((_, j) => `<th scope="col" class="py-3 px-4 text-right" data-i18n="cp_th_c${j}">${T[`cp_th_c${j}`]}</th>`).join("");
  const autres = CORRIDORS.filter((x) => x.slug !== c.slug).map((x) => ({ slug: x.slug, cle: `cp_link_${x.slug}` }))
    .map((x) => `          <li><a href="/${x.slug}.html" class="text-emerald-400 hover:underline" data-i18n="${x.cle}">${T[x.cle]}</a></li>`)
    .join("\n");
  const comparateur = `/?from=${devise}&amp;to=${c.dst}&amp;depart=${c.src === "UK" ? "GB" : c.src}&amp;arrivee=${c.iso}&amp;amount=500`;
  return `  <main class="w-full mx-auto px-4 sm:px-8 lg:px-12 py-10 space-y-10 flex-grow">

    <nav aria-label="Fil d'Ariane" data-i18n-aria="cp_crumb_aria" class="text-xs text-navy-400">
      <ol class="flex flex-wrap items-center gap-1">
        <li><a href="/" class="hover:text-emerald-400" data-breadcrumb data-i18n="cp_crumb_home">${T.cp_crumb_home}</a></li>
        <li aria-hidden="true">/</li>
        <li><a href="/corridors.html" class="hover:text-emerald-400" data-breadcrumb data-i18n="cp_crumb_hub">${T.cp_crumb_hub}</a></li>
        <li aria-hidden="true">/</li>
        <li aria-current="page" class="text-navy-200" data-breadcrumb data-i18n="pageName">${esc(T.pageName)}</li>
      </ol>
    </nav>

    <section class="grid lg:grid-cols-2 gap-x-12 gap-y-8 items-center pb-4">
      <div class="space-y-5">
        <h1 data-i18n="cp_h1" class="text-3xl sm:text-4xl font-extrabold text-white tracking-tight">${esc(T.cp_h1)}</h1>
        <p data-i18n="cp_intro" class="text-emerald-400 font-semibold max-w-2xl">${esc(T.cp_intro)}</p>
        <a href="${comparateur}" class="inline-flex items-center gap-2 px-5 py-3 rounded-xl text-sm font-bold bg-emerald-500 text-navy-950 hover:bg-emerald-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"><span data-i18n="cp_cta_btn">${esc(T.cp_cta_btn)}</span> <span aria-hidden="true">→</span></a>
      </div>
      <div class="clair lueur rounded-3xl p-5 sm:p-7 space-y-4">
        <div class="space-y-1">
          <h2 id="cp-rate-title" data-i18n="cp_rate_title" class="text-sm font-semibold uppercase tracking-wider text-navy-400">${T.cp_rate_title}</h2>
          <p data-i18n="cp_rate_value" class="text-3xl font-black text-white tabular-nums">${esc(T.cp_rate_value)}</p>
          <p class="text-sm text-navy-300"><span data-i18n="cp_rate_kind">${esc(T.cp_rate_kind)}</span> <span data-i18n="cp_rate_date">${esc(T.cp_rate_date)}</span></p>
        </div>
        <div class="border-t border-navy-800 pt-4 space-y-3" data-barres-corridor data-recu="${recuSansCout}">
          <p id="cp-barres" class="font-bold text-white"><span data-i18n="cp_th_amount">${T.cp_th_amount}</span> <span data-i18n="cp_amt_${ILLUSTRE}">${T[`cp_amt_${ILLUSTRE}`]}</span></p>
          <ul class="barres-corridor space-y-3 tabular-nums">
            <li><span class="flex flex-wrap justify-between gap-x-4">${k("cp_th_c0")}<strong><span data-i18n="cp_v_${ILLUSTRE}_0">${T[`cp_v_${ILLUSTRE}_0`]}</span> ${c.dst}</strong></span><span aria-hidden="true"><span style="width:100%"></span></span></li>
            <li><span class="flex flex-wrap justify-between gap-x-4">${k(`cp_th_c${COUT_ILLUSTRE}`, "span", "data-barre-cout")}<strong><span data-i18n="cp_v_${ILLUSTRE}_${COUT_ILLUSTRE}" data-barre-recu>${T[`cp_v_${ILLUSTRE}_${COUT_ILLUSTRE}`]}</span> ${c.dst}</strong></span><span aria-hidden="true"><span data-barre style="width:${100 - COUTS[COUT_ILLUSTRE]}%"></span></span></li>
          </ul>
          <p class="font-bold" style="color:#a34208" data-barre-perdu hidden></p>
          <input type="range" min="0" max="8" step="0.1" value="${COUTS[COUT_ILLUSTRE]}" aria-labelledby="cp-barres" class="w-full h-11 cursor-pointer" style="accent-color:#047857" hidden>
        </div>
        <p data-i18n="cp_currency" class="text-sm text-navy-300 leading-relaxed">${esc(T.cp_currency)}</p>
      </div>
    </section>

    <section class="clair bande space-y-4" aria-labelledby="cp-table-title">
      <h2 id="cp-table-title" data-i18n="cp_table_title" class="text-2xl font-bold text-white">${esc(T.cp_table_title)}</h2>
      <p data-i18n="cp_table_sub" class="text-sm text-navy-400">${esc(T.cp_table_sub)}</p>
      <div class="overflow-x-auto bg-navy-900 border border-navy-800 rounded-2xl">
        <table class="w-full border-collapse text-sm">
          <thead>
            <tr class="border-b border-navy-800 text-navy-400 text-xs uppercase"><th scope="col" class="py-3 px-4 text-left" data-i18n="cp_th_amount">${T.cp_th_amount}</th>${entetes}</tr>
          </thead>
          <tbody class="divide-y divide-navy-800/60">
${lignes}
          </tbody>
        </table>
      </div>
      <p data-i18n="cp_point" class="text-sm text-navy-200">${T.cp_point}</p>
      <p data-i18n="cp_rpw" class="text-xs text-navy-400 leading-relaxed">${T.cp_rpw.replace("<a>", `<a href="${RPW.url}" class="text-emerald-400 hover:underline" rel="noopener" target="_blank">`)}</p>
    </section>

    <section class="revele space-y-4" aria-labelledby="cp-margin-title">
      <h2 id="cp-margin-title" data-i18n="cp_margin_title" class="text-2xl font-bold text-white">${esc(T.cp_margin_title)}</h2>
      <div class="bg-navy-900 border border-navy-800 rounded-2xl p-6 text-navy-300 text-sm leading-relaxed space-y-3">
        <p data-i18n="cp_margin_p1">${esc(T.cp_margin_p1)}</p>
        <p data-i18n="cp_margin_p2">${esc(T.cp_margin_p2)}</p>
      </div>
    </section>

    <section class="revele space-y-4" aria-labelledby="cp-check-title">
      <h2 id="cp-check-title" data-i18n="cp_check_title" class="text-2xl font-bold text-white">${esc(T.cp_check_title)}</h2>
      <ul class="bg-navy-900 border border-navy-800 rounded-2xl p-6 text-navy-300 text-sm leading-relaxed space-y-2 list-disc pl-10">
        ${k("cp_check_1", "li")}
        ${k("cp_check_2", "li")}
        ${k("cp_check_3", "li")}
        ${k("cp_check_4", "li")}
      </ul>
    </section>

    <section class="bg-emerald-500/10 border border-emerald-500/40 rounded-2xl p-6 space-y-3 text-center">
      <h2 data-i18n="cp_cta_title" class="text-xl font-bold text-white">${esc(T.cp_cta_title)}</h2>
      <p data-i18n="cp_cta_text" class="text-sm text-navy-200 max-w-2xl mx-auto">${esc(T.cp_cta_text)}</p>
      <a href="${comparateur}" class="inline-flex items-center gap-2 px-5 py-3 rounded-xl text-sm font-bold bg-emerald-500 text-navy-950 hover:bg-emerald-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"><span data-i18n="cp_cta_btn">${esc(T.cp_cta_btn)}</span> <span aria-hidden="true">→</span></a>
    </section>

    <section class="space-y-4" aria-labelledby="cp-faq-title">
      <h2 id="cp-faq-title" data-i18n="cp_faq_title" class="text-2xl font-bold text-white">${esc(T.cp_faq_title)}</h2>
      <div class="bg-navy-900 border border-navy-800 rounded-2xl p-6 text-sm leading-relaxed space-y-3">
        <h3 data-faq-q data-i18n="cp_faq_q1" class="text-base font-semibold text-white">${esc(T.cp_faq_q1)}</h3>
        <p data-faq-a data-i18n="cp_faq_a1" class="text-navy-300">${esc(T.cp_faq_a1)}</p>
        <h3 data-faq-q data-i18n="cp_faq_q2" class="text-base font-semibold text-white pt-2">${esc(T.cp_faq_q2)}</h3>
        <p data-faq-a data-i18n="cp_faq_a2" class="text-navy-300">${esc(T.cp_faq_a2)}</p>
        <h3 data-faq-q data-i18n="cp_faq_q3" class="text-base font-semibold text-white pt-2">${esc(T.cp_faq_q3)}</h3>
        <p data-faq-a data-i18n="cp_faq_a3" class="text-navy-300">${esc(T.cp_faq_a3)}</p>
      </div>
    </section>

    <section class="border-t border-navy-800 pt-6 grid gap-8 sm:grid-cols-2">
      <div>
        <h2 data-i18n="cp_links_title" class="text-lg font-bold text-white mb-4">${esc(T.cp_links_title)}</h2>
        <ul class="space-y-2 text-sm">
${autres}
        </ul>
      </div>
      <div>
        <h2 data-i18n="cp_more_title" class="text-lg font-bold text-white mb-4">${esc(T.cp_more_title)}</h2>
        <ul class="space-y-2 text-sm">
          <li><a href="/guide-cout-reel-transfert-afrique.html" class="text-emerald-400 hover:underline" data-i18n="cp_more_guide">${esc(T.cp_more_guide)}</a></li>
          <li><a href="/guide-franc-cfa-marge.html" class="text-emerald-400 hover:underline" data-i18n="cp_more_cfa">${esc(T.cp_more_cfa)}</a></li>
          <li><a href="/corridors.html" class="text-emerald-400 hover:underline" data-i18n="cp_more_hub">${esc(T.cp_more_hub)}</a></li>
          <li><a href="/data-pro.html" class="text-emerald-400 hover:underline" data-i18n="cp_more_data">${esc(T.cp_more_data)}</a></li>
        </ul>
      </div>
    </section>

  </main>`;
}

/** Données structurées d'une page corridor (FAQ + fil d'Ariane), en français. */
function jsonLdCorridor(c, T) {
  const url = `https://xaalya.com/${c.slug}`;
  return [
    faqJsonLd([1, 2, 3].map((i) => ({ question: T[`cp_faq_q${i}`], reponse: T[`cp_faq_a${i}`] }))),
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: T.cp_crumb_home, item: "https://xaalya.com/" },
        { "@type": "ListItem", position: 2, name: T.cp_crumb_hub, item: "https://xaalya.com/corridors" },
        { "@type": "ListItem", position: 3, name: T.pageName, item: url },
      ],
    },
  ];
}

module.exports = { CORRIDORS, SOURCES, MONTANTS, COUTS, RPW, textesCorridor, mainCorridor, jsonLdCorridor, libelleCorridor, tauxReference, esc };
