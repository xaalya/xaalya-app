/* global getSpokenCurrency */ // définie dans index.html, avant ce script

// Langue dans laquelle les nombres et les monnaies sont dits. Les langues africaines gardent les
// chiffres de la langue officielle de la région : une voix anglaise ou française les lit mieux.
const LANGUE_CHIFFRES = { wo: 'fr', bm: 'fr', ln: 'fr', sw: 'en', ha: 'en', yo: 'en', zu: 'en', sn: 'en', am: 'en' };

// Message lu à voix haute. La marque est écrite « Saalia » pour que les voix de synthèse la
// prononcent comme il faut ; l'écran garde « Xaalya ». Aucun nom d'opérateur n'est dit.
// normal : il y a un écart entre le meilleur et le moins bon montant reçu ; faible : pas d'écart.
const MESSAGES_AUDIO = {
  fr: {
    normal: "Bienvenue sur Saalia, votre comparateur de transfert d'argent vers l'Afrique. Pour {montantEnvoye} vers {pays}, votre proche reçoit jusqu'à {montantRecuMax}, soit {gain} de plus que l'opérateur le moins avantageux. Vérifiez avant d'envoyer. À bientôt !",
    faible: "Bienvenue sur Saalia. Pour {montantEnvoye} vers {pays}, votre proche reçoit jusqu'à {montantRecuMax}. Vérifiez avant d'envoyer. À bientôt !",
  },
  en: {
    normal: 'Welcome to Saalia, your money transfer comparator for Africa. For {montantEnvoye} to {pays}, your loved one receives up to {montantRecuMax}, that is {gain} more than with the least favourable operator. Check before you send. See you soon!',
    faible: 'Welcome to Saalia. For {montantEnvoye} to {pays}, your loved one receives up to {montantRecuMax}. Check before you send. See you soon!',
  },
  es: {
    normal: 'Bienvenido a Saalia, su comparador de envíos de dinero a África. Por {montantEnvoye} a {pays}, su ser querido recibe hasta {montantRecuMax}, es decir, {gain} más que con el operador menos ventajoso. Verifique antes de enviar. ¡Hasta pronto!',
    faible: 'Bienvenido a Saalia. Por {montantEnvoye} a {pays}, su ser querido recibe hasta {montantRecuMax}. Verifique antes de enviar. ¡Hasta pronto!',
  },
  pt: {
    normal: 'Bem-vindo à Saalia, o seu comparador de transferências de dinheiro para África. Por {montantEnvoye} para {pays}, o seu familiar recebe até {montantRecuMax}, ou seja, {gain} a mais do que com o operador menos vantajoso. Verifique antes de enviar. Até breve!',
    faible: 'Bem-vindo à Saalia. Por {montantEnvoye} para {pays}, o seu familiar recebe até {montantRecuMax}. Verifique antes de enviar. Até breve!',
  },
  de: {
    normal: 'Willkommen bei Saalia, Ihrem Vergleichsdienst für Geldtransfers nach Afrika. Für {montantEnvoye} nach {pays} erhalten Ihre Angehörigen bis zu {montantRecuMax}, das sind {gain} mehr als beim ungünstigsten Anbieter. Prüfen Sie vor dem Senden. Bis bald!',
    faible: 'Willkommen bei Saalia. Für {montantEnvoye} nach {pays} erhalten Ihre Angehörigen bis zu {montantRecuMax}. Prüfen Sie vor dem Senden. Bis bald!',
  },
  it: {
    normal: "Benvenuto su Saalia, il tuo comparatore di trasferimenti di denaro verso l'Africa. Per {montantEnvoye} verso {pays}, il tuo caro riceve fino a {montantRecuMax}, cioè {gain} in più rispetto all'operatore meno conveniente. Verifica prima di inviare. A presto!",
    faible: 'Benvenuto su Saalia. Per {montantEnvoye} verso {pays}, il tuo caro riceve fino a {montantRecuMax}. Verifica prima di inviare. A presto!',
  },
  ar: {
    normal: 'مرحبًا بك في ساليا، مقارن تحويل الأموال إلى أفريقيا. مقابل {montantEnvoye} إلى {pays}، يستلم قريبك ما يصل إلى {montantRecuMax}، أي {gain} أكثر من المشغّل الأقل فائدة. تحقق قبل الإرسال. إلى اللقاء قريبًا!',
    faible: 'مرحبًا بك في ساليا. مقابل {montantEnvoye} إلى {pays}، يستلم قريبك ما يصل إلى {montantRecuMax}. تحقق قبل الإرسال. إلى اللقاء قريبًا!',
  },
  zh: {
    normal: '欢迎来到 Saalia，您的非洲汇款比较平台。 汇 {montantEnvoye} 到 {pays}，您的亲人最多可收到 {montantRecuMax}，比最不划算的运营商多 {gain}。 汇款前请先核实。 再见！',
    faible: '欢迎来到 Saalia。 汇 {montantEnvoye} 到 {pays}，您的亲人最多可收到 {montantRecuMax}。 汇款前请先核实。 再见！',
  },
  sw: {
    normal: 'Karibu Saalia, kilinganishi chako cha kutuma pesa Afrika. Kwa {montantEnvoye} kwenda {pays}, mpendwa wako anapokea hadi {montantRecuMax}, yaani {gain} zaidi ya mtoa huduma mwenye faida ndogo zaidi. Hakikisha kabla ya kutuma. Tutaonana hivi karibuni!',
    faible: 'Karibu Saalia. Kwa {montantEnvoye} kwenda {pays}, mpendwa wako anapokea hadi {montantRecuMax}. Hakikisha kabla ya kutuma. Tutaonana hivi karibuni!',
  },
  am: {
    normal: 'ወደ ሳሊያ እንኳን በደህና መጡ፣ ወደ አፍሪካ ገንዘብ ለመላክ ማነፃፀሪያዎ። ለ {montantEnvoye} ወደ {pays}፣ ወዳጅዎ እስከ {montantRecuMax} ይቀበላል፣ ይህም ከዝቅተኛው አቅራቢ በ {gain} ይበልጣል። ከመላክዎ በፊት ያረጋግጡ። በቅርቡ እንገናኝ!',
    faible: 'ወደ ሳሊያ እንኳን በደህና መጡ። ለ {montantEnvoye} ወደ {pays}፣ ወዳጅዎ እስከ {montantRecuMax} ይቀበላል። ከመላክዎ በፊት ያረጋግጡ። በቅርቡ እንገናኝ!',
  },
  yo: {
    normal: 'Ẹ káàbọ̀ sí Saalia, afiwé yín fún fífi owó ránṣẹ́ sí Áfíríkà. Fún {montantEnvoye} sí {pays}, èèyàn yín máa gba tó {montantRecuMax}, ìyẹn {gain} ju ti ilé-iṣẹ́ tó kéré jù lọ. Ẹ ṣàyẹ̀wò kí ẹ tó fi ránṣẹ́. Ó dàbọ̀!',
    faible: 'Ẹ káàbọ̀ sí Saalia. Fún {montantEnvoye} sí {pays}, èèyàn yín máa gba tó {montantRecuMax}. Ẹ ṣàyẹ̀wò kí ẹ tó fi ránṣẹ́. Ó dàbọ̀!',
  },
  ha: {
    normal: 'Barka da zuwa Saalia, mai kwatanta tura kuɗi zuwa Afirka. Idan kun tura {montantEnvoye} zuwa {pays}, ɗan uwanku zai karɓi har {montantRecuMax}, wato ƙarin {gain} fiye da kamfanin da ya fi ƙarancin riba. Ku tabbatar kafin ku aika. Sai an jima!',
    faible: 'Barka da zuwa Saalia. Idan kun tura {montantEnvoye} zuwa {pays}, ɗan uwanku zai karɓi har {montantRecuMax}. Ku tabbatar kafin ku aika. Sai an jima!',
  },
  zu: {
    normal: 'Siyakwamukela ku-Saalia, isiqhathanisi sakho sokuthumela imali e-Afrika. Nge-{montantEnvoye} eya e-{pays}, othandekayo wakho uthola kufika ku-{montantRecuMax}, okungukuthi {gain} ngaphezu komhlinzeki onenzuzo encane kakhulu. Hlola ngaphambi kokuthumela. Sizobonana maduze!',
    faible: 'Siyakwamukela ku-Saalia. Nge-{montantEnvoye} eya e-{pays}, othandekayo wakho uthola kufika ku-{montantRecuMax}. Hlola ngaphambi kokuthumela. Sizobonana maduze!',
  },
  sn: {
    normal: 'Mauya kuSaalia, muenzanisi wenyu wekutumira mari kuAfrica. Pa {montantEnvoye} kuenda ku {pays}, hama yenyu inogamuchira kusvika {montantRecuMax}, kureva {gain} kupfuura kambani ine mubairo mudiki. Tarisai musati matumira. Tichaonana!',
    faible: 'Mauya kuSaalia. Pa {montantEnvoye} kuenda ku {pays}, hama yenyu inogamuchira kusvika {montantRecuMax}. Tarisai musati matumira. Tichaonana!',
  },
  ln: {
    normal: 'Boyei malamu na Saalia, mokokanisi na yo ya kotinda mbongo na Afrika. Mpo na {montantEnvoye} na {pays}, ndeko na yo akozwa kino {montantRecuMax}, elingi koloba {gain} koleka mosali oyo azali na litomba moke. Talela liboso ya kotinda. Tokomonana !',
    faible: 'Boyei malamu na Saalia. Mpo na {montantEnvoye} na {pays}, ndeko na yo akozwa kino {montantRecuMax}. Talela liboso ya kotinda. Tokomonana !',
  },
  wo: {
    normal: 'Dalal ak jàmm ci Saalia, sa méngalekat ngir yónnee xaalis Afrig. Ngir {montantEnvoye} jëm {pays}, sa mbokk dina jot ba {montantRecuMax}, maanaam {gain} lu ëpp ki gëna néew njariñ. Seetal bala ngay yónnee. Ba beneen yoon !',
    faible: 'Dalal ak jàmm ci Saalia. Ngir {montantEnvoye} jëm {pays}, sa mbokk dina jot ba {montantRecuMax}. Seetal bala ngay yónnee. Ba beneen yoon !',
  },
  bm: {
    normal: "I bisimila Saalia la, i ka sanga-minɛn wari cili la Afiriki. {montantEnvoye} kama ka taa {pays}, i somɔgɔ bɛ se ka {montantRecuMax} sɔrɔ, o ye {gain} ye ka tɛmɛ baarakɛla nafa dɔgɔman kan. A lajɛ sani i ka ci. K'an bɛn !",
    faible: "I bisimila Saalia la. {montantEnvoye} kama ka taa {pays}, i somɔgɔ bɛ se ka {montantRecuMax} sɔrɔ. A lajɛ sani i ka ci. K'an bɛn !",
  },
};

