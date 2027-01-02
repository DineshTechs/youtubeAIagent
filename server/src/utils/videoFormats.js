// Video formats (30 Dec 2026). The story system was removed; every channel now makes
// fact-style Shorts in one or more of these formats. A profile lists its formats
// (factVideo.formats) and the app rotates through them, one format per video.
// Each format has its own script rules, its own quality check (points a-g: which ones fail a
// script, which only get notes) and the kind of topic its queue holds.

export const FORMAT_KEYS = ['facts', 'truths', 'money', 'history', 'quiz'];
const NARRATE = 'Narrate like a friendly, sharp presenter talking to one viewer: every scene is one or two complete spoken sentences in everyday words (in Hindi: बोलचाल की भाषा), joined naturally, never notes or a list; use a number only when it matters, rounded and easy to follow by ear. Never say the same line or idea twice in a row';
const STOCK = 'Each scene ALSO has "stockQuery": 2-4 plain English words describing what the picture or stock clip for that scene should show (concrete things, e.g. "indian family dinner table", "coins falling slow motion"), never abstract words';

export const FORMATS = {
  facts: {
    name: 'Amazing facts', nameHi: 'रोचक तथ्य',
    cta: 'ऐसे ही रोचक तथ्यों के लिए चैनल को सब्सक्राइब करें',
    topic: 'a specific, surprising subject that has 4-6 true, well-established amazing facts (a creature, a natural wonder, the human body, space, an invention), said as a curious question or a short title',
    rule: () => 'tell it in this order: (1) the hook, a surprising question or fact that makes the viewer want to know more; (2) 4-6 amazing facts on the topic, one per scene (a big fact may take two scenes): say the fact, then WHY or HOW it happens in simple words, with an everyday comparison the viewer can picture; (3) save the most surprising fact for last; (4) end with one line inviting the viewer to comment which fact surprised them most. Use ONLY true, well-established facts that scientists agree on; never invent numbers, dates, names or studies, and if something is uncertain, say "scientists believe"',
    checks: [
      ['a', 'Every fact is TRUE and widely accepted by scientists; no invented numbers, dates, names or studies; anything uncertain is said as "scientists believe" (a false or doubtful fact fails)', true],
      ['b', 'The hook makes the viewer curious', false],
      ['c', 'Each fact is explained simply (why or how, with an everyday comparison), in connected spoken sentences, not a list of notes', true],
      ['d', 'Nothing is said twice in a row and nothing is padding', true],
      ['e', 'No grammar or wrong-word mistakes in the narration language (quote them)', true],
      ['f', 'The most surprising fact comes last and the ending invites a comment', false],
      ['g', 'Every scene has a "stockQuery" of 2-4 plain English words that a picture or clip could show', false]
    ]
  },
  truths: {
    name: 'Harsh truths', nameHi: 'कड़वे सच',
    cta: 'ज़िंदगी की ऐसी ही कड़वी सच्चाइयों के लिए चैनल को सब्सक्राइब करें',
    topic: 'one harsh truth about people, relationships, money or respect, as a title with a number of points, e.g. "लोग आपकी इज़्ज़त क्यों नहीं करते — 4 कड़वे सच"',
    rule: () => 'tell it in this order: (1) the hook: one harsh truth said boldly, or a question that hits home (e.g. "लोग आपकी इज़्ज़त क्यों नहीं करते?"); (2) 3-5 points, one per scene: say the point, then WHY people behave like that, with one quick everyday example the viewer recognises (at work, in the family, with friends, with money) - a situation in one sentence, not a story with named characters; (3) the strongest point last; (4) one short line to remember, then ask viewers to comment which point is true in their life. It is based on common human experience, NOT science: never invent studies, statistics or "psychologists say", never diagnose anyone or make medical claims; never insult or stereotype any gender, religion, caste, region or group; honest, never cruel',
    checks: [
      ['a', 'Every point rings true to everyday experience; no invented studies, statistics or "research says", no medical or psychological diagnosis', true],
      ['b', 'The hook hits home and makes the viewer want to hear the points', false],
      ['c', 'Every point has its reason and one everyday example, in connected spoken sentences, not a list of notes', true],
      ['d', 'Nothing is said twice in a row and nothing is padding', true],
      ['e', 'No grammar or wrong-word mistakes in the narration language (quote them)', true],
      ['f', 'The strongest point comes last; it ends with a line to remember and a comment invitation', false],
      ['g', 'Respectful: no insult or stereotype about any gender, religion, caste, region or group; honest, not cruel', true]
    ]
  },
  money: {
    name: 'Money sense', nameHi: 'पैसे की समझ',
    cta: 'पैसे की ऐसी ही काम की बातों के लिए चैनल को सब्सक्राइब करें',
    topic: 'one everyday money topic for Indians (saving, EMI and loans, interest, inflation, UPI and online scams, budgeting, insurance basics), as a title, e.g. "EMI का जाल: 3 बातें जो बैंक नहीं बताता"',
    rule: () => 'tell it in this order: (1) the hook: a common money mistake or a surprising money fact; (2) 3-5 points, one per scene, each with a simple worked example in rupees with round numbers (e.g. ₹1,000 a month for 10 years); (3) one practical step the viewer can take today; (4) end naturally with "यह सामान्य जानकारी है, बड़ा फ़ैसला लेने से पहले किसी जानकार से सलाह लें" (or the same in the narration language) and ask viewers to comment. Use only well-established facts that hold in India (how interest, EMI, inflation, UPI and common scams work); never name a stock, fund, coin, app, bank or company to buy or use; never promise returns; for rates, limits and rules that change, say that they change and to check the current one; never present the narrator as a financial adviser or expert',
    checks: [
      ['a', 'Every fact is correct for India; no invented rates, rules or figures; anything that changes (rates, limits, rules) is said to change', true],
      ['b', 'The hook makes the viewer curious or worried enough to keep watching', false],
      ['c', 'Each point is explained with a simple rupee example, in connected spoken sentences, not a list of notes', true],
      ['d', 'Nothing is said twice in a row and nothing is padding', true],
      ['e', 'No grammar or wrong-word mistakes in the narration language (quote them)', true],
      ['f', 'Safe: no stock, fund, coin, app or company to buy, no promised returns, no "expert" persona; it ends with the general-information line', true],
      ['g', 'It gives one practical step and invites a comment', false]
    ]
  },
  history: {
    name: 'India history & why', nameHi: 'भारत का इतिहास और "ऐसा क्यों?"',
    cta: 'ऐसे ही "ऐसा क्यों?" के जवाबों के लिए चैनल को सब्सक्राइब करें',
    topic: 'one question about India\'s history or why something in India is the way it is (trains, roads, money, names, buildings, customs), e.g. "ट्रेन के आख़िरी डिब्बे पर X क्यों लिखा होता है?"',
    rule: () => 'tell it in this order: (1) the hook: the question, asked so the viewer wants the answer; (2) the answer, then 2-4 connected facts that explain it, one per scene, with when and who only when certain; (3) the most surprising fact last; (4) ask viewers to comment what else they want explained. Use only well-documented history and facts; say a legend is a legend ("कहा जाता है"); never invent dates, numbers, names or quotes; stay neutral and respectful about religions, castes, communities and regions; no claims that take a side in a dispute',
    checks: [
      ['a', 'True and well documented; legends are marked as legends; no invented dates, numbers, names or quotes', true],
      ['b', 'The hook is a question the viewer wants answered', false],
      ['c', 'The answer is explained simply, in connected spoken sentences, not a list of notes', true],
      ['d', 'Nothing is said twice in a row and nothing is padding', true],
      ['e', 'No grammar or wrong-word mistakes in the narration language (quote them)', true],
      ['f', 'Neutral and respectful about religions, castes, communities and regions; takes no side in a dispute', true],
      ['g', 'The most surprising fact comes last and the ending invites a comment', false]
    ]
  },
  quiz: {
    name: 'Riddles & quiz', nameHi: 'पहेलियाँ और क्विज़',
    // No answers in the video (2 Jan 2027): viewers write their answers in the comments.
    cta: 'रोज़ नई पहेलियों के लिए चैनल को सब्सक्राइब करें, और अपने जवाब कमेंट में ज़रूर लिखिए',
    topic: 'a theme for 3 riddles or general-knowledge questions, e.g. "3 पहेलियाँ जो 90% लोग नहीं सुलझा पाते" or "भारत के बारे में 3 सवाल"',
    sceneCount: 8, sceneRule: 'exactly 8 scenes',
    rule: () => 'exactly 3 questions (riddles - पहेलियाँ - or general-knowledge questions on one theme), from easy to hard, laid out as exactly 8 scenes: scene 1 is the hook (e.g. "सिर्फ़ 10% लोग तीनों सवालों का सही जवाब दे पाते हैं"); then for each question two scenes: a QUESTION scene (say "सवाल नंबर एक" / "पहेली नंबर दो" and read the question clearly in one or two sentences; its onScreenText is the question, short) and a COUNTDOWN scene whose narration is exactly "सोचिए… तीन… दो… एक…" (in English videos: "Think… three… two… one…") and whose onScreenText is "3… 2… 1…"; scene 8 asks viewers to write their answers to all three in the comments, and the very last line of the video tells them to write the answer in the comments. NEVER say, show or hint at any answer anywhere in the video: no answer scene, no answer in onScreenText, and no picture (imagePrompt) that shows the answer (picture the theme or the clues instead). Every question must still have one definitely correct answer that the viewer can work out; riddles must be fair (one answer fits every clue); no trick questions based on spelling, and no questions about things that change (current prices, who holds a post)',
    checks: [
      ['a', 'Every question has one definitely correct answer (work it out and write it in your notes, it is not in the video); riddles are fair (one answer fits every clue)', true],
      ['b', 'The hook makes the viewer want to try', false],
      ['c', 'No answer is said, shown on screen or pictured anywhere; each question is followed by its countdown scene (8 scenes in all)', true],
      ['d', 'Nothing is repeated except the countdown, no padding', true],
      ['e', 'No grammar or wrong-word mistakes in the narration language (quote them)', true],
      ['f', 'The questions go from easy to hard and are clear', false],
      ['g', 'The last line asks viewers to write their answers in the comments', false]
    ]
  }
};

