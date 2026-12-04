/* Motor Saathi on-device parser, from github.com/Pseud0n1nja/motor-saathi (MIT, (c) 2026 Arpit Kumar).
   Copied unmodified from public/js/nlu.js for the live demo on this site. */
// Motor Saathi — on-device language understanding.
// Turns what a farmer says (Hindi, Marathi, English, code-mixed, Devanagari or
// romanized) into a small intent object. No network, no API key.
// Shared by the browser app and the Node tests.

// ---------- normalisation ----------

const DEV_DIGITS = '०१२३४५६७८९';

export function normalize(input) {
  let s = String(input || '').toLowerCase();
  s = s.normalize('NFD')
    .replace(/़/g, '')          // drop nukta: ड़ -> ड, ज़ -> ज
    .replace(/ँ/g, 'ं')    // chandrabindu -> anusvara: हाँ -> हां
    .normalize('NFC');
  s = s.replace(/[०-९]/g, (d) => String(DEV_DIGITS.indexOf(d)));
  s = s.replace(/(\d):(\d\d)/g, '$1h$2');                 // keep 5:30 intact
  s = s.replace(/(?<!\d)\.|\.(?!\d)/g, ' ');               // dots, but not 1.5
  s = s.replace(/[।॥,!?;:"“”'‘’()\[\]…\-–—]+/g, ' ');
  return s.replace(/\s+/g, ' ').trim();
}

const norm = (list) => list.map(normalize);

// ---------- lexicon ----------

const START = norm([
  'chalu kar', 'chalu karo', 'chalu', 'chala', 'chala de', 'chala do', 'chalao', 'chalana', 'chalaiye',
  'on kar', 'on karo', 'on', 'start', 'run', 'shuru', 'suru', 'suru kar', 'lav', 'laga', 'laga do', 'chalva',
  'चालू', 'चला', 'चला दे', 'चला दो', 'चलाओ', 'चलाना', 'चलाइए', 'चालू कर', 'शुरू', 'सुरू', 'सुरू कर',
  'लाव', 'लगा', 'लगा दो', 'ऑन', 'ऑन कर', 'चालव', 'चालवा', 'चालू करा', 'स्टार्ट', 'ਚਲਾ', 'ਚਾਲੂ',
]);
const STOP = norm([
  'band', 'band kar', 'band karo', 'bandh', 'off', 'stop', 'ruk', 'ruk ja', 'ruko', 'rok', 'rok do',
  'thamb', 'thamba', 'बंद', 'बंद कर', 'बंद करो', 'ऑफ', 'स्टॉप', 'रुक', 'रुक जा', 'रुको', 'रोक', 'रोको',
  'थांब', 'थांबा', 'ਬੰਦ',
]);
const YES = norm([
  'haan', 'haa', 'han', 'hanji', 'haanji', 'haan ji', 'theek', 'thik', 'theek hai', 'ok', 'okay', 'yes',
  'yeah', 'sahi', 'sahi hai', 'barobar', 'chalega', 'chalel', 'hoy', 'हां', 'हा', 'हांजी', 'ठीक', 'ठीक है',
  'ओके', 'सही', 'सही है', 'बरोबर', 'चलेगा', 'चालेल', 'होय', 'ਹਾਂ', 'ਹਾਂਜੀ',
]);
const YES_WEAK = norm(['ho', 'हो', 'ji', 'जी', 'ha']);  // only counts in short replies
const NO = norm([
  'nahi', 'nahin', 'nai', 'nako', 'naahi', 'no', 'mat', 'rehne do', 'rahne do', 'नहीं', 'नही', 'नको',
  'नाही', 'मत', 'रहने दो', 'ਨਹੀਂ',
]);
const NO_WEAK = norm(['na', 'ना']);
const STATUS_Q = norm([
  'kitna', 'kitni', 'kitne', 'kiti', 'how much', 'how long', 'status', 'kab', 'hai kya', 'aahe ka', 'ahe ka',
  'chal rahi', 'chalu aahe ka', 'कितना', 'कितनी', 'कितने', 'किती', 'कब', 'है क्या', 'आहे का', 'चल रही',
  'ਕਿੰਨਾ', 'ਕਿੰਨੀ',
]);
const RUNTIME_WORDS = norm(['kal', 'raat', 'yesterday', 'last night', 'ratri', 'कल', 'रात', 'काल', 'रात्री']);
const USUAL = norm([
  'roz ki tarah', 'roj ki tarah', 'hamesha ki tarah', 'rojachya sarkha', 'nehmi sarkha', 'same as usual',
  'as usual', 'usual', 'same as yesterday', 'kal jaisa', 'रोज की तरह', 'हमेशा की तरह', 'रोजच्यासारखं',
  'रोजच्या सारखं', 'नेहमीप्रमाणे', 'कल जैसा',
]);

const WATER = norm(['pani', 'paani', 'water', 'kuan', 'kua', 'well', 'vihir', 'level', 'पानी', 'पाणी', 'कुआं', 'कुएं', 'कुएँ', 'विहीर', 'विहिरीत', 'लेवल']);
const LOW = norm(['kam', 'kami', 'low', 'khatam', 'khali', 'empty', 'kam ho', 'कम', 'कमी', 'खत्म', 'खाली', 'संपलं', 'सूख']);
const TANK = norm(['tank', 'tanki', 'taki', 'pond', 'टंकी', 'टाकी', 'टैंक', 'शेततळे']);
const FULL = norm(['full', 'bhar', 'bhara', 'bhari', 'bharli', 'भर', 'भरा', 'भरी', 'भरली', 'भरेल', 'फुल', 'पूर्ण']);
const POWER = norm(['light', 'bijli', 'power', 'current', 'लाइट', 'लाईट', 'बिजली', 'करंट', 'वीज']);
const GONE = norm(['jaye', 'jaaye', 'gayi', 'gai', 'chali', 'cut', 'jaati', 'जाए', 'गई', 'गयी', 'चली', 'कट', 'गेली', 'गेलं', 'जाईल']);
const CALL = norm(['phone', 'call', 'bata', 'batana', 'sang', 'sanga', 'फोन', 'कॉल', 'बता', 'बताना', 'सांग', 'सांगा', 'कळव']);

const HOUR_UNITS = norm(['ghanta', 'ghante', 'ghanton', 'tas', 'taas', 'hour', 'hours', 'hr', 'hrs', 'घंटा', 'घंटे', 'घंटों', 'तास', 'ਘੰਟਾ', 'ਘੰਟੇ']);
const MIN_UNITS = norm(['minute', 'minutes', 'min', 'mins', 'minat', 'minit', 'मिनट', 'मिनिट', 'मिनिटं', 'मिनिटे', 'ਮਿੰਟ']);
const CLOCK = norm(['baje', 'bajey', 'vajta', 'vajata', 'oclock', 'o clock', 'बजे', 'वाजता', 'वाजले']);

const NUMBERS = Object.fromEntries(Object.entries({
  ek: 1, one: 1, a: 1, an: 1, एक: 1, do: 2, don: 2, two: 2, दो: 2, दोन: 2, teen: 3, tin: 3, three: 3, तीन: 3,
  char: 4, chaar: 4, four: 4, चार: 4, paanch: 5, panch: 5, pach: 5, five: 5, पांच: 5, पाच: 5,
  chhe: 6, chhah: 6, saha: 6, six: 6, छह: 6, छः: 6, सहा: 6, saat: 7, seven: 7, सात: 7, aath: 8, eight: 8, आठ: 8,
  nau: 9, nine: 9, नौ: 9, नऊ: 9, das: 10, daha: 10, ten: 10, दस: 10, दहा: 10, gyarah: 11, eleven: 11, ग्यारह: 11,
  barah: 12, twelve: 12, बारह: 12, pandrah: 15, pandhra: 15, fifteen: 15, पंद्रह: 15, पंधरा: 15,
  bees: 20, vees: 20, twenty: 20, बीस: 20, वीस: 20, pachees: 25, पच्चीस: 25, tees: 30, thirty: 30, तीस: 30,
  chalis: 40, forty: 40, चालीस: 40, चाळीस: 40, paintalis: 45, पैंतालीस: 45, pachas: 50, pannas: 50, fifty: 50,
  पचास: 50, पन्नास: 50, saath: 60, sixty: 60, साठ: 60, nabbe: 90, ninety: 90, नब्बे: 90,
}).map(([k, v]) => [normalize(k), v]));

const FRACTIONS = Object.fromEntries(Object.entries({
  dedh: 1.5, derh: 1.5, did: 1.5, deed: 1.5, डेढ: 1.5, देढ: 1.5, दीड: 1.5, dhai: 2.5, adhai: 2.5, adich: 2.5,
  ढाई: 2.5, अडीच: 2.5, aadha: 0.5, adha: 0.5, ardha: 0.5, half: 0.5, आधा: 0.5, अर्धा: 0.5, pauna: 0.75, पौना: 0.75,
}).map(([k, v]) => [normalize(k), v]));
const MOD_ADD = Object.fromEntries(Object.entries({
  sava: 0.25, sawa: 0.25, सवा: 0.25, saadhe: 0.5, sadhe: 0.5, saade: 0.5, साढे: 0.5, साडे: 0.5,
  paune: -0.25, पौने: -0.25,
}).map(([k, v]) => [normalize(k), v]));

const AM_WORDS = norm(['subah', 'savere', 'sakali', 'morning', 'am', 'सुबह', 'सवेरे', 'सकाळी']);
const PM_WORDS = norm(['shaam', 'sham', 'dopahar', 'dupari', 'evening', 'afternoon', 'pm', 'शाम', 'दोपहर', 'दुपारी', 'संध्याकाळी']);
const NIGHT_WORDS = norm(['raat', 'ratri', 'night', 'रात', 'रात्री']);

// language markers
const MR_MARK = new Set(norm([
  'आहे', 'झाला', 'झाली', 'झालं', 'झाले', 'तर', 'नको', 'पाणी', 'तास', 'किती', 'सकाळी', 'वाजता', 'दीड', 'अडीच',
  'दोन', 'सुरू', 'रात्री', 'करा', 'करू', 'नाही', 'कमी', 'विहीर', 'विहिरीत', 'टाकी', 'चालवा', 'चालव', 'बरोबर',
  'होय', 'लाव', 'थांब', 'थांबा', 'भरली', 'केली', 'काल', 'सांगा', 'ahe', 'aahe', 'zala', 'jhala', 'zali',
  'jhali', 'tar', 'nako', 'taas', 'tas', 'kiti', 'sakali', 'vajta', 'adich', 'don', 'suru', 'ratri',
  'kara', 'karu', 'naahi', 'kami', 'vihir', 'taki', 'chalva', 'barobar', 'hoy', 'lav', 'thamb', 'kal ratri',
]));
const HI_MARK = new Set(norm([
  'है', 'हैं', 'हां', 'नहीं', 'चला', 'दे', 'देना', 'दो', 'घंटा', 'घंटे', 'पानी', 'कम', 'तो', 'कितना', 'कितनी',
  'सुबह', 'बजे', 'डेढ', 'ढाई', 'अभी', 'रात', 'ठीक', 'करो', 'मत', 'गया', 'गई', 'जाए', 'hai', 'haan', 'nahi',
  'nahin', 'chala', 'de', 'dena', 'ghanta', 'ghante', 'paani', 'kam', 'toh', 'kitna', 'kitni', 'subah', 'baje',
  'dedh', 'dhai', 'abhi', 'raat', 'theek', 'karo', 'mat', 'gaya', 'gayi', 'jaye',
]));
const EN_MARK = new Set(norm([
  'start', 'stop', 'run', 'the', 'hour', 'hours', 'minutes', 'minute', 'yes', 'no', 'please', 'water', 'level',
  'how', 'much', 'long', 'turn', 'off', 'for', 'and', 'is', 'it', 'when', 'full', 'morning', 'evening', 'at',
  'yesterday', 'night', 'last', 'status', 'okay', 'what', 'did', 'was', 'motor', 'tank', 'well', 'low',
]));
// English words a Hindi or Marathi speaker uses all the time ("2 hours", "okay",
// "motor"). On their own they are not enough to switch Saathi to English.
const EN_WEAK = new Set(norm(['start', 'stop', 'please', 'hour', 'hours', 'minute', 'minutes', 'yes', 'no', 'okay', 'motor', 'tank', 'full', 'off', 'water', 'level', 'well', 'low']));
const EN_LOAN_DEV = new Set(norm(['ऑन', 'ऑफ', 'मोटर', 'टैंक', 'फुल', 'लेवल', 'स्टार्ट', 'स्टॉप', 'लाइट', 'लाईट', 'पंप', 'ओके', 'करंट']));

// ---------- helpers ----------

function findAll(padded, phrases) {
  const hits = [];
  for (const p of phrases) {
    let from = 0;
    const needle = ` ${p} `;
    for (;;) {
      const i = padded.indexOf(needle, from);
      if (i < 0) break;
      hits.push({ phrase: p, idx: i });
      from = i + 1;
    }
  }
  return hits.sort((a, b) => a.idx - b.idx);
}
const has = (padded, phrases) => findAll(padded, phrases).length > 0;

function readNumberBefore(tokens, j) {
  if (j < 0) return null;
  const t = tokens[j];
  let n = null;
  if (/^\d+(\.\d+)?$/.test(t)) n = parseFloat(t);
  else if (t in FRACTIONS) n = FRACTIONS[t];
  else if (t in NUMBERS) n = NUMBERS[t];
  if (n === null) return null;
  // "half an hour"
  if ((t === 'an' || t === 'a') && tokens[j - 1] === 'half') return { value: 0.5, start: j - 1 };
  // "one and a half hours"
  if (t === 'half' && tokens[j - 1] === 'a' && tokens[j - 2] === 'and') {
    const base = readNumberBefore(tokens, j - 3);
    if (base) return { value: base.value + 0.5, start: base.start };
  }
  // sava / saadhe / paune + number
  const mod = tokens[j - 1];
  if (mod in MOD_ADD && n >= 1) return { value: n + MOD_ADD[mod], start: j - 1 };
  return { value: n, start: j };
}

export function parseDuration(text) {
  const tokens = normalize(text).split(' ');
  let total = 0;
  let found = false;
  tokens.forEach((t, i) => {
    const isHour = HOUR_UNITS.includes(t);
    const isMin = MIN_UNITS.includes(t);
    if (!isHour && !isMin) return;
    const num = readNumberBefore(tokens, i - 1);
    // a clock time ("5 baje") is not a duration
    let value = num ? num.value : null;
    if (value === null && isHour && ['ghanta', 'घंटा', 'tas', 'तास', 'hour', 'taas'].includes(t)) value = 1;
    if (value === null) return;
    total += isHour ? value * 60 : value;
    found = true;
  });
  return found ? Math.round(total) : null;
}

export function parseClockTime(text) {
  const s = normalize(text);
  const tokens = s.split(' ');
  let hour = null;
  let minute = 0;
  const hm = s.match(/\b(\d{1,2})h(\d\d)\b/);
  if (hm) { hour = +hm[1]; minute = +hm[2]; }
  if (hour === null) {
    tokens.forEach((t, i) => {
      if (hour !== null || !CLOCK.includes(t)) return;
      const num = readNumberBefore(tokens, i - 1);
      if (!num) return;
      hour = Math.floor(num.value);
      minute = Math.round((num.value - hour) * 60);
    });
  }
  if (hour === null) {
    const m = s.match(/\b(\d{1,2})\s?(am|pm)\b/);
    if (m) hour = +m[1];
  }
  if (hour === null || hour > 23) return null;
  const padded = ` ${s} `;
  if (hour <= 12) {
    if (has(padded, PM_WORDS) && hour < 12) hour += 12;
    else if (has(padded, NIGHT_WORDS) && hour >= 7 && hour < 12) hour += 12;
    else if (has(padded, AM_WORDS) && hour === 12) hour = 0;
  }
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function detectLanguage(text, fallback = 'hi') {
  const raw = String(text || '');
  if (/[਀-੿]/.test(raw)) return { lang: 'pa', mixed: /[a-z]/i.test(raw) };
  const tokens = normalize(raw).split(' ');
  let mr = 0; let hi = 0; let en = 0; let enStrong = 0; let loan = 0;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    const pair = i + 1 < tokens.length ? `${t} ${tokens[i + 1]}` : '';
    if (MR_MARK.has(t) || MR_MARK.has(pair)) mr++;
    if (HI_MARK.has(t)) hi++;
    if (EN_MARK.has(t)) { en++; if (!EN_WEAK.has(t)) enStrong++; }
    if (EN_LOAN_DEV.has(t)) loan++;
  }
  const hasDev = /[ऀ-ॿ]/.test(raw);
  const hasLatin = /[a-z]/i.test(raw);
  let lang = fallback;
  // Switch to English only on real English ("start the motor"), not on a
  // number and a unit ("2 hours") that the recogniser wrote in English.
  const englishEnough = enStrong > 0 || en >= 3;
  if (!hasDev && englishEnough && en > Math.max(mr, hi)) lang = 'en';
  else if (mr > 0 && mr >= hi) lang = 'mr';
  else if (hi > 0) lang = 'hi';
  else if (englishEnough && !hasDev) lang = 'en';
  const mixed = lang !== 'en' && (en > 0 || loan > 0 || (hasDev && hasLatin));
  return { lang, mixed };
}

// ---------- main entry ----------

/**
 * @param {string} text   what the speech recogniser heard
 * @param {object} ctx    { lang } — the language we expect
 * @returns intent object
 */
export function understand(text, ctx = {}) {
  const s = normalize(text);
  const padded = ` ${s} `;
  const tokens = s ? s.split(' ') : [];
  const { lang, mixed } = detectLanguage(text, ctx.lang || 'hi');
  const cues = [];

  // conditions that belong to a plan ("stop when the water is low")
  const stopIf = [];
  const notifyIf = [];
  const water = findAll(padded, WATER);
  const tank = findAll(padded, TANK);
  const power = findAll(padded, POWER);
  const isQuestion = has(padded, STATUS_Q);
  let condStart = Infinity;
  if (!isQuestion && water.length && has(padded, LOW)) { stopIf.push('well_low'); condStart = Math.min(condStart, water[0].idx); }
  if (tank.length && has(padded, FULL)) { stopIf.push('tank_full'); condStart = Math.min(condStart, tank[0].idx); }
  if (power.length && has(padded, GONE) && has(padded, CALL)) { notifyIf.push('power_cut'); condStart = Math.min(condStart, power[0].idx); }

  const duration = parseDuration(text);
  const clock = parseClockTime(text);
  const usual = has(padded, USUAL);

  const starts = findAll(padded, START);
  // a "band kar" that comes after a condition word is part of the condition
  const stops = findAll(padded, STOP).filter((h) => !(h.idx > condStart));
  const short = tokens.length <= 3;
  const yes = findAll(padded, short ? [...YES, ...YES_WEAK] : YES);
  const no = findAll(padded, short ? [...NO, ...NO_WEAK] : NO);

  let intent = 'unknown';
  let confidence = 0.9;
  let contradiction = false;
  let statusTopic = null;

  if (isQuestion && !stops.length) {
    intent = 'status';
    if (water.length || tank.length) statusTopic = tank.length ? 'tank' : 'water';
    else if (has(padded, RUNTIME_WORDS)) statusTopic = 'runtime';
    else statusTopic = 'motor';
    cues.push('question');
  } else if (clock && (starts.length || no.length || usual)) {
    intent = 'schedule';
    cues.push('clock time');
  } else if (starts.length || stops.length) {
    const lastStart = starts.length ? starts[starts.length - 1].idx : -1;
    const lastStop = stops.length ? stops[stops.length - 1].idx : -1;
    contradiction = starts.length > 0 && stops.length > 0;
    // last instruction wins; "nahi" after a start also cancels it
    const lastNo = no.length ? no[no.length - 1].idx : -1;
    if (lastStop > lastStart) intent = 'stop';
    else if (lastNo > lastStart && !duration) { intent = 'stop'; contradiction = true; }
    else intent = 'start';
    cues.push(intent === 'stop' ? stops.at(-1)?.phrase || 'nahi' : starts.at(-1).phrase);
  } else if (usual) {
    intent = 'start';
    cues.push('usual');
  } else if (no.length) {
    intent = duration ? 'correct' : 'no';
    cues.push(no[0].phrase);
  } else if (yes.length) {
    intent = 'yes';
    cues.push(yes[0].phrase);
    if (!YES.includes(yes[0].phrase)) confidence = 0.75;
  } else if (duration) {
    intent = 'set_duration';
    confidence = 0.8;
  } else if (stopIf.length || notifyIf.length) {
    intent = 'set_condition';
    confidence = 0.75;
  } else {
    confidence = tokens.length ? 0.2 : 0;
  }

  return {
    intent,
    duration_min: duration,
    stop_if: stopIf,
    notify_if: notifyIf,
    schedule_at: intent === 'schedule' ? clock : null,
    use_usual: usual,
    status_topic: statusTopic,
    contradiction,
    lang,
    mixed,
    confidence,
    cues,
    text: String(text || ''),
  };
}
