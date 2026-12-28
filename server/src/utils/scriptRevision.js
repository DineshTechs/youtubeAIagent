// When the quality check fails a script (27 Dec 2026): instead of throwing it away and writing
// a different story (which then failed in a new way, again and again), the same AI gets the
// script plus the exact problems and fixes only those, keeping the story. The whole quality
// check then runs again. Used by the worker and the Test AI tab.
import {expectedWords, scriptJunk} from './scriptShape.js';

export const REVISION_LABEL = 'story generation revision';
export const POLISH_LABEL = 'story generation improvement';
// A recheck can find one more small problem: up to two fix rounds, then the script is dropped.
export const MAX_FIX_ROUNDS = 2;

export function revisionInstruction({language = 'Hindi', maxSeconds = 60, polish = false, facts = false} = {}) {
  const words = expectedWords(maxSeconds, language);
  return [
    'You are the script editor for a short YouTube story video.',
    polish
      ? 'The script in INPUT passed its quality check, but the reviewer asked for the improvements listed in "problems". Make every one of them with the smallest changes that do it; when a note asks for the story to prove its lesson, change the turning point so it is caused by the choice or habit the lesson is about.'
      : 'The script in INPUT failed its quality check for the reasons listed in "problems". Fix every listed problem with the smallest changes that do it.',
    `Keep everything that already works: the same story, people, facts, numbers, language (${language}), scene order, and each scene's visualPrompt (change a visualPrompt only if that scene's subject or action changes). Do not shorten scenes that have no problem.`,
    facts ? "Rules the fixed script must follow: the hook is said as the first words of scene 1; every fact is true and well established (never invent numbers, dates, names or studies; say 'scientists believe' when unsure); each fact is explained with why or how it happens and an everyday comparison, in connected spoken sentences; nothing is said twice in a row; the most surprising fact comes last. Keep every scene's stockQuery (2-4 plain English words for real stock footage) and fix it if it no longer fits the scene." :'Rules the fixed script must follow: the hook is said as the first words of scene 1 and is never repeated or reworded right after it (not in the next sentence or the next scene); bringing it back at the end as the moral of the story is good, so keep such a callback; the core truth or lesson is said plainly in exactly one sentence; every scene is told in connected spoken sentences that explain what happens, why, and how the person feels (not notes); the last scene gives a practical takeaway; no idea or sentence is said twice.',
    'When a problem asks for more length or explanation, tell the same story more fully: add what people feel and why they act that way, especially in a scene that explains WHY it happens; never pad or repeat.',
    `Keep the whole narration within ${maxSeconds} seconds (about ${words} spoken words at most).`,
    `Return ONLY JSON: {"hook": string, "scenes": [{"sceneNumber": number, "durationSec": number, "narration": string, "visualPrompt": string, "onScreenText": string${facts ? ', "stockQuery": string' : ''}}]} with every scene of the fixed script, in order.`
  ].join('\n');
}

export function revisionInput(story = {}, problems = []) {
  return {
    problems: (Array.isArray(problems) ? problems : [problems]).map(p => String(p || '').trim()).filter(Boolean).slice(0, 10),
    title: story.title || '',
    hook: story.hook || '',
    scenes: (story.scenes || []).map((s, i) => ({sceneNumber: s.sceneNumber || i + 1, durationSec: s.durationSec || null, narration: s.narration || '', visualPrompt: s.visualPrompt || '', onScreenText: s.onScreenText || '', ...(s.stockQuery ? {stockQuery: s.stockQuery} : {})}))
  };
}

// The AI's answer merged onto the script: unknown fields of a scene are kept from the old scene.
export function applyRevision(story = {}, answer = {}) {
  const scenes = Array.isArray(answer?.scenes) ? answer.scenes : Array.isArray(answer?.story?.scenes) ? answer.story.scenes : Array.isArray(answer?.script?.scenes) ? answer.script.scenes : null;
  if (!scenes?.length) return {ok: false, why: 'the fixed script had no scenes'};
  const old = story.scenes || [];
  const merged = scenes.map((s, i) => {
    const o = old.find(x => Number(x.sceneNumber) === Number(s?.sceneNumber)) || old[i] || {};
    return {...o, sceneNumber: i + 1, narration: String(s?.narration || '').trim(), visualPrompt: String(s?.visualPrompt || o.visualPrompt || '').trim(), durationSec: Number(s?.durationSec) || o.durationSec || 7, onScreenText: s?.onScreenText ?? o.onScreenText ?? '', ...((s?.stockQuery || o.stockQuery) ? {stockQuery: String(s?.stockQuery || o.stockQuery)} : {})};
  });
  if (merged.some(s => !s.narration)) return {ok: false, why: 'a fixed scene had no narration'};
  const hook = String(answer?.hook || answer?.story?.hook || story.hook || '').trim();
  return {ok: true, story: {...story, hook, scenes: merged, script: merged.map(s => s.narration).join(' ')}};
}

// Asks the AI for the fixed script. Returns {revised, story, why}; the caller checks it again.
export async function reviseScript({provider, story, problems, language, maxSeconds, polish = false, facts = false}) {
  if (typeof provider?.generateJson !== 'function') return {revised: false, story, why: 'this AI cannot fix scripts'};
  let answer;
  try { answer = await provider.generateJson(revisionInstruction({language, maxSeconds, polish, facts}), revisionInput(story, problems), polish ? POLISH_LABEL : REVISION_LABEL); }
  catch (e) { return {revised: false, story, why: `could not fix it (${String(e?.message || e).slice(0, 200)})`}; }
  const r = applyRevision(story, answer);
  if (!r.ok) return {revised: false, story, why: r.why};
  const junk = scriptJunk(r.story, {targetSeconds: maxSeconds, language});
  if (junk.junk) return {revised: false, story, why: `the fixed script was unusable (${junk.reasons.join('; ')})`};
  return {revised: true, story: r.story, why: ''};
}

export function revisionRecheck(problems = []) {
  return `This script was just revised to fix: ${(Array.isArray(problems) ? problems : [problems]).join('; ').slice(0, 600)}. Check that those problems are really fixed and that the story still flows naturally: scene 1 opens with the hook, each scene leads into the next, nothing is missing or abrupt, and nothing is said twice in a row (the hook coming back at the end as the moral is fine).`;
}

// 28 Dec 2026: a script that PASSES but has reviewer notes (weak hook, too many numbers, a
// lesson the story does not prove, no consequence) gets one improvement round. The improved
// script is kept only if it passes its check again; otherwise the passed one is used as it was.
// check(story, focus) runs the quality check; after(story) re-applies the hook and closing line.
export async function polishScript({provider, story, qa, language, maxSeconds, check, after, facts = false}) {
  const notes = (qa?.notes || []).map(n => String(n || '').trim()).filter(Boolean).slice(0, 8);
  if (!qa?.pass || !notes.length) return {polished: false, story, qa, notes, why: 'nothing to improve'};
  const rev = await reviseScript({provider, story, problems: notes, language, maxSeconds, polish: true, facts});
  if (!rev.revised) return {polished: false, story, qa, notes, why: rev.why};
  if (after) after(rev.story);
  let again;
  try { again = await check(rev.story, revisionRecheck(notes)); }
  catch (e) { return {polished: false, story, qa, notes, why: `the improved script could not be checked (${String(e?.message || e).slice(0, 150)})`}; }
  if (!again?.pass) return {polished: false, story, qa, notes, why: `the improved script did not pass its check (score ${again?.score ?? 'n/a'}), so the passed script is kept`};
  return {polished: true, story: rev.story, qa: again, notes, why: ''};
}
