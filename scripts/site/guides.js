// scripts/site/guides.js : guides éditoriaux (français, avec leur version anglaise) et page
// « Corridors » qui relie toutes les pages pays.
//
// Chaque bloc porte son texte dans les deux langues ; les clés data-i18n sont numérotées dans
// l'ordre. Les chiffres des exemples sont calculés ici (parité fixe 655,957, coûts de la Banque
// mondiale cités avec leur source), jamais saisis à la main.
"use strict";

const { RPW, CORRIDORS, libelleCorridor, tauxReference, esc } = require("./corridors");
const { faqJsonLd } = require("./html-i18n");
const L = require("./langues");

const PEG = 655.957;
const nb = (lang, v, d = 0) => new Intl.NumberFormat(L.locale(lang), { minimumFractionDigits: d, maximumFractionDigits: d }).format(v);
const eur = (lang, v) => new Intl.NumberFormat(L.locale(lang), { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(v);
const pct = (lang, v, d = 2) => L.pct(lang, nb(lang, v, d));

/**
 * Blocs d'un guide dans une langue à modèles (scripts/site/textes/) : même structure que le
 * français, textes remplis avec les chiffres calculés.
 */
function depuisModeles(structure, modeles, vars, lang, nom, lignesTable) {
  if (!Array.isArray(modeles) || modeles.length !== structure.length) throw new Error(`${nom} (${lang}) : ${structure.length} blocs attendus`);
  return structure.map((b, i) => {
    const m = modeles[i];
    const ou = `(${lang}, ${nom}.blocs[${i}])`;
    if (b.t === "ol" || b.t === "table") {
      const attendu = b.t === "ol" ? b.items.length : b.entetes.length;
      if (!Array.isArray(m) || m.length !== attendu) throw new Error(`Liste de ${attendu} textes attendue ${ou}`);
      const textes = m.map((x) => L.remplir(x, vars, ou));
      return b.t === "ol" ? { t: "ol", items: textes } : { t: "table", entetes: textes, lignes: lignesTable(lang) };
    }
    return { ...b, v: L.remplir(m, vars, ou) };
  });
}

/** Titre, description, h1, nom court et fil d'Ariane d'un guide. */
function meta(g, lang) {
  if (g[lang]) return g[lang];
  const P = L.textes(lang);
  const v = g.vars(lang);
  const r = (cle) => L.remplir(P[g.cle][cle], v, `(${lang}, ${g.cle}.${cle})`);
  return { title: r("title"), desc: r("desc"), h1: r("h1"), pageName: r("pageName"), crumb: P.guides.crumb };
}

const lienRpw = (txt) => `<a>${txt}</a>`;

// ---------- Guide 1 : le vrai coût d'un transfert ----------

function guideCoutReel() {
  const perte200 = (200 * RPW.ssa) / 100;
  const vars = (lang) => ({
    peg98: nb(lang, PEG * 0.98, 2), peg: nb(lang, PEG, 3), keep: nb(lang, Math.round(300 * PEG * 0.02)),
    e0: eur(lang, 0), e1: eur(lang, 1), e3: eur(lang, 3), e50: eur(lang, 50), e300: eur(lang, 300), e500: eur(lang, 500),
    ssa: pct(lang, RPW.ssa), world: pct(lang, RPW.monde), loss: nb(lang, perte200, 2),
    p2: pct(lang, 2, 0), p3: pct(lang, 3, 0), p6: pct(lang, 6, 0), p06: pct(lang, 0.6, 1),
  });
  const blocs = (lang) => (L.textes(lang) ? depuisModeles(blocsCode("fr"), L.textes(lang).guide1.blocs, vars(lang), lang, "guide1") : blocsCode(lang));
  const blocsCode = (lang) => {
    const F = lang === "fr";
    return [
      { t: "p", lead: true, v: F
        ? "Envoyer de l'argent à sa famille ne coûte pas seulement les frais affichés. Une partie du prix se cache dans le taux de change. Voici comment calculer le coût réel d'un transfert vers l'Afrique, et le comparer d'un opérateur à l'autre."
        : "Sending money to your family costs more than the fee you see. Part of the price hides in the exchange rate. Here is how to work out the real cost of a transfer to Africa, and compare it from one provider to the next." },
      { t: "h2", v: F ? "Les deux parts du coût : frais et marge de change" : "The two parts of the cost: fee and exchange margin" },
      { t: "p", v: F
        ? "Les <strong>frais</strong> sont le montant affiché, fixe ou en pourcentage. La <strong>marge de change</strong> est l'écart entre le taux de référence du marché et le taux que l'opérateur vous applique. Elle n'apparaît nulle part sur le reçu, mais votre proche reçoit moins."
        : "The <strong>fee</strong> is the amount shown, fixed or as a percentage. The <strong>exchange margin</strong> is the gap between the market reference rate and the rate the provider gives you. It never appears on the receipt, but your recipient gets less." },
      { t: "p", v: F
        ? "Le coût total se calcule ainsi : (montant au taux de référence − montant reçu) ÷ montant au taux de référence. C'est la seule mesure qui permet de comparer deux opérateurs."
        : "The total cost is: (amount at the reference rate − amount received) ÷ amount at the reference rate. It is the only measure that lets you compare two providers." },
      { t: "h2", v: F ? "« Sans frais » ne veut pas dire gratuit" : "\"Zero fee\" does not mean free" },
      { t: "p", v: F
        ? `Un opérateur peut afficher 0 € de frais et se rémunérer entièrement sur le taux. Exemple vers un pays de la zone franc CFA : à 1 € = ${nb(lang, PEG * 0.98, 2)} F CFA au lieu de ${nb(lang, PEG, 3)}, il garde 2 % de chaque envoi, soit ${nb(lang, Math.round(300 * PEG * 0.02))} F CFA sur ${eur(lang, 300)}.`
        : `A provider can show a €0 fee and earn everything on the rate. Example for a CFA franc country: at €1 = ${nb(lang, PEG * 0.98, 2)} CFA francs instead of ${nb(lang, PEG, 3)}, it keeps 2% of each transfer, that is ${nb(lang, Math.round(300 * PEG * 0.02))} CFA francs on ${eur(lang, 300)}.` },
      { t: "h2", v: F ? "Combien coûte un transfert vers l'Afrique en moyenne ?" : "How much does a transfer to Africa cost on average?" },
      { t: "p", v: F
        ? `Selon la Banque mondiale, envoyer 200 $ vers l'Afrique subsaharienne coûtait en moyenne ${pct(lang, RPW.ssa)} au 1er trimestre 2025, soit environ ${nb(lang, perte200, 2)} $ perdus par envoi. La moyenne mondiale était de ${pct(lang, RPW.monde)} (${lienRpw("rapport Remittance Prices Worldwide")}). C'est la région la plus chère du monde.`
        : `According to the World Bank, sending $200 to Sub-Saharan Africa cost ${pct(lang, RPW.ssa)} on average in Q1 2025, about $${nb(lang, perte200, 2)} lost per transfer. The global average was ${pct(lang, RPW.monde)} (${lienRpw("Remittance Prices Worldwide report")}). It is the most expensive region in the world.` },
      { t: "p", v: F
        ? "Les Nations unies se sont fixé un objectif : passer sous 3 % de coût moyen d'ici 2030 (objectif de développement durable 10.c). Un envoi qui vous coûte plus de 3 % est donc au-dessus de cette cible."
        : "The United Nations has set a goal: an average cost below 3% by 2030 (Sustainable Development Goal 10.c). A transfer costing you more than 3% is above that target." },
      { t: "h2", v: F ? "Le montant change le prix" : "The amount changes the price" },
      { t: "p", v: F
        ? `Des frais fixes pèsent plus lourd sur un petit envoi : 3 € de frais représentent ${pct(lang, 6, 0)} d'un envoi de ${eur(lang, 50)}, mais ${pct(lang, 0.6, 1)} d'un envoi de ${eur(lang, 500)}. Regroupez vos envois quand c'est possible, et comparez toujours pour votre montant exact.`
        : `A fixed fee weighs more on a small transfer: a €3 fee is ${pct(lang, 6, 0)} of a ${eur(lang, 50)} transfer, but ${pct(lang, 0.6, 1)} of a ${eur(lang, 500)} one. Group your transfers when you can, and always compare for your exact amount.` },
      { t: "h2", v: F ? "Le mode de réception compte aussi" : "The payout method matters too" },
      { t: "p", v: F
        ? "Compte bancaire, portefeuille mobile ou retrait en espèces : le prix et le délai changent selon le mode choisi. Pensez aussi aux frais que votre proche peut payer de son côté, par exemple pour retirer l'argent d'un portefeuille mobile."
        : "Bank account, mobile wallet or cash pickup: price and delivery time change with the method. Also think about fees your recipient may pay on their side, for instance to cash out a mobile wallet." },
      { t: "h2", v: F ? "La méthode en 4 étapes" : "The 4-step method" },
      { t: "ol", items: F
        ? ["Notez le taux de référence du jour pour votre corridor.", "Demandez à chaque opérateur le montant exact que recevra votre proche.", "Calculez le coût total : écart entre le montant au taux de référence et le montant reçu, divisé par le montant au taux de référence.", "À coût proche, départagez sur le délai, le mode de réception et les plafonds."]
        : ["Write down today's reference rate for your corridor.", "Ask each provider for the exact amount your recipient will get.", "Work out the total cost: the gap between the amount at the reference rate and the amount received, divided by the amount at the reference rate.", "If costs are close, decide on delivery time, payout method and limits."] },
      { t: "h2", v: F ? "Questions fréquentes" : "Frequently asked questions" },
      { t: "q", v: F ? "Qu'est-ce que le taux de référence ?" : "What is the reference rate?" },
      { t: "a", v: F
        ? "C'est le cours moyen du marché des changes, entre l'achat et la vente, sans marge. Pour le franc CFA, c'est la parité fixe : 1 € = 655,957 F CFA."
        : "It is the mid-market foreign exchange rate, halfway between buying and selling, with no margin. For the CFA franc, it is the fixed parity: €1 = 655.957 CFA francs." },
      { t: "q", v: F ? "Le coût le plus bas est-il toujours le meilleur choix ?" : "Is the lowest cost always the best choice?" },
      { t: "a", v: F
        ? "Pas toujours : le délai, le mode de réception et la fiabilité comptent aussi. Mais à service égal, c'est le montant reçu qui doit décider."
        : "Not always: delivery time, payout method and reliability matter too. But for the same service, the amount received should decide." },
      { t: "q", v: F ? "Pourquoi les banques coûtent-elles souvent plus cher ?" : "Why are banks often more expensive?" },
      { t: "a", v: F
        ? "Un virement bancaire international combine souvent des frais fixes, des frais d'intermédiaires et une marge de change. Comparez avec le même calcul : montant reçu face au taux de référence."
        : "An international bank transfer often combines fixed fees, intermediary charges and an exchange margin. Compare with the same calculation: amount received against the reference rate." },
    ];
  };
  return {
    slug: "guide-cout-reel-transfert-afrique",
    cle: "guide1",
    blocs,
    vars,
    fr: {
      title: "Le vrai coût d'un transfert d'argent vers l'Afrique",
      desc: "Frais, marge de change, mode de réception : la méthode pour calculer le coût réel d'un transfert d'argent vers l'Afrique et comparer les opérateurs.",
      h1: "Le vrai coût d'un transfert d'argent vers l'Afrique",
      pageName: "Guide : coût réel",
      crumb: "Guides",
    },
    en: {
      title: "The real cost of sending money to Africa",
      desc: "Fees, exchange margin, payout method: how to work out the real cost of a money transfer to Africa and compare providers.",
      h1: "The real cost of sending money to Africa",
      pageName: "Guide: real cost",
      crumb: "Guides",
    },
  };
}

// ---------- Guide 2 : franc CFA et marge cachée ----------

function guideFrancCfa() {
  const marges = [0, 0.5, 1, 2, 3];
  const envoi = 300;
  const recuExemple = 192000;
  const tauxEffectif = recuExemple / envoi;
  const coutExemple = ((PEG - tauxEffectif) / PEG) * 100;
  const lignesTable = (lang) => marges.map((m) => [pct(lang, m, m % 1 ? 1 : 0), nb(lang, PEG * (1 - m / 100), m === 0 ? 3 : 2), nb(lang, Math.round(envoi * PEG * (1 - m / 100))), nb(lang, Math.round((envoi * PEG * m) / 100))]);
  const vars = (lang) => ({
    peg: nb(lang, PEG, 3), peg96: nb(lang, 655.96, 2), pegFF: nb(lang, 6.55957, 5), e1: eur(lang, 1), e300: eur(lang, envoi),
    recu: nb(lang, recuExemple), eff: nb(lang, tauxEffectif, 2), cost: pct(lang, coutExemple),
  });
  const blocs = (lang) => (L.textes(lang) ? depuisModeles(blocsCode("fr"), L.textes(lang).guide2.blocs, vars(lang), lang, "guide2", lignesTable) : blocsCode(lang));
  const blocsCode = (lang) => {
    const F = lang === "fr";
    const lignes = lignesTable(lang);
    return [
      { t: "p", lead: true, v: F
        ? "Entre l'euro et le franc CFA, le taux de référence ne bouge jamais. C'est le seul corridor où la marge cachée d'un opérateur se lit directement sur son taux. Voici comment la repérer en quelques secondes."
        : "Between the euro and the CFA franc, the reference rate never moves. It is the only corridor where a provider's hidden margin shows directly in its rate. Here is how to spot it in seconds." },
      { t: "h2", v: F ? "Une parité fixe depuis 1999" : "A fixed parity since 1999" },
      { t: "p", v: F
        ? "Depuis le passage à l'euro en 1999, <strong>1 € = 655,957 F CFA</strong>. Ce taux vaut pour les deux francs CFA : le franc CFA ouest-africain (XOF), émis par la BCEAO pour le Bénin, le Burkina Faso, la Côte d'Ivoire, la Guinée-Bissau, le Mali, le Niger, le Sénégal et le Togo ; et le franc CFA d'Afrique centrale (XAF), émis par la BEAC pour le Cameroun, la Centrafrique, le Congo, le Gabon, la Guinée équatoriale et le Tchad."
        : "Since the switch to the euro in 1999, <strong>€1 = 655.957 CFA francs</strong>. This rate applies to both CFA francs: the West African CFA franc (XOF), issued by the BCEAO for Benin, Burkina Faso, Côte d'Ivoire, Guinea-Bissau, Mali, Niger, Senegal and Togo; and the Central African CFA franc (XAF), issued by the BEAC for Cameroon, the Central African Republic, Congo, Gabon, Equatorial Guinea and Chad." },
      { t: "p", v: F
        ? "Le chiffre vient de l'ancien arrimage au franc français : 1 franc français = 100 F CFA depuis 1994, et 1 € = 6,55957 francs français."
        : "The figure comes from the former peg to the French franc: 1 French franc = 100 CFA francs since 1994, and €1 = 6.55957 French francs." },
      { t: "h2", v: F ? "Tout taux sous 655,957 est une marge" : "Any rate below 655.957 is a margin" },
      { t: "p", v: F
        ? `Puisque le taux de référence est connu, chaque centime en dessous est une marge prise par l'opérateur. Ce que cela représente sur un envoi de ${eur(lang, envoi)} :`
        : `Since the reference rate is known, every cent below it is a margin taken by the provider. What it means on a ${eur(lang, envoi)} transfer:` },
      { t: "table", entetes: F ? ["Marge", "Taux appliqué (F CFA pour 1 €)", `Reçu pour ${eur(lang, envoi)}`, "Perdu par votre proche"] : ["Margin", "Applied rate (CFA francs per €1)", `Received for ${eur(lang, envoi)}`, "Lost by your recipient"], lignes },
      { t: "p", v: F
        ? "Un taux affiché à 655,96 n'est pas une marge : c'est 655,957 arrondi au centième."
        : "A rate shown as 655.96 is not a margin: it is 655.957 rounded to two decimals." },
      { t: "h2", v: F ? "Vérifier en 30 secondes, frais compris" : "Check in 30 seconds, fees included" },
      { t: "ol", items: F
        ? ["Demandez le montant exact reçu en F CFA pour votre envoi en euros.", "Divisez ce montant par les euros que vous payez, frais compris : c'est votre taux effectif.", "Coût total = (655,957 − taux effectif) ÷ 655,957."]
        : ["Ask for the exact amount received in CFA francs for your euro transfer.", "Divide it by the euros you pay, fees included: that is your effective rate.", "Total cost = (655.957 − effective rate) ÷ 655.957."] },
      { t: "p", v: F
        ? `Exemple : vous payez ${eur(lang, envoi)} et votre proche reçoit ${nb(lang, recuExemple)} F CFA. Taux effectif : ${nb(lang, tauxEffectif, 2)}. Coût total : ${pct(lang, coutExemple)}.`
        : `Example: you pay ${eur(lang, envoi)} and your recipient gets ${nb(lang, recuExemple)} CFA francs. Effective rate: ${nb(lang, tauxEffectif, 2)}. Total cost: ${pct(lang, coutExemple)}.` },
      { t: "h2", v: F ? "Attention aux frais côté réception" : "Watch for fees on the receiving side" },
      { t: "p", v: F
        ? "Le calcul ci-dessus couvre ce que vous payez. Si votre proche doit payer pour retirer l'argent, par exemple depuis un portefeuille mobile, ajoutez ces frais au coût total."
        : "The calculation above covers what you pay. If your recipient pays to cash out, for instance from a mobile wallet, add those fees to the total cost." },
      { t: "h2", v: F ? "Questions fréquentes" : "Frequently asked questions" },
      { t: "q", v: F ? "Le taux euro - franc CFA peut-il changer ?" : "Can the euro to CFA franc rate change?" },
      { t: "a", v: F
        ? "Il est fixe depuis 1999. Un changement de parité relèverait d'une décision des États et des banques centrales concernés, jamais d'un opérateur de transfert."
        : "It has been fixed since 1999. A change of parity would be a decision of the states and central banks concerned, never of a transfer provider." },
      { t: "q", v: F ? "XOF et XAF, c'est la même monnaie ?" : "Are XOF and XAF the same currency?" },
      { t: "a", v: F
        ? "Non. Ils ont la même valeur face à l'euro, mais ce sont deux monnaies distinctes, émises par deux banques centrales différentes."
        : "No. They have the same value against the euro, but they are two distinct currencies, issued by two different central banks." },
      { t: "q", v: F ? "Le franc CFA est-il fixe face au dollar ?" : "Is the CFA franc fixed against the dollar?" },
      { t: "a", v: F
        ? "Non. Seul le taux face à l'euro est fixe. Depuis le dollar, la livre ou le dollar canadien, le taux de référence bouge chaque jour avec le cours de ces monnaies face à l'euro."
        : "No. Only the euro rate is fixed. From the US dollar, the pound or the Canadian dollar, the reference rate moves every day with those currencies' rate against the euro." },
    ];
  };
  return {
    slug: "guide-franc-cfa-marge",
    cle: "guide2",
    blocs,
    vars,
    fr: {
      title: "Franc CFA : repérer la marge cachée sur le taux",
      desc: "1 € = 655,957 F CFA : tout taux plus bas est une marge. Tableau, calcul en 30 secondes et exemple pour vérifier le coût réel d'un envoi vers la zone franc CFA.",
      h1: "Franc CFA : comment repérer la marge cachée sur le taux",
      pageName: "Guide : franc CFA",
      crumb: "Guides",
    },
    en: {
      title: "CFA franc: spotting the hidden margin on the rate",
      desc: "€1 = 655.957 CFA francs: any lower rate is a margin. Table, 30-second check and example to verify the real cost of a transfer to the CFA franc zone.",
      h1: "CFA franc: how to spot the hidden margin on the rate",
      pageName: "Guide: CFA franc",
      crumb: "Guides",
    },
  };
}

const GUIDES = [guideCoutReel(), guideFrancCfa()];

/** Textes (clé → valeur) d'un guide dans une langue. */
function textesGuide(g, lang) {
  const M = meta(g, lang);
  const P = L.textes(lang);
  const T = { g_title: M.title, g_desc: M.desc, g_h1: M.h1, pageName: M.pageName, g_crumb_home: P ? P.corridor.crumb_home : lang === "fr" ? "Accueil" : "Home", g_crumb_aria: P ? P.corridor.crumb_aria : lang === "fr" ? "Fil d'Ariane" : "Breadcrumb", g_crumb: M.crumb };
  g.blocs(lang).forEach((b, i) => {
    if (b.t === "ol") b.items.forEach((it, j) => (T[`g_${i}_${j}`] = it));
    else if (b.t === "table") {
      b.entetes.forEach((e, j) => (T[`g_${i}_h${j}`] = e));
      b.lignes.forEach((l, r) => l.forEach((cell, j) => (T[`g_${i}_${r}_${j}`] = cell)));
    } else T[`g_${i}`] = b.v;
  });
  T.g_more_title = P ? P.guides.more_title : lang === "fr" ? "Pour aller plus loin" : "Further reading";
  T.g_more_cta = P ? P.guides.more_cta : lang === "fr" ? "Comparer les opérateurs" : "Compare providers";
  T.g_more_hub = P ? P.guides.more_hub : lang === "fr" ? "Les corridors pays par pays" : "Corridors, country by country";
  T.g_more_other = meta(g.slug === GUIDES[0].slug ? GUIDES[1] : GUIDES[0], lang).title;
  return T;
}

function mainGuide(g, T) {
  const k = (cle) => T[cle];
  const out = [];
  const fr = g.blocs("fr");
  fr.forEach((b, i) => {
    const cle = `g_${i}`;
    if (b.t === "p" && b.lead) out.push(`      <p data-i18n="${cle}" class="text-lg text-navy-200 leading-relaxed">${k(cle)}</p>`);
    else if (b.t === "p") out.push(`      <p data-i18n="${cle}">${k(cle).replace("<a>", `<a href="${RPW.url}" class="text-emerald-400 hover:underline" rel="noopener" target="_blank">`)}</p>`);
    else if (b.t === "h2") out.push(`      <h2 data-i18n="${cle}" class="text-2xl font-bold text-white pt-4">${esc(k(cle))}</h2>`);
    else if (b.t === "q") out.push(`      <h3 data-faq-q data-i18n="${cle}" class="text-base font-semibold text-white pt-2">${esc(k(cle))}</h3>`);
    else if (b.t === "a") out.push(`      <p data-faq-a data-i18n="${cle}">${esc(k(cle))}</p>`);
    else if (b.t === "ol") out.push(`      <ol class="list-decimal pl-6 space-y-2">\n${b.items.map((_, j) => `        <li data-i18n="${cle}_${j}">${esc(k(`${cle}_${j}`))}</li>`).join("\n")}\n      </ol>`);
    else if (b.t === "table") {
      const th = b.entetes.map((_, j) => `<th scope="col" class="py-3 px-4 ${j ? "text-right" : "text-left"}" data-i18n="${cle}_h${j}">${esc(k(`${cle}_h${j}`))}</th>`).join("");
      const rows = b.lignes.map((l, r) => `            <tr>${l.map((_, j) => `<td class="py-3 px-4 tabular-nums ${j ? "text-right" : "text-left font-semibold text-white"}" data-i18n="${cle}_${r}_${j}">${esc(k(`${cle}_${r}_${j}`))}</td>`).join("")}</tr>`).join("\n");
      out.push(`      <div class="overflow-x-auto bg-navy-900 border border-navy-800 rounded-2xl">\n        <table class="w-full border-collapse text-sm">\n          <thead><tr class="border-b border-navy-800 text-navy-400 text-xs uppercase">${th}</tr></thead>\n          <tbody class="divide-y divide-navy-800/60">\n${rows}\n          </tbody>\n        </table>\n      </div>`);
    }
  });
  const autre = g.slug === GUIDES[0].slug ? GUIDES[1].slug : GUIDES[0].slug;
  return `  <main class="w-full mx-auto px-4 sm:px-8 lg:px-12 py-10 flex-grow">
    <article class="max-w-3xl mx-auto space-y-6">
      <nav aria-label="Fil d'Ariane" data-i18n-aria="g_crumb_aria" class="text-xs text-navy-400">
        <ol class="flex flex-wrap items-center gap-1">
          <li><a href="/" class="hover:text-emerald-400" data-breadcrumb data-i18n="g_crumb_home">${T.g_crumb_home}</a></li>
          <li aria-hidden="true">/</li>
          <li><a href="/corridors.html#guides" class="hover:text-emerald-400" data-breadcrumb data-i18n="g_crumb">${T.g_crumb}</a></li>
          <li aria-hidden="true">/</li>
          <li aria-current="page" class="text-navy-200" data-breadcrumb data-i18n="pageName">${esc(T.pageName)}</li>
        </ol>
      </nav>
      <h1 data-i18n="g_h1" class="text-3xl sm:text-4xl font-extrabold text-white tracking-tight">${esc(T.g_h1)}</h1>
      <div class="space-y-5 text-navy-300 leading-relaxed">
${out.join("\n")}
      </div>
      <section class="border-t border-navy-800 pt-6 space-y-3">
        <h2 data-i18n="g_more_title" class="text-lg font-bold text-white">${esc(T.g_more_title)}</h2>
        <ul class="space-y-2 text-sm">
          <li><a href="/" class="text-emerald-400 hover:underline" data-i18n="g_more_cta">${esc(T.g_more_cta)}</a></li>
          <li><a href="/corridors.html" class="text-emerald-400 hover:underline" data-i18n="g_more_hub">${esc(T.g_more_hub)}</a></li>
          <li><a href="/${autre}.html" class="text-emerald-400 hover:underline" data-i18n="g_more_other">${esc(T.g_more_other)}</a></li>
        </ul>
      </section>
    </article>
  </main>`;
}

function jsonLdGuide(g, T, dateIso) {
  const fr = g.blocs("fr");
  const faq = [];
  fr.forEach((b, i) => {
    if (b.t === "q") faq.push({ question: T[`g_${i}`], reponse: T[`g_${i + 1}`] });
  });
  const url = `https://xaalya.com/${g.slug}`;
  return [
    { "@context": "https://schema.org", "@type": "Article", headline: T.g_h1, name: T.g_title, description: T.g_desc, url, inLanguage: "fr", datePublished: dateIso, dateModified: dateIso, author: { "@type": "Organization", name: "Xaalya", url: "https://xaalya.com/" }, publisher: { "@type": "Organization", name: "Xaalya", logo: { "@type": "ImageObject", url: "https://xaalya.com/assets/logo.png" } }, image: "https://xaalya.com/assets/og-image.jpg" },
    faqJsonLd(faq),
    { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: T.g_crumb_home, item: "https://xaalya.com/" },
      { "@type": "ListItem", position: 2, name: T.g_crumb, item: "https://xaalya.com/corridors" },
      { "@type": "ListItem", position: 3, name: T.pageName, item: url },
    ] },
  ];
}

