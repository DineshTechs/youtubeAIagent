// Does a scene picture show what its narration says? (26 Dec 2026)
// After a picture passes the text check, an AI that can look at images compares it
// with the scene plan. A clear mismatch is made once more with a correction; if the
// new picture is not better, the first one is kept. No AI that can see pictures →
// the check is skipped and the video is made as before (it never blocks a video).
import fs from 'node:fs/promises';
import {spawn} from 'node:child_process';

export const MATCH_PASS_SCORE = 6;   // out of 10

const clean = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

// What the picture must show, in English (from the visual plan; the narration is
// added as a fallback for meaning).
export function matchBrief({scene = {}, plan = null, cast = []} = {}) {
  const parts = [
    plan?.narrationMeaning && `Scene meaning: ${clean(plan.narrationMeaning, 300)}`,
    plan?.keyIdea && `Key idea: ${clean(plan.keyIdea, 80)}`,
    plan?.subject && `Subject: ${clean(plan.subject, 200)}`,
    plan?.action && `Action: ${clean(plan.action, 240)}`,
    plan?.setting && `Setting: ${clean(plan.setting, 200)}`,
    plan?.emotion && `Emotion: ${clean(plan.emotion, 120)}`,
    cast.length && `People: ${cast.map(c => `${c.name} (${clean(c.look, 160)})`).join('; ')}`,
    !plan && scene.visualPrompt && `Planned picture: ${clean(scene.visualPrompt, 500)}`,
    scene.narration && `Narration (may be Hindi): ${clean(scene.narration, 500)}`
  ].filter(Boolean);
  return parts.join('\n');
}

export function matchInstruction() {
  return 'You check pictures for a YouTube video. Look at the attached picture and compare it with the scene description below. '
    + 'Score 0-10 how clearly the picture shows THIS scene: the right people (age, gender, look), doing the described action, in the described setting, with the described emotion. '
    + 'A viewer who sees only the picture should understand what is happening in the scene. 8-10 = clearly shows it; 6-7 = mostly, small details off; 3-5 = related but the main action or people are wrong or missing; 0-2 = unrelated. '
    + 'Do not judge artistic quality or style. Return ONLY JSON: {"score": <0-10>, "shows": "<one short English sentence: what the picture actually shows>", "missing": "<one short English sentence: what is wrong or missing, or empty>"}.';
}

export function parseMatch(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const score = Math.max(0, Math.min(10, Math.round(Number(r.score))));
  if (!Number.isFinite(Number(r.score))) throw new Error('the picture check gave no score');
  return {score, shows: clean(r.shows, 240), missing: clean(r.missing, 240), ok: score >= MATCH_PASS_SCORE};
}

// The prompt for the second try: the correction first (image models weigh the start
// most), then the original prompt, kept within the provider's limit.
export function matchRetryPrompt(basePrompt, verdict = {}, {plan = null, maxChars = 1850} = {}) {
  const must = [plan?.subject, plan?.action, plan?.setting].map(v => clean(v, 160)).filter(Boolean).join(', ');
  const fix = [
    must ? `Show clearly: ${must}.` : '',
    verdict.missing ? `Make sure of this: ${clean(verdict.missing, 200)}.` : '',
    verdict.shows ? `Do not show instead: ${clean(verdict.shows, 160)}.` : ''
  ].filter(Boolean).join(' ');
  const out = `${fix} ${String(basePrompt || '')}`.replace(/\s+/g, ' ').trim();
  return out.length <= maxChars ? out : out.slice(0, maxChars).replace(/\s+\S*$/, '');
}

// A small JPEG copy (512 px wide) of the picture: quick and cheap to send to the AI.
export async function smallJpeg(file, ffmpegPath = 'ffmpeg') {
  const out = `${file}.match.jpg`;
  await new Promise((resolve, reject) => {
    const child = spawn(ffmpegPath, ['-y', '-hide_banner', '-loglevel', 'error', '-i', file, '-vf', 'scale=512:-2', '-q:v', '5', '-frames:v', '1', out], {stdio: ['ignore', 'ignore', 'pipe']});
    let err = ''; child.stderr.on('data', d => err += d);
    child.on('error', reject);
    child.on('close', code => code === 0 ? resolve() : reject(new Error(`could not make the small picture copy (${err.slice(-300)})`)));
  });
  try { return await fs.readFile(out); } finally { await fs.rm(out, {force: true}).catch(() => {}); }
}

// One check: the provider (or provider chain) must offer checkImageMatch(jpeg, instruction, brief).
export async function checkScenePicture({file, scene, plan, cast = [], provider, ffmpegPath}) {
  if (!provider || typeof provider.checkImageMatch !== 'function') throw new Error('no AI that can look at pictures is set up');
  const jpeg = await smallJpeg(file, ffmpegPath);
  return parseMatch(await provider.checkImageMatch(jpeg, matchInstruction(), matchBrief({scene, plan, cast})));
}
