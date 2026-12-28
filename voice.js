/* global getSpokenCurrency, VOICE_CONFIG_16 */ // définies dans index.html, avant ce script
function listenResultNow() {
  if (!('speechSynthesis' in window)) return;

  const source = document.getElementById('sourceCurrency')?.value;
  const target = document.getElementById('targetCurrency')?.value;
  const amount = parseFloat(document.getElementById('sendAmount')?.value) || 0;
  const tbody = document.getElementById('operatorsList');
  if (!source || !target || amount <= 0 || !tbody) return;

  const offres = Array.from(tbody.querySelectorAll('tr'))
    .map(row => {
      const cells = row.querySelectorAll('td');
      if (cells.length < 5) return null;
      return {
        nom: cells[1].innerText.split('\n')[0].trim(),
        recuTexte: cells[4].innerText.replace(/[^\d.,]/g, '').trim()
      };
    })
    .filter(item => item && item.nom && item.recuTexte);

  if (offres.length === 0) return;

  window.speechSynthesis.cancel();

  const best = offres[0];
  const second = offres[1];
  const lang = (document.getElementById('language-select')?.value || 'fr').toLowerCase();

  const spokenSource = typeof getSpokenCurrency === 'function' ? getSpokenCurrency(source, lang) : source;
  const spokenTarget = typeof getSpokenCurrency === 'function' ? getSpokenCurrency(target, lang) : target;

  let message = '';
  if (lang === 'fr') {
    message = `Pour ${amount} ${spokenSource}, le moins cher est ${best.nom}. Vous recevez environ ${best.recuTexte} ${spokenTarget}.` +
              (second ? ` Le deuxième est ${second.nom}, avec ${second.recuTexte} ${spokenTarget}.` : '');
  } else if (lang === 'en') {
    message = `For ${amount} ${spokenSource}, the cheapest is ${best.nom}. You receive about ${best.recuTexte} ${spokenTarget}.` +
              (second ? ` The second is ${second.nom}, with ${second.recuTexte} ${spokenTarget}.` : '');
  } else {
    const cfg = (typeof VOICE_CONFIG_16 !== 'undefined' && VOICE_CONFIG_16[lang]) || { bestLabel: 'Best rate' };
    message = `${cfg.bestLabel}: ${best.nom}, ${best.recuTexte} ${spokenTarget}.`;
  }

  const utterance = new SpeechSynthesisUtterance(message);
  const langCodeMap = {
    fr: 'fr-FR', en: 'en-US', zu: 'en-ZA', ln: 'fr-FR', sn: 'en-GB',
    de: 'de-DE', ar: 'ar-SA', pt: 'pt-PT', es: 'es-ES', zh: 'zh-CN',
    it: 'it-IT', sw: 'sw-KE', am: 'en-US', yo: 'en-NG', ha: 'en-NG', wo: 'fr-FR'
  };
  utterance.lang = langCodeMap[lang] || 'en-US';
  utterance.rate = 0.95;

  const btnLabel = document.getElementById('listenResultLabel');
  const originalText = btnLabel ? btnLabel.textContent : '';
  if (btnLabel) btnLabel.textContent = 'Lecture en cours...';
  utterance.onend = () => { if (btnLabel) btnLabel.textContent = originalText; };
  utterance.onerror = () => { if (btnLabel) btnLabel.textContent = originalText; };

  window.speechSynthesis.speak(utterance);
}

// Lecture en cours du bloc résultat : les énoncés sont gardés ici pour que le navigateur ne les
// libère pas avant la fin (Chrome perd alors l'événement « end » et le libellé reste figé).
const estimateSpeech = { utterances: [], labelEl: null };

const AUDIO_UNAVAILABLE_BY_LANG = {
  fr: 'Lecture audio indisponible sur cet appareil',
  en: 'Audio playback unavailable on this device',
  es: 'Audio no disponible en este dispositivo',
  pt: 'Áudio indisponível neste dispositivo',
  de: 'Audiowiedergabe auf diesem Gerät nicht verfügbar',
  it: 'Audio non disponibile su questo dispositivo',
  ar: 'التشغيل الصوتي غير متاح على هذا الجهاز',
  zh: '此设备无法播放语音'
};

