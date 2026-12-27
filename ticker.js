// Bande défilante des indices des top corridors, sous l'en-tête de toutes les pages.
// Indice = cours de référence (1 devise d'envoi = X devise reçue), lu dans rates.json.
// Variation = écart avec la mise à jour précédente (previousRates, écrit par update-rates.js).
// Couleurs : hausse en vert avec « + », baisse en rouge avec « − », stable ou sans historique en jaune.
// Clic sur un couloir : sur l'accueil, il est choisi dans le comparateur ; ailleurs, c'est un lien
// vers l'accueil (/?from=EUR&to=XOF&depart=FR&arrivee=ML), qui le présélectionne au chargement.
(function () {
  "use strict";

  // Devise d'envoi, devise reçue, pays d'envoi, pays de réception : mêmes corridors que le tableau
  // de l'accueil. Les pays d'une même zone partagent le même cours (parité fixe du franc CFA).
  var CORRIDORS = [
    ["EUR", "XOF", "FR", "SN"], ["EUR", "XOF", "FR", "CI"], ["EUR", "XOF", "FR", "ML"], ["EUR", "XAF", "FR", "CM"],
    ["EUR", "XOF", "FR", "BJ"], ["EUR", "XOF", "FR", "TG"], ["EUR", "NGN", "FR", "NG"], ["GBP", "NGN", "GB", "NG"],
    ["EUR", "MAD", "FR", "MA"], ["EUR", "TND", "FR", "TN"], ["EUR", "KES", "FR", "KE"], ["USD", "NGN", "US", "NG"],
    ["USD", "GHS", "US", "GH"], ["USD", "KES", "US", "KE"], ["USD", "XOF", "US", "SN"], ["CAD", "XOF", "CA", "SN"]
  ];

  // Textes de la bande. "since" reçoit la date de la mise à jour précédente.
  var TEXTES = {
    fr: { label: "Indices top corridors", region: "Indices des top corridors", stable: "stable", since: "Variation depuis le {d}", none: "Variation disponible après la prochaine mise à jour des taux" },
    en: { label: "Top corridor index", region: "Top corridor rate index", stable: "steady", since: "Change since {d}", none: "Change available after the next rate update" },
    es: { label: "Índices top corredores", region: "Índices de los principales corredores", stable: "estable", since: "Variación desde el {d}", none: "Variación disponible tras la próxima actualización" },
    pt: { label: "Índices top corredores", region: "Índices dos principais corredores", stable: "estável", since: "Variação desde {d}", none: "Variação disponível após a próxima atualização" },
    de: { label: "Top-Korridor-Index", region: "Index der wichtigsten Korridore", stable: "stabil", since: "Veränderung seit {d}", none: "Veränderung nach der nächsten Kursaktualisierung verfügbar" },
    it: { label: "Indici top corridoi", region: "Indici dei principali corridoi", stable: "stabile", since: "Variazione dal {d}", none: "Variazione disponibile dopo il prossimo aggiornamento" },
    ar: { label: "مؤشرات أهم الممرات", region: "مؤشرات أهم ممرات التحويل", stable: "مستقر", since: "التغير منذ {d}", none: "يتوفر التغير بعد التحديث القادم للأسعار" },
    zh: { label: "热门通道指数", region: "热门汇款通道指数", stable: "持平", since: "自 {d} 以来的变化", none: "下次汇率更新后显示变化" },
    sw: { label: "Fahirisi za njia kuu", region: "Fahirisi za njia kuu za kutuma pesa", stable: "thabiti", since: "Mabadiliko tangu {d}", none: "Mabadiliko yataonekana baada ya usasishaji ujao" },
    am: { label: "የዋና መስመሮች መረጃ ጠቋሚ", region: "የዋና የገንዘብ መላኪያ መስመሮች መረጃ ጠቋሚ", stable: "የተረጋጋ", since: "ከ{d} ጀምሮ ያለው ለውጥ", none: "ለውጡ ከሚቀጥለው ዝማኔ በኋላ ይታያል" },
    yo: { label: "Atọ́ka àwọn ọ̀nà pàtàkì", region: "Atọ́ka àwọn ọ̀nà fífi owó ránṣẹ́ pàtàkì", stable: "dúró", since: "Àyípadà láti {d}", none: "Àyípadà yóò hàn lẹ́yìn àtúnṣe tó ń bọ̀" },
    ha: { label: "Ma'aunin manyan hanyoyi", region: "Ma'aunin manyan hanyoyin aika kuɗi", stable: "daidai", since: "Canji tun {d}", none: "Canji zai bayyana bayan sabuntawa ta gaba" },
    zu: { label: "Izinkomba zemizila ehamba phambili", region: "Izinkomba zemizila ehamba phambili yokuthumela imali", stable: "kuzinzile", since: "Ushintsho kusukela ngo-{d}", none: "Ushintsho luzovela ngemva kokubuyekezwa okulandelayo" },
    sn: { label: "Zviratidzo zvenzira huru", region: "Zviratidzo zvenzira huru dzekutumira mari", stable: "zvakadzikama", since: "Shanduko kubva {d}", none: "Shanduko ichaonekwa mushure mekugadziridzwa kunotevera" },
    ln: { label: "Bilembo ya banzela minene", region: "Bilembo ya banzela minene ya kotinda mbongo", stable: "ebongwani te", since: "Mbongwana banda {d}", none: "Mbongwana ekomonana nsima ya bobongisi oyo ekoya" },
    wo: { label: "Màndargay yoon yu mag", region: "Màndargay yoon yu mag yi ñuy yónneeye xaalis", stable: "dafa dal", since: "Soppiku dale ci {d}", none: "Soppiku bi dina feeñ ginnaaw yeesal bi ci topp" },
    bm: { label: "Sira kunbabaw jateminɛ", region: "Wari ci sira kunbabaw jateminɛ", stable: "a sabatira", since: "Yɛlɛmali kabini {d}", none: "Yɛlɛmali bɛna ye kurayali nata kɔfɛ" }
  };

  var LOCALES = { fr: "fr-FR", en: "en-GB", es: "es-ES", pt: "pt-PT", de: "de-DE", it: "it-IT", ar: "ar", zh: "zh-CN", sw: "sw", am: "am", yo: "en-NG", ha: "en-NG", zu: "en-ZA", sn: "en-ZW", ln: "fr-CD", wo: "fr-SN", bm: "fr-ML" };

  var donnees = null;
  var noms = {}; // langue -> { FR: "France", ... } (i18n/pays/<langue>.json)

  function langue() {
    var l = (document.documentElement.lang || "fr").toLowerCase().slice(0, 2);
    return TEXTES[l] ? l : "en";
  }

  function format(n, loc, decimales) {
    try {
      return n.toLocaleString(loc, { minimumFractionDigits: decimales, maximumFractionDigits: decimales });
    } catch (e) {
      return n.toFixed(decimales);
    }
  }

  // Décimales adaptées à l'ordre de grandeur : 655,96 XOF mais 3,3912 TND.
  function decimalesPour(valeur) {
    return valeur >= 100 ? 2 : 4;
  }

  function cours(table, src, tgt) {
    if (!table) return null;
    var a = Number(table[src]);
    var b = Number(table[tgt]);
    if (!(a > 0) || !(b > 0)) return null;
    return b / a;
  }

  function creerElement(tag, classes, texte) {
    var el = document.createElement(tag);
    if (classes) el.className = classes;
    if (texte != null) el.textContent = texte;
    return el;
  }

  // Seul l'accueil a le comparateur (ses deux listes de devises et selectCorridor). La page
  // corridor charge aussi xaalyaRates.js, qui définit selectCorridor, mais sans ces listes.
  function surAccueil() {
    return typeof window.selectCorridor === "function" &&
      Boolean(document.getElementById("sourceCurrency")) &&
      Boolean(document.getElementById("targetCurrency"));
  }

  function construireItems(lang, interactif) {
    var t = TEXTES[lang];
    var loc = LOCALES[lang] || "en-GB";
    var pays = function (code) { return (noms[lang] && noms[lang][code]) || code; };
    var frag = document.createDocumentFragment();
    CORRIDORS.forEach(function (paire) {
      var src = paire[0];
      var tgt = paire[1];
      var actuel = cours(donnees.rates, src, tgt);
      if (actuel == null) return;
      var precedent = cours(donnees.previousRates, src, tgt);

      var variation = precedent ? ((actuel - precedent) / precedent) * 100 : null;
      var sens = variation == null || Math.abs(variation) < 0.005 ? "stable" : variation > 0 ? "hausse" : "baisse";
      var couleur = sens === "hausse" ? "text-emerald-400" : sens === "baisse" ? "text-red-400" : "text-amber-300";
      var detail = sens === "stable"
        ? t.stable
        : (variation > 0 ? "+" : "−") + format(Math.abs(variation), loc, 2) + " %";

      var balise = !interactif ? "span" : surAccueil() ? "button" : "a";
      var item = creerElement(balise,
        "xaalya-ticker-item inline-flex items-center gap-2 px-4 py-1.5 whitespace-nowrap text-sm" +
        (interactif ? " rounded-md hover:bg-navy-800/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400" : ""));
      if (balise === "button") {
        item.type = "button";
        item.addEventListener("click", function () {
          window.selectCorridor(src, tgt, paire[2], paire[3]);
        });
      } else if (balise === "a") {
        item.href = "/?from=" + src + "&to=" + tgt + "&depart=" + paire[2] + "&arrivee=" + paire[3];
      }
      item.appendChild(creerElement("span", "font-semibold text-white", pays(paire[2]) + " / " + pays(paire[3])));
      item.appendChild(creerElement("span", "font-mono text-navy-200", format(actuel, loc, decimalesPour(actuel))));
      var badge = creerElement("span", "font-mono font-semibold " + couleur);
      badge.textContent = detail;
      item.appendChild(badge);
      frag.appendChild(item);
    });
    return frag;
  }

  function dateCourte(iso, lang) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    try {
      return d.toLocaleDateString(LOCALES[lang] || "en-GB", { day: "numeric", month: "long", year: "numeric" });
    } catch (e) {
      return d.toISOString().slice(0, 10);
    }
  }

  function rendre() {
    var bande = document.getElementById("rate-ticker");
    if (!bande || !donnees) return;
    var lang = langue();
    var t = TEXTES[lang];
    if (!noms[lang]) {
      // Sans les noms, la bande s'affiche quand même, avec les codes des pays.
      fetch("/i18n/pays/" + lang + ".json")
        .then(function (r) { return r.ok ? r.json() : {}; })
        .catch(function () { return {}; })
        .then(function (n) { noms[lang] = n; rendre(); });
      return;
    }

    bande.setAttribute("aria-label", t.region);
    var etiquette = document.getElementById("rate-ticker-label");
    if (etiquette) etiquette.textContent = t.label;
    var note = donnees.previousRates && donnees.previousUpdatedAt
      ? t.since.replace("{d}", dateCourte(donnees.previousUpdatedAt, lang))
      : t.none;
    bande.setAttribute("title", note);
    var noteEl = document.getElementById("rate-ticker-note");
    if (noteEl) noteEl.textContent = note;

    var piste = document.getElementById("rate-ticker-track");
    if (!piste) return;
    piste.textContent = "";
    // Deux copies côte à côte pour une boucle sans saut ; la seconde est cachée aux lecteurs d'écran
    // et retirée de la tabulation.
    var copie1 = creerElement("div", "xaalya-ticker-copy inline-flex items-center");
    copie1.appendChild(construireItems(lang, true));
    var copie2 = creerElement("div", "xaalya-ticker-copy inline-flex items-center");
    copie2.setAttribute("aria-hidden", "true");
    copie2.appendChild(construireItems(lang, false));
    piste.appendChild(copie1);
    piste.appendChild(copie2);
    bande.hidden = false;
  }

  function charger() {
    var jour = new Date().toISOString().slice(0, 10);
    var source = window.__XAALYA_RATES_CACHE__
      ? Promise.resolve(window.__XAALYA_RATES_CACHE__)
      : fetch("/rates.json?day=" + jour, { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; });
    source
      .then(function (data) {
        if (!data || !data.rates) return;
        donnees = data;
        rendre();
      })
      .catch(function () { /* Sans taux, la bande reste masquée. */ });
  }

  // Arrivée sur l'accueil par un lien de la bande (/?corridor=EUR-XOF) : on choisit ce couloir
  // une fois la page chargée, après la restauration des devises mémorisées.
  function appliquerCouloirDemande() {
    var m = /^([A-Z]{3})-([A-Z]{3})$/.exec(new URLSearchParams(window.location.search).get("corridor") || "");
    if (!m || !surAccueil()) return;
    var source = document.getElementById("sourceCurrency");
    var cible = document.getElementById("targetCurrency");
    var existe = function (select, code) {
      return select && Array.prototype.some.call(select.options, function (o) { return o.value === code; });
    };
    if (existe(source, m[1]) && existe(cible, m[2])) window.selectCorridor(m[1], m[2]);
  }

  function init() {
    if (document.readyState === "complete") appliquerCouloirDemande();
    else window.addEventListener("load", appliquerCouloirDemande);
    if (!document.getElementById("rate-ticker")) return;
    charger();
    // La langue change par le sélecteur : setLanguage met à jour <html lang>.
    new MutationObserver(rendre).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
