// 26 Dec 2026: spotting a hook that is said twice, and reading the quality check's notes.
import test from 'node:test';
import assert from 'node:assert/strict';
import {hookRepeatsLater, mentionsHookRepeat, FLOW_RECHECK} from '../src/utils/openingRetention.js';

const HOOK = 'मेहनत का कोई शॉर्टकट नहीं होता, रातों-रात अमीर बनना सपना है';
test('a hook said again later in the script is found; the hook line itself does not count', () => {
  const scenes = [{narration: `${HOOK}। मनोज ने दुकान खोली।`}, {narration: 'उसने कर्ज़ लिया।'}, {narration: 'आखिर में समझ आया: मेहनत का कोई शॉर्टकट नहीं, रातों-रात अमीर बनना बस सपना है।'}];
  assert.equal(hookRepeatsLater(HOOK, scenes), true);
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
