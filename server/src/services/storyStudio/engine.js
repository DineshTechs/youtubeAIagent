// Hindi Story Studio engine (30 Dec 2026). A story is made in stages, each saved as it
// finishes so a failed stage can be run again on its own:
//   concept → outline → write → check (AI critic + AI language check + the app's own checks,
//   revised up to 3 times while below the quality bar) → scenes (narration split by the app,
//   pictures described by the AI).
// Every AI answer must match its Zod schema; a wrong answer is sent back once with the
// problems, then the stage fails with a clear error (it never crashes the server).
import StudioStory from '../../models/StudioStory.js';
import StoryCategory from '../../models/StoryCategory.js';
import StoryTemplate from '../../models/StoryTemplate.js';
import StoryValidation from '../../models/StoryValidation.js';
import StoryGenerationHistory from '../../models/StoryGenerationHistory.js';
import {aiEvents, studioScope} from '../ai/aiEvents.js';
import {STRUCTURES, TEMPLATES} from './catalog.js';
import {classicByKey, classicsFor, referenceClassic} from './classics.js';
import {ensureCatalog} from './seed.js';
import {getStudioSettings, REVIEW_STAGES} from './settings.js';
import {wordBudget, countWords, secondsFor, sceneCountFor} from './durations.js';
import {hindiChecks, splitSentences} from './hindiChecks.js';
import * as P from './prompts.js';
import {ConceptSchema, OutlineSchema, StorySchema, CriticSchema, LanguageSchema, RevisionSchema, ParagraphSchema, HookSchema, EndingSchema, ScenesSchema, MissingCharactersSchema, schemaProblems, CRITIC_AREAS} from './schemas.js';

export const STAGES = ['concept', 'outline', 'write', 'check', 'scenes'];
const STAGE_PROVIDER = {concept: 'concept', outline: 'concept', write: 'write', scenes: 'scenes'};
const short = e => String(e?.message || e || 'unknown error').replace(/\s+/g, ' ').slice(0, 400);

export class StageError extends Error {
  constructor(stage, message, {status = 502} = {}) { super(message); this.stage = stage; this.status = status; }
}

// ---- AI calls -------------------------------------------------------------------------

async function providerFor(stageKey, settings, deps, writerId = null) {
  const s = settings.stages[stageKey] || {provider: 'auto'};
  // Loaded when first needed, so this module can be tested without the AI SDKs.
  const get = deps.getStageProvider || (await import('../ai/index.js')).getStageProvider;
  return get({...s, review: REVIEW_STAGES.has(stageKey), writerId});
}

// One AI call that must return JSON matching `schema`. A wrong answer gets one more try
// with the exact problems; every attempt is written to StoryGenerationHistory.
export async function aiJson({provider, instruction, input, label, schema, storyId, stage, action = '', deps = {}}) {
  const History = deps.History || StoryGenerationHistory;
  let lastProblems = [], lastRaw = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const started = Date.now();
    const ask = attempt === 1 ? instruction
      : `${instruction}\n\nYOUR LAST ANSWER DID NOT MATCH THE REQUIRED JSON. Problems: ${lastProblems.join('; ')}. Your last answer was: ${JSON.stringify(lastRaw).slice(0, 3000)}\nReturn the complete corrected JSON object.`;
    let raw;
    try {
      raw = await provider.generateJson(ask, input, `Story Studio ${label}`);
    } catch (e) {
      if (e?.code === 'JOB_CANCELLED') throw e;
      await History.create({storyId, stage, action, provider: provider.lastUsed || '', ok: false, ms: Date.now() - started, error: short(e), attempt}).catch(() => {});
      throw new StageError(stage, `The AI could not do the ${label} step: ${short(e)}`);
    }
    const parsed = schema.safeParse(raw);
    await History.create({storyId, stage, action, provider: provider.lastUsed || '', ok: parsed.success, ms: Date.now() - started, error: parsed.success ? undefined : schemaProblems(parsed.error).join('; '), attempt}).catch(() => {});
    if (parsed.success) return {data: parsed.data, provider: provider.lastUsed || ''};
    lastProblems = schemaProblems(parsed.error); lastRaw = raw;
  }
  throw new StageError(stage, `The AI's answer for the ${label} step was not in the expected form twice (${lastProblems.join('; ')}). Press Retry to try this step again.`);
}

// ---- What a stage needs to know -----------------------------------------------------

async function catalogFor(story, deps = {}) {
  if (!deps.skipSeed) await ensureCatalog();
  const Category = deps.Category || StoryCategory, Template = deps.Template || StoryTemplate;
  const category = (await Category.findOne({key: story.categoryKey}).lean()) || {key: story.categoryKey, name: story.categoryKey, tone: '', notes: ''};
  const templateKey = story.templateKey || category.templateKey || '';
  const template = templateKey ? (await Template.findOne({key: templateKey, archived: {$ne: true}}).lean()) || null : null;
  return {category, template};
}

