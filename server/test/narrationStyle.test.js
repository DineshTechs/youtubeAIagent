// 26 Dec 2026: a complete script that read like notes ("वेतन ₹35,000.") passed every check,
// and the package skill's reasoning ended up in the video title.
import test from 'node:test';
import assert from 'node:assert/strict';
import {scriptShape} from '../src/utils/scriptShape.js';
import {sceneRule, storyChecklist} from '../src/utils/storyCraft.js';
import {cleanSkillTitle} from '../src/utils/skillTitle.js';

// The script from the live video on 26 Dec 2026 (40 s, 112 words).
const NOTES = ['रिश्तेदारों की सच्ची कीमत क्या? जब पैसा नहीं, तो कौन बचता है?', 'रवि को पाँच साल की स्थायी नौकरी मिली, वेतन ₹35,000.', 'हर महीने दादी को ₹3,000, भाई की शादी में ₹20,000 मदद.', 'कंपनी ने रीडंडेंसी जारी की, रवि को दो हफ्ते में निकाल दिया.', 'पहला दिन, दादी का नंबर आया, लेकिन आवाज़ नहीं उठी.', 'दूसरा दिन, भाई का नंबर भी अनुत्तरित रहा.', 'कड़वी सच्चाई: जब तक आप आर्थिक रूप से सक्षम हैं, लोग आपके पास आते हैं; नौकरी जाने पर वही दूरी बनती है.', 'हर हफ़्ते एक छोटा समय निकालें, बिना पैसे के, बस साथ बैठें या कॉल करें. ज़िंदगी की ऐसी ही कड़वी सच्चाइयों के लिए चैनल को सब्सक्राइब करें.'];
const scenesOf = list => ({scenes: list.map((narration, i) => ({sceneNumber: i + 1, narration}))});

test('a script that reads like notes is sent back once, with the thin scenes named', () => {
  const shape = scriptShape(scenesOf(NOTES), {targetSeconds: 60, language: 'Hindi'});
  assert.equal(shape.ok, false);
  const p = shape.problems.find(x => /read like short notes/.test(x));
  assert.ok(p, 'note-style problem reported');
  assert.match(p, /^scenes 2, 3, 5, 6 read like short notes \(10, 11, 10, 8 words\)/);
  assert.match(p, /why it matters and how the person felt/);
});

test('full storytelling scenes pass; a short hook, a short last line or one short beat are fine', () => {
  const told = 'रवि को पाँच साल बाद पक्की नौकरी मिली थी, इसलिए वह हर महीने खुशी से दादी को तीन हज़ार रुपये भेजता था और भाई की शादी में भी मदद करता था।';
  const shape = scriptShape(scenesOf(['पैसा गया, तो रिश्ते भी गए?', told, told.replace('रवि', 'उसने सोचा'), 'फिर एक दिन फोन बजा।', told.replace('दादी', 'माँ'), 'सब्सक्राइब करें।']), {targetSeconds: 60, language: 'Hindi'});
  assert.equal(shape.problems.some(x => /short notes/.test(x)), false);
});

test('every script AI is told to narrate like a storyteller, and the quality check looks for it', () => {
  assert.match(sceneRule(60), /Narrate like a storyteller talking to one viewer, never like notes/);
  assert.match(sceneRule(60), /क्योंकि, फिर, तभी, लेकिन, इसलिए/);
  assert.match(storyChecklist(), /\(g\) the narration is told as connected spoken sentences/);
  assert.match(storyChecklist(), /\(b\), \(d\), \(e\), \(f\), \(g\), \(i\), \(m\), \(n\), \(o\) or \(p\) fails/);
});

test("the package skill's reasoning is cut from the title; real title parts stay", () => {
  assert.equal(cleanSkillTitle('रवि की नौकरी छूटने पर रिश्तेदारों ने फोन क्यों नहीं उठाया? – यह शीर्षक सबसे स्पष्ट और क्लिक‑योग्य है, जबकि थंबनेल दो शब्दों में मुख्य भाव को पकड़ता है.'), 'रवि की नौकरी छूटने पर रिश्तेदारों ने फोन क्यों नहीं उठाया?');
  assert.equal(cleanSkillTitle('Title: "Why nobody called Ravi" (best CTR because of curiosity)'), 'Why nobody called Ravi');
  assert.equal(cleanSkillTitle('नौकरी गई तो रिश्ते भी गए – रवि की कहानी'), 'नौकरी गई तो रिश्ते भी गए – रवि की कहानी');
  assert.equal(cleanSkillTitle('Money: what nobody tells you'), 'Money: what nobody tells you');
  assert.ok(cleanSkillTitle('क'.repeat(80) + ' ' + 'ख'.repeat(80)).length <= 100);
  assert.equal(cleanSkillTitle(''), '');
});

// The user's rule (27 Dec 2026): a line may come back later (the hook as the moral at the end),
// but not back-to-back; the quality check fails only real problems.
import {QA_PASS_RULE} from '../src/utils/storyCraft.js';
test('a line said again right after is a problem; the hook coming back at the end is not', () => {
  const HOOK_LINE = 'मुसीबत में ही पता चलता है कि कौन अपना है।';
  const mid = n => `रवि ने ${n} दिन अस्पताल में बिताए और हर दिन किसी अपने के आने का इंतज़ार करता रहा, लेकिन कोई नहीं आया।`;
  const callback = scriptShape(scenesOf([HOOK_LINE + ' ' + mid('पहले'), mid('दो'), mid('तीन'), mid('चार'), 'और फिर रवि ने समझा। ' + HOOK_LINE]), {targetSeconds: 60, language: 'Hindi'});
  assert.equal(callback.problems.some(p => /said|appears/.test(p) && p.includes('मुसीबत')), false);
  const backToBack = scriptShape(scenesOf([HOOK_LINE + ' ' + mid('पहले'), HOOK_LINE + ' ' + mid('दो'), mid('तीन'), mid('चार'), 'याद रखिए।']), {targetSeconds: 60, language: 'Hindi'});
  assert.ok(backToBack.problems.some(p => /said in scene 1 and again right after, in scene 2/.test(p)));
  assert.match(storyChecklist(), /the hook coming back at the END as the moral of the story is good storytelling, not a repetition: never flag it/);
  assert.match(storyChecklist(), /PASS RULE: set "pass" to false ONLY for the failures named above/);
  assert.match(QA_PASS_RULE, /Do not fail a script for style preferences/);
});

// 27 Dec 2026: stories jumped from what happened to the moral; now they explain WHY, and use the room.
import {lengthAim} from '../src/utils/scriptShape.js';
test('every script follows a story shape with a scene that explains why, and aims for 70-90% of the limit', () => {
  const r = sceneRule(90);
  assert.match(r, /\(3\) what happens and the turning point, CAUSED by .*\(4\) WHY it happens/);
  assert.match(r, /\(7\) what the viewer should do about it, where the hook may come back as the moral/);
  assert.match(lengthAim(90, 'Hindi'), /aim for about 63-81 seconds \(about 145-186 spoken words\) and use that room to explain why things happen, never to repeat/);
  assert.match(storyChecklist(), /\(h\) the story explains WHY it happens[\s\S]*\(h\) alone does not fail the script/);
  const ravi = scriptShape(scenesOf(NOTES), {targetSeconds: 90, language: 'Hindi'});
  assert.ok(ravi.problems.some(p => /only 112 spoken words, too short for a 90-second video/.test(p)), 'the 40-second Ravi script would now be expanded');
});
