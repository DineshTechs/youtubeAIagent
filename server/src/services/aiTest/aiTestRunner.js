// Test tab (26 Dec 2026): try the script AI, picture AI and voice AI through the same
// stages a real video uses, and read / look at / listen to the result. Nothing is saved
// as a video, nothing is uploaded and the topic queue does not move.
//
// A run has one or more "targets": your whole order (as a real video uses it), one AI on
// its own, or each AI that is set up, one by one (to compare them). Each target gets its
// own stage list and result. One run at a time; the last runs are kept in memory, their
// files in storage/ai-tests/<run id>/.
//
// Everything that needs the database or a real AI service comes in through `deps`
// (see aiTestDeps.js), so this file can be tested with fakes.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {aiEvents, progressScope, stopScope} from '../ai/aiEvents.js';
import {tokenLine} from '../ai/tokenUsage.js';
import {scriptShape, expectedWords, scriptJunk} from '../../utils/scriptShape.js';
import {retentionPlan, nextPart} from '../../utils/retention.js';
import {chooseHook, applyOpeningHook, hookRepeatsLater, mentionsHookRepeat, FLOW_RECHECK} from '../../utils/openingRetention.js';
import {ensureClosingLine, charactersForScene} from '../../utils/characterRules.js';
import {cleanSearchPhrase, ensurePhraseInTitle} from '../../utils/searchTitle.js';
import {buildVisualDirectorInstruction, normalizeVisualPlan, castForScene} from '../../utils/visualPlan.js';
import {buildSceneImagePrompt, promptStyleFor, promptLimitFor} from '../../utils/imagePrompt.js';
import {addCastReference, referencesFor} from '../../utils/cloudflareImage.js';
import {checkScenePicture, matchRetryPrompt} from '../../utils/sceneMatch.js';
import {reviseScript, revisionRecheck, MAX_FIX_ROUNDS, polishScript} from '../../utils/scriptRevision.js';
import {makeStoryPlan} from '../../utils/storyPlan.js';
import {isFactProfile} from '../../utils/storyCraft.js';
import {factSettingsOf} from '../../utils/stockClips.js';

export const KINDS = ['script', 'pictures', 'voice'];
export const MODES = ['order', 'one', 'each'];
const KEEP_RUNS = 10;
const clip = (v, n = 300) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const words = t => String(t || '').trim().split(/\s+/).filter(Boolean).length;
const providerKind = kind => (kind === 'script' ? 'text' : kind === 'pictures' ? 'image' : 'tts');

// Which targets a run tests, from the options (providers of that kind + your order).
export function targetsFor({kind, mode = 'order', provider = ''} = {}, options = {}) {
  const k = options[providerKind(kind)] || {order: [], providers: []};
  const name = id => k.providers.find(p => p.id === id)?.name || id;
  if (mode === 'one') {
    const p = k.providers.find(x => x.id === provider);
    if (!p) throw Object.assign(new Error('Pick the AI to test.'), {status: 400});
    if (!p.configured) throw Object.assign(new Error(`${p.name} is not set up yet. Add its key in Settings.`), {status: 400});
    return [{id: p.id, name: p.name}];
  }
  if (mode === 'each') {
    const set = k.providers.filter(p => p.configured);
    const ordered = [...k.order.filter(id => set.some(p => p.id === id)), ...set.map(p => p.id).filter(id => !k.order.includes(id))];
    if (!ordered.length) throw Object.assign(new Error('No AI of this kind is set up yet.'), {status: 400});
    return ordered.map(id => ({id, name: name(id)}));
  }
  if (!k.order.length) throw Object.assign(new Error('No AI of this kind is set up yet.'), {status: 400});
  return [{id: 'order', name: `Your order (${k.order.map(name).join(' → ')})`}];
}