function estimateAudioLabel() {
  const el = document.getElementById('xaalya-net-audio-label') || document.getElementById('listenEstimateLabel');
  // Le libellé d'origine est gardé sur l'élément : un second clic ne le remplace pas par « Lecture en cours... ».
  if (el && !el.dataset.idleLabel) el.dataset.idleLabel = el.textContent;
  return el;
}

function restoreEstimateLabel() {
  const el = estimateSpeech.labelEl;
  if (el && el.dataset.idleLabel) el.textContent = el.dataset.idleLabel;
  estimateSpeech.utterances = [];
  estimateSpeech.labelEl = null;
}

function flashEstimateLabel(text) {
  const el = estimateAudioLabel();
  if (!el) return;
  el.textContent = text;
  setTimeout(() => { if (el.dataset.idleLabel) el.textContent = el.dataset.idleLabel; }, 3500);
}


const LANGUE_CHIFFRES = {
  fr: 'fr-FR', wo: 'fr-FR', bm: 'fr-FR', ln: 'fr-FR',
  sw: 'en-US', ha: 'en-US', yo: 'en-US', zu: 'en-US', sn: 'en-US', am: 'en-US', en: 'en-US',
  es: 'es-ES', pt: 'pt-PT', de: 'de-DE', it: 'it-IT', ar: 'ar-SA', zh: 'zh-CN',
};

const SAALIA_TEMPLATES = {
  fr: {
    normal: "Bienvenue sur Saalia. Pour {montantEnvoye} vers {pays}, votre proche reçoit jusqu'à {montantRecuMax}, soit {gain} de plus que l'opérateur le moins avantageux. Vérifiez avant d'envoyer. À bientôt.",
    faible: "Bienvenue sur Saalia. Pour {montantEnvoye} vers {pays}, votre proche reçoit jusqu'à {montantRecuMax}. Vérifiez avant d'envoyer. À bientôt.",
  },
  en: {
    normal: 'Welcome to Saalia. For {montantEnvoye} to {pays}, your recipient receives up to {montantRecuMax}, which is {gain} more than the least competitive option. Check before sending. See you soon.',
    faible: 'Welcome to Saalia. For {montantEnvoye} to {pays}, your recipient receives up to {montantRecuMax}. Check before sending. See you soon.',
  },
  es: {
    normal: 'Bienvenido a Saalia. Por {montantEnvoye} hacia {pays}, tu destinatario recibe hasta {montantRecuMax}, es decir, {gain} más que la opción menos ventajosa. Verifica antes de enviar. Hasta pronto.',
    faible: 'Bienvenido a Saalia. Por {montantEnvoye} hacia {pays}, tu destinatario recibe hasta {montantRecuMax}. Verifica antes de enviar. Hasta pronto.',
  },
  pt: {
    normal: 'Bem-vindo à Saalia. Para {montantEnvoye} para {pays}, o seu destinatário recebe até {montantRecuMax}, ou seja, mais {gain} do que a opção menos vantajosa. Verifique antes de enviar. Até breve.',
    faible: 'Bem-vindo à Saalia. Para {montantEnvoye} para {pays}, o seu destinatário recebe até {montantRecuMax}. Verifique antes de enviar. Até breve.',
  },
};

const NOMS_DEVISES = {
  XOF: { fr: 'francs CFA', en: 'CFA francs', es: 'francos CFA', pt: 'francos CFA' },
  XAF: { fr: 'francs CFA', en: 'CFA francs', es: 'francos CFA', pt: 'francos CFA' },
  EUR: { fr: 'euros', en: 'euros', es: 'euros', pt: 'euros' },
  USD: { fr: 'dollars', en: 'US dollars', es: 'dólares estadounidenses', pt: 'dólares americanos' },
  GBP: { fr: 'livres sterling', en: 'British pounds', es: 'libras esterlinas', pt: 'libras esterlinas' },
};