function beatsFor(story, template) {
  if (template?.beats?.length) return template.beats;
  const key = story.structureKey || story.concept?.structureKey || 'classic';
  const s = STRUCTURES.find(x => x.key === key) || STRUCTURES[0];
  return s.beats.map(([k, label, guidance]) => ({key: k, label, guidance}));
}

function ctxFor(story, extra = {}) {
  const budget = wordBudget(story.durationSec, story.wpm);
  return {language: story.language || 'hi', style: story.style || 'simple', audience: story.audience, tone: story.tone, endingStyle: story.endingStyle || 'auto', idea: story.idea, characterNotes: story.characterNotes, budget, ...extra};
}

const storyText = story => ({title: story.title, hook: story.hook, paragraphs: story.paragraphs});
const planOf = story => (story.outline?.spine ? {spine: story.outline.spine, promises: story.outline.promises || []} : undefined);
const charactersText = chars => (chars || []).map(c => ({name: c.name, age: c.age, gender: c.gender, role: c.role, personality: c.personality, appearance: c.appearance, clothing: c.clothing, speakingStyle: c.speakingStyle, relationships: c.relationships}));

// ---- Quality ----------------------------------------------------------------------------

// Overall score: 70% the critic, 30% the language check, minus the app's own findings
// (3 per error, 0.5 per warning, at most 15). A story below the bar, or with too many
// words for its time or not in Devanagari, does not pass.
// 30 Dec 2026: every area must also reach `minArea` (default 80), so a story with a weak
// logic, completeness or hook score cannot pass on the strength of the others.
export function combineQuality({critic, language, deterministic, threshold, minArea = 0}) {
  const penalty = Math.min(15, Math.round(deterministic.errors * 3 + deterministic.warnings * 0.5));
  const base = critic.score * 0.7 + language.score * 0.3;
  const score = Math.max(0, Math.min(100, Math.round(base - penalty)));
  const blocking = deterministic.issues.filter(i => i.severity === 'error' && ['length', 'script', 'hook'].includes(i.type)).map(i => i.message);
  const weak = minArea ? [...CRITIC_AREAS.filter(k => Number(critic.scores[k]) < minArea).map(k => [k, critic.scores[k]]), ...(language.score < minArea ? [['language', language.score]] : [])] : [];
  for (const [k, v] of weak) blocking.push(`${k} scored ${v} (every area needs ${minArea})`);
  const quality = {score, threshold, minArea, pass: score >= threshold && !blocking.length, penalty, language: language.score, grammar: Math.round((critic.scores.grammar + language.score) / 2)};
  for (const k of CRITIC_AREAS) if (k !== 'grammar') quality[k] = critic.scores[k];
  quality.continuity = critic.scores.characters;
  if (blocking.length) quality.blocking = blocking;
  if (weak.length) quality.weakAreas = weak.map(([k]) => k);
  return quality;
}

async function runChecks(story, {settings, deps, round, reason}) {
  const {category} = await catalogFor(story, deps);
  const ctx = ctxFor(story, {category, words: countWords(story.paragraphs.join(' '))});
  const input = {...storyText(story), characters: charactersText(story.characters), plan: planOf(story)};
  const deterministic = hindiChecks({paragraphs: story.paragraphs, hook: story.hook, language: ctx.language, budget: ctx.budget});
  // The AI that wrote (or last revised) the story checks it last, if at all.
  const writer = story.lastWriter || story.stages?.write?.provider || null;
  const [criticP, languageP] = await Promise.all([providerFor('critic', settings, deps, writer), providerFor('language', settings, deps, writer)]);
  const [critic, language] = await Promise.all([
    aiJson({provider: criticP, instruction: P.criticInstruction(ctx), input, label: 'critic (quality check)', schema: CriticSchema, storyId: story._id, stage: 'check', action: reason, deps}),
    aiJson({provider: languageP, instruction: P.languageInstruction(ctx), input: storyText(story), label: 'language check (quality check)', schema: LanguageSchema, storyId: story._id, stage: 'check', action: reason, deps})
  ]);
  const quality = combineQuality({critic: critic.data, language: language.data, deterministic, threshold: settings.threshold, minArea: settings.minArea});
  const Validation = deps.Validation || StoryValidation;
  await Validation.create({storyId: story._id, round, reason, score: quality.score, pass: quality.pass, threshold: settings.threshold, critic: critic.data, language: language.data, deterministic, criticProvider: critic.provider, languageProvider: language.provider}).catch(() => {});
  return {quality, critic: {...critic.data, provider: critic.provider}, languageCheck: {...language.data, provider: language.provider}, deterministic};
}

