// Copies the built-in categories and templates into the database once (30 Dec 2026), so
// they can be edited in the Studio. Existing rows are never changed, so edits survive.
import StoryCategory from '../../models/StoryCategory.js';
import StoryTemplate from '../../models/StoryTemplate.js';
import {CATEGORIES, TEMPLATES} from './catalog.js';

let seeded = null;
export function ensureCatalog() {
  if (!seeded) seeded = (async () => {
    const beats = b => b.map(([key, label, guidance]) => ({key, label, guidance}));
    await Promise.all([
      ...CATEGORIES.map((c, i) => StoryCategory.updateOne({key: c.key}, {$setOnInsert: {...c, builtIn: true, order: i}}, {upsert: true})),
      ...TEMPLATES.map(t => StoryTemplate.updateOne({key: t.key}, {$setOnInsert: {key: t.key, name: t.name, structureKey: t.structureKey, beats: beats(t.beats), builtIn: true}}, {upsert: true}))
    ]);
  })().catch(e => { seeded = null; throw e; });
  return seeded;
}
export const _resetSeed = () => { seeded = null; };
