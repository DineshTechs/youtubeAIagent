import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanSearchPhrase, ensurePhraseInTitle, searchTitleDirective} from '../src/utils/searchTitle.js';
import {profileDirectives} from '../src/services/channelProfile.js';
import {buildUploadMetadata} from '../src/services/uploadSettings.js';

const M = 'अधजल गगरी छलकत जाय';

test('the phrase is cleaned of quotes and "का अर्थ" / "meaning"', () => {
  assert.equal(cleanSearchPhrase(`“${M}” का अर्थ`), M);
  assert.equal(cleanSearchPhrase('"Break the ice" meaning'), 'Break the ice');
  assert.equal(cleanSearchPhrase(''), '');
  assert.equal(cleanSearchPhrase('ab'), '');
  assert.equal(cleanSearchPhrase('a b c d e f g h i j k l m n'), '', 'too long to be one phrase');
});

test('a title without the muhavra gets it at the start', () => {
  const r = ensurePhraseInTitle('आधा ज्ञान सबसे खतरनाक क्यों है?', M, 'Hindi');
  assert.equal(r.changed, true);
  assert.equal(r.title, `${M} का अर्थ | आधा ज्ञान सबसे खतरनाक क्यों है?`);
  assert.equal(ensurePhraseInTitle('Why showing off fails', 'Empty vessels make the most noise', 'English').title, 'Empty vessels make the most noise meaning | Why showing off fails');
});

test('a title that already has the phrase (any punctuation) is left alone', () => {
  const t = `"${M}" – मतलब और कहानी`;
  assert.deepEqual(ensurePhraseInTitle(t, M, 'Hindi'), {title: t, changed: false});
  assert.deepEqual(ensurePhraseInTitle('Some title', '', 'Hindi'), {title: 'Some title', changed: false}, 'no phrase: no change');
});

test('when the title already says "मतलब/अर्थ", only the phrase is added; long titles stay within 100 characters', () => {
  assert.equal(ensurePhraseInTitle('इसका असली मतलब जानिए', M, 'Hindi').title, `${M} | इसका असली मतलब जानिए`);
  const long = 'यह एक बहुत लंबा शीर्षक है जिसमें बहुत सारे शब्द हैं और यह यूट्यूब की सीमा से भी ज़्यादा लंबा हो जाता है अंत तक';
  const r = ensurePhraseInTitle(long, M, 'Hindi');
  assert.ok(r.title.length <= 100, r.title.length);
  assert.ok(r.title.startsWith(`${M} का अर्थ | `));
  assert.doesNotMatch(r.title, /\s$/);
});

test('the script AI is told about the searched phrase', () => {
  assert.match(searchTitleDirective(), /searchPhrase/);
  assert.match(profileDirectives({}), /TITLE FOR SEARCH/);
});

test('upload: the phrase stays in the AI title; a title typed in the Upload dialog is used as typed', () => {
  const story = {title: 'आधा ज्ञान खतरनाक', pipelineData: {searchPhrase: M}, channelProfile: {language: 'Hindi'}};
  const auto = buildUploadMetadata({story, seo: {title: 'दिखावा करने वाले लोग'}});
  assert.ok(auto.title.startsWith(`${M} का अर्थ`), auto.title);
  const typed = buildUploadMetadata({story, opts: {title: 'मेरा अपना शीर्षक'}});
  assert.equal(typed.title, 'मेरा अपना शीर्षक');
  const none = buildUploadMetadata({story: {title: 'Plain title'}});
  assert.equal(none.title, 'Plain title');
});