function problemsFor({critic, languageCheck, deterministic, quality}) {
  const out = [];
  for (const a of quality?.weakAreas || []) out.push(`[${a}] scored below ${quality.minArea}: fix what makes it weak${a === 'completeness' ? ' (show the climax as a scene, show the new normal after it, answer every question the hook raises, pay off every set-up)' : ''}.`);
  if (quality && !quality.pass) for (const w of critic?.weakest || []) out.push(`[weak point] ${w}`);
  for (const i of critic?.issues || []) out.push(`[${i.area}] ${i.where ? `"${i.where}": ` : ''}${i.problem}${i.fix ? ` → ${i.fix}` : ''}`);
  for (const i of languageCheck?.issues || []) out.push(`[language: ${i.type}] "${i.text}" → "${i.fix}"${i.why ? ` (${i.why})` : ''}`);
  for (const i of deterministic?.issues || []) out.push(`[${i.type}] ${i.message}${i.text ? ` ("${i.text}")` : ''}`);
  return out.slice(0, 40);
}

// ---- Scenes -------------------------------------------------------------------------------

// The app splits the narration itself (so every word is spoken exactly once, in order), by
// sentences, into scenes of about equal length.
// A sentence over 20 words is cut at a comma, dash or semicolon, so no scene runs too long.
function shortPieces(sentence) {
  if (countWords(sentence) <= 20) return [sentence];
  const parts = sentence.split(/(?<=[,—;–])\s*/u).map(s => s.trim()).filter(Boolean);
  const out = [];
  for (const p of parts) { if (out.length && countWords(out[out.length - 1]) < 6) out[out.length - 1] += ` ${p}`; else out.push(p); }
  if (out.length > 1 && countWords(out[out.length - 1]) < 5) out[out.length - 2] += ` ${out.pop()}`;
  return out;
}
// A time jump starts a new scene (30 Dec 2026), so one picture never has to show two moments.
const TIME_JUMP = /^(अगली|अगले|उस रात|उस दिन|उसी रात|कुछ (दिन|हफ़्ते|हफ्ते|महीने|साल|घंटे)|(दो|तीन|चार|पाँच|कई) (दिन|हफ़्ते|हफ्ते|महीने|साल) बाद|सालों बाद|महीनों बाद|बरसों बाद|सुबह होते|शाम को|रात को|अब हर|तब से|उस दिन से|the next|next (morning|day|night)|later|years later|months later|that night|the following)/iu;
function groupEvenly(sentences, count) {
  const total = sentences.reduce((n, s) => n + countWords(s), 0);
  const per = total / count;
  const groups = [];
  let cur = [], curWords = 0;
  for (let i = 0; i < sentences.length; i++) {
    const w = countWords(sentences[i]);
    const left = sentences.length - i, groupsLeft = count - groups.length;
    // Split when this group is full (and enough sentences are left), or when every
    // remaining sentence is needed to fill the remaining scenes.
    const must = cur.length && left <= groupsLeft - 1;
    const full = cur.length && curWords + w / 2 > per && groupsLeft > 1 && left >= groupsLeft - 1;
    if (must || full) { groups.push(cur); cur = []; curWords = 0; }
    cur.push(sentences[i]); curWords += w;
  }
  if (cur.length) groups.push(cur);
  return groups;
}
// Scenes never cross a paragraph or a time jump; the scene count is shared out between those
// blocks by their length.
export function splitIntoScenes(paragraphs, seconds, wpm) {
  const blocks = [];
  for (const p of paragraphs) {
    let block = [];
    for (const s of splitSentences(p).flatMap(shortPieces)) {
      if (block.length && TIME_JUMP.test(s.trim())) { blocks.push(block); block = []; }
      block.push(s);
    }
    if (block.length) blocks.push(block);
  }
  const total = blocks.flat().reduce((n, s) => n + countWords(s), 0);
  if (!total) return [];
  const target = Math.max(blocks.length, sceneCountFor(seconds));
  const groups = blocks.flatMap(b => {
    const words = b.reduce((n, s) => n + countWords(s), 0);
    return groupEvenly(b, Math.max(1, Math.min(b.length, Math.round(target * words / total))));
  });
  return groups.map((g, i) => { const narration = g.join(' '); const words = countWords(narration); return {sceneNumber: i + 1, narration, words, durationSec: secondsFor(words, wpm)}; });
}

