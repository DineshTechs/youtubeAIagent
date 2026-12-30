// Checks the app can do by itself, with no AI (30 Dec 2026): Devanagari matra order,
// punctuation, too many English words, repeated words, phrases and sentences, very long
// sentences and length against the word budget. Grammar that needs understanding (gender,
// verb forms, natural phrasing) is left to the AI language critic (see engine.js).
import {countWords} from './durations.js';

const DEVANAGARI_LANGS = new Set(['hi', 'mr']);
const DEV_LETTER = /[\u0900-\u097F]/u;
const LATIN_WORD = /[A-Za-z][A-Za-z'’-]*/g;
// English words that are normal in spoken Hindi (Latin spelling is still flagged once per
// story as a style note, since the narration should be in Devanagari).
const COMMON_EN = new Set(['ok', 'okay', 'sorry', 'thanks', 'phone', 'mobile', 'office', 'boss', 'hello', 'bye', 'please', 'tv', 'bus', 'taxi', 'doctor', 'police', 'school', 'college', 'exam', 'online', 'wifi', 'whatsapp', 'instagram', 'youtube', 'facebook', 'email', 'laptop', 'computer', 'app', 'ai']);
// Hindi words that are wrong when said twice in a row (natural pairs like धीरे-धीरे are fine).
const NO_DOUBLE = new Set(['है', 'हैं', 'था', 'थी', 'थे', 'के', 'की', 'का', 'में', 'ने', 'को', 'से', 'और', 'पर', 'भी', 'तो', 'कि', 'ही', 'नहीं', 'the', 'a', 'an', 'and', 'is', 'was', 'to', 'of', 'in']);

export function splitSentences(text = '') {
  return String(text).replace(/\s+/g, ' ').split(/(?<=[।॥?!.]["”’']?)\s+/u).map(s => s.trim()).filter(s => countWords(s) > 0);
}
const norm = s => String(s).toLowerCase().replace(/[।॥.,!?;:"“”'‘’()\[\]—–-]/g, ' ').replace(/\s+/g, ' ').trim();
const words = s => norm(s).split(' ').filter(Boolean);
const sample = s => (s.length > 70 ? `${s.slice(0, 70)}…` : s);

export function hindiChecks({paragraphs = [], hook = '', language = 'hi', budget = null} = {}) {
  const script = paragraphs.join('\n\n');
  const issues = [];
  const add = (type, severity, message, text = '') => { if (issues.length < 60) issues.push({type, severity, message, ...(text ? {text: sample(text)} : {})}); };
  const sentences = splitSentences(script);
  const wordList = words(script);
  const total = countWords(script);

  if (DEVANAGARI_LANGS.has(language)) {
    const letters = script.match(/\p{L}/gu) || [];
    const dev = letters.filter(ch => DEV_LETTER.test(ch)).length;
    const ratio = letters.length ? dev / letters.length : 0;
    if (letters.length && ratio < 0.85) add('script', 'error', `Only ${Math.round(ratio * 100)}% of the letters are Devanagari; write the narration in Devanagari.`);
    const latin = script.match(LATIN_WORD) || [];
    const unusual = [...new Set(latin.filter(w => !COMMON_EN.has(w.toLowerCase())))];
    if (latin.length && latin.length / Math.max(1, total) > 0.03) add('english', 'warning', `${latin.length} English words in Latin letters (${[...new Set(latin)].slice(0, 6).join(', ')}); write them in Devanagari or use Hindi words.`);
    else if (unusual.length) add('english', 'warning', `English in Latin letters: ${unusual.slice(0, 6).join(', ')}. In Hindi narration, write it in Devanagari (e.g. फ़ोन) or use a Hindi word.`);
    // Matra order: a vowel sign cannot start a word, follow another vowel sign, or follow a halant.
    const bad = [
      [/(^|[\s"“'(—–-])[\u093E-\u094C\u0962\u0963\u0901-\u0903\u094D]/u, 'A word starts with a matra or sign'],
      [/[\u093E-\u094C][\u093E-\u094C]/u, 'Two matras in a row'],
      [/\u094D[\u093E-\u094C]/u, 'A halant (्) followed by a matra'],
      [/[\u093E-\u094C]\u093C/u, 'A nukta (़) after a matra'],
      [/([\u0901-\u0903])\1/u, 'The same bindu/visarga twice']
    ];
    for (const s of sentences) for (const [re, what] of bad) if (re.test(s)) add('matra', 'error', `${what}: check the spelling.`, s);
    // Punctuation.
    for (const p of paragraphs) {
      if (/[\u0900-\u097F]\s*\.(?=\s|$)/u.test(p) && !/\d\.\d/.test(p)) add('punctuation', 'warning', 'A Hindi sentence ends with "." — use "।" (purna viram).', p.match(/[^।?!]*[\u0900-\u097F]\s*\.(?=\s|$)/u)?.[0] || p);
      if (!/[।॥?!.…"”']\s*$/u.test(p.trim())) add('punctuation', 'warning', 'A paragraph does not end with "।", "?" or "!".', p.slice(-60));
    }
    if (/\s[।?!,]/u.test(script)) add('punctuation', 'warning', 'A space before "।", "?", "!" or ",".', script.match(/\S*\s[।?!,]/u)?.[0] || '');
    if (/।\s*।|[!?]{3,}/u.test(script)) add('punctuation', 'warning', 'Repeated punctuation (।। or !!!).');
    if (/[0-9]/.test(script) && /[\u0966-\u096F]/u.test(script)) add('punctuation', 'warning', 'Both 0-9 and ०-९ digits are used; pick one.');
  }

  // A short hook (30 Dec 2026): a long first line makes the opening scene drag.
  const hookWords = countWords(hook);
  if (hookWords > 15) add('hook', 'error', `The hook is ${hookWords} words; keep the first line to 15 words or fewer.`, hook);
  const squash = t => String(t || '').replace(/[।॥.,!?;:"“”'‘’()\[\]—–\s-]/g, '');
  const h = squash(hook);
  if (h && paragraphs.length && !squash(paragraphs[0]).startsWith(h.slice(0, Math.max(8, Math.floor(h.length * 0.8))))) add('hook', 'error', 'The narration does not open with the hook; the first words the viewer hears must be the hook.', paragraphs[0]);
  // Words said twice in a row.
  for (let i = 1; i < wordList.length; i++) if (wordList[i] === wordList[i - 1] && NO_DOUBLE.has(wordList[i])) add('repetition', 'error', `"${wordList[i]} ${wordList[i]}" — a word repeated by mistake.`);
  // The same sentence twice in a row is always an error; anywhere else it is allowed only
  // for the hook coming back at the end (the hook may repeat, but not consecutively).
  const hookN = norm(hook);
  for (let i = 0; i < sentences.length; i++) {
    const a = norm(sentences[i]);
    if (!a) continue;
    if (i > 0 && a === norm(sentences[i - 1])) add('repetition', 'error', 'The same sentence twice in a row.', sentences[i]);
    else if (i > 1 && sentences.slice(0, i - 1).some(s => norm(s) === a) && !(hookN && (a.includes(hookN) || hookN.includes(a)))) add('repetition', 'warning', 'This sentence is said twice in the story.', sentences[i]);
  }
  // A phrase of 5+ words used twice (outside the hook).
  const grams = new Map();
  for (let i = 0; i + 5 <= wordList.length; i++) { const g = wordList.slice(i, i + 5).join(' '); grams.set(g, (grams.get(g) || 0) + 1); }
  const repeated = [...grams].filter(([g, n]) => n > 1 && !(hookN && hookN.includes(g)));
  if (repeated.length) add('repetition', 'warning', `Repeated phrase: "${repeated[0][0]}"${repeated.length > 1 ? ` (+${repeated.length - 1} more)` : ''}.`);
  // Three or more sentences starting with the same word.
  const openers = new Map();
  for (const s of sentences) { const w = words(s)[0]; if (w) openers.set(w, (openers.get(w) || 0) + 1); }
  for (const [w, n] of openers) if (n >= 3 && sentences.length >= 6) add('repetition', 'warning', `${n} sentences start with "${w}"; vary the openings.`);
  // Very long sentences are hard to follow when spoken.
  for (const s of sentences) if (countWords(s) > 28) add('pacing', 'warning', `A ${countWords(s)}-word sentence; split it so it is easy to follow by ear.`, s);
  // Length against the time.
  if (budget) {
    if (total < budget.min) add('length', 'warning', `${total} words is short for ${budget.seconds} s (about ${budget.target} at ${budget.wpm} words a minute).`);
    if (total > budget.max) add('length', 'error', `${total} words is too long for ${budget.seconds} s (at most about ${budget.max} at ${budget.wpm} words a minute).`);
  }
  return {issues, stats: {words: total, sentences: sentences.length, paragraphs: paragraphs.length}, errors: issues.filter(i => i.severity === 'error').length, warnings: issues.filter(i => i.severity === 'warning').length};
}
