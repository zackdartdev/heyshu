/**
 * Wake phrase matcher for the experimental "Ei Shu". Whisper transcribes short speech segments;
 * this decides whether a segment starts with the wake phrase and returns what came after it.
 * The greeting is required ("ei/hey/oi/e aí" + "shu"), so "chuva", "shopping" or a sentence that
 * merely mentions Shu never wake her.
 */
const GREETING = '(?:ei|hei|hey|hay|oi|ê|e\\s*a[ií]|a[ií])';
const NAME = '(?:shu|xu|chu|shoo|shoe|show|xou|chou|shuu|shu{2,})';
const WAKE = new RegExp(`^\\s*${GREETING}[\\s,.!?-]*${NAME}(?![a-zà-ú])[\\s,.!?-]*`, 'i');

// Whisper often fuses "Ei Shu" into one word ("Eixo", "Aixo", "Eishu"); accepted only at the start.
const FUSED = /^\s*(?:h?ei[xs]h?[ou]|aix[ou]|eish[uo]|hey?shu)(?![a-zà-ú])[\s,.!?-]*/i;

function matchesWake(text) {
  const m = WAKE.exec(String(text || '')) || FUSED.exec(String(text || ''));
  if (!m) return { matched: false, rest: '' };
  return { matched: true, rest: String(text).slice(m[0].length).trim() };
}

module.exports = { matchesWake };
