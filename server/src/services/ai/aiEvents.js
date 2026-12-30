// Progress events from AI providers (attempts, retries, timeouts), so a running
// job can show them in its log instead of looking frozen while an AI call waits.
import {EventEmitter} from 'node:events';
export const aiEvents = new EventEmitter();
aiEvents.setMaxListeners(20);
import {AsyncLocalStorage as ProgressStore} from 'node:async_hooks';
// Test tab runs set a testId here, so their messages go to the test and not to a real job's log.
export const progressScope = new ProgressStore();
// The generation job an AI call belongs to (set by the worker), for token usage per video.
export const usageJobScope = new ProgressStore();
// The Hindi Story Studio story an AI call belongs to (30 Dec 2026): its log and token use.
export const studioScope = new ProgressStore();
export function aiProgress(message, extra = {}) { const testId = progressScope.getStore(); const studioId = studioScope.getStore(); aiEvents.emit('progress', {message: String(message || ''), at: new Date(), ...(testId ? {testId} : {}), ...(studioId ? {studioId} : {}), ...extra}); }

// Stop support: the worker runs each job inside stopScope with a function that says
// whether the user pressed Stop. AI calls check it so Stop works in the middle of a
// slow AI request too, not only between stages. Outside a job nothing changes.
import {AsyncLocalStorage} from 'node:async_hooks';
export const stopScope = new AsyncLocalStorage();
export async function stopRequested() {
  const check = stopScope.getStore();
  if (typeof check !== 'function') return false;
  try { return Boolean(await check()); } catch { return false; }
}
export function stoppedError() { const e = new Error('JOB_CANCELLED'); e.code = 'JOB_CANCELLED'; return e; }
export const STOP_POLL_MS = 3000;
// Resolves/rejects like `promise`, but rejects with JOB_CANCELLED within a few seconds of Stop.
export function untilStopped(promise, everyMs = STOP_POLL_MS) {
  if (typeof stopScope.getStore() !== 'function') return promise;
  let timer;
  const watch = new Promise((_, reject) => {
    timer = setInterval(async () => { if (await stopRequested()) { clearInterval(timer); reject(stoppedError()); } }, everyMs);
  });
  return Promise.race([promise, watch]).finally(() => clearInterval(timer));
}
