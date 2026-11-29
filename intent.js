// Turns a spoken sentence (Hindi, Hinglish or English) into an intent.
// ponytail: keyword matching over 4 phone tasks. Swap for an LLM / NLU call when the task list outgrows regexes.

const TOPICS = {
  brightness: /bright|ब्राइट|roshni|रोशनी|रौशनी|chamak|चमक|ujala|उजाला/,
  font: /font|फॉन्ट|फोंट|aksh?ar|अक्षर|likha|लिखा|text|टेक्स्ट|letter|लेटर/,
  wifi: /wi-?\s?fi|वा[ईइ]-?\s?फा[ईइ]|internet|इंटरनेट|\bnet\b|नेट/,
  volume: /volume|वॉल्यूम|वाल्यूम|awaa?[zj]|आवाज|ghanti|घंटी|ring|रिंग|sound|साउंड/,
};

const DIRS = {
  down: /\bkam\b|कम|ghat|घट|dheem|धीम|halk|हल्क|chh?ot|छोट|\blow|reduce|decrease|less|small|\bdim|\bband\b|बंद|\boff\b|ऑफ|quiet|mute/g,
  up: /zyada|jyada|ज्यादा|badh|बढ|\bbad[aei]\b|बड|tez|तेज|increase|more|high|large|big|chalu|चालू|\bon\b|ऑन|shuru|शुरू|loud|raise|\bup\b|jala|जला|khol|खोल/g,
};

// What people most likely mean when they name the thing but not the direction.
const DEFAULT_DIR = { brightness: 'down', font: 'up', wifi: 'up', volume: 'up' };

const COMMANDS = {
  repeat: /dobara|दोबारा|phir se|फिर से|again|repeat|kya kaha|क्या कहा/,
  pause: /ruk|रुक|wait|thahr|ठहर|ek minute|एक मिनट/,
  resume: /aage|आगे|chalo|चलो|continue|\bnext\b/,
  stop: /rehne do|रहने दो|cancel|कैंसिल|\bstop\b|स्टॉप|chhod|छोड/,
  auto: /(aap|tum|khud)\s*(hi\s*)?kar|(आप|तुम|खुद)\s*(ही\s*)?कर|do it for me|you do/,
};

// Words that mark a follow-up to the previous task: "aur bada karo", "thoda kam", "even bigger".
const FOLLOW_UP = /\baur\b|और|\bthod[ai]\b|थोड|\bzara\b|जरा|\bmore\b|\beven\b|\bbit\b/;

// Chrome returns Devanagari with or without nukta dots (ज़ vs ज); strip them so one pattern matches both.
const normalize = (s) => s.toLowerCase().normalize('NFD').replace(/़/g, '');

function direction(text) {
  // ponytail: if both directions are mentioned ("bahut tez hai, kam karo") the last one wins,
  // because Hindi puts the verb at the end. Wrong for some word orders; an LLM fixes that.
  let best = null, at = -1;
  for (const [dir, re] of Object.entries(DIRS)) {
    for (const m of text.matchAll(re)) if (m.index > at) { at = m.index; best = dir; }
  }
  return best;
}

/** @returns {{topic:string,dir:'up'|'down'}|{command:string}|null} */
export function parse(raw, lastTopic = null) {
  const text = normalize(raw);
  const dir = direction(text);
  const topic = Object.keys(TOPICS).find((t) => TOPICS[t].test(text));
  if (topic) return { topic, dir: dir || DEFAULT_DIR[topic] };
  const command = Object.keys(COMMANDS).find((c) => COMMANDS[c].test(text));
  if (command) return { command };
  // "aur bada karo" right after a font task means the font again. Without a follow-up word it does not:
  // "bluetooth on karo" names something we do not support, and must not be mistaken for the last topic.
  if (dir && lastTopic && FOLLOW_UP.test(text)) return { topic: lastTopic, dir };
  return null;
}
