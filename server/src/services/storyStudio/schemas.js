// The JSON each Story Studio stage must return (30 Dec 2026), checked with Zod. AIs are
// loose with types, so numbers given as text are accepted and missing lists become empty;
// anything that still does not fit is sent back to the AI once with the exact problems.
import {z} from 'zod';

const text = (max = 4000) => z.preprocess(v => (v == null ? '' : typeof v === 'string' ? v : typeof v === 'number' ? String(v) : v), z.string().max(max)).transform(s => s.trim());
const need = (max = 4000) => text(max).refine(s => s.length > 0, {message: 'must not be empty'});
const list = (item, max = 50) => z.preprocess(v => (v == null ? [] : Array.isArray(v) ? v : [v]), z.array(item).max(max));
// "86", "86/100" and 86 all mean 86.
const score = z.preprocess(v => (typeof v === 'string' ? Number((v.match(/\d+(\.\d+)?/) || [NaN])[0]) : v), z.number().min(0).max(100)).transform(n => Math.round(n));
const age = z.preprocess(v => (v === '' || v == null ? undefined : typeof v === 'string' ? (Number.isFinite(parseInt(v, 10)) ? parseInt(v, 10) : undefined) : v), z.number().int().min(0).max(130).optional());

export const CharacterSchema = z.object({
  name: need(60), age, gender: text(30), role: text(120), personality: text(300), appearance: text(400), clothing: text(300),
  speakingStyle: text(200), relationships: text(300), background: text(400)
});

export const ConceptSchema = z.object({
  title: need(150), premise: need(1200), characters: list(CharacterSchema, 8).refine(a => a.length > 0, {message: 'needs at least one character'}),
  conflict: need(800), emotionalImpact: text(300), expectedEnding: need(600), structureKey: text(40), basedOn: text(200)
});

// The story spine (Pixar): every step filled means the story has a beginning, a cause-and-
// effect middle, a climax and a changed state at the end. Promises: what the story sets up
// (a question, an object, a fear) and where it pays it off.
const SPINE_KEYS = ['onceUponATime', 'everyDay', 'oneDay', 'becauseOfThat', 'becauseOfThatAgain', 'untilFinally', 'everSinceThen'];
export const SpineSchema = z.object(Object.fromEntries(SPINE_KEYS.map(k => [k, need(600)])));
export {SPINE_KEYS};

export const OutlineSchema = z.object({
  hook: need(400),
  spine: SpineSchema,
  promises: list(z.object({setup: need(300), payoff: need(300)}), 8),
  beats: list(z.object({key: text(40), label: text(80), summary: need(800), characters: list(text(60), 8)}), 16).refine(a => a.length >= 3, {message: 'needs at least 3 beats'})
});

export const StorySchema = z.object({
  title: text(150), hook: need(400),
  paragraphs: list(need(3000), 40).refine(a => a.length >= 2, {message: 'needs at least 2 paragraphs'})
});

export const CRITIC_AREAS = ['grammar', 'coherence', 'logic', 'characters', 'engagement', 'hook', 'pacing', 'repetition', 'ending', 'completeness', 'category', 'duration'];
export const CriticSchema = z.object({
  // "completeness" (30 Dec 2026) may be missing from an AI answer: it then counts as the lower of coherence and ending.
  scores: z.object(Object.fromEntries(CRITIC_AREAS.map(k => [k, k === 'completeness' ? score.optional() : score]))).transform(s => ({...s, completeness: s.completeness ?? Math.min(s.coherence, s.ending)})),
  score,
  issues: list(z.object({area: text(30), where: text(200), problem: need(500), fix: text(500)}), 30),
  strengths: list(text(300), 10),
  weakest: list(text(300), 5)
});

export const LANGUAGE_ISSUE_TYPES = ['spelling', 'matra', 'punctuation', 'gender', 'verb', 'number', 'unnatural', 'english', 'repetition', 'dialogue', 'other'];
export const LanguageSchema = z.object({
  score,
  issues: list(z.object({type: z.preprocess(v => (LANGUAGE_ISSUE_TYPES.includes(String(v)) ? String(v) : 'other'), z.string()), text: text(300), fix: text(300), why: text(300)}), 40)
});

export const RevisionSchema = z.object({title: text(150), hook: need(400), paragraphs: list(need(3000), 40).refine(a => a.length >= 2, {message: 'needs at least 2 paragraphs'})});
export const ParagraphSchema = z.object({paragraph: need(3000)});
export const HookSchema = z.object({hook: need(400), firstParagraph: need(3000)});
export const EndingSchema = z.object({paragraphs: list(need(3000), 6).refine(a => a.length >= 1, {message: 'needs the new ending paragraph(s)'})});

export const SceneVisualSchema = z.object({
  sceneNumber: z.preprocess(v => Number(v), z.number().int().min(1)),
  charactersPresent: list(text(60), 8), location: text(200), visualDescription: need(800), imagePrompt: need(1500),
  cameraAngle: text(80), mood: text(120), background: text(300)
});
export const MissingCharactersSchema = z.object({characters: list(CharacterSchema, 6).refine(a => a.length > 0, {message: 'needs the characters'})});
export const ScenesSchema = z.object({scenes: list(SceneVisualSchema, 30).refine(a => a.length > 0, {message: 'needs the scenes'})});

// Readable list of what was wrong, for the "fix your JSON" retry and for errors.
export function schemaProblems(error) {
  return (error?.issues || []).slice(0, 8).map(i => `${i.path.join('.') || 'answer'}: ${i.message}`);
}
