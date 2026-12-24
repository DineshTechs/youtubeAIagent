// Search-first titles (24 Dec 2026): people find muhavare / lokoktiyan / idioms / sayings
// by typing the phrase itself ("अधजल गगरी छलकत जाय का अर्थ"). When a video explains one
// such phrase, the script AI returns it as `searchPhrase` and the title must contain it
// word for word. Every later step that rewrites the title (YouTube skills, upload SEO,
// upload) goes through ensurePhraseInTitle, so the phrase is never lost.

export const MAX_TITLE = 100;

export function searchTitleDirective() {
  return 'TITLE FOR SEARCH: viewers find these videos by searching the exact phrase. If the video explains one specific muhavra (मुहावरा), lokokti (लोकोक्ति), proverb, idiom, saying, quote or term, '
    + 'the title MUST contain that exact phrase word for word, spelled the way people write it, at the start of the title, followed by what people search with it (Hindi: "का अर्थ" or "का मतलब"; English: "meaning"), '
    + 'e.g. "अधजल गगरी छलकत जाय का अर्थ | …". Also return that exact phrase, without quotes or extra words, as a top-level JSON field "searchPhrase". '
    + 'If the video is not about one specific phrase or term, return "searchPhrase": "".';
}

const norm = t => String(t || '').toLowerCase().normalize('NFC').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();

// The phrase as returned by the AI: no quotes, no "का अर्थ"/"meaning", short.
export function cleanSearchPhrase(v) {
  const ends = s => s.replace(/^["'“”‘’«»「」]+|["'“”‘’«»「」.।!?,:;|–—-]+$/gu, '').trim();
  let p = ends(String(v ?? '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim());
  p = ends(p.replace(/\s+(?:का|की|के)\s+(?:अर्थ|मतलब)$/u, '').replace(/\s+(?:ka|ki)\s+(?:arth|matlab)$/i, '').replace(/\s+meaning$/i, ''));
  if (p.length < 3 || p.length > 70 || p.split(' ').length > 12) return '';
  return p;
}

const meaningWord = (phrase, language = '') =>
  /[\u0900-\u097F]/.test(phrase) ? 'का अर्थ' : /hindi|hinglish/i.test(language) ? 'ka matlab' : 'meaning';

// Puts the phrase at the start of the title when the title does not already contain it.
export function ensurePhraseInTitle(title, phrase, language = '') {
  const t = String(title || '').replace(/\s+/g, ' ').trim();
  const p = cleanSearchPhrase(phrase);
  if (!p) return {title: t, changed: false};
  if (norm(t).includes(norm(p))) return {title: t, changed: false};
  const mentionsMeaning = /अर्थ|मतलब|meaning|matlab|arth/i.test(t);
  const head = mentionsMeaning ? p : `${p} ${meaningWord(p, language)}`;
  if (!t) return {title: head.slice(0, MAX_TITLE), changed: true};
  let out = `${head} | ${t}`;
  if (out.length > MAX_TITLE) {
    // Keep the phrase whole; shorten the rest at a word boundary.
    const room = MAX_TITLE - head.length - 3;
    const rest = room > 10 ? t.slice(0, room + 1).replace(/\s+\S*$/, '').replace(/[\s|,:;–—-]+$/, '') : '';
    out = rest ? `${head} | ${rest}` : head.slice(0, MAX_TITLE);
  }
  return {title: out, changed: true};
}