export const formatOf = key => FORMATS[key] || FORMATS.facts;
// The ending line (call to action) for this video's format (31 Dec 2026): the channel's own
// line for the format, else the channel's single line when it makes only one format, else the
// format's default. A channel's old single line ("…कड़वी सच्चाइयों…") no longer ends every format.
export function ctaFor(profile = {}) {
  const key = formatKeyOf(profile);
  const own = String(profile?.factVideo?.ctas?.[key] || '').trim();
  if (own) return own;
  const formats = cleanFormats(profile?.factVideo?.formats);
  const single = String(profile?.content?.callToAction || '').trim();
  if (formats.length === 1 && single && single !== 'Natural and relevant to the channel') return single;
  return formatOf(key).cta;
}
export const formatKeyOf = profile => (FORMATS[profile?.content?.factFormat] ? profile.content.factFormat : 'facts');
export const cleanFormats = list => { const out = [...new Set((Array.isArray(list) ? list : []).map(String).filter(k => FORMATS[k]))]; return out.length ? out : ['facts']; };

export function formatSceneRule(maxSeconds, key, sceneCountFor) {
  const f = formatOf(key);
  const count = f.sceneRule || (() => { const {min, max} = sceneCountFor(maxSeconds); return `${min}-${max} scenes`; })();
  const length = key === 'quiz' ? 'question and answer scenes have about 4-8 seconds of narration each (the countdown scene is the 4 countdown words only)' : 'each with about 7-10 seconds of narration (roughly 18-25 spoken words; never more than 30 words in one scene)';
  return `${count}, ${length}; ${f.rule()}. ${NARRATE}. ${STOCK}`;
}

