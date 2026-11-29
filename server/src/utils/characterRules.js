// Recurring characters (Channel profile → Recurring character): what the script writer
// is told, which pictures show the character, and the closing line.

const clean = (v, max) => String(v ?? '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
export const CHARACTER_LIMITS = {name: 60, aliases: 160, personality: 400, appearance: 500, voiceProfile: 200, closingLine: 120};

// Validate what the dashboard sends. Returns {value} or {error}.
export function cleanCharacterInput(body = {}) {
  const v = {
    name: clean(body.name, CHARACTER_LIMITS.name),
    aliases: clean(body.aliases, CHARACTER_LIMITS.aliases),
    personality: clean(body.personality, CHARACTER_LIMITS.personality),
    appearance: clean(body.appearance, CHARACTER_LIMITS.appearance),
    voiceProfile: clean(body.voiceProfile, CHARACTER_LIMITS.voiceProfile),
    closingLine: clean(body.closingLine, CHARACTER_LIMITS.closingLine),
    role: body.role === 'supporting' ? 'supporting' : 'main',
    presence: body.presence === 'mentioned' ? 'mentioned' : 'always',
    narration: ['first', 'third', 'none'].includes(body.narration) ? body.narration : 'third',
    active: body.active !== false
  };
  if (!v.name) return {error: 'Give the character a name.'};
  if (!v.appearance) return {error: 'Describe how the character looks (in English, so the image AI understands it).'};
  if (/[ऀ-ॿ]/.test(v.appearance)) return {error: 'Write the look in English: image AIs do not read Hindi, so a Hindi description is ignored.'};
  if (v.role === 'supporting') v.narration = 'none';
  return {value: v};
}

const namesOf = c => [c.name, ...String(c.aliases || '').split(',')].map(s => s.trim()).filter(s => s.length >= 2);
export function mentions(c, text) {
  const t = String(text || '').toLowerCase();
  return namesOf(c).some(n => t.includes(n.toLowerCase()));
}

// Characters to draw in one scene: "always" characters in every scene, others only
// when the scene mentions them. At most 2, main character first.
export function charactersForScene(characters = [], scene = {}) {
  const text = `${scene?.visualPrompt || ''} ${scene?.narration || ''}`;
  return (characters || [])
    .filter(c => c && c.active !== false && (c.presence === 'always' || mentions(c, text)))
    .sort((a, b) => (a.role === 'main' ? 0 : 1) - (b.role === 'main' ? 0 : 1))
    .slice(0, 2);
}

// Instructions for the script writer.
export function characterDirectives(characters = []) {
  const list = (characters || []).filter(c => c && c.active !== false);
  if (!list.length) return '';
  const out = [];
  for (const c of list) {
    const who = `${c.name}${c.personality ? ` (${clean(c.personality, 300)})` : ''}`;
    if (c.role === 'main') {
      out.push(`Recurring main character of this channel: ${who}. Every video is about or told by ${c.name}.`);
      if (c.narration === 'first') out.push(`Narrate in the first person as ${c.name} speaking directly to the viewer (e.g. "मैं…" / "I…"); keep this voice in every scene.`);
      else if (c.narration === 'third') out.push(`Narrate in the third person about ${c.name}.`);
      if (c.voiceProfile) out.push(`${c.name}'s way of speaking: ${clean(c.voiceProfile, 200)}.`);
      if (c.closingLine) out.push(`Do not write the sign-off "${clean(c.closingLine, 120)}" or anything like it; it is added automatically after the last sentence.`);
    } else {
      out.push(`Recurring supporting character: ${who}; include only when it fits the story.`);
    }
    out.push(`Whenever ${c.name} appears in a scene, write the name "${c.name}" in that scene's visualPrompt (in English) and describe what ${c.name} is doing; do not describe ${c.name}'s face or clothes (that is added automatically).`);
  }
  return out.join(' ');
}

// Adds the main character's closing line to the last scene (once). Nothing is removed.
export function ensureClosingLine(story, characters = []) {
  const main = (characters || []).find(c => c && c.active !== false && c.role === 'main' && c.closingLine);
  const scenes = Array.isArray(story?.scenes) ? story.scenes : [];
  if (!main || !scenes.length) return {added: false};
  const last = scenes[scenes.length - 1];
  const line = clean(main.closingLine, CHARACTER_LIMITS.closingLine);
  const norm = t => String(t || '').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '');
  // Already said anywhere in the story (the writer often ends with it on its own)?
  if (scenes.some(s => norm(s?.narration).includes(norm(line)))) return {added: false};
  const text = String(last.narration || '').trim();
  last.narration = text ? `${text}${/[.!?।]$/u.test(text) ? ' ' : '। '}${line}` : line;
  return {added: true, line};
}
