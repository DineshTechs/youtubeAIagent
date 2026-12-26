// Story-writing rules that keep viewers watching (Settings → Video output →
// Engagement & retention). Pure helpers: the worker builds `channelProfile.retention`
// with retentionPlan(), and profileDirectives() turns it into instructions that every
// script AI provider receives.
import {MOODS} from './engagement.js';

// Openings every channel uses; viewers have learned to swipe past them.
export const OVERUSED_OPENERS = [
  'क्या आप जानते हैं', 'क्या आपने कभी', 'क्या आपको पता है', 'क्या आप जानते है', 'आज हम जानेंगे', 'आज हम बात करेंगे', 'आज मैं आपको', 'आज की इस वीडियो', 'इस वीडियो में', 'दोस्तों',
  'did you know', 'have you ever', 'ever wondered', 'have you ever wondered', 'in this video', 'today we', 'today i', 'hey guys', 'hello friends', 'welcome back', 'let me tell you'
];
const norm = t => String(t || '').toLowerCase().normalize('NFC').replace(/[^\p{L}\p{M}\p{N}\s]+/gu, ' ').replace(/\s+/g, ' ').trim();
export function startsWithOverusedOpener(text) {
  const t = norm(text);
  return OVERUSED_OPENERS.some(o => t.startsWith(norm(o)));
}

// Score a hook out of ~10: a statement that is specific to this story and quick to say.
export function scoreHook(hook, {narration = '', contentWords = null} = {}) {
  const h = String(hook || '').trim();
  if (!h) return -99;
  const words = h.split(/\s+/).filter(Boolean).length;
  let score = 5;
  if (startsWithOverusedOpener(h)) score -= 4;
  // Under 10 words, said within ~3 seconds, scores best (26 Dec 2026: 13-word hooks took 5 s).
  if (words >= 4 && words <= 9) score += 2; else if (words <= 12 && words >= 4) score += 0.5; else if (words > 16 || words < 4) score -= 2; else score -= 1;
  if (/[?？]\s*$/.test(h)) score -= 0.5;             // a bold statement usually beats a question
  if (/[0-9०-९]/.test(h)) score += 0.5;               // concrete detail
  if (contentWords && narration) {
    const hw = contentWords(h), nw = contentWords(narration);
    const shared = [...hw].filter(w => nw.has(w)).length;
    score += Math.min(3, shared);                      // about THIS story
    if (shared === 0) score -= 3;
  }
  return Number(score.toFixed(2));
}

// Which part of a multi-part story the next video is. storyParts = 1 means single videos.
export function nextPart({storyParts = 1, previous = null} = {}) {
  const parts = Math.max(1, Math.min(5, Number(storyParts) || 1));
  if (parts === 1) return {parts: 1, part: 1, continues: false};
  const arc = previous?.pipelineData?.arc;
  if (arc && Number(arc.part) < Number(arc.parts)) {
    return {parts: Number(arc.parts), part: Number(arc.part) + 1, continues: true, arcId: arc.arcId || String(previous._id || ''), previousTitle: previous.title || '', previousTopic: previous.topic || arc.topic || '', previousEnding: lastSentences(previous), topic: arc.topic || previous.topic || ''};
  }
  return {parts, part: 1, continues: false};
}
function lastSentences(story) {
  const scenes = Array.isArray(story?.scenes) ? story.scenes : [];
  const text = scenes.slice(-2).map(s => s?.narration || '').join(' ').replace(/\s+/g, ' ').trim();
  return text.slice(-400);
}
export function partLabel(part, language = '') {
  return /hindi|हिन्दी|हिंदी/i.test(String(language)) ? `भाग ${part}` : `Part ${part}`;
}
export function nextPartCta(part, language = '') {
  return /hindi|हिन्दी|हिंदी/i.test(String(language)) ? `भाग ${part + 1} के लिए फ़ॉलो करें` : `Follow for Part ${part + 1}`;
}
export function titleWithPart(title, arc, language = '') {
  const t = String(title || '').trim();
  if (!arc || Number(arc.parts) <= 1) return t;
  const label = partLabel(arc.part, language);
  if (t.includes(label)) return t;
  return `${t} | ${label}`.slice(0, 100);
}

