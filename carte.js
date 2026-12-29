/* carte.js : carte d'Afrique de l'accueil. Le fond, les épingles et les noms de villes sont dans
   index.html ; ce fichier trace les trajets et place les pays choisis dans les deux listes.
   Décoratif : l'information est déjà dans le formulaire, le SVG est masqué aux lecteurs d'écran. */
(function () {
  "use strict";

  var NS = "http://www.w3.org/2000/svg";
  // Longitude et latitude de la ville principale, par pays (États-Unis et Canada ramenés dans
  // le coin nord-ouest ; Portugal, Espagne et Émirats un peu écartés pour rester lisibles).
  var LIEUX = {
    SN: [-17.2, 14.7], CI: [-4, 5.6], ML: [-8, 12.6], CM: [9.9, 4.2], NG: [3.4, 6.8], KE: [36.8, -1.3], MA: [-7.3, 33.3], CD: [15.4, -4.4],
    BJ: [2.4, 6.6], TG: [1.2, 6.4], BF: [-1.5, 12.4], NE: [2.1, 13.5], GW: [-15.2, 11.9], GA: [9.8, 0.4], CG: [14.4, -3.6], TD: [15.1, 12.1],
    CF: [18.6, 4.4], GQ: [10, 1.8], GH: [-0.2, 5.8], DZ: [3.1, 36.5], TN: [10, 36.6], ZA: [28, -26.2], LY: [13.2, 32.6], EG: [31.2, 30],
    TZ: [39, -6.8], UG: [32.6, 0.3], RW: [30.1, -1.9], BI: [29.5, -3.4], ET: [38.7, 9], SO: [45.2, 2.2], DJ: [42.9, 11.6], ER: [38.9, 15.3],
    SS: [31.6, 4.9], SD: [32.5, 15.5], NA: [17.1, -22.6], BW: [25.9, -24.6], ZM: [28.3, -15.4], MW: [33.8, -14], MZ: [32.5, -25.7], ZW: [31, -17.8],
    LS: [27.6, -29.3], SZ: [31.3, -26.4], AO: [13.4, -8.8], GM: [-16.4, 13.4], GN: [-13.4, 9.7], LR: [-10.6, 6.5], SL: [-13, 8.5], CV: [-23.5, 14.9],
    MR: [-15.8, 18.1], MG: [47.5, -18.9], MU: [57.5, -20.2], SC: [55.5, -4.6], KM: [43.3, -11.7], ST: [6.7, 0.3],
    FR: [2.3, 48.9], IT: [12.5, 41.9], ES: [-3.7, 43.5], DE: [13.4, 52.5], BE: [4.4, 50.8], PT: [-13, 43.5], NL: [4.9, 52.4], LU: [6.1, 49.6],
    IE: [-6.3, 53.3], AT: [16.4, 48.2], FI: [24.9, 60.2], GR: [23.7, 38], CY: [33.4, 35.2], MT: [14.5, 35.9], SI: [14.5, 46.1], SK: [17.1, 48.1],
    EE: [24.8, 59.4], LV: [24.1, 56.9], LT: [25.3, 54.7], HR: [16, 45.8], BG: [23.3, 42.7], GB: [-0.1, 51.5], US: [-40, 58], CA: [-40, 58],
    CH: [7.4, 46.9], CN: [116, 39], AE: [58, 36]
  };
  var REPERES = ["SN", "CI", "ML", "CM", "NG", "KE", "MA", "CD"];
  var TETA = (-9 * Math.PI) / 180;

  // Même projection que le contour dessiné dans index.html ; un pays hors cadre reste au bord.
  function point(pays) {
    var c = LIEUX[pays];
    if (!c) return null;
    var x = (c[0] - 17) * 8.4;
    var y = -(c[1] - 2) * 8.4;
    return {
      x: Math.max(16, Math.min(660, Math.round(x * Math.cos(TETA) - y * Math.sin(TETA) + 335))),
      y: Math.max(42, Math.min(690, Math.round((x * Math.sin(TETA) + y * Math.cos(TETA)) * 0.88 + 385)))
    };
  }

  function noeud(parent, nom, attributs, texte) {
    var n = document.createElementNS(NS, nom);
    Object.keys(attributs).forEach(function (a) { n.setAttribute(a, attributs[a]); });
    if (texte) n.textContent = texte;
    parent.appendChild(n);
    return n;
  }

  function choix(id) {
    var s = document.getElementById(id);
    var o = s && s.options[s.selectedIndex];
    if (!o) return null;
    return { pays: o.getAttribute("data-pays"), nom: nomPays(o) };
  }

  // Point de départ demandé par la langue du site (attribut posé par index.html), nom déjà traduit.
  function sommet(svg) {
    var pays = svg && svg.getAttribute("data-sommet");
    var o = pays && document.querySelector('option[data-pays="' + pays + '"]');
    return o ? { pays: pays, nom: nomPays(o) } : null;
  }

  function nomPays(option) { return option.textContent.replace(/\s*\([A-Z]{3}\)\s*$/, ""); }

  function arc(a, b) {
    var haut = Math.min(a.y, b.y) - 40 + (b.y - a.y) * 0.35;
    return "M" + a.x + " " + a.y + "Q" + (a.x + b.x) / 2 + " " + haut + " " + b.x + " " + b.y;
  }

  function dessiner() {
    var svg = document.getElementById("carte-afrique");
    var de = sommet(svg) || choix("sourceCurrency");
    var vers = choix("targetCurrency");
    var a = de && point(de.pays);
    var b = vers && point(vers.pays);
    if (!svg || !a || !b) return;
    var cle = [de.pays, de.nom, vers.pays, vers.nom].join("|");
    if (svg.getAttribute("data-trajet") === cle) return;
    svg.setAttribute("data-trajet", cle);

    var trajets = document.getElementById("carte-trajets");
    var reperes = document.getElementById("carte-reperes");
    trajets.textContent = "";
    reperes.textContent = "";

    REPERES.concat(REPERES.indexOf(vers.pays) < 0 ? [vers.pays] : []).forEach(function (pays, i) {
      var actif = pays === vers.pays;
      if (pays === de.pays) return;
      var d = arc(a, point(pays));
      noeud(trajets, "path", { d: d, fill: "none", stroke: "#34d399", "stroke-width": actif ? 4 : 2, "stroke-opacity": actif ? 1 : 0.45 });
      noeud(trajets, "path", {
        "class": "trajet", d: d, pathLength: 100, fill: "none", stroke: "#d1fae5", "stroke-width": actif ? 6 : 3,
        "stroke-linecap": "round", "stroke-dasharray": "7 93", style: "animation-delay:-" + i * 0.55 + "s"
      });
    });

    var occupe = Array.prototype.map.call(svg.querySelectorAll(".ville"), function (n) { return n.getBBox(); })
      .concat(REPERES.map(function (p) { var q = point(p); return { x: q.x - 13, y: q.y - 35, width: 26, height: 39 }; }));

    var departAfrique = enAfrique(de.pays);
    if (departAfrique) occupe.push({ x: a.x - 13, y: a.y - 35, width: 26, height: 39 });
    else occupe.push({ x: a.x > 420 ? a.x - 140 : a.x - 12, y: a.y - 14, width: 152, height: 28 });
    occupe.push(plaque(reperes, b, vers.nom, "#34d399", "#059669", occupe));

    if (de.pays !== vers.pays) {
      if (departAfrique) {
        // Départ sur le continent : une plaque blanche, un simple nom se perdrait parmi les villes.
        noeud(reperes, "use", { href: "#epingle", x: a.x, y: a.y, "class": "depart" });
        occupe.push({ x: b.x - 13, y: b.y - 35, width: 26, height: 39 });
        plaque(reperes, a, de.nom, "#f2f5fa", "#8ea6cc", occupe);
      } else {
        var fin = a.x > 420;
        noeud(reperes, "ellipse", { cx: a.x, cy: a.y, rx: 11, ry: 8, fill: "#f2f5fa" });
        noeud(reperes, "text", { x: a.x + (fin ? -20 : 20), y: a.y + 7, "text-anchor": fin ? "end" : "start", "font-size": 22, fill: "#f2f5fa" }, de.nom);
      }
    }
    noeud(reperes, "ellipse", { "class": "onde", cx: b.x, cy: b.y, rx: 12, ry: 9, fill: "none", stroke: "#34d399", "stroke-width": 3 });
    if (REPERES.indexOf(vers.pays) < 0) noeud(reperes, "use", { href: "#epingle", x: b.x, y: b.y });
  }

  function enAfrique(pays) {
    return !!document.querySelector('#targetCurrency option[data-pays="' + pays + '"]');
  }

  // Nom de pays sur un mât, placé pour cacher le moins possible les épingles et les noms de villes.
  function plaque(parent, p, nom, couleur, tranche, occupe) {
    var g = noeud(parent, "g", {});
    var texte = noeud(g, "text", { "text-anchor": "middle", "font-size": 22, fill: "#0c1a33" }, nom);
    var l = Math.ceil(texte.getComputedTextLength()) + 32;
    var x = Math.max(0, Math.min(680 - l, p.x - l / 2)), y = p.y - 98, moindre = Infinity;
    // Hauteurs du mât, puis décalages de la plaque : la première place libre, sinon la moins gênante.
    [48, 70, 92, 114, 136, 158].forEach(function (h) {
      [0, 0.3, -0.3, 0.42, -0.42].forEach(function (d) {
        var px = Math.max(0, Math.min(680 - l, p.x - l / 2 + d * l));
        var py = p.y - h - 50;
        if (py < 26) return;
        var gene = occupe.reduce(function (somme, r) {
          return somme + (r.x < px + l + 6 && r.x + r.width > px - 6 && r.y < py + 52 && r.y + r.height > py ? r.poids || 1 : 0);
        }, 0);
        if (gene < moindre) { moindre = gene; x = px; y = py; }
      });
    });
    g.insertBefore(noeud(g, "path", { d: "M" + p.x + " " + (p.y - 35) + "V" + (y + 44), stroke: "#f2f5fa", "stroke-width": 4 }), texte);
    g.insertBefore(noeud(g, "rect", { x: x, y: y + 6, width: l, height: 44, rx: 10, fill: tranche }), texte);
    g.insertBefore(noeud(g, "rect", { x: x, y: y, width: l, height: 44, rx: 10, fill: couleur }), texte);
    texte.setAttribute("x", x + l / 2);
    texte.setAttribute("y", y + 30);
    return { x: x, y: y, width: l, height: 50, poids: 10 }; // deux plaques ne se recouvrent jamais si une autre place existe
  }

  function curseur() {
    var champ = document.getElementById("sendAmount");
    var glisse = document.getElementById("sendAmountRange");
    if (champ && glisse && document.activeElement !== glisse) glisse.value = champ.value;
  }

  function maj() {
    dessiner();
    curseur();
  }

  function init() {
    document.addEventListener("xaalya:rendu", maj);
    document.addEventListener("xaalya:sommet", maj);
    ["sourceCurrency", "targetCurrency", "sendAmount"].forEach(function (id) {
      var n = document.getElementById(id);
      if (n) n.addEventListener(id === "sendAmount" ? "input" : "change", maj);
    });
    maj();
    // Les largeurs de texte changent quand la police du site arrive : la plaque est replacée.
    if (document.fonts) document.fonts.ready.then(function () {
      var svg = document.getElementById("carte-afrique");
      if (svg) svg.removeAttribute("data-trajet");
      dessiner();
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
