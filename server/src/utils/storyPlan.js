// Plan the story before writing it (28 Dec 2026).
// Scripts kept coming out with plot-logic mistakes (a mother who dies in scene 6 and is
// visited in scene 8, a hook about the father in a story about the mother, a lesson the
// events do not prove). Those mistakes are made before a single sentence is written, so the
// story is now planned first, the way story-writing research does it (plan → critique the
// plan → write from the plan):
//   1. the writer AI makes TWO short plans in one call (people and their fates, the mistake
//      that causes the turning point, a beat per scene, the consequence, the lesson);
//   2. the app checks each plan for logic mistakes it can see by itself;
//   3. a DIFFERENT AI (the reviewer) scores both plans and lists the best one's problems;
//   4. if the best plan has problems, the writer fixes it once;
//   5. the narration is written from that plan.
import {sceneCountFor, HOOK_RULE} from './storyCraft.js';

export const PLAN_LABEL = 'story plan';
export const PLAN_REVIEW_LABEL = 'story plan review';
export const PLAN_FIX_LABEL = 'story plan fix';
export const PURPOSES = ['hook', 'setup', 'cause', 'contrast', 'turn', 'why', 'consequence', 'truth', 'action'];

const PLAN_SHAPE = '{"title": string, "hook": string, "hookQuestion": string, "characters": [{"name": string, "role": string, "fate": "alive" | "dies" | "leaves", "untilScene": number}], "mistake": string, "breakMoment": string, "contrast": string, "consequence": string, "sting": string, "lesson": string, "viewerAction": string, "numbers": [string], "beats": [{"scene": number, "purpose": "hook" | "setup" | "cause" | "contrast" | "turn" | "why" | "consequence" | "truth" | "action", "event": string, "present": [string]}]}';

export function planInstruction({language = 'Hindi', maxSeconds = 60} = {}) {
  const {min, max} = sceneCountFor(maxSeconds);
  return [
    'You plan short YouTube story videos (vertical Shorts) for the channel in INPUT. Do NOT write the narration yet: make TWO different story plans for the topic, each a different situation and different people.',
    'A good plan: (1) the hook makes the viewer want to know what happened, and "hookQuestion" says what they want to know; the story answers it; (2) a person in a real, everyday situation; (3) the hook does NOT give away the ending (hide the outcome); the turning point is CAUSED by "mistake" (the choice, habit or mistake the lesson warns about), never by bad luck they could not control; a "contrast" person who chose differently is often the clearest proof; "breakMoment" is the exact moment, shown as a small scene with an action or words said, where the mistake turns into the loss (it must make clear that without the mistake the loss would not happen; never a jump like "months later he stopped answering"); a contrast person, if any, proves the SAME lesson, never a different one; (4) a "why" beat shows the human reason (what they felt, feared or wanted); (5) a "consequence" beat shows what it cost them, with "sting": one specific painful detail (something seen, heard or found) that makes it hurt; (6) the "truth" beat says the lesson in one sentence that clearly follows from what happened; (7) an "action" beat tells the viewer one practical thing to do.',
    `Hook: ${HOOK_RULE}. Write "title" and "hook" in ${language}; write everything else in short, plain English.`,
    `Each plan has ${min}-${max} beats, one per scene, numbered from 1, in this order of purposes: hook, setup, cause (and/or contrast), turn, why, consequence, truth, action (one purpose may take two scenes).`,
    'Keep everything consistent: list every person in "characters" with their fate; "untilScene" is the last scene where they can be present (for "dies" or "leaves", the scene where it happens). A person who dies or leaves is never "present" in a later beat, and the action beat never has anyone do something with a person the story has lost. "present" lists only names from "characters". Medical, legal and money details must be realistic.',
    'Use at most two numbers in the whole story, listed in "numbers".',
    `Return ONLY JSON: {"plans": [PLAN, PLAN]} where each PLAN is ${PLAN_SHAPE}.`
  ].join('\n');
}

export function planInput({topic, profile = {}, language, maxSeconds, recentStories = []}) {
  return {
    topic: String(topic || 'any fitting topic for the channel'),
    language, maxSeconds,
    niche: profile.niche || '', audience: profile.audience?.description || '',
    rules: (profile.editorial?.rules || profile.contentRules || []).slice?.(0, 12) || [],
    avoidTopics: profile.editorial?.avoidTopics || [],
    recentStories: (recentStories || []).slice(0, 8).map(s => s?.title || s).filter(Boolean)
  };
}