function formaterMontantAudio(valeur, devise, langueChiffres) {
  const arrondi = Math.round(Number(valeur) || 0);
  const code = String(devise || 'XOF').toUpperCase();
  const isFr = langueChiffres.startsWith('fr');
  const isEn = langueChiffres.startsWith('en');
  const separateur = isFr ? ' ' : ',';
  const nombre = Math.abs(arrondi).toString().replace(/\B(?=(\d{3})+(?!\d))/g, separateur);
  const signe = arrondi < 0 ? '-' : '';
  const famille = isFr ? 'fr' : isEn ? 'en' : langueChiffres.slice(0, 2);
  const nomDevise = NOMS_DEVISES[code]?.[famille] || NOMS_DEVISES[code]?.fr || code;
  return `${signe}${nombre} ${nomDevise}`;
}

function getSaaliaEstimatePayload() {
  const state = window.__XAALYA_LAST_ESTIMATE__ || window.xaalyaLastEstimate;
  if (state && Number.isFinite(Number(state.montantEnvoye))) {
    const montants = (Array.isArray(state.resultats) ? state.resultats : [])
      .map((r) => Number(r?.montantRecu ?? r))
      .filter((n) => Number.isFinite(n));
    return {
      montantEnvoye: Number(state.montantEnvoye),
      deviseEnvoi: state.deviseEnvoi || 'EUR',
      pays: state.pays || '',
      deviseReception: state.deviseReception || 'XOF',
      montants,
    };
  }
  const netEl = document.getElementById('xaalya-net-main') || document.getElementById('sim-net-display');
  const rawNet = (netEl?.textContent || '').replace(/[^\d.,]/g, '').replace(/\s+/g, '');
  const parsedNet = Math.round(Number(rawNet.replace(/,/g, '.')) || 0);
  return { montantEnvoye: 0, deviseEnvoi: 'EUR', pays: '', deviseReception: 'XOF', montants: parsedNet > 0 ? [parsedNet] : [] };
}

function buildSaaliaSpeechText(lang, payload) {
  const langKey = String(lang || 'fr').toLowerCase();
  const langueChiffres = LANGUE_CHIFFRES[langKey] || 'fr-FR';
  const templates = SAALIA_TEMPLATES[langKey] || (langueChiffres.startsWith('en') ? SAALIA_TEMPLATES.en : SAALIA_TEMPLATES.fr);
  const max = payload.montants.length ? Math.round(Math.max(...payload.montants)) : 0;
  const min = payload.montants.length ? Math.round(Math.min(...payload.montants)) : 0;
  const gain = Math.max(0, max - min);
  const variant = gain > 1 ? 'normal' : 'faible';
  const texte = templates[variant]
    .replace('{montantEnvoye}', formaterMontantAudio(payload.montantEnvoye, payload.deviseEnvoi, langueChiffres))
    .replace('{pays}', payload.pays || (langueChiffres.startsWith('en') ? 'your destination' : 'le pays choisi'))
    .replace('{montantRecuMax}', formaterMontantAudio(max, payload.deviseReception, langueChiffres))
    .replace('{gain}', formaterMontantAudio(gain, payload.deviseReception, langueChiffres))
    .replace(/\bXaalya\b/gi, 'Saalia');
  return { texte, langueChiffres, gain, max, min };
}