// Everything the script writer should follow, as one object stored on the channel profile.
export function retentionPlan(settings = {}, {arc = null, insights = '', language = ''} = {}) {
  return {
    strongHook: settings.strongHook !== false,
    loopEnding: settings.loopEnding !== false,
    targetSeconds: Number(settings.targetSeconds) || 40,
    arc: arc && arc.parts > 1 ? arc : null,
    insights: settings.learnFromAnalytics !== false ? String(insights || '').slice(0, 1200) : '',
    language
  };
}
export function retentionDirectives(r) {
  if (!r || typeof r !== 'object') return '';
  const out = [];
  if (r.strongHook) out.push(`Hook: open with a bold, specific statement or the most dramatic moment of the story (start in the middle of the action, then explain). Do not open with an overused line such as ${OVERUSED_OPENERS.slice(0, 4).map(o => `"${o}"`).join(', ')}, "Did you know" or "In this video".`);
  if (r.targetSeconds) out.push(`Length: the spoken narration may last at most ${r.targetSeconds} seconds in total (a limit, not a target: shorter is fine when the idea is complete); use clear, complete spoken sentences.`);
  if (r.loopEnding) out.push('Ending: make the final sentence lead naturally back into the opening line (or end on the question the opening answers), so the video loops smoothly when replayed. Do not say "watch again".');
  if (r.arc) {
    const a = r.arc;
    if (a.continues) out.push(`Series: this is ${partLabel(a.part, r.language)} of ${a.parts} of one continuing story. Continue directly from the previous part "${a.previousTitle}" which ended with: "${a.previousEnding}". Start with a one-line recap, then move the story forward. Keep the same topic: ${a.previousTopic}.`);
    else out.push(`Series: this is ${partLabel(1, r.language)} of ${a.parts} of one continuing story; cover only the first part.`);
    if (a.part < a.parts) out.push('End on a cliffhanger that makes viewers want the next part (the follow reminder is added on screen).');
    else out.push('This is the final part: resolve the story completely.');
  }
  if (r.insights) out.push(`What worked on this channel so far (learn from it, do not copy titles): ${r.insights}`);
  out.push(`Also return "mood": one of ${MOODS.join(', ')} (for the background music).`);
  return out.join(' ');
}
// The script writer names a mood; when it doesn't (or names something unknown) the
// mood is worked out from the story's words, so every video still gets suitable music.
const MOOD_WORDS = [
  ['devotional', /भगवान|ईश्वर|मंदिर|पूजा|भक्ति|प्रभु|शिव|कृष्ण|हनुमान|देवी|माता|गुरु|मंत्र|आरती|\b(god|temple|prayer|devotion|divine|lord|krishna|shiva|hanuman|mantra)\b/iu],
  ['epic', /युद्ध|सेना|साम्राज्य|विजय|राजा|सम्राट|तलवार|किला|वीर|योद्धा|\b(war|battle|army|empire|king|emperor|sword|fort|warrior|conquer)\b/iu],
  ['suspense', /डर|खतरा|मौत|हत्या|साज़िश|षड्यंत्र|धोखा|जासूस|भूत|\b(fear|danger|death|murder|conspiracy|betray|spy|ghost|threat)\b/iu],
  ['mystery', /रहस्य|राज़|गुप्त|अनजान|पहेली|\b(mystery|secret|hidden|unknown|puzzle|riddle)\b/iu],
  ['emotional', /दुख|आँसू|माँ|बिछड़|अकेला|दर्द|प्यार|त्याग|\b(sad|tears|mother|lonely|pain|love|loss|sacrifice)\b/iu],
  ['inspiring', /सफलता|मेहनत|सीख|नीति|ज्ञान|लक्ष्य|हिम्मत|प्रेरणा|जीत|\b(success|hard work|lesson|wisdom|goal|courage|inspire|motivat|discipline)\b/iu],
  ['happy', /खुशी|मज़ा|हँसी|त्योहार|जश्न|\b(happy|fun|laugh|festival|celebrat|joy)\b/iu]
];
export function guessMood(text, fallback = 'calm') {
  const t = String(text || '');
  let best = null, bestCount = 0;
  for (const [mood, re] of MOOD_WORDS) {
    const g = new RegExp(re.source, 'giu');
    const count = (t.match(g) || []).length;
    if (count > bestCount) { best = mood; bestCount = count; }
  }
  return best || fallback;
}
export function storyMood(story, fallback = 'calm') {
  const m = String(story?.mood || story?.pipelineData?.mood || '').toLowerCase().trim();
  if (MOODS.includes(m)) return m;
  const text = [story?.title, story?.topic, story?.hook, ...(Array.isArray(story?.scenes) ? story.scenes.map(s => s?.narration) : [])].filter(Boolean).join(' ');
  return guessMood(text, fallback);
}
