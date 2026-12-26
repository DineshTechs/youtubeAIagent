// Story rules shared by every script AI (26 Dec 2026):
// - more, shorter scenes, so the picture changes every ~8-10 seconds (QA warned about
//   12-21 second scenes);
// - a hook under 10 words, said within 3 seconds (QA warned about a 13-word, 5-second hook);
// - a stricter quality check for story videos (a weak script scored 92 and passed).

// About one scene per 8-9 seconds of the maximum length: 60 s → 7 scenes.
export function sceneCountFor(maxSeconds = 60) {
  const s = Number(maxSeconds) || 60;
  const ideal = Math.round(s / 8.5);
  const max = Math.min(9, Math.max(5, ideal));
  return {min: Math.max(4, Math.min(max - 1, ideal - 1)), max};
}

export function sceneRule(maxSeconds = 60) {
  const {min, max} = sceneCountFor(maxSeconds);
  return `${min}-${max} scenes, each with about 7-10 seconds of narration (roughly 18-25 spoken words; never more than 30 words in one scene), so the picture changes often`;
}

export const HOOK_RULE = 'a single hook of 3-9 spoken words (under 10 words, one sentence) that can be said within 3 seconds';

// Added to every quality check prompt.
export function storyChecklist() {
  return 'ALSO CHECK THE STORYTELLING. When the video tells a story or teaches a lesson, check: '
    + '(a) there is a clear turning point or surprise; '
    + '(b) the core truth or lesson is said plainly in one sentence; '
    + '(c) at least one specific, concrete detail (a name, an amount, a place or the exact words someone said); '
    + '(d) the ending gives the viewer a practical takeaway; '
    + '(e) any saying, idiom, proverb or quote is explained with its correct, commonly accepted meaning and the story proves that meaning, never a bent or opposite one; '
    + '(f) no idea or sentence is repeated, especially in the opening. '
    + 'Set "pass" to false if (b), (d), (e) or (f) fails, or if both (a) and (c) fail, and name each failed point in "notes". '
    + 'Also set "pass" to false for clear grammar or wrong-word mistakes in the narration language, and quote them in "notes".';
}
