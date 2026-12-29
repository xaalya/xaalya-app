/* design.js : comportements visuels communs à toutes les pages (styles : src/input.css, « REFONTE »).
   Sous-menus, en-tête qui rétrécit, apparition au défilement et, avec une souris seulement :
   éclairage de la zone survolée, boutons aimantés, tuiles inclinées. Tout ce qui bouge s'arrête si le visiteur a réduit
   les animations ; la page reste complète sans ce fichier. */
(function () {
  "use strict";

  var reduit = window.matchMedia("(prefers-reduced-motion: reduce)");
  var souris = window.matchMedia("(hover: hover) and (pointer: fine)");
  var grandMenu = window.matchMedia("(min-width: 1280px)");
  var AIMANTS = 'main :is(a, button):is([class~="bg-emerald-500"], [class~="bg-emerald-600"]):not([data-rail-choix]), #back-to-top';

  function sousMenus() {
    var groupes = Array.prototype.slice.call(document.querySelectorAll(".nav-dd"));
    var ouvertA = 0;

    function regler(groupe, ouvert) {
      groupe.querySelector(".nav-dd-btn").setAttribute("aria-expanded", ouvert ? "true" : "false");
    }
    function fermerTout(sauf) {
      groupes.forEach(function (g) { if (g !== sauf) regler(g, false); });
    }

    groupes.forEach(function (groupe) {
      var bouton = groupe.querySelector(".nav-dd-btn");
      groupe.addEventListener("mouseenter", function () {
        if (!souris.matches || !grandMenu.matches) return;
        fermerTout(groupe);
        ouvertA = Date.now();
        regler(groupe, true);
      });
      groupe.addEventListener("mouseleave", function () {
        if (souris.matches && grandMenu.matches) regler(groupe, false);
      });
      bouton.addEventListener("click", function () {
        var ouvert = bouton.getAttribute("aria-expanded") === "true";
        // Le survol vient d'ouvrir le menu : le clic qui suit ne le referme pas.
        if (ouvert && Date.now() - ouvertA < 400) return;
        fermerTout(groupe);
        regler(groupe, !ouvert);
      });
      groupe.addEventListener("keydown", function (e) {
        if (e.key !== "Escape" || bouton.getAttribute("aria-expanded") !== "true") return;
        e.stopPropagation();
        regler(groupe, false);
        bouton.focus();
      });
      groupe.addEventListener("focusout", function (e) {
        if (grandMenu.matches && !groupe.contains(e.relatedTarget)) regler(groupe, false);
      });
    });
    document.addEventListener("click", function (e) {
      if (!e.target.closest(".nav-dd")) fermerTout(null);
    });
  }

  function enTete() {
    var barre = document.querySelector("body > header.sticky");
    if (!barre) return;
    function maj() { barre.classList.toggle("defile", window.scrollY > 24); }
    window.addEventListener("scroll", maj, { passive: true });
    maj();
  }

  // Navigateurs sans animation liée au défilement (animation-timeline) : même effet, une fois.
  function apparitions() {
    if (window.CSS && CSS.supports && CSS.supports("animation-timeline: view()")) return;
    if (!("IntersectionObserver" in window) || !Element.prototype.animate) return;
    var vue = new IntersectionObserver(function (entrees) {
      entrees.forEach(function (e) {
        if (!e.isIntersecting) return;
        vue.unobserve(e.target);
        if (reduit.matches || e.boundingClientRect.top < window.innerHeight / 2) return;
        e.target.animate(
          [{ opacity: 0.15, transform: "translateY(56px)" }, { opacity: 1, transform: "none" }],
          { duration: 600, easing: "cubic-bezier(.2,.8,.3,1)" }
        );
      });
    });
    document.querySelectorAll(".revele").forEach(function (n) { vue.observe(n); });
  }

  function effetsSouris() {
    var halo;
    var x = 0, y = 0;
    var image = 0, actif = false, cible = null, tuile = null;

    function creer() {
      var calque = document.createElement("div");
      calque.className = "xd-calque";
      calque.setAttribute("aria-hidden", "true");
      halo = document.createElement("span");
      halo.className = "xd-halo";
      calque.appendChild(halo);
      document.body.appendChild(calque);
    }

    function dessiner() {
      image = 0;
      if (!actif) return;
      halo.style.transform = "translate(" + x + "px," + y + "px)";
      halo.style.opacity = 1;

      document.querySelectorAll(".tuile, .lueur").forEach(function (n) {
        var b = n.getBoundingClientRect();
        if (b.bottom < -300 || b.top > window.innerHeight + 300) return;
        n.style.setProperty("--mx", x - b.left + "px");
        n.style.setProperty("--my", y - b.top + "px");
      });
      document.querySelectorAll(AIMANTS).forEach(function (n) {
        var b = n.getBoundingClientRect();
        var p = n.xdPas || { x: 0, y: 0 };
        var dx = x - b.left - b.width / 2 + p.x;
        var dy = y - b.top - b.height / 2 + p.y;
        var pres = Math.abs(dx) < b.width / 2 + 50 && Math.abs(dy) < b.height / 2 + 50;
        if (!pres && !n.xdPas) return;
        n.xdPas = pres ? { x: borne(dx * 0.2), y: borne(dy * 0.2) } : null;
        n.style.translate = pres ? n.xdPas.x + "px " + n.xdPas.y + "px" : "";
      });

      var t = cible && cible.closest(".tuile");
      if (tuile && tuile !== t) tuile.style.transform = "";
      tuile = t;
      if (t) {
        var r = t.getBoundingClientRect();
        var rx = ((y - r.top) / r.height - 0.5) * -14;
        var ry = ((x - r.left) / r.width - 0.5) * 14;
        t.style.transform = "perspective(700px) translateY(-5px) rotateX(" + rx + "deg) rotateY(" + ry + "deg)";
      }
    }
    function borne(v) { return Math.max(-12, Math.min(12, v)); }
    function demander() { if (!image) image = requestAnimationFrame(dessiner); }

    function arreter() {
      if (!actif) return;
      actif = false;
      halo.style.opacity = 0;
      if (tuile) tuile.style.transform = "";
      tuile = null;
      document.querySelectorAll(AIMANTS).forEach(function (n) { n.xdPas = null; n.style.translate = ""; });
      document.querySelectorAll(".tuile, .lueur").forEach(function (n) {
        n.style.removeProperty("--mx");
        n.style.removeProperty("--my");
      });
    }

    document.addEventListener("pointermove", function (e) {
      if (e.pointerType !== "mouse" || reduit.matches || !souris.matches) return;
      if (!halo) creer();
      x = e.clientX;
      y = e.clientY;
      cible = e.target.closest ? e.target : null;
      actif = true;
      demander();
    }, { passive: true });
    document.documentElement.addEventListener("mouseleave", arreter);
    window.addEventListener("blur", arreter);
    reduit.addEventListener("change", function () { if (reduit.matches) arreter(); });
  }

  // Pages corridor : le curseur règle le coût, la barre reste à l'échelle. Sans JavaScript, la
  // comparaison à 3 % écrite dans la page suffit.
  function barresCorridor() {
    var bloc = document.querySelector("[data-barres-corridor]");
    if (!bloc) return;
    var q = function (s) { return bloc.querySelector(s); };
    var curseur = q('input[type="range"]');
    var perdu = q("[data-barre-perdu]");
    var recu = q("[data-barre-recu]");
    var libelle = q("[data-barre-cout]");
    var plein = Number(bloc.getAttribute("data-recu"));
    var devise = recu.parentNode.lastChild.textContent.trim();
    var depart = curseur.defaultValue;
    var modele = libelle.textContent;

    function maj() {
      var n = function (v, d) { return new Intl.NumberFormat(document.documentElement.lang || "fr", { maximumFractionDigits: d }).format(v); };
      var arrive = Math.round(plein * (1 - curseur.value / 100));
      var pct = n(Number(curseur.value), 1);
      libelle.textContent = modele.indexOf(depart) < 0 ? pct + " %" : modele.replace(depart, pct);
      recu.textContent = n(arrive, 0);
      perdu.textContent = "− " + n(Math.round(plein) - arrive, 0) + " " + devise;
      q("[data-barre]").style.width = 100 - curseur.value + "%";
      curseur.setAttribute("aria-valuetext", libelle.textContent + ", " + recu.textContent + " " + devise);
    }
    curseur.hidden = perdu.hidden = false;
    curseur.addEventListener("input", maj);
    // i18n.js réécrit les textes au changement de langue : on repart du nouveau modèle.
    new MutationObserver(function () {
      curseur.value = depart;
      setTimeout(function () { modele = libelle.textContent; maj(); }, 0);
    }).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
    maj();
  }

  function init() {
    sousMenus();
    barresCorridor();
    enTete();
    apparitions();
    effetsSouris();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