// The same look for a person in every picture: their description is added to the prompt of
// every scene they are in, unless the AI already used it.
export function withCharacterLooks(prompt, present, characters) {
  let out = String(prompt || '').trim();
  for (const name of present || []) {
    const c = (characters || []).find(x => x.name && String(x.name).toLowerCase() === String(name).toLowerCase());
    if (!c) continue;
    const look = [c.age ? `${c.age}-year-old` : '', c.gender, c.appearance, c.clothing ? `wearing ${c.clothing}` : ''].filter(Boolean).join(', ');
    if (look && !out.toLowerCase().includes(String(c.appearance || look).toLowerCase().slice(0, 30))) out += `. ${c.name}: ${look}`;
  }
  if (!/9:16/.test(out)) out += '. Vertical 9:16 frame, no written words in the picture';
  return out;
}

async function describeScenes(story, splits, {settings, deps, only = null, instruction = ''}) {
  const provider = await providerFor('scenes', settings, deps);
  const ctx = ctxFor(story, {count: splits.length, sceneNumber: only});
  const input = {title: story.title, characters: charactersText(story.characters), scenes: splits.map(s => ({sceneNumber: s.sceneNumber, narration: s.narration}))};
  const ask = only ? P.oneSceneInstruction(ctx, instruction) : P.scenesInstruction(ctx);
  const {data} = await aiJson({provider, instruction: ask, input, label: only ? `scene ${only}` : 'scenes', schema: ScenesSchema, storyId: story._id, stage: 'scenes', action: only ? 'regenerate-scene' : '', deps});
  const byNumber = new Map(data.scenes.map(s => [s.sceneNumber, s]));
  const want = only ? [only] : splits.map(s => s.sceneNumber);
  const missing = want.filter(n => !byNumber.has(n));
  if (missing.length) throw new StageError('scenes', `The AI described the wrong scenes (missing scene ${missing.join(', ')}). Press Retry for the scenes step.`);
  return byNumber;
}

const sceneFrom = (split, v, characters) => ({...split, charactersPresent: v.charactersPresent, location: v.location, visualDescription: v.visualDescription, imagePrompt: withCharacterLooks(v.imagePrompt, v.charactersPresent, characters), cameraAngle: v.cameraAngle, mood: v.mood, background: v.background, stale: false});

// ---- The pipeline ---------------------------------------------------------------------------

async function logTo(story, message, level = 'info') {
  story.log.push({at: new Date(), level, message: String(message).slice(0, 600)});
  if (story.log.length > 200) story.log = story.log.slice(-200);
}

async function stage(story, name, fn) {
  story.currentStage = name;
  story.stages[name] = {status: 'running', at: new Date()};
  story.heartbeatAt = new Date();
  await story.save();
  const started = Date.now();
  try {
    const provider = await fn();
    story.stages[name] = {status: 'done', at: new Date(), ms: Date.now() - started, provider: provider || ''};
    await story.save();
  } catch (e) {
    story.stages[name] = {status: 'failed', at: new Date(), ms: Date.now() - started, error: short(e)};
    throw e;
  }
}

// A story from your library in the same category that scored well, as an example of the
// quality you liked (only its text, shortened).
async function libraryExample(story, deps) {
  const Model = deps.Story || StudioStory;
  const q = Model.findOne?.({_id: {$ne: story._id}, inLibrary: true, categoryKey: story.categoryKey, 'quality.score': {$gte: 85}});
  if (!q) return '';
  const row = await q.sort({'quality.score': -1}).select('title script').lean().catch(() => null);
  return row?.script ? `"${row.title}": ${String(row.script).replace(/\s+/g, ' ').slice(0, 1200)}` : '';
}

async function recentPremises(story, deps) {
  const Model = deps.Story || StudioStory;
  const rows = await Model.find({_id: {$ne: story._id}, 'concept.premise': {$exists: true}}).sort({createdAt: -1}).limit(15).select('title concept.premise').lean();
  return rows.map(r => ({title: r.title, premise: String(r.concept?.premise || '').slice(0, 200)}));
}

