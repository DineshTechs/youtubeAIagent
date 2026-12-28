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
  return `${min}-${max} scenes, each with about 7-10 seconds of narration (roughly 18-25 spoken words; never more than 30 words in one scene), so the picture changes often; ${STORY_SHAPE}; ${NARRATION_RULE}; ${STORY_MUSTS}`;
}

// 26 Dec 2026: a script came out as short notes ("वेतन ₹35,000.", "दूसरा दिन, भाई का नंबर भी
// अनुत्तरित रहा.") – complete, but nothing explained. Every script AI gets this rule.
export const NARRATION_RULE = 'Narrate like a storyteller talking to one viewer, never like notes: every scene is one or two complete spoken sentences joined with natural connecting words (in Hindi: क्योंकि, फिर, तभी, लेकिन, इसलिए), and it explains what happened, why it matters and how the person felt. Never write bare fragments such as a number on its own or a list of facts. Use everyday spoken words, the way people talk at home (in Hindi: "आधी से ज़्यादा बचत", not "बचत का अधिकांश हिस्सा"), and use at most two numbers in the whole script, rounded and easy to follow by ear';

// 27 Dec 2026: scripts kept failing the quality check on points the script AI was never
// told about (no one-sentence truth, the hook said again). Now it is told up front.
// The user's rule (27 Dec 2026): the hook may come back at the END as the moral of the story;
// what is wrong is saying it (or any line) again back-to-back.
export const STORY_MUSTS = 'say the hook at the start of scene 1 and never repeat or reword it right after it (not in the next sentence or the next scene); bringing the hook back at the end as the moral of the story is good and allowed; state the core truth or lesson plainly in exactly one sentence; end with a practical takeaway for the viewer; never say the same line or idea twice in a row';

// 27 Dec 2026: stories jumped from what happened straight to the moral, with no explanation.
// Every script now follows this shape, with a scene that explains WHY.
export const STORY_SHAPE = 'tell it in this order: (1) the hook, which makes the viewer curious about what happened; (2) who the person is and their situation, with concrete details (a name, a place, the exact words someone said); (3) what happens and the turning point, CAUSED by the choice, habit or mistake the lesson is about (or shown against someone who chose differently), never by bad luck the person could not control; (4) WHY it happens: one or two scenes that explain the human reason behind it (what people feel, fear or want, and why they act that way), so the viewer understands, not just hears; (5) what it cost them or what changed in the end, in one short scene; (6) the harsh truth in one plain sentence that clearly follows from what happened; (7) what the viewer should do about it, where the hook may come back as the moral';

export const HOOK_RULE = 'a single hook of 3-9 spoken words (under 10 words, one sentence) that can be said within 3 seconds and makes the viewer want to know what happened: a surprising fact, a contradiction or an open question that the story then answers, never a vague slogan or the moral itself';

// Added to every quality check prompt.
export function storyChecklist() {
  return 'ALSO CHECK THE STORYTELLING. When the video tells a story or teaches a lesson, check: '
    + '(a) there is a clear turning point or surprise; '
    + '(b) the core truth or lesson is said plainly in one sentence; '
    + '(c) at least one specific, concrete detail (a name, an amount, a place or the exact words someone said); '
    + '(d) the ending gives the viewer a practical takeaway; '
    + '(e) any saying, idiom, proverb or quote is explained with its correct, commonly accepted meaning and the story proves that meaning, never a bent or opposite one; '
    + '(f) nothing is repeated back-to-back: the hook or any sentence must not be said again in the very next sentence or the next scene (the hook coming back at the END as the moral of the story is good storytelling, not a repetition: never flag it); '
    + '(g) the narration is told as connected spoken sentences that explain why things happen and how people feel, not as short notes or a list of facts; '
    + '(h) the story explains WHY it happens (the human reason behind it). If (h) is weak, say which scene should explain more in "notes", but (h) alone does not fail the script; '
    + '(i) the lesson FOLLOWS FROM THE STORY: the turning point is caused by the choice, habit or mistake the lesson warns about (or by a clear contrast with someone who chose differently). If the bad thing happened by bad luck the person could not control, so the story does not prove its own lesson, (i) fails; '
    + '(j) the hook makes the viewer curious (a surprising fact, a contradiction or a question the story answers), not a vague slogan or the moral itself; '
    + '(k) the narration uses everyday spoken words, not formal written ones, and at most two numbers in the whole script; '
    + '(l) before the lesson, the story shows what it cost the person or what changed in the end. '
    + 'If (j), (k) or (l) is weak, write a note naming the scene and a better wording, but they alone do not fail the script. '
    + 'Score honestly: give 100 only when there are no notes at all; take off about 5 points for each note. '
    + 'Set "pass" to false if (b), (d), (e), (f), (g) or (i) fails, or if both (a) and (c) fail, and name each failed point in "notes". '
    + 'Also set "pass" to false for clear grammar or wrong-word mistakes in the narration language, and quote them in "notes". '
    + QA_PASS_RULE;
}

// 27 Dec 2026: scripts failed at score 78 on matters of taste. The check now fails only for
// real problems; suggestions still go in the notes.
export const QA_PASS_RULE = 'PASS RULE: set "pass" to false ONLY for the failures named above or for unsafe, misleading, unsupported, copied or off-audience content. Do not fail a script for style preferences or possible improvements: write those in "notes" and keep "pass" true. Name the exact scene and the exact problem in every note, so it can be fixed.';
