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
  'A COMPLETE story: the conflict comes to a head in a climax SHOWN as a scene (what someone does or says), and the ending shows what changed afterwards (the new normal), in a scene of its own; never end on a single reaction line such as "her eyes filled with tears". Every question the hook raises is answered, and every detail the story sets up (an object, a fear, a promise) pays off.',
  'Do not pad to reach a length: if the story is told, stop.',
  'The story never makes wrongdoing look acceptable: theft, lying or cruelty is either the mistake the story is about, with its cost shown, or it is not in the story.',
  'Keep objects and places consistent: who holds what, where each person is, what each person knows, from scene to scene.',
  'Original story: do not retell a known published story, film or folk tale word for word.'
].join(' ');

const spineText = sp => `once upon a time: ${sp.onceUponATime} / every day: ${sp.everyDay} / one day: ${sp.oneDay} / because of that: ${sp.becauseOfThat} / because of that: ${sp.becauseOfThatAgain} / until finally: ${sp.untilFinally} / ever since then: ${sp.everSinceThen}`;
export function classicBlock(ctx) {
  if (ctx.classic && ctx.mode === 'adapt') return `ADAPT THIS CLASSIC (${ctx.classic.source}, public domain): "${ctx.classic.title}". Its plot: ${spineText(ctx.classic.spine)}. Its moral: ${ctx.classic.moral}
Retell it as a fresh story with the SAME plot logic, turning points and moral, ${ctx.setting === 'classic' ? 'in its traditional setting (animals and kings may stay as they are), with new details and dialogue of your own' : 'in today\'s everyday India: animals and kings become ordinary people (a shopkeeper, a clerk, a student, a neighbour) whose actions mirror the original'}. People are never excused or rewarded for wrongdoing (stealing, lying, cheating, cruelty): if the classic's characters do something wrong that its moral does not punish (for example animals stealing food), swap it for a harmless act that teaches the SAME moral (singing during a power cut while a baby sleeps, talking in an exam hall); if the wrongdoing is the point of the moral, make its cost clear. Write it in your own words; never copy a published retelling. Set "basedOn" to "${ctx.classic.title} (${ctx.classic.source})".`;
  if (ctx.classic) return `For reference only, this is what a COMPLETE story of this kind looks like (a public-domain ${ctx.classic.source} plot): ${spineText(ctx.classic.spine)}. Do NOT retell it: invent a different story, but make yours just as complete (a clear cause, a climax and a changed ending).`;
  return '';
}

