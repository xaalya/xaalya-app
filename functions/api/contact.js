/* functions/api/contact.js : réception du formulaire de contact (Cloudflare Pages Function).
 *
 * POST /api/contact, corps JSON :
 *   { nom, email, sujet, message, consentement: true, site: "" (piège à robots), "cf-turnstile-response" }
 *
 * Étapes : origine autorisée → taille → champs valides → consentement → jeton Turnstile vérifié
 * auprès de Cloudflare → transmission du message. Aucune étape n'est sautée côté serveur, même si
 * la page fait déjà ces contrôles : la page améliore l'expérience, le serveur assure la sécurité.
 *
 * Variables et liaisons à configurer dans Cloudflare Pages (Paramètres → Variables / Liaisons) :
 *   TURNSTILE_SECRET_KEY   (secret, obligatoire) clé secrète du widget Turnstile
 *   CONTACT_FORWARD_EMAIL  (variable, facultative) adresse qui reçoit les messages via FormSubmit
 *   CONTACT_MESSAGES       (liaison KV, facultative) copie de chaque message, gardée 180 jours
 *   ALLOWED_ORIGINS        (variable, facultative) origines autorisées, séparées par des virgules
 * Au moins l'une des deux destinations (FormSubmit ou KV) doit être configurée.
 */

const DEFAULT_ALLOWED_ORIGINS = ["https://xaalya.com", "https://www.xaalya.com", "https://xaalya-app.pages.dev"];
const MAX_BODY_BYTES = 8192;
const SUJETS = ["erreur", "confidentialite", "presse", "partenariat", "donnees", "autre"];
const LIMITES = { nom: 100, email: 254, message: 3000 };
const CONSERVATION_KV_SECONDES = 180 * 24 * 3600;
const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

function origineAutorisee(request, env) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const liste = env.ALLOWED_ORIGINS
    ? String(env.ALLOWED_ORIGINS).split(",").map((o) => o.trim()).filter(Boolean)
    : DEFAULT_ALLOWED_ORIGINS;
  // L'aperçu d'une branche (https://<branche>.xaalya-app.pages.dev) est aussi accepté.
  return liste.includes(origin) || /^https:\/\/[a-z0-9-]+\.xaalya-app\.pages\.dev$/.test(origin);
}

function texte(valeur, max) {
  if (typeof valeur !== "string") return null;
  // Retire volontairement les caractères de contrôle (hors tabulation et saut de ligne).
  // eslint-disable-next-line no-control-regex
  const propre = valeur.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
  return propre && propre.length <= max ? propre : null;
}

/** Valide le corps reçu ; renvoie { erreur } ou { donnees }. */
function valider(corps) {
  if (!corps || typeof corps !== "object" || Array.isArray(corps)) return { erreur: "format" };
  if (typeof corps.site === "string" && corps.site.trim() !== "") return { erreur: "robot" };
  if (corps.consentement !== true) return { erreur: "consentement" };
  const nom = texte(corps.nom, LIMITES.nom);
  const email = texte(corps.email, LIMITES.email);
  const message = texte(corps.message, LIMITES.message);
  const sujet = SUJETS.includes(corps.sujet) ? corps.sujet : null;
  if (!nom) return { erreur: "nom" };
  if (!email || !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$/.test(email)) return { erreur: "email" };
  if (!sujet) return { erreur: "sujet" };
  if (!message || message.length < 10) return { erreur: "message" };
  const jeton = typeof corps["cf-turnstile-response"] === "string" ? corps["cf-turnstile-response"] : "";
  if (!jeton || jeton.length > 2048) return { erreur: "verification" };
  return { donnees: { nom, email, sujet, message }, jeton };
}

async function verifierTurnstile(jeton, ip, env) {
  const form = new FormData();
  form.append("secret", env.TURNSTILE_SECRET_KEY);
  form.append("response", jeton);
  if (ip) form.append("remoteip", ip);
  try {
    const r = await fetch(SITEVERIFY_URL, { method: "POST", body: form });
    const resultat = await r.json();
    return Boolean(resultat && resultat.success);
  } catch (_) {
    return false;
  }
}

async function transmettre(donnees, env, recuLe) {
  let livre = false;

  if (env.CONTACT_MESSAGES && typeof env.CONTACT_MESSAGES.put === "function") {
    const cle = `contact:${recuLe.slice(0, 10)}:${crypto.randomUUID()}`;
    await env.CONTACT_MESSAGES.put(cle, JSON.stringify({ ...donnees, recuLe }), { expirationTtl: CONSERVATION_KV_SECONDES });
    livre = true;
  }

  if (env.CONTACT_FORWARD_EMAIL) {
    try {
      const r = await fetch(`https://formsubmit.co/ajax/${encodeURIComponent(env.CONTACT_FORWARD_EMAIL)}`, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json", referer: "https://xaalya.com/contact" },
        body: JSON.stringify({
          _subject: `Xaalya : message de contact (${donnees.sujet})`,
          _template: "table",
          _captcha: "false",
          nom: donnees.nom,
          email: donnees.email,
          sujet: donnees.sujet,
          message: donnees.message,
          recu_le: recuLe,
        }),
      });
      if (r.ok) livre = true;
    } catch (_) {
      // la copie KV, si elle existe, suffit à ne pas perdre le message
    }
  }

  return livre;
}

async function traiter({ request, env }) {
  if (!origineAutorisee(request, env)) return json(403, { ok: false, erreur: "origine" });
  if (!env.TURNSTILE_SECRET_KEY) return json(503, { ok: false, erreur: "configuration" });

  const longueur = Number(request.headers.get("content-length") || 0);
  if (longueur > MAX_BODY_BYTES) return json(413, { ok: false, erreur: "taille" });
  const brut = await request.text();
  if (new TextEncoder().encode(brut).length > MAX_BODY_BYTES) return json(413, { ok: false, erreur: "taille" });

  let corps;
  try {
    corps = JSON.parse(brut);
  } catch (_) {
    return json(400, { ok: false, erreur: "format" });
  }

  const { erreur, donnees, jeton } = valider(corps);
  // Un robot qui remplit le piège reçoit une réponse normale : il n'apprend rien.
  if (erreur === "robot") return json(200, { ok: true });
  if (erreur) return json(400, { ok: false, erreur });

  const humain = await verifierTurnstile(jeton, request.headers.get("cf-connecting-ip"), env);
  if (!humain) return json(400, { ok: false, erreur: "verification" });

  const livre = await transmettre(donnees, env, new Date().toISOString());
  if (!livre) return json(502, { ok: false, erreur: "envoi" });
  return json(200, { ok: true });
}

// Un seul point d'entrée, quelle que soit la méthode : seul POST est accepté.
export async function onRequest(context) {
  if (context.request.method !== "POST") return json(405, { ok: false, erreur: "methode" });
  return traiter(context);
}
