// 26 Dec 2026: spotting a hook that is said twice, and reading the quality check's notes.
import test from 'node:test';
import assert from 'node:assert/strict';
import {hookRepeatsLater, mentionsHookRepeat, FLOW_RECHECK} from '../src/utils/openingRetention.js';

const HOOK = 'मेहनत का कोई शॉर्टकट नहीं होता, रातों-रात अमीर बनना सपना है';
// The user's rule (27 Dec 2026): the hook may come back at the END as the moral; only a
// back-to-back repeat (rest of scene 1 or scene 2) is wrong.
const AGAIN = 'मेहनत का कोई शॉर्टकट नहीं, रातों-रात अमीर बनना बस सपना है।';
test('a hook said again right after it is found; the hook coming back at the end as the moral is not', () => {
  assert.equal(hookRepeatsLater(HOOK, [{narration: `${HOOK}। ${AGAIN}`}, {narration: 'उसने कर्ज़ लिया।'}, {narration: 'सब डूब गया।'}]), true, 'same scene, next sentence');
  assert.equal(hookRepeatsLater(HOOK, [{narration: `${HOOK}। मनोज ने दुकान खोली।`}, {narration: AGAIN}, {narration: 'सब डूब गया।'}]), true, 'next scene');
  assert.equal(hookRepeatsLater(HOOK, [{narration: `${HOOK}। मनोज ने दुकान खोली।`}, {narration: 'उसने कर्ज़ लिया।'}, {narration: `आखिर में समझ आया: ${AGAIN}`}]), false, 'moral at the end is fine');
  assert.equal(hookRepeatsLater(HOOK, [{narration: `${HOOK}। मनोज ने दुकान खोली।`}, {narration: 'उसने कर्ज़ लिया।'}, {narration: 'दुकान बंद हुई।'}, {narration: AGAIN}, {narration: 'सब्सक्राइब करें।'}]), false, 'not back-to-back');
  assert.equal(hookRepeatsLater(HOOK, [{narration: `${HOOK}। मनोज ने दुकान खोली।`}, {narration: 'उसने मेहनत की और अमीर बनना चाहा।'}]), false, 'two shared words in a line is not a repeat');
});
test('quality-check notes about a repeated hook are recognised, others are not', () => {
  assert.equal(mentionsHookRepeat(['Hook phrase repeated in narration', 'Opening hook repeats later line']), true);
  assert.equal(mentionsHookRepeat(['The opening line is said twice']), true);
  assert.equal(mentionsHookRepeat(['हुक दो बार दोहराया गया है']), true);
  assert.equal(mentionsHookRepeat(['no clear takeaway', 'grammar mistakes in scene 4']), false);
  assert.equal(mentionsHookRepeat(['Scene 5 repeats scene 3']), false, 'a repeat that is not about the hook');
  assert.equal(mentionsHookRepeat([]), false);
  assert.match(FLOW_RECHECK, /flows/);
});