export function conceptInstruction(ctx) {
  return `You are a story editor planning ONE original short story for a YouTube Shorts / short video narration.
Return JSON: {"title": string, "premise": string (2-3 sentences), "basedOn": string (empty for an original story), "characters": [{"name", "age" (number), "gender", "role", "personality", "appearance" (face, hair, build), "clothing", "speakingStyle", "relationships", "background"}], "conflict": string, "emotionalImpact": string (what the viewer should feel), "expectedEnding": string, "structureKey": string}.
Category: ${ctx.category.name}${ctx.category.notes ? ` (${ctx.category.notes})` : ''}. Tone: ${ctx.tone || ctx.category.tone || 'fitting the category'}.
Audience: ${ctx.audience || 'general Indian audience'}. Length: ${ctx.budget.seconds} seconds of narration, about ${ctx.budget.target} words, so keep the cast small (1-3 people) and the conflict simple enough for that time.
Ending: ${ENDINGS[ctx.endingStyle] || ENDINGS.auto}.
Structure: ${ctx.structureKey ? `use "${ctx.structureKey}"` : `choose the best one for this story from: ${ctx.structures.map(s => `"${s.key}" (${s.name})`).join(', ')}`}.
${classicBlock(ctx)}
${ctx.example ? `A story the creator liked (for its quality and completeness, not to copy): ${ctx.example}` : ''}
${ctx.idea ? `The creator's idea (build on it): ${ctx.idea}` : ctx.mode === 'adapt' ? '' : 'Invent the idea yourself.'}
${ctx.characterNotes ? `Characters the creator wants (keep these names and details): ${ctx.characterNotes}` : ''}
${ctx.recent.length ? `Do NOT repeat any of these earlier stories (premise, ending or cast): ${ctx.recent.map(r => `"${r.title}": ${r.premise}`).join(' | ')}` : ''}
List EVERY person who appears or speaks in the story, minor ones too (a landlord, a shopkeeper, a teacher). Write title and premise in ${languageName(ctx.language)}; character "appearance" and "clothing" in English (they go into picture prompts).`;
}

export function outlineInstruction(ctx) {
  return `Turn this story concept into an outline. Return JSON: {"hook": string (the opening line, in ${languageName(ctx.language)}, at most 15 words, that makes the viewer need to know what happens without giving away the ending), "spine": {"onceUponATime", "everyDay", "oneDay", "becauseOfThat", "becauseOfThatAgain", "untilFinally", "everSinceThen"} (the story spine: who and where; their normal life; the event that changes it; what happens because of that; what happens because of THAT (it gets harder); the climax, where it is decided by what someone does; and the new normal afterwards — each one sentence in ${languageName(ctx.language)}, each caused by the one before), "promises": [{"setup": what the story sets up (a question, an object, a fear, a promise), "payoff": where and how it pays off}], "beats": [{"key": string, "label": string, "summary": string (what happens, 1-3 sentences, in ${languageName(ctx.language)}), "characters": [names present]}]}.
Fill the spine first; then the beats must tell the whole spine (no step left out), with the climax and the new normal each getting their own beat.
Use these beats in this order (one entry each): ${ctx.beats.map(b => `"${b.key}" — ${b.label}: ${b.guidance}`).join('; ')}.
The outline must cover: opening hook, character introduction, story development, conflict, climax and ending. Each beat must follow from the one before. ${STORY_CRAFT}`;
}

export function writeInstruction(ctx) {
  return `Write the complete story from this outline, as the narration of a short video. Return JSON: {"title": string, "hook": string (the first sentence of the story), "paragraphs": [string, ...] (the narration, about one paragraph per beat; the first paragraph starts with the hook)}.
Length: about ${ctx.budget.target} words in total (${ctx.budget.min}-${ctx.budget.max}) for ${ctx.budget.seconds} seconds at ${ctx.budget.wpm} words a minute.
${languageRules(ctx)}
${STORY_CRAFT}
Follow the outline's spine step by step: the climax is a scene, and the last paragraph shows the new normal ("ever since then") as a scene, not one reaction line. Pay off every promise in the outline. The hook is one short line (at most 15 words).
Keep every character exactly as in the concept: same names, ages, relationships and personality. Ending: ${ENDINGS[ctx.endingStyle] || ENDINGS.auto}.`;
}

export function criticInstruction(ctx) {
  return `You are a strict story editor reviewing a short video story written in ${languageName(ctx.language)} (category: ${ctx.category.name}; ${ctx.budget.seconds} seconds, target about ${ctx.budget.target} words; it has ${ctx.words} words).
Score each area from 0 to 100: grammar (grammar and spelling), coherence (scenes connect, nothing unexplained), logic (events make sense, cause and effect), characters (names, ages, relationships and behaviour stay consistent), engagement (would a viewer keep watching), hook (the first line makes the viewer curious without giving the ending away), pacing (no rushing, no dragging), repetition (100 = no needless repetition), ending (satisfying, not abrupt, not forced), completeness (the story feels finished: a climax shown as a scene, the new normal shown afterwards, every question the hook raises answered, every set-up detail paid off; 60 or less if it stops on a reaction line or leaves something hanging), category (fits ${ctx.category.name}), duration (fits ${ctx.budget.seconds} s).
Return JSON: {"scores": {"grammar", "coherence", "logic", "characters", "engagement", "hook", "pacing", "repetition", "ending", "completeness", "category", "duration"}, "score": overall 0-100, "issues": [{"area", "where" (quote a few words), "problem", "fix"}], "strengths": [string], "weakest": [string, string, string]}.
Before scoring, trace the story scene by scene: who holds what object, where each person is, what each person knows, whether the first line of the narration is the hook, and whether any wrongdoing (theft, lying, cruelty) is excused or rewarded. Any slip there is a logic problem (logic below 80); excused wrongdoing is an ending problem (ending 60 or less). In "weakest" always list the three weakest points of the story, even a good one.
Be honest and specific: list every real problem with where it is and how to fix it. Score 90+ only if you found no real problem and a professional editor would publish it as is. Do not invent problems.`;
}

export function languageInstruction(ctx) {
  if (!isHindi(ctx.language)) return `You are a native ${languageName(ctx.language)} language editor. Check this story's language: spelling, grammar, agreement, punctuation, unnatural or translated-sounding sentences, repeated expressions, unnatural dialogue. Return JSON: {"score": 0-100, "issues": [{"type": one of "spelling","matra","punctuation","gender","verb","number","unnatural","english","repetition","dialogue","other", "text": the exact words, "fix": the corrected words, "why": short reason}]}. List only real mistakes.`;
  return `You are a senior Hindi language editor (हिंदी भाषा संपादक) checking a story written to be spoken aloud.
Check: Devanagari spelling; matras (ि ी ु ू े ै ो ौ ं ँ) and nukta; punctuation (। ? ! and quotes); gender agreement of verbs and adjectives (लड़की गई, not लड़की गया); verb conjugation and tense; singular/plural agreement and honorific plural (आप/वे with हैं); unnatural or English-order sentences that sound machine-translated; too many English words (common spoken words like फ़ोन or ऑफ़िस are fine); repeated expressions; dialogue that real people would not say.
Return JSON: {"score": 0-100 (100 = a professional Hindi storyteller would say it exactly like this), "issues": [{"type": one of "spelling","matra","punctuation","gender","verb","number","unnatural","english","repetition","dialogue","other", "text": the exact words from the story, "fix": the corrected words, "why": short reason}]}.
List only real mistakes, each with the exact text and its correction. Do not flag correct Hindi or a writer's style choice.`;
}

