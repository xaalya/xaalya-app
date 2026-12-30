// Section « Relevés Afrique » du dashboard : saisie des prix relevés à la main sur les 10 corridors
// intra-africains, suivi de la fraîcheur, fiches opérateurs. Toutes les règles (rôles, preuve,
// alertes, relevés jamais effacés) sont appliquées par le worker : workers/intra-releves.js.
(function () {
  "use strict";

  const CANAUX = [["mobile_money", "Mobile money"], ["cash", "Espèces"], ["banque", "Banque"], ["wallet", "Portefeuille"]];
  const SOURCES = [["page_publique", "Page publique"], ["app", "Application"], ["ussd", "USSD"], ["agence", "Agence"]];
  const TYPES = [["mobile_money", "Mobile money"], ["mto", "Transfert d'argent"], ["banque", "Banque"], ["fintech", "Fintech"]];
  const STATUTS = [["en_observation", "En observation"], ["verifie", "Vérifié"], ["exclu", "Exclu"]];
  const MIN_OPERATEURS = 3;
  const CAPTURE_MAX = 700000;
  const nom = (liste, v) => (liste.find(([k]) => k === v) || [v, v])[1];

  // Tableau du brief V3, §2. Chargés « en observation » : aucun n'est public avant vérification.
  const [CMNG, NGCM, CIGH, GHNG, NGGH, BJNG, NENG, BFCI, ZAZW, KEUG] = ["cameroun-nigeria", "nigeria-cameroun", "cote-divoire-ghana", "ghana-nigeria", "nigeria-ghana", "benin-nigeria", "niger-nigeria", "burkina-faso-cote-divoire", "afrique-du-sud-zimbabwe", "kenya-ouganda"];
  const BRIEF = [
    ["mtn-momo", "MTN MoMo", "mobile_money", [CMNG, CIGH, GHNG, BJNG]],
    ["orange-money", "Orange Money", "mobile_money", [CMNG, CIGH, BJNG, NENG, BFCI]],
    ["western-union", "Western Union", "mto", [CMNG, NGCM, CIGH, GHNG, BJNG, NENG]],
    ["moneygram", "MoneyGram", "mto", [CMNG, BJNG]],
    ["momo-psb", "MoMo PSB", "mobile_money", [NGCM, NGGH]],
    ["afriex", "Afriex", "fintech", [NGCM, NGGH]],
    ["eversend", "Eversend", "fintech", [NGCM, CIGH, GHNG, KEUG]],
    ["wave", "Wave", "mobile_money", [CIGH, BFCI]],
    ["chipper-cash", "Chipper Cash", "fintech", [GHNG, NGGH]],
    ["lemfi", "LemFi", "fintech", [NGGH]],
    ["moov-money", "Moov Money", "mobile_money", [BJNG, NENG, BFCI]],
    ["money-express", "Money Express", "mto", [NENG]],
    ["coris-money", "Coris Money", "mobile_money", [BFCI]],
    ["mukuru", "Mukuru", "mto", [ZAZW]],
    ["mama-money", "Mama Money", "mto", [ZAZW]],
    ["hello-paisa", "Hello Paisa", "mto", [ZAZW]],
    ["worldremit", "WorldRemit", "mto", [ZAZW, KEUG]],
    ["m-pesa", "M-Pesa", "mobile_money", [KEUG]],
    ["airtel-money", "Airtel Money", "mobile_money", [KEUG]],
  ];
  const CANAUX_BRIEF = {
    [CMNG]: ["mobile_money", "cash", "banque"], [NGCM]: ["mobile_money"], [CIGH]: ["mobile_money", "banque"], [GHNG]: ["banque", "wallet"], [NGGH]: ["mobile_money"],
    [BJNG]: ["banque", "cash"], [NENG]: ["cash", "banque"], [BFCI]: ["mobile_money"], [ZAZW]: ["cash", "mobile_money"], [KEUG]: ["mobile_money"],
  };

  const CHAMP = "w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500";
  const LABEL = "block text-2xs font-semibold text-slate-500 uppercase tracking-wider mb-1";
  const PRINCIPAL = "px-4 py-3 rounded-xl bg-emerald-600 text-white font-bold hover:bg-emerald-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:opacity-60";
  const LIEN = "text-sm font-semibold text-emerald-700 underline";

  let etat = null; // { role, nom, corridors, operateurs, observations }
  let corridorChoisi = "";
  let ficheOuverte = null;
  let demande = 0;

  /** Où en est un corridor : opérateurs vérifiés relevés aujourd'hui, dernier jour complet. */
  function situation(donnees, corridor, maintenant) {
    const jourDe = (ms) => new Date(ms).toISOString().slice(0, 10);
    const verifies = Object.entries(donnees.operateurs).filter(([, o]) => o.statut_verification === "verifie" && o.corridors.includes(corridor)).map(([id]) => id);
    const valables = donnees.observations.filter((o) => o.corridor === corridor && !o.annulation);
    const publics = valables.filter((o) => verifies.includes(o.operateur));
    const duJour = (jour) => new Set(publics.filter((o) => o.date_heure.slice(0, 10) === jour).map((o) => o.operateur));
    const complets = [...new Set(publics.map((o) => o.date_heure.slice(0, 10)))].filter((j) => duJour(j).size >= MIN_OPERATEURS).sort();
    const dernierComplet = complets[complets.length - 1];
    const ancien = dernierComplet ? Math.min(...publics.filter((o) => o.date_heure.slice(0, 10) === dernierComplet).map((o) => Date.parse(o.date_heure))) : null;
    const dates = valables.map((o) => Date.parse(o.date_heure));
    const faits = duJour(jourDe(maintenant));
    return { verifies: verifies.length, faits: faits.size, restants: verifies.filter((id) => !faits.has(id)), dernier: dates.length ? Math.max(...dates) : null, classe: ancien !== null && (maintenant - ancien) / 3600000 <= 72 };
  }

  /** Réduit la capture avant l'envoi ; le JPEG recréé perd aussi les métadonnées de la photo. */
  async function preparerCapture(fichier) {
    let image;
    try {
      image = await createImageBitmap(fichier);
    } catch {
      throw new Error("Cette capture n'est pas une image lisible.");
    }
    for (const [cote, qualite] of [[1600, 0.8], [1200, 0.6], [900, 0.5]]) {
      const echelle = Math.min(1, cote / Math.max(image.width, image.height));
      const toile = document.createElement("canvas");
      toile.width = Math.round(image.width * echelle);
      toile.height = Math.round(image.height * echelle);
      const trait = toile.getContext("2d");
      trait.fillStyle = "#ffffff";
      trait.fillRect(0, 0, toile.width, toile.height);
      trait.drawImage(image, 0, 0, toile.width, toile.height);
      const donnees = toile.toDataURL("image/jpeg", qualite);
      if (donnees.length <= CAPTURE_MAX) return donnees;
    }
    throw new Error("Cette capture est trop lourde : recadrez-la.");
  }

  async function render(panel, outils) {
    const { h, api, card, dataTable, badge, emptyState, notice, handleError, fmtInt } = outils;
    const numero = ++demande;
    if (!etat) panel.append(emptyState("Chargement…"));
    try {
      const recu = await api("/admin/intra/etat");
      if (numero !== demande) return;
      etat = recu;
    } catch (err) {
      if (numero !== demande) return;
      panel.replaceChildren(emptyState(err.status === 404 ? "Le worker en ligne ne connaît pas encore les relevés : il faut le redéployer." : "Les relevés n'ont pas pu être chargés."));
      if (err.status !== 404) handleError(err);
      return;
    }
    const admin = etat.role === "admin";
    const recharger = () => render(panel, outils);
    const corridorDe = (id) => etat.corridors.find((c) => c.id === id);
    const nomOperateur = (id) => (etat.operateurs[id] || { nom: id }).nom;
    const maintenant = Date.now();
    const heure = (ms) => `${new Date(ms).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" })} GMT`;
    const champ = (id, label, controle, aide) => h("div", null, h("label", { for: id, class: LABEL }, label), controle, aide ? h("p", { id: `${id}-aide`, class: "text-2xs text-slate-500 mt-1" }, aide) : null);
    const saisie = (id, attrs) => h("input", { id, class: CHAMP, ...attrs });
    const choix = (id, options, valeur, onchange) => h("select", { id, class: CHAMP, onchange }, options.map(([v, t]) => h("option", { value: v, selected: v === valeur }, t)));
    const texteErreur = (err) => (err.body && err.body.error) || err.message;
    const nombre = (texte) => {
      const net = texte.replace(/[\s\u00a0\u202f]/g, "").replace(",", ".");
      return net === "" ? null : Number(net);
    };

    // --- 1. Fraîcheur ---
    const lignes = etat.corridors.map((c) => ({ ...c, s: situation(etat, c.id, maintenant) }));
    const fraicheur = card(
      "Où en est-on aujourd'hui ?",
      "Un corridor est classé sur le site avec 3 opérateurs vérifiés relevés le même jour, pendant 72 heures. Relevez-les tous dans la même tranche, 9 h ou 15 h GMT.",
      dataTable({
        caption: "État des relevés par corridor",
        rows: lignes,
        columns: [
          { key: "nom", label: "Corridor", format: (l) => h("span", { class: "font-semibold text-slate-900" }, l.nom) },
          { key: "faits", label: "Vérifiés relevés aujourd'hui", format: (l) => (l.s.verifies ? `${l.s.faits} sur ${l.s.verifies}` : "aucun opérateur vérifié") },
          { key: "reste", label: "Reste à relever", format: (l) => l.s.restants.map(nomOperateur).join(", ") || "-" },
          { key: "dernier", label: "Dernier relevé", format: (l) => (l.s.dernier ? heure(l.s.dernier) : "jamais") },
          { key: "classe", label: "Sur le site", format: (l) => badge(l.s.classe ? "Classé" : "Couverture en cours", l.s.classe ? "measured" : "muted") },
          { key: "action", label: "Action", format: (l) => h("button", { type: "button", class: LIEN, onclick: () => { corridorChoisi = l.id; afficher(); document.getElementById("rv-operateur").focus(); } }, "Saisir", h("span", { class: "sr-only" }, ` un prix ${l.nom}`)) },
        ],
      })
    );

    // --- 2. Saisie ---
    function formulaire() {
      const c = corridorDe(corridorChoisi) || etat.corridors[0];
      corridorChoisi = c.id;
      const operateurs = Object.entries(etat.operateurs).filter(([, o]) => o.statut_verification !== "exclu" && o.corridors.includes(c.id)).sort((a, b) => a[1].nom.localeCompare(b[1].nom, "fr"));
      const aFaire = situation(etat, c.id, maintenant).restants;
      const propose = (operateurs.find(([id]) => aFaire.includes(id)) || operateurs[0] || [])[0];
      const corridor = choix("rv-corridor", etat.corridors.map((x) => [x.id, x.nom]), c.id, (e) => { corridorChoisi = e.target.value; afficher(); document.getElementById("rv-corridor").focus(); });
      if (!operateurs.length) return card("Saisir un prix relevé", null, champ("rv-corridor", "Corridor", corridor), emptyState(admin ? "Aucun opérateur sur ce corridor : ajoutez-le plus bas." : "Aucun opérateur sur ce corridor : demandez à l'administrateur de l'ajouter."));

      const canal = choix("rv-canal", []);
      const canaux = () => canal.replaceChildren(...etat.operateurs[operateur.value].canaux.map((v) => h("option", { value: v }, nom(CANAUX, v))));
      const operateur = choix("rv-operateur", operateurs.map(([id, o]) => [id, o.statut_verification === "verifie" ? o.nom : `${o.nom} (en observation)`]), propose, canaux);
      canaux();
      const recu = saisie("rv-recu", { inputmode: "decimal", autocomplete: "off", required: true, "aria-describedby": "rv-recu-aide" });
      const date = saisie("rv-date", { type: "datetime-local", required: true, value: new Date(maintenant).toISOString().slice(0, 16) });
      const source = choix("rv-source", SOURCES, "app");
      const frais = saisie("rv-frais", { inputmode: "decimal", autocomplete: "off" });
      const taux = saisie("rv-taux", { inputmode: "decimal", autocomplete: "off" });
      const delai = saisie("rv-delai", { maxlength: 60, placeholder: "ex. 10 min" });
      const fichier = saisie("rv-capture", { type: "file", accept: "image/*", "aria-describedby": "rv-capture-aide" });
      const lien = saisie("rv-lien", { type: "url", placeholder: "https://" });
      const message = h("div", { role: "alert", class: "text-sm text-red-700 space-y-2" });
      const bouton = h("button", { type: "submit", class: PRINCIPAL }, "Enregistrer le relevé");

      async function envoyer(confirme) {
        message.replaceChildren();
        const montant = nombre(recu.value);
        if (!(montant > 0)) {
          message.textContent = `Indiquez le montant reçu en ${c.vers}.`;
          return recu.focus();
        }
        if (!fichier.files[0] && !lien.value.trim()) {
          message.textContent = "Joignez une capture, ou le lien de la page publique.";
          return fichier.focus();
        }
        const facultatifs = [[frais, "Frais"], [taux, "Taux appliqué"]];
        for (const [entree, label] of facultatifs) {
          if (Number.isNaN(nombre(entree.value))) {
            message.textContent = `${label} : nombre attendu.`;
            return entree.focus();
          }
        }
        bouton.disabled = true;
        bouton.textContent = "Enregistrement…";
        try {
          const r = await api("/admin/intra/releve", "POST", {
            corridor: c.id, operateur: operateur.value, canal: canal.value, montant_recu: montant, frais: nombre(frais.value), taux_applique: nombre(taux.value),
            date_heure: `${date.value}Z`, source: source.value, delai: delai.value, capture: fichier.files[0] ? await preparerCapture(fichier.files[0]) : "", capture_url: lien.value.trim(), confirme,
          });
          notice("success", `Relevé enregistré : ${nomOperateur(operateur.value)}, ${c.nom}, ${fmtInt(montant)} ${c.vers} (coût total ${String(r.cout_pct).replace(".", ",")} %).`);
          await recharger();
          document.getElementById("rv-operateur").focus();
        } catch (err) {
          if (err.status === 401) return handleError(err);
          const alertes = (err.body && err.body.alertes) || [];
          message.replaceChildren(h("p", null, texteErreur(err)));
          for (const a of alertes) {
            message.append(h("p", null, a.type === "variation" ? `${a.pct > 0 ? "+" : ""}${String(a.pct).replace(".", ",")} % par rapport au relevé précédent (${fmtInt(a.precedent)} ${c.vers}).` : `${a.pct > 0 ? "+" : ""}${String(a.pct).replace(".", ",")} % par rapport au taux de référence (${fmtInt(a.reference)} ${c.vers}).`));
          }
          if (alertes.length) message.append(h("button", { type: "button", class: "px-3 py-2 rounded-lg border border-red-300 font-semibold text-red-800 hover:bg-red-50", onclick: () => envoyer(true) }, "Le montant est exact, enregistrer"));
        } finally {
          bouton.disabled = false;
          bouton.textContent = "Enregistrer le relevé";
        }
      }

      return card(
        "Saisir un prix relevé",
        `Simulez toujours un envoi de ${fmtInt(c.montant)} ${c.de}. Le montant reçu est la donnée principale.`,
        h(
          "form",
          { class: "space-y-4", novalidate: true, onsubmit: (e) => { e.preventDefault(); envoyer(false); } },
          h(
            "div",
            { class: "grid gap-4 sm:grid-cols-2 xl:grid-cols-4" },
            champ("rv-corridor", "Corridor", corridor),
            champ("rv-operateur", "Opérateur", operateur),
            champ("rv-canal", "Canal de réception", canal),
            champ("rv-recu", `Montant reçu (${c.vers})`, recu, `Pour ${fmtInt(c.montant)} ${c.de} envoyés`),
            champ("rv-date", "Heure du relevé (GMT)", date),
            champ("rv-source", "Source", source),
            champ("rv-delai", "Délai annoncé (facultatif)", delai),
            champ("rv-frais", `Frais en ${c.de} (facultatif)`, frais),
            champ("rv-taux", "Taux appliqué (facultatif)", taux),
            champ("rv-capture", "Capture d'écran", fichier, "Masquez tout nom ou numéro de téléphone."),
            champ("rv-lien", "Ou lien de la page publique", lien)
          ),
          message,
          bouton
        )
      );
    }

    // --- 3. Derniers relevés ---
    async function voirCapture(o, zone) {
      try {
        const { capture } = await api(`/admin/intra/capture?cle=${encodeURIComponent(o.cle)}`);
        zone.replaceChildren(h("img", { src: capture, alt: `Capture du relevé ${nomOperateur(o.operateur)}`, class: "max-w-full rounded-xl border border-slate-200" }));
        zone.scrollIntoView({ block: "nearest" });
      } catch (err) {
        handleError(err);
      }
    }
    function annuler(o, zone) {
      const motif = saisie("rv-motif", { maxlength: 200 });
      const erreur = h("p", { role: "alert", class: "text-sm text-red-700" });
      zone.replaceChildren(
        h(
          "form",
          {
            class: "rounded-xl border border-slate-200 p-4 space-y-3",
            onsubmit: async (e) => {
              e.preventDefault();
              try {
                await api("/admin/intra/annuler", "POST", { cle: o.cle, motif: motif.value });
                notice("success", "Relevé annulé : il ne compte plus, mais reste dans l'historique.");
                await recharger();
              } catch (err) {
                if (err.status === 401) return handleError(err);
                erreur.textContent = texteErreur(err);
              }
            },
          },
          champ("rv-motif", `Pourquoi annuler ${nomOperateur(o.operateur)}, ${fmtInt(o.montant_recu)} ${corridorDe(o.corridor).vers} ?`, motif),
          erreur,
          h("button", { type: "submit", class: "px-3 py-2 rounded-lg border border-red-300 text-sm font-semibold text-red-800 hover:bg-red-50" }, "Annuler ce relevé")
        )
      );
      motif.focus();
    }
    function derniers() {
      const detail = h("div");
      const rows = [...etat.observations].sort((a, b) => Date.parse(b.date_heure) - Date.parse(a.date_heure));
      if (!rows.length) return card("Relevés des 31 derniers jours", null, emptyState("Aucun prix relevé pour l'instant."));
      return card(
        "Relevés des 31 derniers jours",
        "Un relevé ne se modifie pas : annulez-le, puis ressaisissez-le.",
        dataTable({
          caption: "Relevés saisis",
          maxHeight: true,
          rows,
          columns: [
            { key: "date_heure", label: "Relevé", format: (o) => heure(Date.parse(o.date_heure)) },
            { key: "corridor", label: "Corridor", format: (o) => corridorDe(o.corridor).nom },
            { key: "operateur", label: "Opérateur et canal", format: (o) => `${nomOperateur(o.operateur)} · ${nom(CANAUX, o.canal)}` },
            { key: "montant_recu", label: "Montant reçu", align: "right", format: (o) => `${fmtInt(o.montant_recu)} ${corridorDe(o.corridor).vers}` },
            { key: "cout", label: "Coût total", align: "right", format: (o) => outils.fmtPct((1 - o.montant_recu / (o.montant_envoye * o.taux_reference)) * 100) },
            { key: "releve_par", label: "Saisi par" },
            { key: "statut", label: "État", format: (o) => (o.annulation ? `Annulé : ${o.annulation.motif}` : o.alertes.length ? "Confirmé malgré une alerte" : "Valide") },
            {
              key: "preuve", label: "Preuve", format: (o) => h("span", { class: "flex flex-wrap gap-3" },
                o.capture ? h("button", { type: "button", class: LIEN, onclick: () => voirCapture(o, detail) }, "Capture") : null,
                o.capture_url ? h("a", { href: o.capture_url, target: "_blank", rel: "noopener noreferrer", class: LIEN }, "Page") : null,
                admin && !o.annulation ? h("button", { type: "button", class: LIEN, onclick: () => annuler(o, detail) }, "Annuler") : null),
            },
          ],
        }),
        detail
      );
    }

    // --- 4. Opérateurs (administrateur) ---
    async function chargerBrief(e) {
      const bouton = e.target;
      bouton.disabled = true;
      try {
        for (const [id, n, type, corridors] of BRIEF.filter(([id]) => !etat.operateurs[id])) {
          await api("/admin/intra/operateur", "POST", { id, nom: n, type, corridors, canaux: [...new Set(corridors.flatMap((c) => CANAUX_BRIEF[c]))], statut_verification: "en_observation" });
        }
        notice("success", "Opérateurs du brief ajoutés, en observation : invisibles sur le site tant qu'ils ne sont pas vérifiés.");
      } catch (err) {
        handleError(err);
      }
      await recharger();
    }
    function fiche() {
      const id = ficheOuverte;
      const o = etat.operateurs[id] || { nom: "", type: "mobile_money", canaux: [], corridors: [], statut_verification: "en_observation" };
      const cases = (nomGroupe, legende, options, actifs) => h("fieldset", null, h("legend", { class: LABEL }, legende), h("div", { class: "flex flex-wrap gap-4" }, options.map(([v, t]) => h("label", { class: "inline-flex items-center gap-2 text-sm text-slate-800" }, h("input", { type: "checkbox", name: nomGroupe, value: v, checked: actifs.includes(v) }), t))));
      const n = saisie("op-nom", { value: o.nom, maxlength: 60 });
      const type = choix("op-type", TYPES, o.type);
      const statut = choix("op-statut", STATUTS, o.statut_verification);
      const pays = saisie("op-pays", { value: o.pays_emission || "", maxlength: 60 });
      const plafond = saisie("op-plafond", { value: o.plafond || "", maxlength: 80 });
      const lien = saisie("op-lien", { type: "url", value: o.lien_sortant || "", placeholder: "https://" });
      const preuve = saisie("op-preuve", { value: o.preuve || "", maxlength: 300 });
      const erreur = h("p", { role: "alert", class: "text-sm text-red-700" });
      const form = h(
        "form",
        {
          class: "rounded-xl border border-slate-200 p-4 space-y-4",
          novalidate: true,
          onsubmit: async (e) => {
            e.preventDefault();
            const coches = (nomGroupe) => [...form.querySelectorAll(`input[name="${nomGroupe}"]:checked`)].map((x) => x.value);
            const nouvelId = id || n.value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
            if (!id && etat.operateurs[nouvelId]) {
              erreur.textContent = "Cet opérateur existe déjà : modifiez sa fiche.";
              return;
            }
            try {
              await api("/admin/intra/operateur", "POST", { id: nouvelId, nom: n.value, type: type.value, statut_verification: statut.value, pays_emission: pays.value, plafond: plafond.value, lien_sortant: lien.value, preuve: preuve.value, canaux: coches("op-canaux"), corridors: coches("op-corridors") });
              ficheOuverte = null;
              notice("success", "Fiche enregistrée.");
              await recharger();
            } catch (err) {
              if (err.status === 401) return handleError(err);
              erreur.textContent = texteErreur(err);
            }
          },
        },
        h("div", { class: "grid gap-4 sm:grid-cols-2 xl:grid-cols-4" }, champ("op-nom", "Nom", n), champ("op-type", "Type", type), champ("op-statut", "Statut", statut), champ("op-pays", "Pays d'émission", pays), champ("op-plafond", "Plafond connu", plafond), champ("op-lien", "Lien officiel", lien), champ("op-preuve", "Licence et destination contrôlées", preuve, "Obligatoire pour « Vérifié » : autorité, numéro, date du contrôle.")),
        cases("op-canaux", "Canaux de réception", CANAUX, o.canaux),
        cases("op-corridors", "Corridors", etat.corridors.map((c) => [c.id, c.nom]), o.corridors),
        erreur,
        h("div", { class: "flex flex-wrap gap-3" }, h("button", { type: "submit", class: PRINCIPAL }, "Enregistrer la fiche"), h("button", { type: "button", class: LIEN, onclick: () => { ficheOuverte = null; afficher(); } }, "Fermer"))
      );
      return form;
    }
    function operateurs() {
      const ouvrir = (id) => { ficheOuverte = id; afficher(); document.getElementById("op-nom").focus(); };
      const rows = Object.entries(etat.operateurs).map(([id, o]) => ({ id, ...o })).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
      const manquants = BRIEF.some(([id]) => !etat.operateurs[id]);
      return card(
        "Opérateurs",
        "Seuls les opérateurs vérifiés apparaissent sur le site.",
        rows.length
          ? dataTable({
              caption: "Opérateurs suivis",
              rows,
              columns: [
                { key: "nom", label: "Opérateur", format: (o) => h("span", { class: "font-semibold text-slate-900" }, o.nom) },
                { key: "type", label: "Type", format: (o) => nom(TYPES, o.type) },
                { key: "corridors", label: "Corridors", format: (o) => o.corridors.map((c) => corridorDe(c).nom).join(", ") },
                { key: "statut", label: "Statut", format: (o) => badge(nom(STATUTS, o.statut_verification), o.statut_verification === "verifie" ? "measured" : "muted") },
                { key: "action", label: "Action", format: (o) => h("button", { type: "button", class: LIEN, onclick: () => ouvrir(o.id) }, "Modifier", h("span", { class: "sr-only" }, ` ${o.nom}`)) },
              ],
            })
          : emptyState("Aucun opérateur pour l'instant."),
        ficheOuverte === null ? h("div", { class: "flex flex-wrap gap-4" }, h("button", { type: "button", class: LIEN, onclick: () => ouvrir("") }, "Ajouter un opérateur"), manquants ? h("button", { type: "button", class: LIEN, onclick: chargerBrief }, "Charger ceux du brief, en observation") : null) : fiche()
      );
    }

    // --- 5. Tarifs des produits data (administrateur) ---
    const UNITES = { mois: "€ HT / mois", mois_corridor: "€ HT / mois / corridor", fiche: "€ HT / fiche", corridor: "€ HT / corridor" };
    function tarifs() {
      const champs = etat.tarifs.map((t) => [t, saisie(`ta-${t.id}`, { inputmode: "numeric", autocomplete: "off", value: t.prix === null ? "" : String(t.prix) })]);
      const erreur = h("p", { role: "alert", class: "text-sm text-red-700" });
      return card(
        "Tarifs des produits data",
        "Affichés « à partir de » sur la page Données intra-africaines, sous 5 minutes. Laissez vide pour « sur devis ».",
        h(
          "form",
          {
            class: "space-y-4",
            novalidate: true,
            onsubmit: async (e) => {
              e.preventDefault();
              erreur.textContent = "";
              const faux = champs.find(([, entree]) => Number.isNaN(nombre(entree.value)));
              if (faux) {
                erreur.textContent = `${faux[0].nom} : nombre attendu.`;
                return faux[1].focus();
              }
              try {
                await api("/admin/intra/tarifs", "POST", { prix: Object.fromEntries(champs.map(([t, entree]) => [t.id, nombre(entree.value)])) });
                notice("success", "Tarifs enregistrés.");
                await recharger();
              } catch (err) {
                if (err.status === 401) return handleError(err);
                erreur.textContent = texteErreur(err);
              }
            },
          },
          h("div", { class: "grid gap-4 sm:grid-cols-2 xl:grid-cols-4" }, champs.map(([t, entree]) => champ(`ta-${t.id}`, t.nom, entree, UNITES[t.unite]))),
          erreur,
          h("button", { type: "submit", class: PRINCIPAL }, "Enregistrer les tarifs")
        )
      );
    }

    function afficher() {
      panel.replaceChildren(fraicheur, formulaire(), derniers(), ...(admin ? [operateurs(), tarifs()] : []));
    }
    afficher();
  }

  function oublier() {
    etat = null;
    ficheOuverte = null;
    demande++;
  }

  if (typeof module !== "undefined" && module.exports) module.exports = { situation, BRIEF, CANAUX_BRIEF };
  else window.XaalyaReleves = { render, oublier };
})();