export function createAiTestRunner(deps) {
  const runs = new Map();
  const dirOf = id => path.join(deps.storageDir, id);

  const summary = r => ({id: r.id, kind: r.kind, mode: r.mode, status: r.status, startedAt: r.startedAt, finishedAt: r.finishedAt || null, profile: r.profile, topic: r.input.topic || '', items: r.items.map(i => ({target: i.target, status: i.status, error: i.error || ''}))});

  async function prune() {
    const all = [...runs.values()].sort((a, b) => b.startedAt - a.startedAt);
    for (const r of all.slice(KEEP_RUNS)) { runs.delete(r.id); await fs.rm(dirOf(r.id), {recursive: true, force: true}).catch(() => {}); }
    // Folders left from before a restart.
    const names = await fs.readdir(deps.storageDir).catch(() => []);
    for (const n of names) if (!runs.has(n)) await fs.rm(path.join(deps.storageDir, n), {recursive: true, force: true}).catch(() => {});
  }

  // One stage of one target: {name, status: running|done|warning|failed|skipped, ms, detail, data}.
  async function stage(run, item, name, fn) {
    const s = {name, status: 'running', startedAt: Date.now(), detail: '', data: null};
    item.stages.push(s);
    try {
      if (run.stopRequested) throw Object.assign(new Error('Stopped.'), {code: 'JOB_CANCELLED'});
      const out = await fn(s);
      if (s.status === 'running') s.status = 'done';
      return out;
    } catch (e) {
      s.status = 'failed';
      s.detail = e?.code === 'JOB_CANCELLED' ? 'Stopped.' : clip(e?.message || e, 600);
      throw e;
    } finally { s.ms = Date.now() - s.startedAt; }
  }

  // ---- Script: the same steps as the worker, from the topic to the quality check ----
  async function scriptTest(run, item, ctx, {quick = false} = {}) {
    const {series, channelProfile, characters, engStory, recentStories, episodeNumber} = ctx;
    const provider = await deps.textProvider(item.target.id);
    const language = channelProfile.language || series.language || 'English';
    const seconds = channelProfile.content?.durationSec || engStory.targetSeconds || 55;
    const profile = {...channelProfile, retention: retentionPlan({...engStory, targetSeconds: seconds}, {arc: nextPart({storyParts: 1}), insights: '', language}), scriptTarget: {seconds, words: expectedWords(seconds, language)}};
    const chosen = await stage(run, item, 'Topic', async s => {
      const c = run.input.topic ? {topic: run.input.topic, source: 'typed by you'} : await deps.chooseTopic(series, {provider});
      s.detail = c.topic ? `${c.topic} (${c.source === 'topic-queue' ? 'next in your topic queue; the queue is not moved by a test' : c.source})` : `The AI picks the topic. ${c.note || ''}`;
      return c;
    });
    const topic = chosen.idea?.angle ? `${chosen.topic}. Angle: ${chosen.idea.angle}` : chosen.topic;
    // Story plan first, like a real video (28 Dec 2026). Here the tested AI also reviews it.
    if (!quick) await stage(run, item, 'Story plan', async s => {
      const planned = await makeStoryPlan({writer: provider, reviewer: provider, topic, profile, language, maxSeconds: seconds, recentStories});
      profile.storyPlan = planned.plan;
      const scores = (planned.scores || []).filter(Number.isFinite);
      s.detail = `${scores.length ? `Two plans scored ${scores.join(' / ')}; picked plan ${planned.best + 1}. ` : ''}${planned.problems.length ? `${planned.fixed ? 'Fixed' : 'Could not fix'}: ${planned.problems.map(p => clip(p, 120)).join(' · ')}. ` : 'No problems found. '}Hook: ${planned.plan.hook} · Mistake: ${clip(planned.plan.mistake, 120)} · Consequence: ${clip(planned.plan.consequence, 120)} · Lesson: ${clip(planned.plan.lesson, 140)} · Beats: ${planned.plan.beats.map(b => `${b.scene}. ${clip(b.event, 80)}`).join(' | ')}`;
      if (planned.remaining.length) { s.status = 'warning'; s.detail += ` · Still open: ${planned.remaining.join('; ')}`; }
      return planned;
    }).catch(e => { if (e?.code === 'JOB_CANCELLED') throw e; });
    const storyArgs = {series, channelProfile: profile, characters, episodeNumber, topic, recentStories, language, format: channelProfile.content?.primaryFormat || 'Short', durationSec: seconds, hookStyle: channelProfile.content?.hookStyle, audience: channelProfile.audience?.description};
    let story = await stage(run, item, 'Script', async s => {
      const out = await provider.generateStory(storyArgs);
      s.detail = `“${clip(out?.title, 120)}”: ${out?.scenes?.length || 0} scenes, ${words((out?.scenes || []).map(x => x.narration).join(' '))} spoken words.`;
      return out;
    });
    await stage(run, item, 'Length check', async s => {
      const shape = scriptShape(story, {targetSeconds: seconds, language});
      if (shape.ok) { s.detail = `Fine (${shape.words} words for at most ${seconds} seconds).`; return; }
      s.status = 'warning';
      s.detail = `Needed another pass: ${shape.problems.join('; ')}.`;
      // Mirrors the worker (27 Dec 2026): fix / expand the same script first.
      const rev = await reviseScript({provider, story, problems: shape.problems, language, maxSeconds: seconds, facts: isFactProfile(profile)});
      if (rev.revised) {
        const shapeR = scriptShape(rev.story, {targetSeconds: seconds, language});
        if (shapeR.problems.length < shape.problems.length + (shapeR.ok ? 1 : 0)) { story = rev.story; s.detail += shapeR.ok ? ` Fixed the same script: fine now (${shapeR.words} words).` : ` Fixed the same script; better but still: ${shapeR.problems.join('; ')}.`; return; }
      }
      const again = await provider.generateStory({...storyArgs, channelProfile: {...profile, scriptFeedback: shape.problems}});
      const shape2 = scriptShape(again, {targetSeconds: seconds, language});
      if (again?.scenes?.length && shape2.problems.length < shape.problems.length + (shape2.ok ? 1 : 0)) { story = again; s.detail += shape2.ok ? ` The rewrite is fine (${shape2.words} words).` : ` The rewrite is better but still: ${shape2.problems.join('; ')}.`; }
      else s.detail += ' The rewrite was not better; the first script is kept.';
    });
    await stage(run, item, 'Junk check', async s => {
      const junk = scriptJunk(story, {targetSeconds: seconds, language});
      if (junk.junk) throw new Error(`A real video would stop here, before pictures: ${junk.reasons.join('; ')}.`);
      s.detail = 'Passed.';
    });
    let skills = null;
    if (run.input.skills && !quick) {
      skills = await stage(run, item, 'YouTube Skills (11)', async s => {
        const out = await deps.optimizeForGeneration({story, series, channelProfile: profile, topic: run.input.topic || null, jobPayload: {}, onSkillStart: n => { s.detail = `Running ${n}…`; }, onSkillDone: () => {}});
        s.detail = `${out.successCount}/${out.totalSkills} completed, ${out.skippedCount} skipped, ${out.failedCount} failed.${out.applied?.title ? ` New title: “${clip(out.applied.title, 120)}”.` : ''}`;
        if (out.failedCount) s.status = 'warning';
        return out;
      });
      if (skills?.applied?.title) story.title = skills.applied.title;
    } else item.stages.push({name: 'YouTube Skills (11)', status: 'skipped', ms: 0, detail: quick ? 'Not needed for a picture test.' : 'Turned off for this test (they change only the title and hook, and take a few minutes).'});
    // The opening as the script AI wrote it (mirrors the worker: put back when a swapped-in hook is said twice).
    const beforeHook = {hook: story.hook, script: story.script, scene1: story.scenes?.[0]?.narration};
    const originalHook = String(story.hook || '').trim();
    const putBackOpening = () => { story.hook = beforeHook.hook; story.script = beforeHook.script; if (story.scenes?.[0]) story.scenes[0].narration = beforeHook.scene1; return applyOpeningHook(story, language); };
    const hook = await stage(run, item, 'Opening hook', async s => {
      const choice = chooseHook({original: String(story.hook || '').trim(), optimized: String(skills?.applied?.hook || '').trim(), alternatives: (skills?.script?.hooks || []).slice(0, 5), story, language, avoidOverused: engStory.strongHook});
      story.hook = choice.hook;
      let r = applyOpeningHook(story, language);
      if (choice.source !== 'story' && r.inserted && hookRepeatsLater(story.hook, story.scenes)) {
        r = putBackOpening();
        s.detail = `The YouTube-skill hook “${clip(choice.hook, 120)}” is already said later in the script, so the script's own opening is kept (not heard twice).`;
        return {...choice, hook: story.hook, source: 'story'};
      }
      s.detail = `“${clip(choice.hook, 160)}” (${words(choice.hook)} words; ${choice.source === 'optimized' ? 'YouTube-skill hook' : choice.source === 'alternative' ? 'best-scoring alternative' : "the script's own hook"}). ${r.applied ? (r.inserted ? 'Added to the start of scene 1.' : 'Scene 1 already says it.') : `Not added: ${r.reason}`}`;
      if (words(choice.hook) > 12) s.status = 'warning';
      return choice;
    });
    await stage(run, item, 'Ending and title', async s => {
      const notes = [];
      const closing = ensureClosingLine(story, channelProfile.characters);
      if (closing.added) notes.push(`closing line added: “${clip(closing.line, 100)}”`);
      const phrase = cleanSearchPhrase(story.searchPhrase);
      if (phrase) { const t = ensurePhraseInTitle(story.title, phrase, language); story.title = t.title; notes.push(`searched phrase “${phrase}”${t.changed ? ' put at the start of the title' : ' already in the title'}`); }
      s.detail = notes.length ? `${notes.join('; ')}.` : 'Nothing to change.';
    });
    let qa = null;
    if (!quick) {
      // Mirrors the worker (27 Dec 2026): a failed check gets one fix of exactly its problems, then a full recheck.
      const fixAndRecheck = async (s, failed, before) => {
        let current = failed; const lines = before ? [before] : [];
        for (let round = 1; round <= MAX_FIX_ROUNDS && !current?.pass; round++) {
          const problems = (current?.notes || []).slice(0, 10);
          lines.push(`Check failed (score ${current?.score ?? 'n/a'}: ${problems.map(n => clip(n, 120)).join(' · ')}).`);
          const rev = await reviseScript({provider, story, problems, language, maxSeconds: seconds, facts: isFactProfile(profile)});
          if (!rev.revised) { lines.push(`The script could not be fixed: ${rev.why}.`); break; }
          Object.assign(story, {hook: rev.story.hook, scenes: rev.story.scenes, script: rev.story.script});
          applyOpeningHook(story, language);
          ensureClosingLine(story, channelProfile.characters);
          current = await provider.qualityCheck({story, series, channelProfile: profile, focus: revisionRecheck(problems)});
          lines.push(`Fix round ${round}: fixed exactly these problems in the same script and checked it again: ${current?.pass ? 'passed' : 'failed'} (score ${current?.score ?? 'n/a'}).`);
        }
        if (!current?.pass) lines.push(`A real video would throw this script away and write a new one.${(current?.notes || []).length ? ` ${(current.notes || []).map(n => clip(n, 200)).join(' · ')}` : ''}`);
        s.status = current?.pass ? 'done' : 'warning';
        s.detail = lines.join(' ');
        return current;
      };
      const simpleCheck = isFactProfile(profile) && factSettingsOf(profile).scriptCheck === 'simple';
      if (simpleCheck) qa = await stage(run, item, 'Quality check', async s => { s.status = 'skipped'; s.detail = 'Simple check (MoneyPrinterTurbo way): no AI quality check for this fact profile; only the length and junk checks ran.'; return {pass: true, score: null, notes: []}; });
      else qa = await stage(run, item, 'Quality check', async s => {
        let out = await provider.qualityCheck({story, series, channelProfile: profile});
        const changed = String(story.hook || '').trim() !== originalHook || story.scenes?.[0]?.narration !== beforeHook.scene1;
        const scene1Before = story.scenes?.[0]?.narration;
        if (!out?.pass && mentionsHookRepeat(out?.notes) && changed) { putBackOpening(); ensureClosingLine(story, channelProfile.characters); }
        if (!out?.pass && mentionsHookRepeat(out?.notes) && story.scenes?.[0]?.narration !== scene1Before) {
          const first = out;
          out = await provider.qualityCheck({story, series, channelProfile: profile, focus: FLOW_RECHECK});
          if (!out?.pass) return fixAndRecheck(s, out, `First check failed (score ${first?.score ?? 'n/a'}); the repeated hook was removed and the script was checked again, including its flow: failed (score ${out?.score ?? 'n/a'}).`);
          s.status = out?.pass ? 'done' : 'warning';
          s.detail = `First check failed (score ${first?.score ?? 'n/a'}: ${(first?.notes || []).map(n => clip(n, 120)).join(' · ')}). The repeated hook was removed (scene 1 put back as the script wrote it) and the script was checked again, including its flow: ${out?.pass ? 'passed' : 'failed — a real video would throw this script away and write a new one'} (score ${out?.score ?? 'n/a'}).${(out?.notes || []).length ? ` ${(out.notes || []).map(n => clip(n, 200)).join(' · ')}` : ''}`;
          return out;
        }
        if (!out?.pass) return fixAndRecheck(s, out, '');
        s.status = out?.pass ? 'done' : 'warning';
        s.detail = `${out?.pass ? 'Passed' : 'Failed: a real video would throw this script away and write a new one'} (score ${out?.score ?? 'n/a'}).${(out?.notes || []).length ? ` ${(out.notes || []).map(n => clip(n, 200)).join(' · ')}` : ''}`;
        return out;
      });
      // Same as a real video (28 Dec 2026): a passed script with notes gets one improvement round.
      if (qa?.pass && (qa.notes || []).length) qa = await stage(run, item, 'Improve script', async s => {
        const pol = await polishScript({provider, story, qa, language, maxSeconds: seconds, facts: isFactProfile(profile),
          after: x => { applyOpeningHook(x, language); ensureClosingLine(x, channelProfile.characters); },
          check: (x, focus) => provider.qualityCheck({story: x, series, channelProfile: profile, focus})});
        if (pol.polished) Object.assign(story, {hook: pol.story.hook, scenes: pol.story.scenes, script: pol.story.script});
        s.status = 'done';
        s.detail = `Notes from the check: ${pol.notes.map(n => clip(n, 140)).join(' · ')}. ${pol.polished ? `Improved the script on these points; it passed its check again (score ${pol.qa?.score ?? 'n/a'}).` : `Kept the passed script: ${pol.why}.`}`;
        return pol.qa;
      });
    }
    const scenes = (story.scenes || []).map((x, i) => ({sceneNumber: x.sceneNumber || i + 1, narration: x.narration || '', visualPrompt: x.visualPrompt || '', onScreenText: x.onScreenText || '', durationSec: x.durationSec || null, words: words(x.narration)}));
    const total = scenes.reduce((n, x) => n + x.words, 0);
    return {title: story.title || '', hook: story.hook || '', topic: story.topic || chosen.topic || '', searchPhrase: story.searchPhrase || '', scenes, words: total, maxSeconds: seconds, wordsAllowed: expectedWords(seconds, language), qa: qa ? {pass: Boolean(qa.pass), score: qa.score ?? null, notes: qa.notes || []} : null, hookChoice: hook?.source || '', story};
  }

  // A script for the picture and voice tests: from an earlier script test, else a quick one.
  async function sourceScript(run, item, ctx) {
    const from = run.input.fromRun;
    if (from?.id) {
      const prior = runs.get(from.id);
      const out = prior?.items?.[Number(from.item) || 0]?.output;
      if (out?.story) { item.stages.push({name: 'Script', status: 'done', ms: 0, detail: `From your script test “${clip(out.title, 100)}” (${prior.items[Number(from.item) || 0].target.name}).`}); return out.story; }
    }
    const quickItem = {target: {id: 'order', name: 'your order'}, stages: item.stages};
    const out = await scriptTest(run, quickItem, ctx, {quick: true});
    return out.story;
  }

  // ---- Pictures: picture plan (with the cast), pictures, text check, picture check ----
  async function picturesTest(run, item, ctx, shared) {
    const {series, channelProfile, characters} = ctx;
    if (!shared.story) shared.story = await sourceScript(run, item, ctx);
    const story = shared.story;
    if (!shared.plan) {
      shared.plan = await stage(run, item, 'Picture plan (your script AI order)', async s => {
        const provider = await deps.textProvider('order');
        const input = {series: {name: series.name, premise: series.premise, niche: series.niche, visualStyle: series.visualStyle, language: series.language}, video: {title: story.title, topic: story.topic, hook: story.hook}, channelProfile, characters: characters.map(c => ({name: c.name, appearance: c.appearance || '', personality: c.personality || ''})), scenes: story.scenes.map(x => ({sceneNumber: x.sceneNumber, narration: x.narration, durationSec: x.durationSec}))};
        let plan;
        try { plan = normalizeVisualPlan(await provider.generateJson(buildVisualDirectorInstruction(channelProfile, series), input, 'visual director'), story.scenes); }
        catch { plan = normalizeVisualPlan(await provider.generateJson(buildVisualDirectorInstruction(channelProfile, series, {strict: true}), input, 'visual director (retry)'), story.scenes, {sanitizeText: true}); }
        s.detail = `${plan.scenes.length} scenes planned. Cast: ${plan.cast?.length ? plan.cast.map(c => `${c.name} (${clip(c.look, 90)})`).join('; ') : 'none listed'}.`;
        return plan;
      });
    } else item.stages.push({name: 'Picture plan', status: 'done', ms: 0, detail: 'Same plan as for the first AI, so the pictures can be compared.'});
    const plan = shared.plan;
    const media = await deps.mediaSettings();
    const aiMedia = await deps.aiSettings();
    const imageId = item.target.id === 'order' ? (await deps.mediaChain('image'))[0]?.id : item.target.id;
    const baseId = String(imageId || '').split('@')[0];
    const promptStyle = promptStyleFor(baseId, media.imageModels?.[baseId] || media.imageModel);
    const count = Math.max(1, Math.min(3, Number(run.input.scenes) || 2));
    const pictures = [];
    let checkOff = false;
    const castRefs = new Map(); // same-looking characters (FLUX.2 on Cloudflare)
    for (let i = 0; i < Math.min(count, story.scenes.length); i++) {
      const scene = story.scenes[i];
      const n = Number(scene.sceneNumber || i + 1);
      const planScene = plan.scenes.find(x => x.sceneNumber === n);
      const cast = castForScene(plan, n);
      const prompt = buildSceneImagePrompt({scene: {...scene, visualPrompt: planScene?.visualPrompt || scene.visualPrompt}, index: i, visualPlan: plan, characters: charactersForScene(characters, scene), cast, channelProfile, series, visualDirector: aiMedia.visualDirector, promptStyle});
      const name = `${item.key}-scene-${n}.png`;
      const file = path.join(dirOf(run.id), name);
      const pic = {sceneNumber: n, narration: scene.narration, file: name, prompt, cast: cast.map(c => c.name)};
      pictures.push(pic);
      await stage(run, item, `Scene ${n} picture`, async s => {
        const refs = aiMedia.visualDirector?.continuity !== false ? referencesFor(castRefs, cast, n) : [];
        const opts = {width: 1080, height: 1920, aspectRatio: channelProfile?.visual?.aspectRatio || '9:16', imageSize: media.imageSize, references: refs};
        if (refs.length) pic.references = refs.map(r => `${r.name} (scene ${r.sceneNumber})`);
        await deps.generateImage(prompt, file, item.target.id === 'order' ? null : item.target.id, opts);
        pic.provider = deps.lastImageProvider?.() || imageId;
        const text = await deps.inspectImageText(file, {strict: true, minWords: 2, language: channelProfile?.language || series.language}).catch(e => ({error: e.message}));
        pic.textCheck = text.error ? `could not check (${clip(text.error, 120)})` : text.suspicious ? `writing found (${text.reason}) — a real video would make it again` : 'no writing';
        if (text.suspicious) s.status = 'warning';
        if (!checkOff) {
          try {
            const checker = await deps.textProvider('order');
            pic.match = await checkScenePicture({file, scene, plan: planScene, cast, provider: checker, ffmpegPath: deps.ffmpegPath});
            if (!pic.match.ok) {
              const again = path.join(dirOf(run.id), `${item.key}-scene-${n}-remade.png`);
              const retry = matchRetryPrompt(prompt, pic.match, {plan: planScene, maxChars: promptLimitFor(baseId) || 1850});
              await deps.generateImage(retry, again, item.target.id === 'order' ? null : item.target.id, opts);
              const second = await checkScenePicture({file: again, scene, plan: planScene, cast, provider: checker, ffmpegPath: deps.ffmpegPath});
              pic.remade = {file: path.basename(again), match: second, kept: second.score > pic.match.score};
            }
          } catch (e) { checkOff = true; pic.match = {error: clip(e.message, 200)}; }
        }
        const m = pic.match;
        s.detail = `${pic.provider ? `Made by ${pic.provider}. ` : ''}Text check: ${pic.textCheck}. ${m?.error ? `Picture check skipped (${m.error}).` : m ? `Picture check ${m.score}/10: ${m.shows || ''}${m.ok ? '' : ` — missing: ${m.missing || '?'}`}.` : ''}${pic.remade ? ` Remade with a correction: ${pic.remade.match.score}/10 (${pic.remade.kept ? 'kept' : 'first picture kept'}).` : ''}`;
        if (m && !m.error && !m.ok && !(pic.remade?.kept && pic.remade.match.ok)) s.status = 'warning';
        const keptFile = pic.remade?.kept ? path.join(dirOf(run.id), pic.remade.file) : file;
        if (addCastReference(castRefs, {sceneNumber: n, cast, file: keptFile, ok: pic.remade?.kept ? pic.remade.match?.ok : m?.ok})) s.detail += ` This picture is now the reference for how ${cast[0].name} looks.`;
        if (pic.references) s.detail += ` Same look kept with reference pictures: ${pic.references.join(', ')} (FLUX.2 on Cloudflare only).`;
      }).catch(() => {});
    }
    if (!pictures.some(p => p.provider)) throw new Error(item.stages.filter(s => s.status === 'failed').map(s => s.detail).join(' | ') || 'No picture was made.');
    return {title: story.title, cast: plan.cast || [], pictures};
  }

  // ---- Voice: read a text with your order, or with one voice AI ----
  async function voiceTest(run, item, ctx, shared) {
    const {channelProfile, series} = ctx;
    const language = channelProfile.language || series.language || 'English';
    let text = clip(run.input.text, 1200);
    if (!text) {
      if (!shared.story) shared.story = await sourceScript(run, item, ctx);
      text = shared.story.scenes.slice(0, 2).map(x => x.narration).join(' ');
    }
    const name = `${item.key}-voice.mp3`;
    const file = path.join(dirOf(run.id), name);
    const chain = item.target.id === 'order' ? await deps.mediaChain('tts') : [{id: item.target.id, name: item.target.name}];
    return stage(run, item, 'Narration', async s => {
      const failures = [];
      for (const p of chain) {
        try {
          const voice = await deps.mediaOverride.run({...(deps.mediaOverride.getStore() || {}), ttsProvider: p.id}, async () => {
            const v = await deps.currentSpeechVoice(channelProfile?.narration || {});
            await deps.generateSpeech(text, file, language, channelProfile?.narration || {});
            return v;
          });
          const seconds = await deps.audioDuration(file).catch(() => null);
          s.detail = `Read by ${p.name}${voice?.voice ? `, voice ${voice.voice}` : ''}${seconds ? `, ${Math.round(seconds * 10) / 10} s` : ''}.${failures.length ? ` Before it: ${failures.join(' | ')}` : ''}`;
          if (failures.length) s.status = 'warning';
          return {text, file: name, provider: p.name, voice: voice?.voice || '', seconds};
        } catch (e) { failures.push(`${p.name} failed (${clip(e.message, 160)})`); }
      }
      throw new Error(failures.join(' | '));
    });
  }

  async function execute(run) {
    const ctx = await deps.loadProfile(run.input.seriesId);
    run.profile = {id: String(ctx.series._id), name: ctx.series.name};
    await fs.mkdir(dirOf(run.id), {recursive: true});
    const shared = {};
    for (const item of run.items) {
      if (run.stopRequested) { item.status = 'skipped'; item.error = 'Stopped before this AI.'; continue; }
      run.current = item;
      item.status = 'running'; item.startedAt = Date.now();
      try {
        item.output = run.kind === 'script' ? await scriptTest(run, item, ctx) : run.kind === 'pictures' ? await picturesTest(run, item, ctx, shared) : await voiceTest(run, item, ctx, shared);
        item.status = item.stages.some(s => s.status === 'warning') ? 'warning' : 'done';
      } catch (e) {
        item.status = 'failed';
        item.error = e?.code === 'JOB_CANCELLED' ? 'Stopped.' : clip(e?.message || e, 800);
      }
      if (item.output?.story) { const {story, ...rest} = item.output; item.output = {...rest, story}; }
      item.ms = Date.now() - item.startedAt;
    }
    run.current = null;
  }

  async function start(input = {}) {
    const kind = KINDS.includes(input.kind) ? input.kind : null;
    if (!kind) throw Object.assign(new Error('Choose what to test: script, pictures or voice.'), {status: 400});
    if ([...runs.values()].some(r => r.status === 'running')) throw Object.assign(new Error('A test is already running. Wait for it or press Stop.'), {status: 409});
    if (!input.seriesId) throw Object.assign(new Error('Choose a channel profile.'), {status: 400});
    const mode = MODES.includes(input.mode) ? input.mode : 'order';
    const targets = targetsFor({kind, mode, provider: input.provider}, await deps.options());
    const run = {id: `t${Date.now().toString(36)}${crypto.randomBytes(3).toString('hex')}`, kind, mode, status: 'running', startedAt: Date.now(), stopRequested: false, input: {seriesId: String(input.seriesId), topic: clip(input.topic, 300), skills: input.skills !== false, scenes: input.scenes, text: input.text, fromRun: input.fromRun || null}, items: targets.map((t, i) => ({key: `${i + 1}-${t.id}`.replace(/[^a-z0-9-]/gi, ''), target: t, status: 'waiting', stages: [], log: [], tokens: {input: 0, output: 0, thinking: 0, neurons: 0, calls: 0}}))};
    runs.set(run.id, run);
    await prune();
    const onProgress = e => { if (e?.testId === run.id && run.current) { run.current.log.push({at: e.at || new Date(), level: e.level || 'info', message: clip(e.message, 400)}); if (run.current.log.length > 200) run.current.log.shift(); } };
    aiEvents.on('progress', onProgress);
    // Tokens of each AI call in this test: added to the AI being tested, and shown as a message.
    const onUsage = e => { if (e?.testId !== run.id || !run.current) return; const t = run.current.tokens; t.input += e.input || 0; t.output += e.output || 0; t.thinking += e.thinking || 0; t.neurons = (t.neurons || 0) + (e.neurons || 0); t.calls += 1; run.current.log.push({at: e.at || new Date(), level: 'info', message: tokenLine(e)}); };
    aiEvents.on('usage', onUsage);
    progressScope.run(run.id, () => stopScope.run(() => run.stopRequested, () => execute(run)))
      .then(() => { run.status = run.stopRequested ? 'stopped' : 'done'; })
      .catch(e => { run.status = 'failed'; run.error = clip(e?.message || e, 800); })
      .finally(() => { run.finishedAt = Date.now(); aiEvents.off('progress', onProgress); aiEvents.off('usage', onUsage); });
    return summary(run);
  }

  const view = r => r && ({...summary(r), error: r.error || '', items: r.items.map(i => ({key: i.key, target: i.target, status: i.status, error: i.error || '', ms: i.ms || null, tokens: i.tokens, stages: i.stages.map(({startedAt, data, ...s}) => s), log: i.log.slice(-60), output: i.output ? (({story, ...o}) => o)(i.output) : null}))});
  return {
    start,
    get: id => view(runs.get(id)),
    list: () => [...runs.values()].sort((a, b) => b.startedAt - a.startedAt).map(summary),
    stop(id) { const r = runs.get(id); if (!r) return null; if (r.status === 'running') r.stopRequested = true; return summary(r); },
    // A file of a run (picture or voice), by its own name only.
    filePath(id, name) {
      if (!runs.has(id) || !/^[a-z0-9-]+\.(png|jpg|mp3|wav)$/i.test(String(name || ''))) return null;
      return path.join(dirOf(id), path.basename(name));
    }
  };
}
