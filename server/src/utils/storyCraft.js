// Story rules shared by every script AI (26 Dec 2026):
// - more, shorter scenes, so the picture changes every ~8-10 seconds (QA warned about
//   12-21 second scenes);
// - a hook under 10 words, said within 3 seconds (QA warned about a 13-word, 5-second hook);
// - a stricter quality check for story videos (a weak script scored 92 and passed).

// About one scene per 8-9 seconds of the maximum length: 60 s → 7 scenes.
export function sceneCountFor(maxSeconds = 60) {
  const s = Number(maxSeconds) || 60;
  const ideal = Math.round(s / 8.5);
  const max = Math.min(9, Math.max(5, ideal));
  return {min: Math.max(4, Math.min(max - 1, ideal - 1)), max};
}

export function sceneRule(maxSeconds = 60, {planned = false, facts = false} = {}) {
  if (facts) return factRule(maxSeconds);
  const {min, max} = sceneCountFor(maxSeconds);
  // With an approved story plan (28 Dec 2026) the plan carries the story shape: fewer rules for the writer.
  if (planned) return `one scene per beat of the approved story plan, each with about 7-10 seconds of narration (roughly 18-25 spoken words; never more than 30 words in one scene); ${NARRATION_RULE}; ${STORY_MUSTS}`;
  return `${min}-${max} scenes, each with about 7-10 seconds of narration (roughly 18-25 spoken words; never more than 30 words in one scene), so the picture changes often; ${STORY_SHAPE}; ${NARRATION_RULE}; ${STORY_MUSTS}`;
}

// 26 Dec 2026: a script came out as short notes ("वेतन ₹35,000.", "दूसरा दिन, भाई का नंबर भी
// अनुत्तरित रहा.") – complete, but nothing explained. Every script AI gets this rule.
export const NARRATION_RULE = 'Narrate like a storyteller talking to one viewer, never like notes: every scene is one or two complete spoken sentences joined with natural connecting words (in Hindi: क्योंकि, फिर, तभी, लेकिन, इसलिए), and it explains what happened, why it matters and how the person felt. Never write bare fragments such as a number on its own or a list of facts. Use everyday spoken words, the way people talk at home (in Hindi: "आधी से ज़्यादा बचत", not "बचत का अधिकांश हिस्सा"), and use at most two numbers in the whole script, rounded and easy to follow by ear';

// 27 Dec 2026: scripts kept failing the quality check on points the script AI was never
// told about (no one-sentence truth, the hook said again). Now it is told up front.
// The user's rule (27 Dec 2026): the hook may come back at the END as the moral of the story;
// what is wrong is saying it (or any line) again back-to-back.
export const STORY_MUSTS = 'say the hook at the start of scene 1 and never repeat or reword it right after it (not in the next sentence or the next scene); bringing the hook back at the end as the moral of the story is good and allowed; state the core truth or lesson plainly in exactly one sentence; end with a practical takeaway for the viewer; never say the same line or idea twice in a row';

// 27 Dec 2026: stories jumped from what happened straight to the moral, with no explanation.
// Every script now follows this shape, with a scene that explains WHY.
export const STORY_SHAPE = 'tell it in this order: (1) the hook, which makes the viewer curious about what happened; (2) who the person is and their situation, with concrete details (a name, a place, the exact words someone said); (3) what happens and the turning point, CAUSED by the choice, habit or mistake the lesson is about (or shown against someone who chose differently), never by bad luck the person could not control; (4) WHY it happens: one or two scenes that explain the human reason behind it (what people feel, fear or want, and why they act that way), so the viewer understands, not just hears; (5) what it cost them or what changed in the end, in one short scene; (6) the harsh truth in one plain sentence that clearly follows from what happened; (7) what the viewer should do about it, where the hook may come back as the moral';

export const HOOK_RULE = 'a single hook of 3-9 spoken words (under 10 words, one sentence) that can be said within 3 seconds and makes the viewer want to know what happened: a surprising fact, a contradiction or an open question that the story then answers, never a vague slogan or the moral itself';