function listenEstimateNow() {
  const uiLang = (document.getElementById('language-select')?.value || document.documentElement.lang || 'fr').toLowerCase().slice(0, 2);
  const unavailable = AUDIO_UNAVAILABLE_BY_LANG[uiLang] || AUDIO_UNAVAILABLE_BY_LANG[{ bm: 'fr', wo: 'fr', ln: 'fr' }[uiLang]] || AUDIO_UNAVAILABLE_BY_LANG.en;

  if (!('speechSynthesis' in window) || typeof window.SpeechSynthesisUtterance !== 'function') {
    flashEstimateLabel(unavailable);
    return;
  }

  // Un clic pendant la lecture l'arrête : pas de relance immédiate après cancel(), que Chrome et
  // Safari avalent parfois.
  if (estimateSpeech.utterances.length && (window.speechSynthesis.speaking || window.speechSynthesis.pending)) {
    window.speechSynthesis.cancel();
    restoreEstimateLabel();
    return;
  }

  const netMainEl = document.getElementById('xaalya-net-main');
  const fallbackEl = document.getElementById('sim-net-display');
  const rawAmountText = ((netMainEl && netMainEl.textContent) || (fallbackEl && fallbackEl.textContent) || '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!rawAmountText || rawAmountText === '-') return;

  const lang = (document.getElementById('language-select')?.value || localStorage.getItem('xaalya-lang') || document.documentElement.lang || 'fr')
    .toLowerCase()
    .slice(0, 2);

  const langCodeMap = {
    fr: 'fr-FR',
    en: 'en-US',
    es: 'es-ES',
    pt: 'pt-PT',
    de: 'de-DE',
    it: 'it-IT',
    ar: 'ar-SA',
    zh: 'zh-CN',
    sw: 'sw-KE',
    am: 'am-ET',
    yo: 'yo-NG',
    ha: 'ha-NG',
    zu: 'zu-ZA',
    sn: 'sn-ZW',
    ln: 'ln-CD',
    wo: 'wo-SN',
    bm: 'bm-ML'
  };

  // Message lu à voix haute. La marque est écrite « Salia » pour que les voix de synthèse
  // la prononcent comme il faut (elles liraient « Xaalya » lettre à lettre).
  const messagesByLang = {
    fr: (amt) => `Bienvenue sur Salia. Vous pouvez envoyer à vos proches ${amt}. Comparez avant d'envoyer. Salia, le comparateur indépendant. À demain.`,
    en: (amt) => `Welcome to Salia. You can send your loved ones ${amt}. Compare before you send. Salia, the independent comparator. See you tomorrow.`,
    es: (amt) => `Bienvenido a Salia. Puede enviar a sus seres queridos ${amt}. Compare antes de enviar. Salia, el comparador independiente. Hasta mañana.`,
    pt: (amt) => `Bem-vindo à Salia. Pode enviar aos seus entes queridos ${amt}. Compare antes de enviar. Salia, o comparador independente. Até amanhã.`,
    de: (amt) => `Willkommen bei Salia. Sie können Ihren Liebsten ${amt} senden. Vergleichen Sie vor dem Senden. Salia, der unabhängige Vergleichsdienst. Bis morgen.`,
    it: (amt) => `Benvenuto su Salia. Puoi inviare ai tuoi cari ${amt}. Confronta prima di inviare. Salia, il comparatore indipendente. A domani.`,
    ar: (amt) => `مرحبًا بك في ساليا. يمكنك أن ترسل إلى أحبائك ${amt}. قارن قبل أن ترسل. ساليا، المقارن المستقل. إلى الغد.`,
    zh: (amt) => `欢迎来到 Salia。您可以给亲人汇去 ${amt}。汇款前请先比较。Salia，独立比价平台。明天见。`,
    sw: (amt) => `Karibu Salia. Unaweza kuwatumia wapendwa wako ${amt}. Linganisha kabla ya kutuma. Salia, kilinganishi huru. Tuonane kesho.`,
    am: (amt) => `ወደ ሳሊያ እንኳን በደህና መጡ። ለሚወዷቸው ሰዎች ${amt} መላክ ይችላሉ። ከመላክዎ በፊት ያወዳድሩ። ሳሊያ፣ ገለልተኛ ማነፃፀሪያ። ነገ እንገናኝ።`,
    yo: (amt) => `Ẹ káàbọ̀ sí Salia. Ẹ lè fi ${amt} ránṣẹ́ sí àwọn èèyàn yín. Ẹ ṣe àfiwé kí ẹ tó fi ránṣẹ́. Salia, afiwé òmìnira. Ó dìgbà ọ̀la.`,
    ha: (amt) => `Barka da zuwa Salia. Kuna iya aika wa ƙaunatattunku ${amt}. Ku kwatanta kafin ku aika. Salia, mai kwatantawa mai zaman kansa. Sai gobe.`,
    zu: (amt) => `Siyakwamukela ku-Salia. Ungathumela kubathandekayo bakho ${amt}. Qhathanisa ngaphambi kokuthumela. Salia, isiqhathanisi esizimele. Sobonana kusasa.`,
    sn: (amt) => `Mauya kuSalia. Munogona kutumira vadikani venyu ${amt}. Enzanisai musati matumira. Salia, muenzanisi akazvimirira. Tichaonana mangwana.`,
    ln: (amt) => `Boyei malamu na Salia. Okoki kotindela bato na yo ${amt}. Kokanisa liboso ya kotinda. Salia, mokokanisi ya lipanda. Tokomonana lobi.`,
    wo: (amt) => `Dalal ak jàmm ci Salia. Mën nga yónnee sa mbokk ${amt}. Méngaleel laata ngay yónnee. Salia, méngalekat bu moom boppam. Ba suba.`,
    bm: (amt) => `I bisimila Salia la. I bɛ se ka ${amt} ci i somɔgɔw ma. I ka sanga ɲɔgɔn na sani i ka ci. Salia, sanga-minɛn yɛrɛmahɔrɔn. K'an bɛn sini.`
  };

  const speakingLabelByLang = {
    fr: 'Lecture en cours...',
    en: 'Speaking...',
    es: 'Reproduciendo...',
    pt: 'A reproduzir...',
    de: 'Wird vorgelesen...',
    it: 'Lettura in corso...',
    ar: 'جارٍ القراءة...',
    zh: '正在朗读...',
    sw: 'Inasoma...',
    am: 'በማንበብ ላይ...',
    yo: 'Ó ń kà...',
    ha: 'Ana karantawa...',
    zu: 'Kuyafundwa...',
    sn: 'Kuri kuverengwa...',
    ln: 'Ezali kotángama...',
    wo: 'Mi ngi jàng...',
    bm: 'A bɛ kalan...'
  };

  // Aucune voix bambara, wolof ou lingala n'existe dans les navigateurs, et selon l'appareil
  // il peut en manquer d'autres (yoruba, haoussa...). Sans voix capable de lire la langue choisie,
  // nombre compris, tout le message est lu dans la langue officielle occidentale de la région
  // (bambara, wolof, lingala : français ; yoruba, haoussa, zoulou... : anglais), avec une voix
  // qui sait la prononcer : jamais un texte bambara lu par une voix française.
  const FALLBACK_LANG = { bm: 'fr', wo: 'fr', ln: 'fr', yo: 'en', ha: 'en', zu: 'en', sn: 'en', sw: 'en', am: 'en' };

  function pickVoice(voices, locale) {
    const prefix = locale.split('-')[0].toLowerCase();
    return voices.find((v) => (v.lang || '').toLowerCase().replace('_', '-') === locale.toLowerCase())
      || voices.find((v) => (v.lang || '').toLowerCase().replace('_', '-').startsWith(prefix + '-'))
      || voices.find((v) => (v.lang || '').toLowerCase() === prefix)
      || null;
  }

  // Tout se passe dans le clic, sans attente : Safari sur iPhone refuse une lecture lancée plus
  // tard (setTimeout, voiceschanged). Si les voix ne sont pas encore chargées, la langue suffit :
  // le navigateur prend sa voix par défaut pour cette langue.
  const voices = window.speechSynthesis.getVoices() || [];
  let spokenLang = lang;
  let speechLocale = langCodeMap[lang] || 'fr-FR';
  let voice = pickVoice(voices, speechLocale);
  if (!voice) {
    if (voices.length || FALLBACK_LANG[lang]) {
      spokenLang = FALLBACK_LANG[lang] || 'fr';
      speechLocale = langCodeMap[spokenLang];
    }
    voice = pickVoice(voices, speechLocale) || null;
  }

  const parsedParts = rawAmountText.match(/([\d\s.,\u00A0\u202F]+)\s*([A-Z]{3})?/);
  let spokenAmount = rawAmountText;
  if (parsedParts) {
    const numStr = parsedParts[1].replace(/[\s\u00A0\u202F]/g, '');
    // Le code devise (NGN) est dit en toutes lettres (nairas nigérians) dans la langue lue.
    const ccyCode = parsedParts[2] || '';
    const ccyName = ccyCode && typeof getSpokenCurrency === 'function' ? getSpokenCurrency(ccyCode, spokenLang) : ccyCode;
    const ccyStr = ccyName ? ' ' + ccyName : '';
    const normalizedNum = numStr.includes(',') && !numStr.includes('.')
      ? numStr.replace(',', '.')
      : numStr.replace(/,(?=\d{3}(\D|$))/g, '');
    const val = parseFloat(normalizedNum);
    if (!Number.isNaN(val)) {
      // Au-delà de 100, les centimes n'apportent rien à l'oreille (« 196 197 francs CFA »).
      spokenAmount = `${val.toLocaleString(speechLocale, { maximumFractionDigits: val >= 100 ? 0 : 2 })}${ccyStr}`;
    }
  }

  const formatter = messagesByLang[spokenLang] || messagesByLang.fr;
  // Une phrase par énoncé : Chrome coupe souvent une lecture d'un seul tenant vers 15 secondes.
  // Le découpage se fait sur la ponctuation suivie d'une espace, jamais dans un nombre (196,74).
  const sentences = formatter(spokenAmount).split(/(?<=[.!?。።])\s+/).map((t) => t.trim()).filter(Boolean);

  const labelEl = estimateAudioLabel();
  estimateSpeech.labelEl = labelEl;
  estimateSpeech.utterances = sentences.map((text, index) => {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = voice ? voice.lang : speechLocale;
    if (voice) utterance.voice = voice;
    utterance.rate = 0.95;
    if (index === sentences.length - 1) utterance.onend = restoreEstimateLabel;
    utterance.onerror = (ev) => {
      if (!estimateSpeech.utterances.includes(utterance)) return;
      const stopped = ev && (ev.error === 'interrupted' || ev.error === 'canceled');
      if (!stopped) console.warn('Lecture audio impossible :', ev && ev.error);
      window.speechSynthesis.cancel();
      restoreEstimateLabel();
      if (!stopped) flashEstimateLabel(unavailable);
    };
    return utterance;
  });

  if (labelEl) labelEl.textContent = speakingLabelByLang[lang] || speakingLabelByLang.fr;
  try {
    if (window.speechSynthesis.paused) window.speechSynthesis.resume();
  } catch (_) {}
  estimateSpeech.utterances.forEach((u) => window.speechSynthesis.speak(u));
}

// Les boutons d'écoute du bloc résultat sont redessinés à chaque calcul : un seul écouteur,
// posé sur le document, les sert tous (plus d'attribut onclick dans le HTML généré).
document.addEventListener('click', (event) => {
  const target = event.target;
  if (target && typeof target.closest === 'function' && target.closest('#xaalya-net-audio-btn, #listenEstimateBtn')) {
    listenEstimateNow();
  }
});

// Chrome charge la liste des voix en différé : on la demande dès le chargement, pour qu'elle
// soit prête au premier clic.
if ('speechSynthesis' in window) {
  try {
    window.speechSynthesis.getVoices();
    window.speechSynthesis.addEventListener('voiceschanged', () => window.speechSynthesis.getVoices());
  } catch (_) {}
}
