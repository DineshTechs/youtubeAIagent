// What each Story Studio stage asks the AI (30 Dec 2026). Kept apart from the engine so the
// wording can be read and changed in one place.
import {STYLES, ENDINGS, languageName} from './catalog.js';

const isHindi = lang => lang === 'hi';

export function languageRules({language = 'hi', style = 'simple'} = {}) {
  if (!isHindi(language)) return `Write in ${languageName(language)}, natural and fluent, the way a professional storyteller speaks to a native audience; never word-for-word translation.`;
  return [
    `Write in Hindi, in Devanagari script, as ${STYLES[style] || STYLES.simple}.`,
    'It must sound like a professional Hindi storyteller speaking to an Indian audience: natural sentence order (subject, object, verb), never machine-translated or word-for-word from English.',
    'Correct gender agreement (लड़का गया / लड़की गई), correct verb forms and tense, singular/plural agreement (वह जाता है / वे जाते हैं), correct matras and spellings.',
    'End sentences with "।" (not "."); "?" and "!" where they belong. Write numbers the way they are spoken.',
    'Use Hindi words, not English ones in Latin letters; common English words people really say (फ़ोन, ऑफ़िस) are fine, written in Devanagari.',
    'Dialogue sounds like real people talking, in quotes.'
  ].join(' ');
}

export const STORY_CRAFT = [
  'Every scene must follow from the one before: a meaningful beginning, logical progression and a satisfying ending.',
  'No unexplained events, no disconnected scenes, no character who acts out of character, no ending that just stops.',
  'No forced twist and no moral lesson unless the category or template calls for one; when it does, say it once and let it follow from what happened.',
  'Show with concrete details (a name, a place, an object, words someone said) rather than summaries.',
  'Never repeat a sentence or idea back to back. The opening hook may come back once at the very end as a callback, but never straight after itself.',
  'Tell it in one narrator voice and tense from start to end.',
  'Do not pad to reach a length: if the story is told, stop.',
  'Original story: do not retell a known published story, film or folk tale word for word.'
].join(' ');

export function conceptInstruction(ctx) {
  return `You are a story editor planning ONE original short story for a YouTube Shorts / short video narration.
Return JSON: {"title": string, "premise": string (2-3 sentences), "characters": [{"name", "age" (number), "gender", "role", "personality", "appearance" (face, hair, build), "clothing", "speakingStyle", "relationships", "background"}], "conflict": string, "emotionalImpact": string (what the viewer should feel), "expectedEnding": string, "structureKey": string}.
Category: ${ctx.category.name}${ctx.category.notes ? ` (${ctx.category.notes})` : ''}. Tone: ${ctx.tone || ctx.category.tone || 'fitting the category'}.
Audience: ${ctx.audience || 'general Indian audience'}. Length: ${ctx.budget.seconds} seconds of narration, about ${ctx.budget.target} words, so keep the cast small (1-3 people) and the conflict simple enough for that time.
Ending: ${ENDINGS[ctx.endingStyle] || ENDINGS.auto}.
Structure: ${ctx.structureKey ? `use "${ctx.structureKey}"` : `choose the best one for this story from: ${ctx.structures.map(s => `"${s.key}" (${s.name})`).join(', ')}`}.
${ctx.idea ? `The creator's idea (build on it): ${ctx.idea}` : 'Invent the idea yourself.'}
${ctx.characterNotes ? `Characters the creator wants (keep these names and details): ${ctx.characterNotes}` : ''}
${ctx.recent.length ? `Do NOT repeat any of these earlier stories (premise, ending or cast): ${ctx.recent.map(r => `"${r.title}": ${r.premise}`).join(' | ')}` : ''}
Write title and premise in ${languageName(ctx.language)}; character "appearance" and "clothing" in English (they go into picture prompts).`;
}

export function outlineInstruction(ctx) {
  return `Turn this story concept into an outline. Return JSON: {"hook": string (the opening line, in ${languageName(ctx.language)}, that makes the viewer need to know what happens without giving away the ending), "beats": [{"key": string, "label": string, "summary": string (what happens, 1-3 sentences, in ${languageName(ctx.language)}), "characters": [names present]}]}.
Use these beats in this order (one entry each): ${ctx.beats.map(b => `"${b.key}" — ${b.label}: ${b.guidance}`).join('; ')}.
The outline must cover: opening hook, character introduction, story development, conflict, climax and ending. Each beat must follow from the one before. ${STORY_CRAFT}`;
}

export function writeInstruction(ctx) {
  return `Write the complete story from this outline, as the narration of a short video. Return JSON: {"title": string, "hook": string (the first sentence of the story), "paragraphs": [string, ...] (the narration, about one paragraph per beat; the first paragraph starts with the hook)}.
Length: about ${ctx.budget.target} words in total (${ctx.budget.min}-${ctx.budget.max}) for ${ctx.budget.seconds} seconds at ${ctx.budget.wpm} words a minute.
${languageRules(ctx)}
${STORY_CRAFT}
Keep every character exactly as in the concept: same names, ages, relationships and personality. Ending: ${ENDINGS[ctx.endingStyle] || ENDINGS.auto}.`;
}

export function criticInstruction(ctx) {
  return `You are a strict story editor reviewing a short video story written in ${languageName(ctx.language)} (category: ${ctx.category.name}; ${ctx.budget.seconds} seconds, target about ${ctx.budget.target} words; it has ${ctx.words} words).
Score each area from 0 to 100: grammar (grammar and spelling), coherence (scenes connect, nothing unexplained), logic (events make sense, cause and effect), characters (names, ages, relationships and behaviour stay consistent), engagement (would a viewer keep watching), hook (the first line makes the viewer curious without giving the ending away), pacing (no rushing, no dragging), repetition (100 = no needless repetition), ending (satisfying, not abrupt, not forced), category (fits ${ctx.category.name}), duration (fits ${ctx.budget.seconds} s).
Return JSON: {"scores": {"grammar", "coherence", "logic", "characters", "engagement", "hook", "pacing", "repetition", "ending", "category", "duration"}, "score": overall 0-100, "issues": [{"area", "where" (quote a few words), "problem", "fix"}], "strengths": [string]}.
Be honest and specific: list every real problem with where it is and how to fix it. A score of 90+ means a professional editor would publish it as is. Do not invent problems.`;
}

export function languageInstruction(ctx) {
  if (!isHindi(ctx.language)) return `You are a native ${languageName(ctx.language)} language editor. Check this story's language: spelling, grammar, agreement, punctuation, unnatural or translated-sounding sentences, repeated expressions, unnatural dialogue. Return JSON: {"score": 0-100, "issues": [{"type": one of "spelling","matra","punctuation","gender","verb","number","unnatural","english","repetition","dialogue","other", "text": the exact words, "fix": the corrected words, "why": short reason}]}. List only real mistakes.`;
  return `You are a senior Hindi language editor (हिंदी भाषा संपादक) checking a story written to be spoken aloud.
Check: Devanagari spelling; matras (ि ी ु ू े ै ो ौ ं ँ) and nukta; punctuation (। ? ! and quotes); gender agreement of verbs and adjectives (लड़की गई, not लड़की गया); verb conjugation and tense; singular/plural agreement and honorific plural (आप/वे with हैं); unnatural or English-order sentences that sound machine-translated; too many English words (common spoken words like फ़ोन or ऑफ़िस are fine); repeated expressions; dialogue that real people would not say.
Return JSON: {"score": 0-100 (100 = a professional Hindi storyteller would say it exactly like this), "issues": [{"type": one of "spelling","matra","punctuation","gender","verb","number","unnatural","english","repetition","dialogue","other", "text": the exact words from the story, "fix": the corrected words, "why": short reason}]}.
List only real mistakes, each with the exact text and its correction. Do not flag correct Hindi or a writer's style choice.`;
}

