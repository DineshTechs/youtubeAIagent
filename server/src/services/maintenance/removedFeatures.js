// Collections of features that were removed (30 Dec 2026: the Hindi Story Studio). Dropped
// once at start-up; a collection that is already gone is skipped. Nothing else is touched.
import mongoose from 'mongoose';
export const REMOVED_COLLECTIONS = ['studiostories', 'storycategories', 'storytemplates', 'storyvalidations', 'storygenerationhistories'];
export async function dropRemovedCollections(db = mongoose.connection?.db) {
  if (!db) return [];
  const have = new Set((await db.listCollections({}, {nameOnly: true}).toArray()).map(c => c.name));
  const dropped = [];
  for (const name of REMOVED_COLLECTIONS) if (have.has(name)) { await db.dropCollection(name); dropped.push(name); }
  if (dropped.length) console.log(`Removed old Story Studio data: ${dropped.join(', ')}`);
  return dropped;
}