// En français, « vers » demande l'article du pays : « vers le Sénégal », « vers l'Algérie ».
const ARTICLES_FR = {
  'le ': 'SN ML BJ TG BF NE CM GA CG TD NG GH KE MA RW BI SS SD BW MW MZ ZW LS LR CV',
  'la ': 'CI GW CF GQ TN LY TZ SO NA ZM GM GN CD SL MR',
  "l'": 'DZ ZA EG UG ET ER SZ AO',
  'les ': 'SC KM',
};

/** Nom du pays dans la langue parlée ; affiche = nom à l'écran, dans la langue de la page. */
function paysParle(code, affiche, langueParlee, languePage) {
  let nom = affiche;
  if (langueParlee !== languePage && code && typeof Intl.DisplayNames === 'function') {
    nom = { CD: { fr: 'RD Congo', en: 'DR Congo' }, CG: { fr: 'Congo', en: 'Congo' } }[code]?.[langueParlee]
      || new Intl.DisplayNames([langueParlee], { type: 'region' }).of(code);
  }
  if (langueParlee !== 'fr') return nom;
  const article = Object.keys(ARTICLES_FR).find((a) => ARTICLES_FR[a].split(' ').includes(code)) || '';
  return article + nom;
}

/** « 326 995 francs CFA » : jamais de décimales, milliers et monnaie dans la langue des chiffres. */
function montantParle(valeur, devise, langueChiffres, locale) {
  const nombre = Math.round(valeur).toLocaleString(locale, { useGrouping: true, maximumFractionDigits: 0 }).replace(/[\u00A0\u202F]/g, ' ');
  return `${nombre} ${getSpokenCurrency(devise, langueChiffres)}`;
}