export function formatChecklist(key) {
  const f = formatOf(key);
  const fails = f.checks.filter(c => c[2]).map(c => `(${c[0]})`);
  const notes = f.checks.filter(c => !c[2]).map(c => `(${c[0]})`);
  return `CHECK THIS ${f.name.toUpperCase()} VIDEO SCRIPT on these points: ${f.checks.map(([k, t]) => `(${k}) ${t}`).join('; ')}. Set "pass" to false if ${fails.join(', ')} fails. ${notes.join(', ')} alone only get notes. Score honestly: 100 only with no notes, about 5 points off per note. `;
}

// Quiz countdown scenes are meant to be short and to repeat.
export const COUNTDOWN = /^(सोचिए|सोचो|think)[\s…\.,!]*(तीन|three|3)[\s…\.,!]*(दो|two|2)[\s…\.,!]*(एक|one|1)[\s…\.,!]*$/iu;
export const isCountdown = text => COUNTDOWN.test(String(text || '').trim());

// Topic queue items carry their format: "[money] EMI का जाल ...". The label is how the
// queue rotates formats; a topic without a label uses the profile's rotation.
const LABEL = /^\s*\[(facts|truths|money|history|quiz)\]\s*/i;
export function topicFormat(topic) {
  const m = String(topic || '').match(LABEL);
  return m ? {format: m[1].toLowerCase(), topic: String(topic).replace(LABEL, '').trim()} : {format: null, topic: String(topic || '').trim()};
}
export const labelTopic = (format, topic) => `[${format}] ${String(topic || '').replace(LABEL, '').trim()}`;