const str = v => String(v ?? '').trim();
const words = s => str(s).split(/\s+/).filter(Boolean).length;
// A plan in the expected shape, whatever small differences the AI's answer has.
export function normalizePlan(p = {}) {
  if (!p || typeof p !== 'object') return null;
  const characters = (Array.isArray(p.characters) ? p.characters : []).map(c => ({
    name: str(c?.name), role: str(c?.role), fate: /die|dead|death/i.test(c?.fate) ? 'dies' : /leave|left|gone/i.test(c?.fate) ? 'leaves' : 'alive', untilScene: Number(c?.untilScene) || null
  })).filter(c => c.name);
  const beats = (Array.isArray(p.beats) ? p.beats : []).map((b, i) => ({
    scene: Number(b?.scene) || i + 1, purpose: PURPOSES.includes(str(b?.purpose).toLowerCase()) ? str(b.purpose).toLowerCase() : str(b?.purpose).toLowerCase() || 'setup',
    event: str(b?.event), present: (Array.isArray(b?.present) ? b.present : str(b?.present) ? [b.present] : []).map(str).filter(Boolean)
  }));
  return {title: str(p.title), hook: str(p.hook), hookQuestion: str(p.hookQuestion), characters, mistake: str(p.mistake), breakMoment: str(p.breakMoment), contrast: str(p.contrast), consequence: str(p.consequence), sting: str(p.sting), lesson: str(p.lesson), viewerAction: str(p.viewerAction), numbers: (Array.isArray(p.numbers) ? p.numbers : []).map(str).filter(Boolean), beats};
}
export function plansFrom(answer) {
  const list = Array.isArray(answer?.plans) ? answer.plans : Array.isArray(answer) ? answer : answer?.plan ? [answer.plan] : answer?.beats ? [answer] : [];
  return list.map(normalizePlan).filter(p => p && p.beats.length);
}

// Logic mistakes the app can see without an AI.
export function planProblems(plan, {maxSeconds = 60} = {}) {
  if (!plan) return ['there is no plan'];
  const out = [];
  const {min, max} = sceneCountFor(maxSeconds);
  if (!plan.hook) out.push('the hook is missing');
  else if (words(plan.hook) > 10) out.push(`the hook is ${words(plan.hook)} words; use 3-9`);
  if (!plan.hookQuestion) out.push('"hookQuestion" is missing: say what the viewer wants to know after the hook');
  if (!plan.mistake) out.push('"mistake" is missing: the choice, habit or mistake that causes the turning point');
  if (!plan.breakMoment) out.push('"breakMoment" is missing: the scene where the mistake turns into the loss, with an action or words said');
  if (!plan.consequence) out.push('"consequence" is missing');
  if (!plan.sting) out.push('"sting" is missing: one specific painful detail in the consequence');
  if (!plan.lesson) out.push('"lesson" is missing');
  if (plan.beats.length < min || plan.beats.length > max) out.push(`the plan has ${plan.beats.length} beats; use ${min}-${max}`);
  const has = p => plan.beats.findIndex(b => b.purpose === p);
  if (has('turn') < 0 && has('cause') < 0) out.push('no "cause" or "turn" beat');
  if (has('consequence') < 0) out.push('no "consequence" beat');
  if (has('truth') < 0) out.push('no "truth" beat');
  if (has('consequence') >= 0 && has('truth') >= 0 && has('consequence') > has('truth')) out.push('the consequence must come before the truth');
  const names = new Map(plan.characters.map(c => [c.name.toLowerCase(), c]));
  for (const b of plan.beats) for (const n of b.present) {
    const c = names.get(n.toLowerCase());
    if (!c) { out.push(`scene ${b.scene}: "${n}" is not in "characters"`); continue; }
    if (c.fate !== 'alive' && c.untilScene && b.scene > c.untilScene) out.push(`scene ${b.scene}: ${c.name} ${c.fate === 'dies' ? 'has died' : 'has left'} in scene ${c.untilScene} but is present again`);
  }
  if (plan.numbers.length > 2) out.push(`${plan.numbers.length} numbers; use at most two`);
  return [...new Set(out)];
}

export function reviewInstruction() {
  return [
    'You are a strict story editor for short YouTube story videos. INPUT has one or two story plans for the same topic (and any problems the app found in each).',
    'Score each plan from 0 to 10 on: (i) the turning point is caused by the mistake the lesson warns about, so the story PROVES its lesson (most important); (m) everything is consistent (nobody who dies or leaves comes back, the hook\'s promise is answered, realistic details); (n) the hook does NOT give away the ending; (p) "breakMoment" shows the mistake causing the loss on screen; (o) ONE lesson: a contrast person proves the same lesson, not a different one; (j) the hook makes viewers curious; (l) the consequence is shown and felt; and how much a viewer would care.',
    'The plans are written in English on purpose (only "title" and "hook" are in the video language): never list that as a problem.',
    'Pick the better plan. For the picked plan, list every remaining problem with a concrete fix (which scene, what to change). Problems the app found count too. If it has none, return an empty list.',
    'Return ONLY JSON: {"scores": [number, number], "best": 0 | 1, "why": string, "problems": [string]}.'
  ].join('\n');
}
export function fixInstruction({language = 'Hindi', maxSeconds = 60} = {}) {
  return [
    'You plan short YouTube story videos. INPUT has a story plan and the editor\'s problems with it. Fix every problem with the smallest changes that do it, keeping what works.',
    planInstruction({language, maxSeconds}).split('\n').slice(1, 6).join('\n'),
    `Return ONLY JSON: {"plan": PLAN} where PLAN is ${PLAN_SHAPE}.`
  ].join('\n');
}

