// Background jobs added 27 Dec 2026: daily Telegram report (checked every 5 minutes, sent once
// a day after 09:00), topic queue refill (every 15 minutes, only when few topics are left) and
// viewer comments (each profile every 2 hours). All are safe on two computers at once.
import {sendDueReports} from './telegram/dailyReport.js';
import {refillAllIfLow} from './topics/topicRefill.js';
import {syncAllComments} from './youtube/comments.js';

let started = false;
export function startDailyJobs() {
  if (started) return; started = true;
  const every = (ms, name, fn, firstAfter = 90000) => {
    const run = () => fn().catch(e => console.error(`${name} failed:`, e.message));
    setTimeout(run, firstAfter).unref?.();
    setInterval(run, ms).unref?.();
  };
  every(5 * 60000, 'Daily report', () => sendDueReports());
  every(15 * 60000, 'Topic refill', () => refillAllIfLow(), 3 * 60000);
  every(15 * 60000, 'Comment replies', () => syncAllComments(), 5 * 60000);
}