const STAGE_FNS = {
  async concept(story, {settings, deps}) {
    const {category} = await catalogFor(story, deps);
    const provider = await providerFor('concept', settings, deps);
    const classic = story.mode === 'adapt' ? classicByKey(story.classicKey) : referenceClassic(category.key, String(story._id));
    if (story.mode === 'adapt' && !classic) throw new StageError('concept', 'Pick a classic story to adapt.', {status: 400});
    const ctx = ctxFor(story, {category, structures: STRUCTURES, structureKey: story.structureKey, recent: await recentPremises(story, deps), mode: story.mode, classic, setting: story.setting, example: await libraryExample(story, deps)});
    const {data, provider: who} = await aiJson({provider, instruction: P.conceptInstruction(ctx), input: {category: category.key}, label: 'concept', schema: ConceptSchema, storyId: story._id, stage: 'concept', deps});
    if (!STRUCTURES.some(s => s.key === data.structureKey)) data.structureKey = story.structureKey || category.structureKey || 'classic';
    if (story.mode === 'adapt' && classic && !data.basedOn) data.basedOn = `${classic.title} (${classic.source})`;
    if (story.mode !== 'adapt') data.basedOn = '';
    story.concept = data;
    story.title = data.title;
    story.characters = data.characters;
    if (!story.structureKey) story.structureKey = data.structureKey;
    await logTo(story, `Concept: “${data.title}” (${data.characters.map(c => c.name).join(', ')}).`);
    return who;
  },
  async outline(story, {settings, deps}) {
    const {template} = await catalogFor(story, deps);
    const provider = await providerFor('concept', settings, deps);
    const beats = beatsFor(story, template);
    const ctx = ctxFor(story, {beats});
    const {data, provider: who} = await aiJson({provider, instruction: P.outlineInstruction(ctx), input: {concept: story.concept, characters: charactersText(story.characters)}, label: 'outline', schema: OutlineSchema, storyId: story._id, stage: 'outline', deps});
    story.outline = data;
    await addMissingCharacters(story, data.beats.flatMap(b => b.characters || []), {settings, deps, haystack: [data.hook, ...data.beats.map(b => b.summary), ...Object.values(data.spine || {})].join(' ')});
    await logTo(story, `Outline: ${data.beats.length} beats (${template ? template.name : story.structureKey}).`);
    return who;
  },
  async write(story, {settings, deps}) {
    const provider = await providerFor('write', settings, deps);
    const ctx = ctxFor(story);
    const {data, provider: who} = await aiJson({provider, instruction: P.writeInstruction(ctx), input: {concept: story.concept, outline: story.outline, characters: charactersText(story.characters)}, label: 'write (story generation)', schema: StorySchema, storyId: story._id, stage: 'write', deps});
    applyText(story, data);
    story.lastWriter = who;
    await logTo(story, `Story written: ${countWords(story.script)} words (target about ${ctx.budget.target}).`);
    return who;
  },
  async check(story, {settings, deps}) {
    let result = await runChecks(story, {settings, deps, round: 0, reason: 'first check'});
    let best = {text: storyText(story), result};
    await logTo(story, `Check: ${result.quality.score}/100 (bar ${settings.threshold}).`);
    for (let round = 1; !best.result.quality.pass && round <= settings.maxRevisions; round++) {
      const provider = await providerFor('revise', settings, deps);
      const problems = problemsFor(best.result);
      const ctx = ctxFor(story);
      const {data, provider: reviser} = await aiJson({provider, instruction: P.reviseInstruction(ctx), input: {...best.text, characters: charactersText(story.characters), plan: planOf(story), problems}, label: 'revise (story generation)', schema: RevisionSchema, storyId: story._id, stage: 'check', action: `revision ${round}`, deps});
      applyText(story, data);
      story.lastWriter = reviser || story.lastWriter;
      story.revisions = (story.revisions || 0) + 1;
      result = await runChecks(story, {settings, deps, round, reason: `after revision ${round}`});
      await logTo(story, `Revision ${round}: ${result.quality.score}/100 (was ${best.result.quality.score}).`);
      // Keep the better version; a revision that makes it worse is dropped.
      if (result.quality.score >= best.result.quality.score) best = {text: storyText(story), result};
      else { applyText(story, best.text); await logTo(story, `Kept the earlier version (${best.result.quality.score}), as revision ${round} scored lower.`); }
    }
    story.quality = best.result.quality; story.critic = best.result.critic; story.languageCheck = best.result.languageCheck; story.deterministic = best.result.deterministic;
    story.validationStale = false;
    if (!best.result.quality.pass) await logTo(story, `Below the bar after ${settings.maxRevisions} revision${settings.maxRevisions === 1 ? '' : 's'} (${best.result.quality.score}/${settings.threshold}); marked “needs review”.`, 'warning');
    return best.result.critic.provider;
  },
  async scenes(story, {settings, deps}) {
    const splits = splitIntoScenes(story.paragraphs, story.durationSec, story.wpm);
    if (!splits.length) throw new StageError('scenes', 'The story has no sentences to split into scenes.');
    const visuals = await describeScenes(story, splits, {settings, deps});
    // Someone in a picture who has no profile yet (e.g. the landlord) gets one, so they look
    // the same in every scene.
    const added = await addMissingCharacters(story, [...visuals.values()].flatMap(v => v.charactersPresent || []), {settings, deps, haystack: story.paragraphs.join(' ')});
    story.scenes = splits.map(s => sceneFrom(s, visuals.get(s.sceneNumber), story.characters));
    if (added.length) await logTo(story, `Added a fixed look for ${added.join(', ')}.`);
    story.scenesStale = false;
    await logTo(story, `${story.scenes.length} scenes with picture prompts.`);
    return '';
  }
};

