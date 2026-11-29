// Word-by-word captions: 2–4 words on screen at a time, the word being spoken is
// highlighted in the channel colour (karaoke style). Written as an ASS file that
// libass draws (it shapes Hindi correctly).
//
// Timing: each scene's own audio length is known; inside a scene, words get time in
// proportion to their length, with small extra pauses after commas and full stops.
// Speech starts after the lead-in pause on scene 1.
import {assColor} from './engagement.js';

const assTime = s => {
  const cs = Math.max(0, Math.round(Number(s || 0) * 100));
  const h = Math.floor(cs / 360000), m = Math.floor(cs / 6000) % 60, sec = Math.floor(cs / 100) % 60, c = cs % 100;
  return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${String(c).padStart(2, '0')}`;
};
const clean = t => String(t || '').replace(/[{}\\]/g, '').replace(/\s+/g, ' ').trim();
const letters = w => Array.from(String(w).replace(/[^\p{L}\p{M}\p{N}]/gu, '')).length || 1;
const pauseAfter = w => (/[.!?।॥]["”’')]*$/u.test(w) ? 2.2 : /[,;:—–-]["”’')]*$/u.test(w) ? 1.0 : 0);

// → [{word, start, end}] for one scene.
export function timeWords(text, start, duration, {leadIn = 0, tail = 0.15} = {}) {
  const words = clean(text).split(' ').filter(Boolean);
  if (!words.length) return [];
  const speechStart = start + Math.max(0, leadIn);
  const speechEnd = Math.max(speechStart + 0.2, start + duration - tail);
  const weights = words.map(w => letters(w) + 1.5);           // + a little per word for the gap between words
  const pauses = words.map(pauseAfter);
  const total = weights.reduce((a, b) => a + b, 0) + pauses.reduce((a, b) => a + b, 0);
  const unit = (speechEnd - speechStart) / total;
  let t = speechStart; const out = [];
  words.forEach((w, i) => { const d = weights[i] * unit; out.push({word: w, start: t, end: t + d}); t += d + pauses[i] * unit; });
  return out;
}

// Group into lines of up to `max` words, breaking after punctuation and keeping each
// line short enough to read at a glance.
export function chunkWords(words, {max = 3, maxChars = 22} = {}) {
  const chunks = []; let cur = [];
  for (const w of words) {
    const len = cur.reduce((a, x) => a + Array.from(x.word).length + 1, 0) + Array.from(w.word).length;
    if (cur.length && (cur.length >= max || len > maxChars)) { chunks.push(cur); cur = []; }
    cur.push(w);
    if (pauseAfter(w.word) >= 1) { chunks.push(cur); cur = []; }
  }
  if (cur.length) chunks.push(cur);
  return chunks;
}

export function wordCaptionsAss({scenes = [], durations = [], width = 1080, height = 1920, fontName = 'Poppins Medium', fontSizePx = 38, position = 'bottom', offsetPct = 7, highlight = '#FFD400', leadIn = 0, maxWords = 3}) {
  const fs = Math.round(Math.max(48, Math.min(110, Number(fontSizePx || 38) * 1.9)) * width / 1080);
  const align = position === 'top' ? 8 : position === 'center' ? 5 : 2;
  const marginV = position === 'center' ? 0 : Math.round(Math.max(2, Math.min(40, Number(offsetPct) || 7)) / 100 * height);
  const hl = assColor(highlight);
  const lines = [];
  let cursor = 0;
  scenes.forEach((sc, i) => {
    const dur = Number(durations[i] || 0);
    const words = timeWords(sc?.narration || '', cursor, dur, {leadIn: i === 0 ? leadIn : 0});
    for (const chunk of chunkWords(words, {max: maxWords})) {
      const chunkEnd = chunk[chunk.length - 1].end;
      chunk.forEach((w, k) => {
        // Show the whole line; the spoken word is coloured and a little bigger.
        const text = chunk.map((x, j) => (j === k ? `{\\c${hl}\\fscx112\\fscy112}${x.word}{\\r}` : x.word)).join(' ');
        const end = k === chunk.length - 1 ? chunkEnd + 0.08 : chunk[k + 1].start;
        lines.push(`Dialogue: 0,${assTime(w.start)},${assTime(Math.max(w.start + 0.05, end))},Word,,0,0,0,,${text}`);
      });
    }
    cursor += dur;
  });
  if (!lines.length) return '';
  const font = String(fontName || 'Poppins Medium').replace(/[,\r\n]/g, ' ');
  return `[Script Info]
ScriptType: v4.00+
PlayResX: ${width}
PlayResY: ${height}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Word,${font},${fs},&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,1,0,0,0,100,100,0,0,1,${Math.max(3, Math.round(fs * 0.07))},${Math.round(fs * 0.04)},${align},${Math.round(width * 0.07)},${Math.round(width * 0.07)},${marginV},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${lines.join('\n')}
`;
}