export function reviseInstruction(ctx) {
  return `Revise this story to fix the problems listed. Keep what works: the same characters, plot, ending and length (about ${ctx.budget.target} words). Fix every listed problem; do not add new events.
Return JSON: {"title": string, "hook": string (the first sentence), "paragraphs": [string, ...]}.
${languageRules(ctx)}
${STORY_CRAFT}`;
}

export function scenesInstruction(ctx) {
  return `This story's narration is already split into ${ctx.count} scenes for a vertical 9:16 video. For EACH scene, describe the picture that shows exactly what that scene's narration says (never something that contradicts it).
Return JSON: {"scenes": [{"sceneNumber": number, "charactersPresent": [names], "location": string, "visualDescription": string (what the viewer sees, in English), "imagePrompt": string (a detailed English prompt for a picture generator: who is in the frame and what they do, the setting, light; include each person's look from the character list every time they appear, so they look the same in every scene; one moment in one place; no written words in the picture), "cameraAngle": string (e.g. close-up, medium shot, wide shot, low angle), "mood": string, "background": string}]}.
Return exactly ${ctx.count} scenes numbered 1 to ${ctx.count}. Keep each character's face, age, hair and clothes the same in every scene unless the story says they change.`;
}

export function paragraphInstruction(ctx, instruction) {
  return `Rewrite paragraph ${ctx.index + 1} of this story. ${instruction ? `What to change: ${instruction}.` : 'Make it clearer, more vivid and more natural to hear.'} Keep it consistent with the paragraphs before and after it, the same characters and about the same length. Return JSON: {"paragraph": string}. ${languageRules(ctx)}`;
}
export function hookInstruction(ctx, instruction) {
  return `Write a stronger opening hook for this story and rework the first paragraph so it starts with it. The hook makes the viewer need to know what happens, in one short spoken line, and must not give away the ending. ${instruction ? `Also: ${instruction}.` : ''} Return JSON: {"hook": string, "firstParagraph": string (starts with the hook)}. ${languageRules(ctx)}`;
}
export function endingInstruction(ctx, endingStyle, instruction) {
  return `Rewrite the ending of this story (its last ${ctx.endCount} paragraph${ctx.endCount > 1 ? 's' : ''}) as ${ENDINGS[endingStyle] || ENDINGS.auto}. ${instruction ? `Also: ${instruction}.` : ''} It must follow from everything before it and feel complete. Return JSON: {"paragraphs": [string, ...] (only the new ending paragraphs)}. ${languageRules(ctx)} ${STORY_CRAFT}`;
}
export function resizeInstruction(ctx, mode, budget) {
  return `${mode === 'shorten' ? 'Shorten' : 'Expand'} this story to about ${budget.target} words (${budget.seconds} seconds). ${mode === 'shorten' ? 'Cut what the story does not need; keep every event that the ending depends on.' : 'Add depth (a concrete detail, a line of dialogue, the reason a person acts), never filler or new subplots.'} Return JSON: {"title": string, "hook": string, "paragraphs": [string, ...]}. ${languageRules(ctx)} ${STORY_CRAFT}`;
}
export function oneSceneInstruction(ctx, instruction) {
  return `Describe the picture for scene ${ctx.sceneNumber} of this story again${instruction ? ` (${instruction})` : ''}. It must show exactly what that scene's narration says. Return JSON: {"scenes": [{"sceneNumber": ${ctx.sceneNumber}, "charactersPresent": [names], "location": string, "visualDescription": string, "imagePrompt": string (detailed English picture prompt, with each person's look from the character list, no written words in the picture), "cameraAngle": string, "mood": string, "background": string}]}.`;
}
