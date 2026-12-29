// Script provider priority: providers are tried in the user's order; when one fails
// (no answer, rate limit, retired model, bad output…) the next one is tried.
import {aiProgress, stopRequested, stoppedError, untilStopped} from './aiEvents.js';

// Saved order of ENABLED providers, or (first time) the active one then every other
// provider that has a key, in catalog order.
// autoInclude limits which providers join automatically (e.g. only free ones, so a
// paid key is never used as a backup unless the user adds it).
export function resolvePriority({priority, activeProvider, ids, configured, autoInclude = () => true}) {
  const known = new Set(ids);
  const saved = Array.isArray(priority) ? priority.filter((p, i, a) => known.has(p) && a.indexOf(p) === i) : null;
  if (saved && saved.length) return saved;
  const first = known.has(activeProvider) ? [activeProvider] : [];
  return [...first, ...ids.filter(p => p !== activeProvider && p !== 'mock' && configured(p) && autoInclude(p))];
}
// Which providers a job will actually try, in order.
export function chainFor({order, fallbackEnabled = true, configured}) {
  const usable = order.filter(configured);
  return fallbackEnabled ? usable : usable.slice(0, 1);
}
const short = e => String(e?.message || e || 'unknown error').replace(/\s+/g, ' ').slice(0, 160);

// An answer that "worked" but is unusable counts as a failure, so the next provider is
// tried instead of the job failing on it (8 Dec 2026: Cloudflare Llama answered with a
// title and hook but "scenes": null, and Mistral/NVIDIA further down never got a turn).
export function unusableAnswer(method, out) {
  if (method === 'generateStory') {
    const scenes = Array.isArray(out?.scenes) ? out.scenes.filter(s => String(s?.narration || '').trim()) : [];
    if (!scenes.length) return 'returned a script with no scenes';
  }
  return '';
}

// A provider object that forwards every method call through the chain.
export function createFallbackProvider(entries, {progress = aiProgress, reviewerFirst = null, reviewerEntries = null} = {}) {
  if (!entries.length) throw new Error('No script AI provider has an API key. Add one in Settings → AI providers.');
  const cache = new Map();
  let lastUsed = null; // the provider that answered the last call (28 Dec 2026: the reviewer is a different one)
  const instance = e => { if (!cache.has(e.id)) cache.set(e.id, e.make()); return cache.get(e.id); };
  const call = async (method, args) => {
    const failures = [];
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      if (await stopRequested()) throw stoppedError();   // Stop pressed: don't start another AI
      let provider;
      try { provider = instance(e); } catch (err) { failures.push(`${e.name}: ${short(err)}`); continue; }
      if (typeof provider?.[method] !== 'function') continue;
      try {
        const out = await untilStopped(provider[method](...args));
        const unusable = unusableAnswer(method, out);
        if (unusable) throw new Error(unusable);
        if (i > 0) progress(`${e.name} answered (backup provider #${i + 1}).`, {provider: e.id});
        if (method === 'generateStory' || method === 'generateJson') lastUsed = e.id;
        return out;
      } catch (err) {
        if (err?.code === 'JOB_CANCELLED') throw err;      // Stop is not a provider failure
        failures.push(`${e.name}: ${short(err)}`);
        const next = entries.slice(i + 1).find(x => x);
        if (next) progress(`${e.name} failed (${short(err)}). Trying ${next.name} next.`, {provider: e.id, level: 'warning'});
      }
    }
    throw new Error(failures.length > 1 ? `All script providers failed — ${failures.join(' | ')}` : (failures[0] || `No script provider can do "${method}".`));
  };
  const first = entries[0];
  return new Proxy({}, {
    get(_t, prop) {
      if (prop === 'then') return undefined;   // not a promise
      if (prop === 'chain') return entries.map(e => e.id);
      if (prop === 'name') return first.name;
      if (prop === 'lastUsed') return lastUsed;
      // A chain that tries every OTHER provider first and the writer last, so a different AI
      // checks the writer's work when one is available (28 Dec 2026).
      if (prop === 'reviewer') return (writerId = lastUsed) => reviewerEntries?.length ? createFallbackProvider(reviewerEntries, {progress}) : reviewerChain(entries, writerId, {progress}, reviewerFirst);
      return (...args) => call(prop, args);
    },
    has: () => true
  });
}

// The writer's chain with the writer moved to the end (used as the last fallback).
export function reviewerOrder(entries, writerId, reviewerFirst = null) {
  const list = reviewerFirst && reviewerFirst.id !== writerId ? [reviewerFirst, ...entries.filter(e => e.id !== reviewerFirst.id)] : entries;
  if (!writerId) return list;
  const others = list.filter(e => e.id !== writerId);
  return others.length ? [...others, ...list.filter(e => e.id === writerId)] : list;
}
function reviewerChain(entries, writerId, opts, reviewerFirst) { return createFallbackProvider(reviewerOrder(entries, writerId, reviewerFirst), opts); }
