// Story Studio exports (30 Dec 2026): JSON (the full structured story), TXT (the script and
// scenes, to read or paste) and CSV (one row per scene; with a byte-order mark so Excel shows
// Hindi correctly).
import {countWords} from './durations.js';

export function storyJson(s) {
  const o = s.toObject ? s.toObject() : s;
  const beats = o.outline?.beats || [];
  return {
    title: o.title, category: o.categoryKey, template: o.templateKey || null, structure: o.structureKey || null, language: o.language, style: o.style,
    duration_seconds: o.durationSec, words: countWords(o.script || ''), premise: o.concept?.premise || '', conflict: o.concept?.conflict || '', emotional_impact: o.concept?.emotionalImpact || '', expected_ending: o.concept?.expectedEnding || '',
    characters: (o.characters || []).map(c => ({name: c.name, age: c.age ?? null, gender: c.gender || '', role: c.role || '', personality: c.personality || '', appearance: c.appearance || '', clothing: c.clothing || '', speaking_style: c.speakingStyle || '', relationships: c.relationships || '', background: c.background || ''})),
    structure_beats: Object.fromEntries(beats.map(b => [b.key || b.label, b.summary])),
    hook: o.hook, script: o.script, paragraphs: o.paragraphs,
    quality: o.quality ? {score: o.quality.score, grammar: o.quality.grammar, coherence: o.quality.coherence, engagement: o.quality.engagement, continuity: o.quality.continuity, language: o.quality.language, pass: o.quality.pass, threshold: o.quality.threshold, note: 'AI scores are a guide, not a guarantee of correct grammar or facts.'} : null,
    scenes: (o.scenes || []).map(c => ({scene_number: c.sceneNumber, narration: c.narration, duration_seconds: c.durationSec, characters_present: c.charactersPresent || [], location: c.location || '', visual_description: c.visualDescription || '', image_prompt: c.imagePrompt || '', camera_angle: c.cameraAngle || '', mood: c.mood || '', background: c.background || ''})),
    created_at: o.createdAt
  };
}

export function storyTxt(s) {
  const o = s.toObject ? s.toObject() : s;
  const lines = [o.title || '', '', ...(o.paragraphs || []).flatMap(p => [p, ''])];
  if ((o.scenes || []).length) {
    lines.push('— Scenes —', '');
    for (const c of o.scenes) lines.push(`Scene ${c.sceneNumber} (${c.durationSec ?? '?'} s): ${c.narration}`, `Picture: ${c.imagePrompt || ''}`, '');
  }
  return lines.join('\n').trim() + '\n';
}

const cell = v => { const t = String(v ?? '').replace(/\r?\n/g, ' '); return /[",\n]/.test(t) || /^[=+\-@]/.test(t) ? `"${(/^[=+\-@]/.test(t) ? `'${t}` : t).replace(/"/g, '""')}"` : t; };
export function storyCsv(s) {
  const o = s.toObject ? s.toObject() : s;
  const head = ['scene_number', 'narration', 'duration_seconds', 'characters_present', 'location', 'visual_description', 'image_prompt', 'camera_angle', 'mood', 'background'];
  const rows = (o.scenes || []).map(c => [c.sceneNumber, c.narration, c.durationSec, (c.charactersPresent || []).join('; '), c.location, c.visualDescription, c.imagePrompt, c.cameraAngle, c.mood, c.background]);
  return '\uFEFF' + [head, ...rows].map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

export const fileName = (s, ext) => `${String(s.title || 'story').replace(/[^\p{L}\p{M}\p{N} _-]/gu, '').trim().slice(0, 60) || 'story'}.${ext}`;