// The plan as the script writer reads it.
export function planDirective(plan) {
  if (!plan) return '';
  const who = plan.characters.map(c => `${c.name} (${c.role || 'person'}${c.fate !== 'alive' ? `; ${c.fate === 'dies' ? 'dies' : 'leaves'} in scene ${c.untilScene}, never present after that` : ''})`).join('; ');
  const beats = plan.beats.map(b => `scene ${b.scene} [${b.purpose}]: ${b.event}${b.present.length ? ` (present: ${b.present.join(', ')})` : ''}`).join(' | ');
  return `APPROVED STORY PLAN — write the narration from this plan: one scene per beat, in this order, with these people and what happens to them; do not add people, change who dies or leaves, or change the lesson. Use the hook exactly: "${plan.hook}" (the story answers: ${plan.hookQuestion}). People: ${who}. The mistake that causes the turning point: ${plan.mistake}.${plan.breakMoment ? ` Show this moment as a scene, with the action or words said (it proves the mistake caused the loss): ${plan.breakMoment}.` : ''}${plan.contrast ? ` Contrast (it proves the same lesson; introduce the person before they act): ${plan.contrast}.` : ''} Consequence: ${plan.consequence}.${plan.sting ? ` Painful detail to include: ${plan.sting}.` : ''} Lesson (say it once, plainly): ${plan.lesson}. Tell it all in one past-tense narrator voice; end with a sharp callback to the hook, never a generic line. Viewer action: ${plan.viewerAction}. Beats: ${beats}.${plan.numbers.length ? ` Numbers to use (no others): ${plan.numbers.join(', ')}.` : ' Use no numbers unless a beat needs one.'}`;
}
// Short text for logs and Telegram.
export function planSummary(plan, {html = false, esc = s => s} = {}) {
  if (!plan) return '';
  const b = s => html ? `<b>${esc(s)}</b>` : s;
  const lines = [
    `${b('Hook')}: ${esc(plan.hook)}`,
    `${b('Mistake')}: ${esc(plan.mistake)}${plan.contrast ? ` (contrast: ${esc(plan.contrast)})` : ''}`,
    ...(plan.breakMoment ? [`${b('Moment it breaks')}: ${esc(plan.breakMoment)}`] : []),
    `${b('Consequence')}: ${esc(plan.consequence)}${plan.sting ? ` (${esc(plan.sting)})` : ''}`,
    `${b('Lesson')}: ${esc(plan.lesson)}`,
    ...plan.beats.map(x => `${x.scene}. ${esc(x.event)}`)
  ];
  return lines.join('\n');
}

// The whole planning step. writer and reviewer have generateJson(instruction, input, label).
// Returns {plan, problems, scores, why, fixed, candidates}; throws only if no plan at all.
export async function makeStoryPlan({writer, reviewer, topic, profile = {}, language = 'Hindi', maxSeconds = 60, recentStories = [], log = () => {}}) {
  const input = planInput({topic, profile, language, maxSeconds, recentStories});
  const answer = await writer.generateJson(planInstruction({language, maxSeconds}), input, PLAN_LABEL);
  const candidates = plansFrom(answer).slice(0, 2);
  if (!candidates.length) throw new Error('the story plan came back empty');
  const own = candidates.map(p => planProblems(p, {maxSeconds}));
  let best = own[1] && own[1].length < own[0].length ? 1 : 0, scores = [], why = '', problems = own[best];
  try {
    const rv = (typeof reviewer === 'function' ? reviewer() : reviewer) || writer; // a different AI when available
    const r = await rv.generateJson(reviewInstruction(), {topic: input.topic, language, plans: candidates.map((p, i) => ({plan: p, problemsFoundByApp: own[i]}))}, PLAN_REVIEW_LABEL);
    const pick = Number(r?.best);
    if (candidates[pick]) best = pick;
    scores = Array.isArray(r?.scores) ? r.scores.map(Number) : [];
    why = str(r?.why);
    problems = [...new Set([...(Array.isArray(r?.problems) ? r.problems.map(str).filter(Boolean) : []), ...own[best]])];
  } catch (e) { log(`The plan review did not answer (${str(e?.message).slice(0, 150)}); using the app's own checks.`, 'warning'); }
  let plan = candidates[best], fixed = false;
  if (problems.length) {
    try {
      const f = await writer.generateJson(fixInstruction({language, maxSeconds}), {plan, problems: problems.slice(0, 10)}, PLAN_FIX_LABEL);
      const p = normalizePlan(f?.plan || f);
      if (p?.beats?.length && planProblems(p, {maxSeconds}).length <= planProblems(plan, {maxSeconds}).length) { plan = p; fixed = true; }
    } catch (e) { log(`Could not fix the plan (${str(e?.message).slice(0, 150)}); writing from the best plan as it is.`, 'warning'); }
  }
  return {plan, problems, remaining: planProblems(plan, {maxSeconds}), scores, why, fixed, best, candidates};
}