// Added to every quality check prompt.
export function storyChecklist() {
  return 'ALSO CHECK THE STORYTELLING. When the video tells a story or teaches a lesson, check: '
    + '(a) there is a clear turning point or surprise; '
    + '(b) the core truth or lesson is said plainly in one sentence; '
    + '(c) at least one specific, concrete detail (a name, an amount, a place or the exact words someone said); '
    + '(d) the ending gives the viewer a practical takeaway; '
    + '(e) any saying, idiom, proverb or quote is explained with its correct, commonly accepted meaning and the story proves that meaning, never a bent or opposite one; '
    + '(f) nothing is repeated back-to-back: the hook or any sentence must not be said again in the very next sentence or the next scene (the hook coming back at the END as the moral of the story is good storytelling, not a repetition: never flag it); '
    + '(g) the narration is told as connected spoken sentences that explain why things happen and how people feel, not as short notes or a list of facts; '
    + '(h) the story explains WHY it happens (the human reason behind it). If (h) is weak, say which scene should explain more in "notes", but (h) alone does not fail the script; '
    + '(i) the lesson FOLLOWS FROM THE STORY: the turning point is caused by the choice, habit or mistake the lesson warns about (or by a clear contrast with someone who chose differently). If the bad thing happened by bad luck the person could not control, so the story does not prove its own lesson, (i) fails; '
    + '(j) the hook makes the viewer curious (a surprising fact, a contradiction or a question the story answers), not a vague slogan or the moral itself; '
    + '(k) the narration uses everyday spoken words, not formal written ones, and at most two numbers in the whole script; '
    + '(l) before the lesson, the story shows what it cost the person or what changed in the end. '
    + '(m) everything is CONSISTENT and believable: a person who dies or leaves never appears alive or present later, and the ending never has anyone do something with a person the story has lost; who owns a phone, a message or money stays the same; the hook\'s promise is answered by the story (a hook about the father is a story about the father); medical, legal and money details are realistic. (m) fails if any of this is broken; '
    + 'If (j), (k) or (l) is weak, write a note naming the scene and a better wording, but they alone do not fail the script. '
    + 'Score honestly: give 100 only when there are no notes at all; take off about 5 points for each note. '
    + 'Set "pass" to false if (b), (d), (e), (f), (g), (i) or (m) fails, or if both (a) and (c) fail, and name each failed point in "notes". '
    + 'Also set "pass" to false for clear grammar or wrong-word mistakes in the narration language, and quote them in "notes". '
    + QA_PASS_RULE;
}

// 27 Dec 2026: scripts failed at score 78 on matters of taste. The check now fails only for
// real problems; suggestions still go in the notes.
export const QA_PASS_RULE = 'PASS RULE: set "pass" to false ONLY for the failures named above or for unsafe, misleading, unsupported, copied or off-audience content. Do not fail a script for style preferences or possible improvements: write those in "notes" and keep "pass" true. Name the exact scene and the exact problem in every note, so it can be fixed.';

// 28 Dec 2026: the check gave 100 with no notes to a script whose mother dies in scene 6 and
// is visited every Sunday in scene 8 (its whole answer was 131 tokens). Now it must give a
// verdict on every point FIRST, and the app works out pass and score from those verdicts.
export const QA_POINTS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm'];
export const QA_FAIL_POINTS = ['b', 'd', 'e', 'f', 'g', 'i', 'm'];
export const QA_JSON = '{"checks":{"a":"ok","b":"ok","c":"ok","d":"ok","e":"ok","f":"ok","g":"ok","h":"ok","i":"ok","j":"ok","k":"ok","l":"ok","m":"ok"},"pass":true,"score":0,"notes":["scene N: the problem → a better wording"]}';
export const QA_ANSWER_RULE = 'HOW TO ANSWER: first read the whole script and decide each point (a)-(m) one by one; in "checks" write "ok", "weak" or "fail" for every point (use "ok" for a point that does not apply). Only then set "pass" and "score". Every "weak" or "fail" needs a note that names the scene, the exact problem and a better wording. Grammar or wrong-word mistakes go in "notes" and count as a fail of (g). ';
const VERDICT = v => { const s = String(v || '').toLowerCase(); return /fail|no\b|false/.test(s) ? 'fail' : /weak|partial|minor/.test(s) ? 'weak' : 'ok'; };
// pass/score from the per-point verdicts: the AI cannot pass a script it marked as failing.
// Answers without "checks" (an older or different AI) are left as they are.
export function applyQaChecks(qa, {points = QA_POINTS, failPoints = QA_FAIL_POINTS} = {}) {
  if (!qa || typeof qa !== 'object' || !qa.checks || typeof qa.checks !== 'object') return qa;
  const checks = {};
  for (const k of points) checks[k] = VERDICT(qa.checks[k] ?? qa.checks[k.toUpperCase()] ?? qa.checks[`(${k})`]);
  const failed = failPoints.filter(k => checks[k] === 'fail');
  const fails = points.filter(k => checks[k] === 'fail').length, weak = points.filter(k => checks[k] === 'weak').length;
  const notes = (Array.isArray(qa.notes) ? qa.notes : []).map(n => String(n || '').trim()).filter(Boolean);
  if (failed.length && !notes.length) notes.push(`failed point(s) ${failed.map(k => `(${k})`).join(', ')}`);
  const pass = qa.pass !== false && failed.length === 0;
  const fromChecks = Math.max(0, 100 - fails * 15 - weak * 5);
  const score = Math.min(Number.isFinite(Number(qa.score)) && Number(qa.score) > 0 ? Number(qa.score) : fromChecks, fromChecks, pass ? 100 : 69);
  return {...qa, checks, pass, score, notes};
}

