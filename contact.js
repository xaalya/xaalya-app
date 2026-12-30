/* contact.js : validation et envoi du formulaire de contact.
 * Les contrôles ici servent le confort du visiteur ; le serveur (functions/api/contact.js)
 * refait tous les contrôles, y compris la vérification Turnstile. */
(function () {
  "use strict";

  var TEXTES = {
    fr: {
      nom: "Indiquez votre nom.",
      email: "Indiquez une adresse e-mail valide, par exemple nom@exemple.com.",
      sujet: "Choisissez un sujet.",
      message: "Votre message doit faire au moins 10 caractères.",
      consentement: "Cochez la case pour que nous puissions vous répondre.",
      verification: "Terminez la vérification anti-robot, puis réessayez.",
      envoi: "Le message n'a pas pu être envoyé. Réessayez dans quelques minutes ou écrivez à info@xaalya.com.",
      reseau: "Connexion impossible. Vérifiez votre accès à Internet, votre message est conservé dans le formulaire.",
      succes: "Merci, votre message est bien envoyé. Nous répondons sous 24 à 48 heures ouvrées.",
      boutonEnvoi: "Envoi en cours…",
      bouton: "Envoyer le message"
    },
    en: {
      nom: "Please enter your name.",
      email: "Please enter a valid email address, for example name@example.com.",
      sujet: "Please choose a subject.",
      message: "Your message must be at least 10 characters long.",
      consentement: "Please tick the box so that we can reply to you.",
      verification: "Please complete the anti-robot check, then try again.",
      envoi: "Your message could not be sent. Please try again in a few minutes or write to info@xaalya.com.",
      reseau: "No connection. Please check your Internet access; your message is still in the form.",
      succes: "Thank you, your message has been sent. We reply within 24 to 48 business hours.",
      boutonEnvoi: "Sending…",
      bouton: "Send message"
    }
  };
  // Langue des messages : celle de la page d'origine (français sur Contact, anglais sur
  // Partenaires), remplacée par la traduction de la langue choisie quand elle existe
  // (clés msg_* du dictionnaire commun, servies par i18n.js).
  var BASE = String(document.documentElement.lang || "fr").toLowerCase().indexOf("fr") === 0 ? TEXTES.fr : TEXTES.en;
  function msg(cle) {
    var defaut = BASE[cle];
    return window.XaalyaI18n && typeof window.XaalyaI18n.texte === "function"
      ? window.XaalyaI18n.texte("msg_" + cle, defaut)
      : defaut;
  }
  var CHAMPS = ["nom", "email", "sujet", "message", "consentement"];

  function init() {
    var form = document.getElementById("contact-form");
    if (!form) return;
    var bouton = document.getElementById("contact-envoyer");
    var statut = document.getElementById("contact-statut");
    var envoiEnCours = false;
    var zoneVerif = document.getElementById("contact-turnstile");
    var widget = null; // identifiant du contrôle Turnstile affiché
    var jeton = ""; // vide tant que la vérification n'est pas validée

    function champ(nom) { return document.getElementById("contact-" + nom); }

    function afficherErreur(nom, texte) {
      var el = document.getElementById("contact-" + nom + "-erreur");
      var input = champ(nom);
      if (el) {
        el.textContent = texte || "";
        el.classList.toggle("hidden", !texte);
      }
      if (input) input.setAttribute("aria-invalid", texte ? "true" : "false");
    }

    function afficherStatut(type, texte) {
      statut.textContent = texte;
      statut.className = "rounded-lg p-4 text-sm " + (type === "ok"
        ? "bg-emerald-500/10 text-emerald-200 border border-emerald-500/30"
        : "bg-red-500/10 text-red-200 border border-red-500/30");
    }

    function lireValeurs() {
      return {
        nom: champ("nom").value.trim(),
        email: champ("email").value.trim(),
        sujet: champ("sujet").value,
        message: champ("message").value.trim(),
        consentement: champ("consentement").checked,
        site: document.getElementById("contact-site").value,
        "cf-turnstile-response": jeton
      };
    }

    // Ordre voulu : consentement coché → vérification affichée → vérification validée → bouton actif.
    function majBouton() {
      bouton.disabled = envoiEnCours || !champ("consentement").checked || !jeton;
    }
    function changerJeton(valeur) {
      jeton = valeur || "";
      if (jeton) afficherErreur("verification", "");
      majBouton();
    }
    function afficherVerification(essais) {
      if (!champ("consentement").checked || widget !== null) return;
      zoneVerif.classList.remove("hidden");
      if (!window.turnstile) {
        // Le script de Cloudflare se charge à part : on l'attend 10 secondes au plus.
        if (essais > 0) setTimeout(function () { afficherVerification(essais - 1); }, 250);
        else afficherErreur("verification", msg("reseau"));
        return;
      }
      afficherErreur("verification", "");
      widget = window.turnstile.render(zoneVerif, {
        sitekey: zoneVerif.getAttribute("data-sitekey"),
        theme: zoneVerif.getAttribute("data-theme"),
        callback: changerJeton,
        "expired-callback": function () { changerJeton(""); },
        "timeout-callback": function () { changerJeton(""); },
        "error-callback": function () { changerJeton(""); afficherErreur("verification", msg("verification")); }
      });
    }
    function suivreConsentement() {
      if (champ("consentement").checked) {
        afficherVerification(40);
      } else {
        if (widget !== null) window.turnstile.remove(widget);
        widget = null;
        jeton = "";
        zoneVerif.classList.add("hidden");
        afficherErreur("verification", "");
      }
      majBouton();
    }
    champ("consentement").addEventListener("change", suivreConsentement);
    suivreConsentement(); // case déjà cochée quand le navigateur restaure le formulaire

    function valider(v) {
      var erreurs = {};
      if (!v.nom) erreurs.nom = msg("nom");
      if (!/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$/.test(v.email)) erreurs.email = msg("email");
      if (!v.sujet) erreurs.sujet = msg("sujet");
      if (v.message.length < 10) erreurs.message = msg("message");
      if (!v.consentement) erreurs.consentement = msg("consentement");
      if (!v["cf-turnstile-response"]) erreurs.verification = msg("verification");
      return erreurs;
    }

    // L'erreur d'un champ disparaît dès qu'il est corrigé.
    CHAMPS.forEach(function (nom) {
      var input = champ(nom);
      input.addEventListener(input.type === "checkbox" || input.tagName === "SELECT" ? "change" : "input", function () {
        afficherErreur(nom, "");
      });
    });

    // Libellé du bouton dans la langue affichée (i18n.js signale chaque changement de langue).
    document.addEventListener("xaalya:langue", function () {
      if (!envoiEnCours) bouton.textContent = msg("bouton");
    });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (envoiEnCours) return; // pas de double envoi
      var valeurs = lireValeurs();
      var erreurs = valider(valeurs);
      CHAMPS.concat("verification").forEach(function (nom) { afficherErreur(nom, erreurs[nom]); });
      var premier = CHAMPS.filter(function (nom) { return erreurs[nom]; })[0];
      if (premier) { champ(premier).focus(); return; }
      if (erreurs.verification) return;

      envoiEnCours = true;
      majBouton();
      bouton.textContent = msg("boutonEnvoi");
      statut.className = "hidden";

      fetch("/api/contact", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(valeurs)
      })
        .then(function (r) {
          return r.json().catch(function () { return { ok: false, erreur: "envoi" }; }).then(function (corps) {
            return { ok: r.ok && corps.ok, erreur: corps.erreur };
          });
        })
        .then(function (res) {
          if (res.ok) {
            form.reset();
            afficherStatut("ok", msg("succes"));
          } else if (BASE[res.erreur] && res.erreur !== "envoi") {
            if (CHAMPS.indexOf(res.erreur) !== -1 || res.erreur === "verification") afficherErreur(res.erreur, msg(res.erreur));
            afficherStatut("erreur", msg(res.erreur));
          } else {
            afficherStatut("erreur", msg("envoi"));
          }
        })
        .catch(function () { afficherStatut("erreur", msg("reseau")); })
        .then(function () {
          envoiEnCours = false;
          bouton.textContent = msg("bouton");
          // Un jeton Turnstile ne sert qu'une fois. Après un succès, le formulaire est vidé, case de
          // consentement comprise : la vérification disparaît. Après un échec, on en demande une nouvelle.
          jeton = "";
          if (widget !== null && champ("consentement").checked) window.turnstile.reset(widget);
          suivreConsentement();
        });
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
