// Script rules shared by every script AI. 30 Dec 2026: the story system was removed; every
// video is fact-style, in one of the formats in videoFormats.js (amazing facts, harsh truths,
// money sense, India history, riddles and quizzes). The file keeps its name because many
// modules import it.
import {FORMATS, formatOf, formatKeyOf, formatSceneRule, formatChecklist} from './videoFormats.js';

// About one scene per 8-9 seconds of the maximum length: 60 s → 7 scenes.
export function sceneCountFor(maxSeconds = 60) {
  const s = Number(maxSeconds) || 60;
  const ideal = Math.round(s / 8.5);
  const max = Math.min(9, Math.max(5, ideal));
  return {min: Math.max(4, Math.min(max - 1, ideal - 1)), max};
}

// The scene and script rules for the profile's format (format key, or a profile).
export function sceneRule(maxSeconds = 60, {format = 'facts'} = {}) {
  return formatSceneRule(maxSeconds, FORMATS[format] ? format : 'facts', sceneCountFor);
}
export const factRule = (maxSeconds = 60, format = 'facts') => sceneRule(maxSeconds, {format});

export const HOOK_RULE = 'a single hook of 3-9 spoken words (under 10 words, one sentence) that can be said within 3 seconds and makes the viewer want to keep watching: a surprising fact, a bold truth or a question that hits home; never a vague slogan, and never the answer itself';

// Every video is fact-style now (kept so callers need not change).
export const isFactProfile = () => true;

// pass/score from the per-point verdicts: the AI cannot pass a script it marked as failing.
// Answers without "checks" (an older or different AI) are left as they are.
const VERDICT = v => { const s = String(v || '').toLowerCase(); return /fail|no\b|false/.test(s) ? 'fail' : /weak|partial|minor/.test(s) ? 'weak' : 'ok'; };
export const FACT_POINTS = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
export const FACT_FAIL_POINTS = ['a', 'c', 'd', 'e'];
export function applyQaChecks(qa, {points = FACT_POINTS, failPoints = ['a', 'c', 'd', 'e']} = {}) {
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

export const FACT_QA_JSON = '{"checks":{"a":"ok","b":"ok","c":"ok","d":"ok","e":"ok","f":"ok","g":"ok"},"pass":true,"score":0,"notes":["scene N: the problem → a better wording"]}';
export const FACT_ANSWER_RULE = 'HOW TO ANSWER: first read the whole script and decide each point (a)-(g) one by one; in "checks" write "ok", "weak" or "fail" for every point. Only then set "pass" and "score". Every "weak" or "fail" needs a note naming the scene, the exact problem and a better wording. ';
// The check for the profile's format.
export function qaPack(profile) {
  const key = formatKeyOf(profile);
  const f = formatOf(key);
  return {format: key, checklist: formatChecklist(key), answerRule: FACT_ANSWER_RULE, json: FACT_QA_JSON, points: FACT_POINTS, failPoints: f.checks.filter(c => c[2]).map(c => c[0])};
}
// The checks in plain words, for the dashboard.
export const checkLabelsFor = key => formatOf(key).checks;
export const FACT_CHECK_LABELS = checkLabelsFor('facts');