// ---- Fact videos (28 Dec 2026): their own script rules and their own check ----
export const isFactProfile = profile => String(profile?.content?.videoStyle || '') === 'facts';
export const FACT_NARRATION_RULE = 'Narrate like a friendly teacher talking to one curious viewer: every scene is one or two complete spoken sentences in everyday words (in Hindi: बोलचाल की भाषा), joined naturally, never notes or a list; use a number only when it makes the fact amazing, rounded and easy to follow by ear';
export function factRule(maxSeconds = 60) {
  const {min, max} = sceneCountFor(maxSeconds);
  return `${min}-${max} scenes, each with about 7-10 seconds of narration (roughly 18-25 spoken words; never more than 30 words in one scene); tell it in this order: (1) the hook, a surprising question or fact that makes the viewer want to know more; (2) 4-6 amazing facts on the topic, one per scene (a big fact may take two scenes): say the fact, then WHY or HOW it happens in simple words, with an everyday comparison the viewer can picture; (3) save the most surprising fact for last; (4) end with one line inviting the viewer to comment which fact surprised them most. Use ONLY true, well-established facts that scientists agree on; never invent numbers, dates, names or studies, and if something is uncertain, say "scientists believe". ${FACT_NARRATION_RULE}. Never say the same line or idea twice in a row. Each scene ALSO has "stockQuery": 2-4 plain English words describing real stock video footage that shows that scene (for example "octopus underwater", "lightning storm night", "honeybee on flower"), never text, logos, brand or people's names`;
}
export const FACT_POINTS = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
export const FACT_FAIL_POINTS = ['a', 'c', 'd', 'e'];
export function factChecklist() {
  return 'CHECK THIS FACT VIDEO SCRIPT on these points: '
    + '(a) every fact is TRUE and widely accepted by scientists; no invented numbers, dates, names or studies; anything uncertain is said as "scientists believe" (a false or doubtful fact fails); '
    + '(b) the hook makes the viewer curious; '
    + '(c) each fact is explained simply, why or how it happens, with an everyday comparison, in connected spoken sentences, not a list of notes; '
    + '(d) nothing is said twice in a row and nothing is padding; '
    + '(e) no grammar or wrong-word mistakes in the narration language (quote them); '
    + '(f) the most surprising fact comes last and the ending invites a comment; '
    + '(g) every scene has a "stockQuery" of 2-4 plain English words that real stock footage could show. '
    + 'Set "pass" to false if (a), (c), (d) or (e) fails. (b), (f) and (g) alone only get notes. Score honestly: 100 only with no notes, about 5 points off per note. ';
}
export const FACT_QA_JSON = '{"checks":{"a":"ok","b":"ok","c":"ok","d":"ok","e":"ok","f":"ok","g":"ok"},"pass":true,"score":0,"notes":["scene N: the problem → a better wording"]}';
export const FACT_ANSWER_RULE = 'HOW TO ANSWER: first read the whole script and decide each point (a)-(g) one by one; in "checks" write "ok", "weak" or "fail" for every point. Only then set "pass" and "score". Every "weak" or "fail" needs a note naming the scene, the exact problem and a better wording. ';
// The check that fits the profile's video style.
export function qaPack(profile) {
  return isFactProfile(profile)
    ? {checklist: factChecklist(), answerRule: FACT_ANSWER_RULE, json: FACT_QA_JSON, points: FACT_POINTS, failPoints: FACT_FAIL_POINTS}
    : {checklist: storyChecklist(), answerRule: QA_ANSWER_RULE, json: QA_JSON, points: QA_POINTS, failPoints: QA_FAIL_POINTS};
}
// The fact check in plain words, for the Fact Videos tab (28 Dec 2026). Same points as factChecklist().
export const FACT_CHECK_LABELS = [
  ['a', 'Every fact is true and well established — no invented numbers, dates, names or studies', true],
  ['b', 'The hook makes the viewer curious', false],
  ['c', 'Each fact is explained simply (why or how, with an everyday comparison), not a list of notes', true],
  ['d', 'Nothing is said twice in a row, no padding', true],
  ['e', 'No grammar or wrong-word mistakes in the narration', true],
  ['f', 'The most surprising fact comes last and the ending invites a comment', false],
  ['g', 'Every scene has good search words for its clip', false]
];