// ---------- Page « Corridors » ----------

function textesHub(lang, rates, updatedAt) {
  const F = lang === "fr";
  const P = L.textes(lang);
  const date = new Intl.DateTimeFormat(L.locale(lang), { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(updatedAt));
  const T = P ? hubAutreLangue(P, lang, date) : {
    h_title: F ? "Envoyer de l'argent en Afrique : les corridors pays par pays" : "Sending money to Africa: corridors country by country",
    h_desc: F ? "Taux de référence, coût réel et méthode de comparaison pour envoyer de l'argent de France, du Royaume-Uni ou des États-Unis vers 11 pays d'Afrique." : "Reference rate, real cost and comparison method to send money from France, the UK or the US to 11 African countries.",
    pageName: F ? "Corridors" : "Corridors",
    h_h1: F ? "Envoyer de l'argent en Afrique, pays par pays" : "Sending money to Africa, country by country",
    h_intro: F ? `Pour chaque corridor : le taux de référence du jour, ce que votre proche reçoit selon le coût de l'envoi, et comment repérer la marge cachée. Taux relevés le ${date}.` : `For each corridor: today's reference rate, what your recipient gets depending on the transfer cost, and how to spot the hidden margin. Rates as of ${date}.`,
    h_list_title: F ? "Les corridors" : "The corridors",
    h_guides_title: F ? "Les guides" : "Guides",
    h_guide_0: meta(GUIDES[0], lang).title,
    h_guide_1: meta(GUIDES[1], lang).title,
    h_cta: F ? "Votre corridor n'est pas dans la liste ? Le comparateur couvre 294 corridors." : "Your corridor is not listed? The comparator covers 294 corridors.",
    h_cta_link: F ? "Ouvrir le comparateur" : "Open the comparator",
  };
  for (const c of CORRIDORS) {
    const src = { FR: "EUR", UK: "GBP", US: "USD" }[c.src];
    const t = tauxReference(rates, src, c.dst);
    const dec = src === "EUR" && (c.dst === "XOF" || c.dst === "XAF") ? 3 : t >= 100 ? 2 : t >= 10 ? 3 : 4;
    const un = new Intl.NumberFormat(L.locale(lang), { style: "currency", currency: src, maximumFractionDigits: 0 }).format(1);
    T[`h_c_${c.slug}`] = libelleCorridor(c, lang);
    T[`h_r_${c.slug}`] = `${un} = ${nb(lang, t, dec)} ${c.dst}`;
  }
  return T;
}

function hubAutreLangue(P, lang, date) {
  const H = P.hub;
  const r = (cle) => L.remplir(H[cle], { date }, `(${lang}, hub.${cle})`);
  return {
    h_title: r("title"), h_desc: r("desc"), pageName: r("pageName"), h_h1: r("h1"), h_intro: r("intro"),
    h_list_title: r("list_title"), h_guides_title: r("guides_title"),
    h_guide_0: meta(GUIDES[0], lang).title, h_guide_1: meta(GUIDES[1], lang).title,
    h_cta: r("cta"), h_cta_link: r("cta_link"),
  };
}

function mainHub(T) {
  const cartes = CORRIDORS.map((c) => ({ slug: c.slug, c: `h_c_${c.slug}`, r: `h_r_${c.slug}` }))
    .map((x) => `        <li><a href="/${x.slug}.html" class="block h-full bg-navy-900/80 hover:bg-navy-800 border border-navy-800 hover:border-emerald-500/50 p-4 rounded-xl transition focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"><span class="block font-bold text-white" data-i18n="${x.c}">${esc(T[x.c])}</span><span class="block text-xs text-navy-400 tabular-nums mt-1" data-i18n="${x.r}">${esc(T[x.r])}</span></a></li>`)
    .join("\n");
  return `  <main class="w-full mx-auto px-4 sm:px-8 lg:px-12 py-10 space-y-10 flex-grow">
    <section class="text-center space-y-3">
      <h1 data-i18n="h_h1" class="text-3xl sm:text-4xl font-extrabold text-white tracking-tight">${esc(T.h_h1)}</h1>
      <p data-i18n="h_intro" class="text-navy-300 max-w-2xl mx-auto text-sm sm:text-base">${esc(T.h_intro)}</p>
    </section>
    <section class="space-y-4" aria-labelledby="h-list">
      <h2 id="h-list" data-i18n="h_list_title" class="text-2xl font-bold text-white">${esc(T.h_list_title)}</h2>
      <ul class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
${cartes}
      </ul>
      <p><a href="/intra-afrique.html" class="text-sm font-semibold text-emerald-400 hover:underline"><span data-i18n="navIntra">Corridors intra-africains</span> <span aria-hidden="true">→</span></a></p>
    </section>
    <section id="guides" class="space-y-4" aria-labelledby="h-guides">
      <h2 id="h-guides" data-i18n="h_guides_title" class="text-2xl font-bold text-white">${esc(T.h_guides_title)}</h2>
      <ul class="space-y-2 text-sm">
        <li><a href="/${GUIDES[0].slug}.html" class="text-emerald-400 hover:underline" data-i18n="h_guide_0">${esc(T.h_guide_0)}</a></li>
        <li><a href="/${GUIDES[1].slug}.html" class="text-emerald-400 hover:underline" data-i18n="h_guide_1">${esc(T.h_guide_1)}</a></li>
      </ul>
    </section>
    <section class="bg-emerald-500/10 border border-emerald-500/40 rounded-2xl p-6 text-center space-y-3">
      <p data-i18n="h_cta" class="text-sm text-navy-200">${esc(T.h_cta)}</p>
      <a href="/" class="inline-flex items-center gap-2 px-5 py-3 rounded-xl text-sm font-bold bg-emerald-500 text-navy-950 hover:bg-emerald-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"><span data-i18n="h_cta_link">${esc(T.h_cta_link)}</span> <span aria-hidden="true">→</span></a>
    </section>
  </main>`;
}

module.exports = { GUIDES, textesGuide, mainGuide, jsonLdGuide, textesHub, mainHub };