/**
 * Message découpé en morceaux à lire : [{ texte, chiffres }]. chiffres = true quand le morceau doit
 * être lu par la voix de la langue des chiffres (les navigateurs ignorent la balise SSML <lang>).
 * resultat = { montantEnvoye, source, target, recus: [montants affichés] }.
 */
function composerMessage({ langue, resultat, pays, localeChiffres }) {
  const langueChiffres = LANGUE_CHIFFRES[langue] || langue;
  const max = Math.round(Math.max(...resultat.recus));
  const gain = max - Math.round(Math.min(...resultat.recus));
  const valeurs = {
    montantEnvoye: montantParle(resultat.montantEnvoye, resultat.source, langueChiffres, localeChiffres),
    montantRecuMax: montantParle(max, resultat.target, langueChiffres, localeChiffres),
    gain: montantParle(gain, resultat.target, langueChiffres, localeChiffres),
  };
  const gabarit = MESSAGES_AUDIO[langue][gain > 1 ? 'normal' : 'faible'].replace('{pays}', () => pays);
  const morceaux = [];
  // Une phrase par énoncé : Chrome coupe souvent une lecture d'un seul tenant vers 15 secondes.
  for (const phrase of gabarit.split(/(?<=[.!?。！።])\s+/)) {
    if (langueChiffres === langue) {
      morceaux.push({ texte: phrase.replace(/\{(\w+)\}/g, (_, cle) => valeurs[cle]), chiffres: false });
      continue;
    }
    for (const bout of phrase.split(/(\{\w+\})/)) {
      const cle = (bout.match(/^\{(\w+)\}$/) || [])[1];
      if (cle) morceaux.push({ texte: valeurs[cle], chiffres: true });
      else if (/[\p{L}\p{N}]/u.test(bout)) morceaux.push({ texte: bout.replace(/^[\s,，፣]+/, '').trim(), chiffres: false });
    }
  }
  return morceaux;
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

function estimateAudioLabel(bouton) {
  const el = (bouton && bouton.querySelector('[id$="abel"]')) || document.getElementById('xaalya-net-audio-label') || document.getElementById('listenEstimateLabel');
  // Le libellé d'origine est gardé sur l'élément : un second clic ne le remplace pas par « Lecture en cours... ».
  if (el && !el.dataset.idleLabel) el.dataset.idleLabel = el.textContent;
  return el;
}

// Le libellé gardé est oublié ensuite : la langue de la page peut changer avant le clic suivant.
function rendreLibelle(el) {
  if (!el || !el.dataset.idleLabel) return;
  el.textContent = el.dataset.idleLabel;
  delete el.dataset.idleLabel;
}

function restoreEstimateLabel() {
  const el = estimateSpeech.labelEl;
  rendreLibelle(el);
  estimateSpeech.utterances = [];
  estimateSpeech.labelEl = null;
}

function flashEstimateLabel(text, bouton) {
  const el = estimateAudioLabel(bouton);
  if (!el) return;
  el.textContent = text;
  setTimeout(() => rendreLibelle(el), 3500);
}

function listenEstimateNow(bouton) {
  const uiLang = (document.getElementById('language-select')?.value || document.documentElement.lang || 'fr').toLowerCase().slice(0, 2);
  const unavailable = AUDIO_UNAVAILABLE_BY_LANG[uiLang] || AUDIO_UNAVAILABLE_BY_LANG[{ bm: 'fr', wo: 'fr', ln: 'fr' }[uiLang]] || AUDIO_UNAVAILABLE_BY_LANG.en;

  if (!('speechSynthesis' in window) || typeof window.SpeechSynthesisUtterance !== 'function') {
    flashEstimateLabel(unavailable, bouton);
    return;
  }

  // Un clic pendant la lecture l'arrête : pas de relance immédiate après cancel(), que Chrome et
  // Safari avalent parfois.
  if (estimateSpeech.utterances.length && (window.speechSynthesis.speaking || window.speechSynthesis.pending)) {
    window.speechSynthesis.cancel();
    restoreEstimateLabel();
    return;
  }

  const resultat = window.xaalyaDernierResultat;
  const cible = document.getElementById('targetCurrency');
  if (!resultat || !resultat.recus.length || !cible) return;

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

  const localeChiffres = langCodeMap[LANGUE_CHIFFRES[spokenLang] || spokenLang];
  const voixChiffres = pickVoice(voices, localeChiffres);
  const option = cible.selectedOptions[0];
  const affiche = option.textContent.replace(/\s*\([A-Z]{3}\)\s*$/, '').trim();
  const morceaux = composerMessage({
    langue: spokenLang,
    resultat,
    pays: paysParle(option.getAttribute('data-pays'), affiche, spokenLang, lang),
    localeChiffres,
  });

  const labelEl = estimateAudioLabel(bouton);
  estimateSpeech.labelEl = labelEl;
  estimateSpeech.utterances = morceaux.map(({ texte, chiffres }, index) => {
    const utterance = new SpeechSynthesisUtterance(texte);
    const voix = chiffres ? voixChiffres : voice;
    utterance.lang = voix ? voix.lang : (chiffres ? localeChiffres : speechLocale);
    if (voix) utterance.voice = voix;
    utterance.rate = 0.95;
    if (index === morceaux.length - 1) utterance.onend = restoreEstimateLabel;
    utterance.onerror = (ev) => {
      if (!estimateSpeech.utterances.includes(utterance)) return;
      const stopped = ev && (ev.error === 'interrupted' || ev.error === 'canceled');
      if (!stopped) console.warn('Lecture audio impossible :', ev && ev.error);
      window.speechSynthesis.cancel();
      restoreEstimateLabel();
      if (!stopped) flashEstimateLabel(unavailable, bouton);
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
  const bouton = target && typeof target.closest === 'function' && target.closest('#xaalya-net-audio-btn, #listenEstimateBtn, #btnListenResult');
  if (bouton) listenEstimateNow(bouton);
});

// Chrome charge la liste des voix en différé : on la demande dès le chargement, pour qu'elle
// soit prête au premier clic.
if ('speechSynthesis' in window) {
  try {
    window.speechSynthesis.getVoices();
    window.speechSynthesis.addEventListener('voiceschanged', () => window.speechSynthesis.getVoices());
  } catch (_) {}
}