// AI progress lines and token use of this story's calls, saved on the story as they come.
function listenFor(Model, id, {log = true} = {}) {
  const mine = e => String(e?.studioId || '') === String(id);
  const onProgress = e => { if (log && mine(e)) Model.updateOne({_id: id}, {$push: {log: {at: e.at || new Date(), level: e.level || 'info', message: String(e.message || '').slice(0, 600)}}, $set: {heartbeatAt: new Date()}}).catch(() => {}); };
  const onUsage = e => { if (mine(e)) Model.updateOne({_id: id}, {$inc: {'usage.calls': 1, 'usage.input': e.input || 0, 'usage.output': e.output || 0, 'usage.thinking': e.thinking || 0}}).catch(() => {}); };
  aiEvents.on('progress', onProgress); aiEvents.on('usage', onUsage);
  return () => { aiEvents.off('progress', onProgress); aiEvents.off('usage', onUsage); };
}

// The narration must open with the hook (30 Dec 2026): a revision once dropped it, and the
// video then opened on scenery. If the first paragraph does not start with it, it is put back.
export function opensWithHook(hook, paragraphs) {
  const n = t => String(t || '').replace(/[।॥.,!?;:"“”'‘’()\[\]—–\s-]/g, '');
  const h = n(hook);
  return !h || n(paragraphs[0]).startsWith(h.slice(0, Math.max(8, Math.floor(h.length * 0.8))));
}
// Every person who appears gets a profile (name, age, look, clothes) (30 Dec 2026).
const sameName = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
// Only names that really occur in the story text count (an AI may spell a known name in
// another script, e.g. "Munna" for मुन्ना; that is not a new person).
async function addMissingCharacters(story, names, {settings, deps, haystack = ''}) {
  const known = story.characters || [];
  const missing = [...new Set(names.map(n => String(n || '').trim()).filter(n => n && n.length <= 60 && (!haystack || haystack.includes(n)) && !known.some(c => sameName(c.name, n) || String(c.name).includes(n) || n.includes(c.name))))].slice(0, 5);
  if (!missing.length) return [];
  const provider = await providerFor('concept', settings, deps);
  const {data} = await aiJson({provider, instruction: P.missingCharactersInstruction(missing), input: {title: story.title, premise: story.concept?.premise, characters: charactersText(known), story: (story.paragraphs || []).join(' ').slice(0, 3000) || story.outline?.beats?.map(b => b.summary).join(' ')}, label: 'characters', schema: MissingCharactersSchema, storyId: story._id, stage: 'characters', deps});
  const add = data.characters.filter(c => missing.some(m => sameName(m, c.name)) && !known.some(k => sameName(k.name, c.name)));
  story.characters = [...known, ...add].slice(0, 10);
  return add.map(c => c.name);
}

function applyText(story, data) {
  if (data.title) story.title = data.title;
  story.hook = data.hook || story.hook;
  const paragraphs = [...data.paragraphs];
  if (story.hook && paragraphs.length && !opensWithHook(story.hook, paragraphs)) paragraphs[0] = `${story.hook.trim()} ${paragraphs[0]}`;
  data = {...data, paragraphs};
  story.paragraphs = data.paragraphs;
  story.script = data.paragraphs.join('\n\n');
}

// Runs every stage that is not done yet, in order (so Retry continues where it failed).
export async function runStory(storyId, deps = {}) {
  const Model = deps.Story || StudioStory;
  const story = await Model.findById(storyId);
  if (!story) throw new StageError('', 'Story not found.', {status: 404});
  const settings = deps.settings || await getStudioSettings();
  story.status = 'generating'; story.error = ''; story.targetWords = wordBudget(story.durationSec, story.wpm).target;
  if (!story.stages) story.stages = {};
  for (const s of STAGES) if (!story.stages[s]) story.stages[s] = {status: 'pending'};
  await story.save();
  const off = listenFor(Model, story._id);
  try {
    await studioScope.run(String(story._id), async () => {
      for (const name of STAGES) {
        if (story.stages[name]?.status === 'done') continue;
        await stage(story, name, () => STAGE_FNS[name](story, {settings, deps}));
      }
    });
    story.status = story.quality?.pass ? 'ready' : 'needs-review';
    story.currentStage = '';
    await logTo(story, story.status === 'ready' ? `Ready: ${story.quality.score}/100.` : 'Done, but needs your review (below the quality bar). An AI score is a guide, not a guarantee of correct grammar or facts.');
  } catch (e) {
    story.status = 'failed';
    story.error = short(e);
    await logTo(story, `${story.currentStage ? `Stage “${story.currentStage}” failed` : 'Failed'}: ${short(e)}`, 'error');
  } finally {
    off();
    // Progress lines were saved straight to the database meanwhile; keep them.
    const fresh = await Model.findById(story._id).select('log usage').lean().catch(() => null);
    if (fresh) { const mine = new Set(story.log.map(l => `${+new Date(l.at)}|${l.message}`)); story.log = [...story.log, ...(fresh.log || []).filter(l => !mine.has(`${+new Date(l.at)}|${l.message}`))].sort((a, b) => new Date(a.at) - new Date(b.at)).slice(-200); story.usage = fresh.usage; }
    await story.save();
  }
  return story;
}

// Retry from a stage: that stage and every later one run again.
export function resetFrom(story, stageName) {
  const i = STAGES.indexOf(stageName);
  if (i < 0) throw new StageError('', `Unknown stage: ${stageName}`, {status: 400});
  if (!story.stages) story.stages = {};
  for (const s of STAGES.slice(i)) story.stages[s] = {status: 'pending'};
  if (i <= STAGES.indexOf('check')) story.revisions = 0;
}

// ---- Edits (each one AI call; the checks and scenes are then marked out of date) ----------

export async function editStory(storyId, {action, index, instruction = '', endingStyle, targetSec, sceneNumber} = {}, deps = {}) {
  const Model = deps.Story || StudioStory;
  const story = await Model.findById(storyId);
  if (!story) throw new StageError('', 'Story not found.', {status: 404});
  if (story.status === 'generating' || story.status === 'queued') throw new StageError('', 'This story is still being made; wait until it is done.', {status: 409});
  const settings = deps.settings || await getStudioSettings();
  const note = String(instruction || '').slice(0, 600);
  const base = {...storyText(story), characters: charactersText(story.characters), plan: planOf(story)};
  const off = listenFor(Model, story._id, {log: false});
  const run = fn => studioScope.run(String(story._id), fn).finally(off);
  await run(async () => {
    if (action === 'rewrite-paragraph') {
      const i = Number(index);
      if (!Number.isInteger(i) || i < 0 || i >= story.paragraphs.length) throw new StageError('edit', 'Pick a paragraph to rewrite.', {status: 400});
      const {data} = await aiJson({provider: await providerFor('revise', settings, deps), instruction: P.paragraphInstruction(ctxFor(story, {index: i}), note), input: base, label: 'rewrite paragraph', schema: ParagraphSchema, storyId: story._id, stage: 'edit', action, deps});
      const paragraphs = [...story.paragraphs]; paragraphs[i] = data.paragraph;
      applyText(story, {hook: story.hook, paragraphs});
    } else if (action === 'improve-hook') {
      const {data} = await aiJson({provider: await providerFor('revise', settings, deps), instruction: P.hookInstruction(ctxFor(story), note), input: base, label: 'improve hook', schema: HookSchema, storyId: story._id, stage: 'edit', action, deps});
      applyText(story, {hook: data.hook, paragraphs: [data.firstParagraph, ...story.paragraphs.slice(1)]});
    } else if (action === 'change-ending') {
      const endCount = story.paragraphs.length > 4 ? 2 : 1;
      const style = endingStyle || story.endingStyle;
      const {data} = await aiJson({provider: await providerFor('revise', settings, deps), instruction: P.endingInstruction(ctxFor(story, {endCount}), style, note), input: base, label: 'change ending', schema: EndingSchema, storyId: story._id, stage: 'edit', action, deps});
      applyText(story, {hook: story.hook, paragraphs: [...story.paragraphs.slice(0, -endCount), ...data.paragraphs]});
      if (endingStyle) story.endingStyle = endingStyle;
    } else if (action === 'shorten' || action === 'expand') {
      const sec = Number(targetSec) || Math.round(story.durationSec * (action === 'shorten' ? 0.75 : 1.3));
      const budget = wordBudget(sec, story.wpm);
      const {data} = await aiJson({provider: await providerFor('revise', settings, deps), instruction: P.resizeInstruction(ctxFor(story), action, budget), input: base, label: action, schema: RevisionSchema, storyId: story._id, stage: 'edit', action, deps});
      applyText(story, data);
      story.durationSec = budget.seconds; story.targetWords = budget.target;
    } else if (action === 'regenerate-scene') {
      const n = Number(sceneNumber);
      const scene = story.scenes.find(s => s.sceneNumber === n);
      if (!scene) throw new StageError('edit', 'Pick a scene.', {status: 400});
      const splits = story.scenes.map(s => ({sceneNumber: s.sceneNumber, narration: s.narration, words: s.words, durationSec: s.durationSec}));
      const visuals = await describeScenes(story, splits, {settings, deps, only: n, instruction: note});
      story.scenes = story.scenes.map(s => (s.sceneNumber === n ? sceneFrom({sceneNumber: s.sceneNumber, narration: s.narration, words: s.words, durationSec: s.durationSec}, visuals.get(n), story.characters) : s));
      await logTo(story, `Scene ${n}: new picture prompt.`);
      return;
    } else if (action === 'check') {
      const r = await runChecks(story, {settings, deps, round: 0, reason: 'checked again'});
      story.quality = r.quality; story.critic = r.critic; story.languageCheck = r.languageCheck; story.deterministic = r.deterministic; story.validationStale = false;
      story.status = r.quality.pass ? 'ready' : 'needs-review';
      await logTo(story, `Checked again: ${r.quality.score}/100.`);
      return;
    } else if (action === 'rebuild-scenes') {
      await STAGE_FNS.scenes(story, {settings, deps});
      story.stages.scenes = {status: 'done', at: new Date()};
      return;
    } else throw new StageError('edit', `Unknown action: ${action}`, {status: 400});
    story.validationStale = true; story.scenesStale = true;
    await logTo(story, `Edited (${action}). Check again and rebuild the scenes when you are happy with the text.`);
  });
  // Token use was added to the database while this ran; keep it.
  const fresh = await Model.findById(story._id).select('usage').lean().catch(() => null);
  if (fresh?.usage) story.usage = fresh.usage;
  await story.save();
  return story;
}

// Manual edits from the editor (no AI). Changing the text marks checks and scenes out of date.
export function applyManualEdit(story, body = {}) {
  let textChanged = false;
  if (typeof body.title === 'string') story.title = body.title.trim().slice(0, 150);
  if (typeof body.hook === 'string' && body.hook.trim() !== story.hook) { story.hook = body.hook.trim().slice(0, 400); textChanged = true; }
  if (Array.isArray(body.paragraphs)) {
    const paragraphs = body.paragraphs.map(p => String(p || '').trim()).filter(Boolean).slice(0, 40).map(p => p.slice(0, 3000));
    if (!paragraphs.length) throw new StageError('edit', 'The story needs at least one paragraph.', {status: 400});
    if (paragraphs.join('\n\n') !== story.script) { story.paragraphs = paragraphs; story.script = paragraphs.join('\n\n'); textChanged = true; }
  }
  if (Array.isArray(body.characters)) story.characters = body.characters.slice(0, 8).map(c => ({name: String(c.name || '').slice(0, 60), age: Number.isFinite(Number(c.age)) && c.age !== '' ? Number(c.age) : undefined, gender: String(c.gender || '').slice(0, 30), role: String(c.role || '').slice(0, 120), personality: String(c.personality || '').slice(0, 300), appearance: String(c.appearance || '').slice(0, 400), clothing: String(c.clothing || '').slice(0, 300), speakingStyle: String(c.speakingStyle || '').slice(0, 200), relationships: String(c.relationships || '').slice(0, 300), background: String(c.background || '').slice(0, 400)})).filter(c => c.name);
  if (Array.isArray(body.scenes)) {
    const byN = new Map(body.scenes.map(s => [Number(s.sceneNumber), s]));
    story.scenes = story.scenes.map(s => { const e = byN.get(s.sceneNumber); if (!e) return s; const out = {...(s.toObject?.() || s)}; for (const k of ['imagePrompt', 'visualDescription', 'location', 'cameraAngle', 'mood', 'background']) if (typeof e[k] === 'string') out[k] = e[k].slice(0, 1500); return out; });
  }
  if (Array.isArray(body.tags)) story.tags = body.tags.map(t => String(t).trim().slice(0, 40)).filter(Boolean).slice(0, 20);
  if (typeof body.inLibrary === 'boolean') story.inLibrary = body.inLibrary;
  if (textChanged) { story.validationStale = true; story.scenesStale = true; }
  return {textChanged};
}

// ---- A queue, so stories are made one at a time (no flood of AI calls) -------------------
let chain = Promise.resolve();
const queued = new Set();
export function queueStory(storyId, deps = {}) {
  const id = String(storyId);
  if (queued.has(id)) return false;
  queued.add(id);
  chain = chain.then(() => runStory(id, deps)).catch(e => console.error('Story Studio:', short(e))).finally(() => queued.delete(id));
  return true;
}
export const isQueued = id => queued.has(String(id));
// A story left "generating" by a server restart is marked failed, so Retry can continue it.
export async function failStale(deps = {}) {
  const Model = deps.Story || StudioStory;
  const old = new Date(Date.now() - 15 * 60 * 1000);
  const stale = await Model.find({status: {$in: ['generating', 'queued']}, $or: [{heartbeatAt: {$lt: old}}, {heartbeatAt: null, updatedAt: {$lt: old}}]}).select('_id').lean();
  const ids = stale.map(s => s._id).filter(id => !isQueued(id));
  if (ids.length) await Model.updateMany({_id: {$in: ids}}, {$set: {status: 'failed', error: 'Stopped (the server restarted or the AI did not answer). Press Retry to continue from where it stopped.'}});
  return ids.length;
}

export {TEMPLATES};
