// Output limits for YouTube Skills answers (29 Dec 2026). A yt-script answer has 5 hooks
// plus a full script, so the general Settings limit (2600) cut DeepSeek off mid-answer.
// These limits apply even when the Settings limit is lower.
export function skillTokenBudget(label = '') {
  const l = String(label).toLowerCase();
  if (l.includes('yt-package')) return 6000;
  if (l.includes('yt-script')) return 5000;
  if (l.includes('yt-shorts')) return 5000;
  if (l.includes('yt-seo')) return 3500;
  return 0;
}
