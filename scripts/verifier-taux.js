#!/usr/bin/env node
// scripts/verifier-taux.js : garde-fou avant de publier un nouveau rates.json.
//
// Lancé par la mise à jour automatique des taux (.github/workflows/taux.yml) après
// update-rates.js. Refuse un fichier incomplet ou aberrant : rien n'est alors publié et le site
// garde les taux de la veille. Un échec du workflow est signalé par GitHub aux mainteneurs.
//
//   node scripts/verifier-taux.js [chemin/rates.json] [--accepter-variation]
"use strict";

const fs = require("fs");
const path = require("path");

// Devises dont le site a besoin : pays d'envoi, monnaies des pages corridor, bande des taux.
const REQUISES = ["EUR", "USD", "GBP", "CAD", "CHF", "XOF", "XAF", "GNF", "CDF", "NGN", "GHS", "KES", "MAD", "TND", "ZAR", "EGP", "ETB", "UGX", "TZS", "RWF"];
const PEGS = { XOF: 655.957, XAF: 655.957, KMF: 491.96775 };
// Variation maximale d'un passage à l'autre au-delà de laquelle on suspecte une source erronée.
// Une vraie dévaluation brutale reste possible : le workflow échoue alors, un humain vérifie la
// nouvelle valeur et relance à la main avec « accepter la variation » (--accepter-variation).
const VARIATION_MAX = 0.15;
// Devises des pages corridor (et pays d'envoi) : si les deux sources publiques divergent de plus
// de ECART_SOURCES_MAX, on ne sait pas laquelle croire, rien n'est publié.
const SENSIBLES = ["USD", "GBP", "GNF", "CDF", "NGN", "GHS", "KES"];
const ECART_SOURCES_MAX = 0.1;
const MIN_DEVISES = 100;

function verifier(r, maintenant = new Date(), { accepterVariation = false } = {}) {
  const erreurs = [];
  const avertissements = [];
  if (!r || typeof r !== "object") return { erreurs: ["fichier illisible"], avertissements };
  if (r.base !== "EUR") erreurs.push(`base « ${r.base} » au lieu de EUR`);
  const t = Date.parse(r.updatedAt);
  if (!Number.isFinite(t)) erreurs.push("date updatedAt invalide");
  else if (Math.abs(maintenant - t) > 2 * 86400000) erreurs.push(`date updatedAt trop éloignée (${r.updatedAt})`);
  const rates = r.rates || {};
  const n = Object.keys(rates).length;
  if (n < MIN_DEVISES) erreurs.push(`${n} devises seulement (minimum ${MIN_DEVISES})`);
  if (rates.EUR !== 1) erreurs.push("EUR doit valoir 1");
  for (const c of REQUISES) {
    if (!(typeof rates[c] === "number" && Number.isFinite(rates[c]) && rates[c] > 0)) erreurs.push(`taux ${c} manquant ou invalide`);
  }
  for (const [c, v] of Object.entries(PEGS)) {
    if (rates[c] !== v) erreurs.push(`parité fixe ${c} = ${rates[c]} au lieu de ${v}`);
  }
  if (r.previousRates) {
    for (const c of REQUISES) {
      const avant = r.previousRates[c];
      const apres = rates[c];
      if (avant > 0 && apres > 0) {
        const ecart = Math.abs(apres / avant - 1);
        const msg = `${c} varie de ${(ecart * 100).toFixed(1)} % en un passage (${avant} → ${apres})`;
        if (ecart > VARIATION_MAX) (accepterVariation ? avertissements : erreurs).push(msg);
      }
    }
  }
  for (const [c, ecart] of Object.entries(r.sourceSpread || {})) {
    const msg = `les sources divergent de ${(ecart * 100).toFixed(1)} % sur ${c}`;
    if (SENSIBLES.includes(c) && ecart > ECART_SOURCES_MAX) erreurs.push(msg);
    else if (REQUISES.includes(c) && ecart > 0.05) avertissements.push(msg);
  }
  return { erreurs, avertissements };
}

if (require.main === module) {
  const fichier = path.resolve(process.argv.slice(2).find((a) => !a.startsWith("--")) || "rates.json");
  let r;
  try {
    r = JSON.parse(fs.readFileSync(fichier, "utf8"));
  } catch (e) {
    console.error(`rates.json illisible : ${e.message}`);
    process.exit(1);
  }
  const { erreurs, avertissements } = verifier(r, new Date(), { accepterVariation: process.argv.includes("--accepter-variation") });
  for (const a of avertissements) console.warn("Attention : " + a);
  if (erreurs.length) {
    console.error("Taux refusés :");
    for (const e of erreurs) console.error("  - " + e);
    process.exit(1);
  }
  console.log(`Taux valides : ${Object.keys(r.rates).length} devises, relevé du ${r.updatedAt}.`);
}

module.exports = { verifier, REQUISES, VARIATION_MAX, SENSIBLES, ECART_SOURCES_MAX };
