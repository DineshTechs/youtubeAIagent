import {scoreHook,startsWithOverusedOpener} from './retention.js';
function normalizeForCompare(value) {
  return String(value || '')
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function hookMatchesLanguage(hook, language) {
  const lang = String(language || '').toLowerCase();
  if (lang.startsWith('hindi')) return /[\u0900-\u097f]/u.test(hook);
  if (lang.startsWith('english')) return /[a-z]/i.test(hook) && !/[\u0900-\u097f]/u.test(hook);
  return true;
}

// The spoken hook must be whole sentences. It used to be cut at 240 characters,
// which could stop the opening line mid-word. Now labels/quotes are removed and a
// long hook keeps only the complete sentences that fit (never half a sentence).
export const HOOK_MAX_CHARS = 280;
export function cleanHook(value, max = HOOK_MAX_CHARS) {
  let h = String(value || '').replace(/\s+/g, ' ').trim()
    .replace(/^(?:\*\*)?(?:hook|opening hook|option)\s*(?:#?\d+)?\s*(?:\([^)]{0,40}\))?\s*[:\-–—]\s*/i, '')
    .replace(/^["“”'‘’]+|["“”'‘’]+$/g, '').replace(/\*\*/g, '').trim();
  if (h.length <= max) return h;
  const sentences = h.match(/[^.!?।]+[.!?।]+["”’']?|[^.!?।]+$/gu) || [h];
  let out = '';
  for (const s of sentences.map(x => x.trim())) {
    if (!out) { out = s; continue; }           // always keep the whole first sentence
    if ((out + ' ' + s).length > max) break;
    out += ' ' + s;
  }
  return out;
}

export const OPENING_VISUAL_CUE = 'Opening shot: make the first frame immediately striking and curiosity-provoking, showing the first scene\'s narrated action clearly.';

/**
 * Make the story's hook part of the actual spoken opening, not just metadata.
 * This is called before visual planning, image generation, TTS and script QA.
 */
export function applyOpeningHook(story, language = 'English') {
  if (!story || !Array.isArray(story.scenes) || story.scenes.length === 0) {
    return { applied: false, reason: 'No story scenes are available.' };
  }

  const hook = cleanHook(story.hook);
  if (hook && hook !== String(story.hook || '').trim()) story.hook = hook;
  if (!hook) return { applied: false, reason: 'Story hook is empty.' };
  if (!hookMatchesLanguage(hook, language)) {
    return { applied: false, reason: `Hook language does not match ${language}.` };
  }

  const firstScene = story.scenes[0];
  const narration = String(firstScene?.narration || '').replace(/\s+/g, ' ').trim();
  const normalizedHook = normalizeForCompare(hook);
  const normalizedNarration = normalizeForCompare(narration);
  const exactlyIncluded = Boolean(normalizedNarration) && (normalizedNarration.includes(normalizedHook)
    || normalizedHook.includes(normalizedNarration));
  // The narration may already say the hook in other words, in scene 1 or at the start
  // of scene 2 ("धनानंद ने मुझे अपमानित किया" vs scene 2 "धनानंद ने मेरा अपमान किया था").
  // Adding the hook then made the video say the same line twice.
  const reworded = !exactlyIncluded && hookAlreadySaid(hook, story.scenes);
  const alreadyIncluded = exactlyIncluded || reworded;

  // Scene 1 is only a fragment of the hook (e.g. "मुसीबत में दोस्त" for "मुसीबत में दोस्त
  // की परीक्षा होती है"): say the full hook instead of the fragment.
  if (normalizedNarration && normalizedHook.includes(normalizedNarration) && normalizedNarration.length < normalizedHook.length) {
    firstScene.narration = hook;
  }
  if (!alreadyIncluded) {
    firstScene.narration = narration
      ? `${hook}${/[.!?।]$/u.test(hook) ? ' ' : '. '}${narration}`
      : hook;
    // The narration often already opens with the same line ("क्या आप जानते हैं?"),
    // which made the video say it twice. Keep only one copy.
    firstScene.narration = removeRepeatedOpening(firstScene.narration).text;
  }
  if (typeof story.script === 'string') {
    const normalizedScript = normalizeForCompare(story.script);
    if (!reworded && !normalizedScript.includes(normalizedHook)) {
      story.script = `${hook}${/[.!?।]$/u.test(hook) ? ' ' : '. '}${story.script.trim()}`.trim();
    }
  }

  // Ask for a striking opening shot WITHOUT putting the hook's words into the
  // image description: image models draw quoted/spoken sentences as lettering
  // (V1.7.0 bug: FLUX rendered "Hook text ..." and the Hindi hook on scene 1).
  // The hook itself is delivered by narration and subtitles.
  const visualPrompt = String(firstScene.visualPrompt || '').trim();
  if (!visualPrompt.includes(OPENING_VISUAL_CUE)) {
    firstScene.visualPrompt = [visualPrompt, OPENING_VISUAL_CUE].filter(Boolean).join('\n').slice(0, 1800);
  }

  const pipelineData = story.pipelineData && typeof story.pipelineData === 'object'
    ? story.pipelineData
    : {};
  story.pipelineData = {
    ...pipelineData,
    openingRetention: {
      version: 1,
      hookAppliedToNarration: !alreadyIncluded,
      hookAlreadySaidInOtherWords: reworded,
      hookText: hook,
      sceneNumber: Number(firstScene.sceneNumber) || 1,
      language,
      preparedAt: new Date().toISOString()
    }
  };

  return {
    applied: true,
    inserted: !alreadyIncluded,
    reworded,
    hook,
    sceneNumber: Number(firstScene.sceneNumber) || 1
  };
}

// ---- Choosing the opening hook ---------------------------------------------
// The YouTube "yt-script" skill writes hooks from the topic alone, so its hook can be
// short or about something the narration never says. It replaces the story's own hook
// only when it is in the right language, long enough and clearly about this story.
const STOP=new Set(('the a an and or but of to in on at for with from by is are was were be been it this that these those you your we our they their he she his her i me my not no yes do does did have has had will would can could should what why how when where who which there here than then so just very more most also into about over out up down if as one all any some each ' +
  'और या है हैं था थी थे हो होता होती होते के का की को में से पर भी तो ही यह वह ये वो इस उस इन उन एक कि जो क्या क्यों कैसे कब कहाँ कौन नहीं ना हाँ मैं हम आप तुम उनका उसका अपना अपनी अपने लिए साथ तक बहुत अब फिर कुछ सब कर करना करते करती किया गया गई गए रहा रही रहे जब तब').split(/\s+/));
export function contentWords(text){
  return new Set(String(text||'').toLowerCase().normalize('NFC').split(/[^\p{L}\p{M}\p{N}]+/u).filter(w=>w&&!STOP.has(w)&&(/[\u0900-\u097f]/u.test(w)?w.length>=2:w.length>=3)));
}
export function hookFit(hook,narration){
  const h=contentWords(hook),n=contentWords(narration);
  const shared=[...h].filter(w=>n.has(w));
  return {words:String(hook||'').trim().split(/\s+/).filter(Boolean).length,shared:shared.length,ratio:h.size?shared.length/h.size:0};
}
export const MIN_HOOK_WORDS=6;
// Same word, allowing Hindi/English endings (अपमान / अपमानित, betray / betrayed).
const sameWord=(a,b)=>a===b||(Math.min(a.length,b.length)>=3&&(a.startsWith(b)||b.startsWith(a)));
// True when a sentence says the hook again in other words: at least 3 of the hook's
// content words appear in that one sentence, and they are at least 60% of the hook's
// content words, or at least half of both the hook's and the sentence's (26 Dec 2026:
// "अपमान का असली बदला शोर नहीं, सफलता से मिलता है" + "अपमान का बदला सिर्फ शोर मचाना नहीं होता"
// shared 3 of 6 words each, was missed, and scene 1 said the same thing twice).
export function restatesHook(hook,sentence){
  const h=[...contentWords(hook)],s=[...contentWords(sentence)];
  if(h.length<3||!s.length)return false;
  const shared=h.filter(w=>s.some(x=>sameWord(w,x))).length;
  return shared>=3&&(shared/h.length>=0.6||(shared/h.length>=0.5&&shared/s.length>=0.5));
}
// The opening viewers hear first: every sentence of scene 1 plus the first of scene 2.
function hookAlreadySaid(hook,scenes=[]){
  const opening=[...splitSentences(scenes[0]?.narration),...splitSentences(scenes[1]?.narration).slice(0,1)];
  return opening.some(s=>restatesHook(hook,s));
}
// Rank every candidate (story hook, YouTube-skill hook and its alternatives) and keep
// the best one that is in the right language, long enough and about this story.
// With avoidOverused, openings like "क्या आप जानते हैं" / "Did you know" lose points.
export function chooseHook({original,optimized,alternatives=[],story,language='English',avoidOverused=false}){
  const base=chooseHookPair({original,optimized,story,language});
  if(!avoidOverused&&!alternatives.length)return base;
  const narration=(story?.scenes||[]).map(sc=>sc?.narration||'').join(' ');
  const lang=String(language).toLowerCase();
  const rightLanguage=t=>(!lang.startsWith('hindi')||/[\u0900-\u097f]/u.test(t))&&(!lang.startsWith('english')||(/[a-z]/i.test(t)&&!/[\u0900-\u097f]/u.test(t)));
  const ok=t=>{const f=hookFit(t,narration);return t&&rightLanguage(t)&&f.words>=MIN_HOOK_WORDS&&f.shared>=2&&f.ratio>=0.3;};
  const pool=[{hook:base.hook,source:base.source},{hook:cleanHook(original),source:'story'},{hook:cleanHook(optimized),source:'optimized'},...alternatives.map(a=>({hook:cleanHook(typeof a==='string'?a:(a?.text||a?.hook||'')),source:'alternative'}))]
    .filter((c,i,arr)=>c.hook&&arr.findIndex(d=>d.hook===c.hook)===i&&(c.hook===base.hook||ok(c.hook)));
  const score=c=>scoreHook(c.hook,{narration,contentWords})-(avoidOverused?0:(startsWithOverusedOpener(c.hook)?-4:0))+(c.hook===base.hook?0.25:0);
  const ranked=pool.map(c=>({...c,score:score(c)})).sort((a,b)=>b.score-a.score);
  const best=ranked[0];
  if(!best||best.hook===base.hook)return {...base,ranked};
  return {hook:best.hook,source:best.source,reason:`ranked best of ${ranked.length} hooks (score ${best.score} vs ${ranked.find(r=>r.hook===base.hook)?.score ?? 'n/a'})${startsWithOverusedOpener(base.hook)?'; the other one starts with an overused opening':''}`,ranked};
}
function chooseHookPair({original,optimized,story,language='English'}){
  const o=cleanHook(original),x=cleanHook(optimized);
  const narration=(story?.scenes||[]).map(sc=>sc?.narration||'').join(' ');
  const lang=String(language).toLowerCase();
  const rightLanguage=t=>(!lang.startsWith('hindi')||/[\u0900-\u097f]/u.test(t))&&(!lang.startsWith('english')||(/[a-z]/i.test(t)&&!/[\u0900-\u097f]/u.test(t)));
  const good=t=>{const f=hookFit(t,narration);return rightLanguage(t)&&f.words>=MIN_HOOK_WORDS&&f.shared>=2&&f.ratio>=0.3;};
  if(!x)return {hook:o,source:'story',reason:'no optimized hook'};
  if(!rightLanguage(x))return {hook:o,source:'story',reason:'optimized hook is in a different language'};
  const fx=hookFit(x,narration);
  if(fx.words<MIN_HOOK_WORDS)return {hook:o||x,source:o?'story':'optimized',reason:`optimized hook is too short (${fx.words} words)`};
  if(o&&x.length<o.length*0.6&&good(o))return {hook:o,source:'story',reason:'optimized hook is much shorter than the story hook'};
  if(!good(x))return {hook:o||x,source:o?'story':'optimized',reason:`optimized hook does not match the narration (${fx.shared} shared words)`};
  return {hook:x,source:'optimized',reason:'optimized hook fits the narration'};
}

// ---- One opening line, not two ----------------------------------------------
// "क्या आप जानते हैं? क्या आप जानते हैं कि राजा…" → "क्या आप जानते हैं कि राजा…".
// Of the first two sentences, if one repeats the start of the other word for word,
// the shorter copy is dropped. Nothing else in the narration is changed.
const openingWords = t => normalizeForCompare(t).split(' ').filter(Boolean);
function splitSentences(text) {
  return String(text || '').replace(/\s+/g, ' ').trim().match(/[^.!?।॥]+[.!?।॥]+["”’')\]]*\s*|[^.!?।॥]+$/gu) || [];
}
export function removeRepeatedOpening(text) {
  const original = String(text || '').replace(/\s+/g, ' ').trim();
  let parts = splitSentences(original).map(s => s.trim()).filter(Boolean);
  let removed = '';
  while (parts.length >= 2) {
    const a = openingWords(parts[0]), b = openingWords(parts[1]);
    if (a.length < 2 || b.length < 2) break;
    const [short, long] = a.length <= b.length ? [a, b] : [b, a];
    if (!short.every((w, i) => long[i] === w)) break;
    const dropIndex = a.length <= b.length ? 0 : 1;
    removed = parts[dropIndex];
    parts.splice(dropIndex, 1);
  }
  return {text: removed ? parts.join(' ') : original, removed};
}

// ---- A swapped-in hook that is said twice ------------------------------------
// 26 Dec 2026: the YouTube-skill hook was put in front of scene 1, but a later line
// already said the same thing, and the quality check failed the script ("Hook phrase
// repeated in narration; Opening hook repeats later line").
// True when the hook is said again RIGHT AFTER it: in the rest of scene 1 or in scene 2.
// The user's rule (27 Dec 2026): coming back to the hook at the end, as the moral of the
// story, is good; only a back-to-back repeat is wrong. The last scene is never counted.
export function hookRepeatsLater(hook, scenes = []) {
  const sentencesOf = s => splitSentences(s?.narration).map(x => x.trim()).filter(Boolean);
  const near = [...sentencesOf(scenes[0]).slice(1), ...(scenes.length > 2 ? sentencesOf(scenes[1]) : [])];
  return near.some(s => restatesHook(hook, s));
}
// True when the quality check says the hook is said twice. The app then puts back the
// script's own opening and checks again; the recheck decides about any other notes.
const HOOK_WORD = /\b(hook|opening|opener|first line)\b|हुक|शुरुआत|पहली पंक्ति/i;
// "Repetition in opening hook" (27 Dec 2026) did not match "repeat": repetit is listed too.
const REPEAT_WORD = /repeat|repetit|twice|duplicat|redundan|again|same line|restat|दोहरा|दोबारा|दो बार|पुनरावृत्ति/i;
export function mentionsHookRepeat(notes = []) {
  return (Array.isArray(notes) ? notes : [notes]).some(n => HOOK_WORD.test(String(n || '')) && REPEAT_WORD.test(String(n || '')));
}
export const FLOW_RECHECK = 'The app just removed a repeated opening hook and put scene 1 back as the script first had it. Check carefully that the script still flows: scene 1 opens with a clear hook, each scene leads naturally into the next, nothing is missing or abrupt, and no line or idea is said twice in a row (the hook coming back at the end as the moral is fine). If the flow is broken, set pass to false and say where.';
