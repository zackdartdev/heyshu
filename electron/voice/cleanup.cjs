/**
 * Light, deterministic cleanup for dictated text: spoken punctuation, filler words at the start,
 * capitalisation. Runs on every dictation; it never invents words.
 */
const SPOKEN = {
  'pt-BR': [
    [/\s*\bnovo par[aá]grafo\b\s*/gi, '\n\n'],
    [/\s*\bnova linha\b\s*/gi, '\n'],
    [/\s*\bponto de interroga[cç][aã]o\b/gi, '?'],
    [/\s*\bponto de exclama[cç][aã]o\b/gi, '!'],
    [/\s*\bponto e v[ií]rgula\b/gi, ';'],
    [/\s*\bdois pontos\b/gi, ':'],
    [/\s*\bponto final\b/gi, '.'],
    [/\s*\bv[ií]rgula\b/gi, ','],
  ],
  en: [
    [/\s*\bnew paragraph\b\s*/gi, '\n\n'],
    [/\s*\bnew line\b\s*/gi, '\n'],
    [/\s*\bquestion mark\b/gi, '?'],
    [/\s*\bexclamation (?:mark|point)\b/gi, '!'],
    [/\s*\bsemicolon\b/gi, ';'],
    [/\s*\bcolon\b/gi, ':'],
    [/\s*\b(?:full stop|period)\b/gi, '.'],
    [/\s*\bcomma\b/gi, ','],
  ],
};

const FILLERS = {
  'pt-BR': /^(?:\s*(?:é+|eh+|hum+|hmm+|ah+|tipo assim|então tipo)[\s.,…]*)+/i,
  en: /^(?:\s*(?:uh+|um+|hmm+|er+|like)[\s.,…]*)+/i,
};

function capitalise(text) {
  return text.replace(/(^|[.!?]\s+|\n+)(\p{Ll})/gu, (_m, pre, ch) => pre + ch.toUpperCase());
}

function cleanDictation(raw, lang = 'pt-BR') {
  const l = lang === 'en' ? 'en' : 'pt-BR';
  let text = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!text) return '';
  text = text.replace(FILLERS[l], '');
  for (const [re, rep] of SPOKEN[l]) text = text.replace(re, rep);
  text = text
    .replace(/[ \t]+([,.;:!?])/g, '$1')
    // Whisper adds its own period after a spoken one ("ponto final." -> "..")
    .replace(/([.!?;:])\.+/g, '$1')
    .replace(/,\.(?=\s|$)/g, '.')
    .replace(/([,.;:!?])(?=[^\s\n,.;:!?])/g, '$1 ')
    .replace(/[ \t]*\n[ \t]*/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
  return capitalise(text);
}

module.exports = { cleanDictation };