export function reviseInstruction(ctx) {
  return `Revise this story to fix the problems listed. Keep what works: the same characters, plot, ending and length (about ${ctx.budget.target} words). Fix every listed problem; add a scene only where a problem says the story is incomplete (a missing climax, a missing ending scene, a set-up that never pays off). The outline's spine is in the input; follow it.
Return JSON: {"title": string, "hook": string (the first sentence), "paragraphs": [string, ...]}.
${languageRules(ctx)}
${STORY_CRAFT}`;
}

export function scenesInstruction(ctx) {
  return `This story's narration is already split into ${ctx.count} scenes for a vertical 9:16 video. For EACH scene, describe the picture that shows exactly what that scene's narration says (never something that contradicts it).
Return JSON: {"scenes": [{"sceneNumber": number, "charactersPresent": [names], "location": string, "visualDescription": string (what the viewer sees, in English), "imagePrompt": string (a detailed English prompt for a picture generator: who is in the frame and what they do, the setting, light; include each person's look from the character list every time they appear, so they look the same in every scene; one moment in one place; no written words in the picture), "cameraAngle": string (e.g. close-up, medium shot, wide shot, low angle), "mood": string, "background": string}]}.
Scene 1 is the hook: show the main person in it (never empty scenery). In "charactersPresent" use the names exactly as written in the character list (same script and spelling); name anyone else who appears too. Return exactly ${ctx.count} scenes numbered 1 to ${ctx.count}. Keep each character's face, age, hair and clothes the same in every scene unless the story says they change.`;
}

export function missingCharactersInstruction(names) {
  return `These people appear in the story but have no profile yet: ${names.join(', ')}. Write a profile for each, consistent with the story. Return JSON: {"characters": [{"name" (exactly as given), "age" (number), "gender", "role", "personality", "appearance" (face, hair, build, in English), "clothing" (in English), "speakingStyle", "relationships", "background"}]}.`;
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
