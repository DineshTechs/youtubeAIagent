// Hindi Story Studio API (30 Dec 2026): options and settings, categories and templates,
// stories (make, list, open, edit, retry a stage, AI edits, export, save to library) and
// "Send to video".
import {Router} from 'express';
import mongoose from 'mongoose';
import StudioStory from '../models/StudioStory.js';
import StoryCategory from '../models/StoryCategory.js';
import StoryTemplate from '../models/StoryTemplate.js';
import StoryValidation from '../models/StoryValidation.js';
import StoryGenerationHistory from '../models/StoryGenerationHistory.js';
import Series from '../models/Series.js';
import {getAISettings} from '../services/ai/index.js';
import {buildChannelProfile} from '../services/channelProfile.js';
import {STRUCTURES, LANGUAGES, STYLES, ENDINGS} from '../services/storyStudio/catalog.js';
import {ensureCatalog} from '../services/storyStudio/seed.js';
import {CLASSICS, classicByKey, classicsFor} from '../services/storyStudio/classics.js';
import {getStudioSettings, saveStudioSettings, STAGE_KEYS, STAGE_LABELS} from '../services/storyStudio/settings.js';
import {DURATION_PRESETS, clampSeconds, clampWpm, wordBudget} from '../services/storyStudio/durations.js';
import {queueStory, isQueued, failStale, resetFrom, editStory, applyManualEdit, STAGES} from '../services/storyStudio/engine.js';
import {storyJson, storyTxt, storyCsv, fileName} from '../services/storyStudio/exporter.js';
import {sendToVideo} from '../services/storyStudio/sendToVideo.js';

const r = Router();
const isId = v => mongoose.isValidObjectId(String(v || ''));
const fail = (res, e) => res.status(e.status || 500).json({error: e.message, ...(e.code ? {code: e.code} : {}), ...(e.stage ? {stage: e.stage} : {})});
const KEY = /^[a-zA-Z][a-zA-Z0-9_-]{1,39}$/;
const str = (v, max) => String(v ?? '').trim().slice(0, max);

r.get('/options', async (req, res) => {
  try {
    await ensureCatalog();
    const [categories, templates, settings, ai, series] = await Promise.all([
      StoryCategory.find().sort({order: 1, name: 1}).lean(), StoryTemplate.find().sort({builtIn: -1, name: 1}).lean(), getStudioSettings(), getAISettings(),
      Series.find({archived: {$ne: true}}).select('name channelProfile language').lean()
    ]);
    const meta = ai.providers || {};
    res.json({
      categories, templates, structures: STRUCTURES.map(s => ({key: s.key, name: s.name, beats: s.beats.map(([key, label, guidance]) => ({key, label, guidance}))})),
      classics: CLASSICS.map(c => ({key: c.key, title: c.title, titleHi: c.titleHi, source: c.source, categories: c.categories, moral: c.moral})),
      languages: LANGUAGES, styles: STYLES, endings: ENDINGS, durations: DURATION_PRESETS, settings, stages: STAGE_KEYS.map(k => ({key: k, label: STAGE_LABELS[k]})),
      providers: Object.entries(meta).filter(([id]) => id !== 'mock').map(([id, m]) => ({id, name: m.name, configured: Boolean(m.configured), model: m.model || ''})),
      profiles: series.map(s => { const p = buildChannelProfile(s); return {id: String(s._id), name: s.name, language: p.language, videoStyle: p.content?.videoStyle || 'story'}; })
    });
  } catch (e) { fail(res, e); }
});

r.put('/settings', async (req, res) => { try { res.json(await saveStudioSettings(req.body || {})); } catch (e) { fail(res, e); } });

// ---- Categories and templates ----------------------------------------------------------
function categoryBody(b, creating) {
  const out = {};
  if (creating) { if (!KEY.test(String(b.key || ''))) throw Object.assign(new Error('Key: 2-40 letters, digits, - or _, starting with a letter.'), {status: 400}); out.key = b.key; }
  if (b.name !== undefined) { out.name = str(b.name, 80); if (!out.name) throw Object.assign(new Error('Give the category a name.'), {status: 400}); }
  for (const [k, max] of [['nameHi', 80], ['tone', 120], ['notes', 600], ['templateKey', 40]]) if (b[k] !== undefined) out[k] = str(b[k], max);
  if (b.structureKey !== undefined) out.structureKey = STRUCTURES.some(s => s.key === b.structureKey) ? b.structureKey : 'classic';
  if (b.archived !== undefined) out.archived = Boolean(b.archived);
  if (creating && !out.name) throw Object.assign(new Error('Give the category a name.'), {status: 400});
  return out;
}
r.post('/categories', async (req, res) => {
  try { await ensureCatalog(); const body = categoryBody(req.body || {}, true); if (await StoryCategory.exists({key: body.key})) return res.status(409).json({error: 'A category with this key already exists.'}); res.status(201).json(await StoryCategory.create({...body, builtIn: false})); } catch (e) { fail(res, e); }
});
r.put('/categories/:key', async (req, res) => {
  try { const c = await StoryCategory.findOneAndUpdate({key: req.params.key}, {$set: categoryBody(req.body || {}, false)}, {new: true}); if (!c) return res.status(404).json({error: 'Category not found.'}); res.json(c); } catch (e) { fail(res, e); }
});
// A built-in or a category with stories is archived (hidden), never deleted.
r.delete('/categories/:key', async (req, res) => {
  try {
    const c = await StoryCategory.findOne({key: req.params.key});
    if (!c) return res.status(404).json({error: 'Category not found.'});
    if (c.builtIn || await StudioStory.exists({categoryKey: c.key})) { c.archived = true; await c.save(); return res.json({archived: true}); }
    await c.deleteOne(); res.json({deleted: true});
  } catch (e) { fail(res, e); }
});

function templateBody(b, creating) {
  const out = {};
  if (creating) { if (!KEY.test(String(b.key || ''))) throw Object.assign(new Error('Key: 2-40 letters, digits, - or _, starting with a letter.'), {status: 400}); out.key = b.key; }
  if (b.name !== undefined) out.name = str(b.name, 80);
  if (creating && !out.name) throw Object.assign(new Error('Give the template a name.'), {status: 400});
  if (b.structureKey !== undefined) out.structureKey = STRUCTURES.some(s => s.key === b.structureKey) ? b.structureKey : 'classic';
  if (b.notes !== undefined) out.notes = str(b.notes, 600);
  if (b.archived !== undefined) out.archived = Boolean(b.archived);
  if (b.beats !== undefined) {
    if (!Array.isArray(b.beats)) throw Object.assign(new Error('Beats must be a list.'), {status: 400});
    out.beats = b.beats.slice(0, 16).map((x, i) => ({key: str(x.key, 40).replace(/[^a-zA-Z0-9_-]/g, '') || `beat${i + 1}`, label: str(x.label, 80), guidance: str(x.guidance, 400)})).filter(x => x.label);
    if (out.beats.length < 3) throw Object.assign(new Error('A template needs at least 3 beats with a label.'), {status: 400});
  } else if (creating) throw Object.assign(new Error('A template needs at least 3 beats with a label.'), {status: 400});
  return out;
}
r.post('/templates', async (req, res) => {
  try { await ensureCatalog(); const body = templateBody(req.body || {}, true); if (await StoryTemplate.exists({key: body.key})) return res.status(409).json({error: 'A template with this key already exists.'}); res.status(201).json(await StoryTemplate.create({...body, builtIn: false})); } catch (e) { fail(res, e); }
});
r.put('/templates/:key', async (req, res) => {
  try { const t = await StoryTemplate.findOneAndUpdate({key: req.params.key}, {$set: templateBody(req.body || {}, false)}, {new: true}); if (!t) return res.status(404).json({error: 'Template not found.'}); res.json(t); } catch (e) { fail(res, e); }
});
r.delete('/templates/:key', async (req, res) => {
  try {
    const t = await StoryTemplate.findOne({key: req.params.key});
    if (!t) return res.status(404).json({error: 'Template not found.'});
    if (t.builtIn || await StudioStory.exists({templateKey: t.key})) { t.archived = true; await t.save(); return res.json({archived: true}); }
    await t.deleteOne(); res.json({deleted: true});
  } catch (e) { fail(res, e); }
});

// ---- Stories -------------------------------------------------------------------------------
const LIST_FIELDS = 'title categoryKey language durationSec status quality.score quality.pass currentStage error inLibrary tags createdAt updatedAt batchId sentToVideo revisions usage';

r.get('/stories', async (req, res) => {
  try {
    await failStale();
    const q = {};
    if (req.query.category) q.categoryKey = String(req.query.category);
    if (req.query.status) q.status = String(req.query.status);
    if (req.query.library === '1') q.inLibrary = true;
    if (req.query.q) { const rx = new RegExp(String(req.query.q).slice(0, 80).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'); q.$or = [{title: rx}, {tags: rx}, {'concept.premise': rx}]; }
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
    res.json({stories: await StudioStory.find(q).sort({createdAt: -1}).limit(limit).select(LIST_FIELDS).lean()});
  } catch (e) { fail(res, e); }
});

r.post('/stories', async (req, res) => {
  try {
    await ensureCatalog();
    const b = req.body || {};
    const settings = await getStudioSettings();
    const category = await StoryCategory.findOne({key: String(b.categoryKey || 'moral'), archived: {$ne: true}}).lean();
    if (!category) return res.status(400).json({error: 'Pick a story category.'});
    if (b.templateKey && !(await StoryTemplate.exists({key: String(b.templateKey), archived: {$ne: true}}))) return res.status(400).json({error: 'That template does not exist.'});
    if (b.structureKey && !STRUCTURES.some(s => s.key === b.structureKey)) return res.status(400).json({error: 'Unknown story structure.'});
    if (b.language && !LANGUAGES.some(l => l.key === b.language)) return res.status(400).json({error: 'Unknown language.'});
    const mode = b.mode === 'adapt' ? 'adapt' : 'original';
    if (mode === 'adapt' && b.classicKey && !classicByKey(b.classicKey)) return res.status(400).json({error: 'Unknown classic story.'});
    if (mode === 'adapt' && !b.classicKey && !classicsFor(category.key).length) return res.status(400).json({error: 'This category has no classic stories; pick one from the list.'});
    const count = Math.min(5, Math.max(1, Math.round(Number(b.count) || 1)));
    const durationSec = clampSeconds(b.durationSec || 60), wpm = clampWpm(b.wpm || settings.wpm);
    const batchId = count > 1 ? new mongoose.Types.ObjectId().toString() : undefined;
    const base = {
      idea: str(b.idea, 1200), categoryKey: category.key, templateKey: str(b.templateKey, 40), structureKey: str(b.structureKey, 40),
      language: b.language || 'hi', style: STYLES[b.style] ? b.style : 'simple', durationSec, wpm, targetWords: wordBudget(durationSec, wpm).target,
      audience: str(b.audience, 200), tone: str(b.tone, 120), endingStyle: ENDINGS[b.endingStyle] ? b.endingStyle : 'auto', characterNotes: str(b.characterNotes, 1500),
      status: 'queued', batchId, log: [{at: new Date(), level: 'info', message: 'Queued.'}]
    };
    // Adapting with no classic chosen: a different classic of this category for each story.
    const pool = classicsFor(category.key).sort(() => Math.random() - 0.5);
    const created = [];
    for (let i = 0; i < count; i++) created.push(await StudioStory.create({...base, mode, setting: b.setting === 'classic' ? 'classic' : 'modern', classicKey: mode === 'adapt' ? (b.classicKey || pool[i % pool.length].key) : '', stages: Object.fromEntries(STAGES.map(s => [s, {status: 'pending'}]))}));
    for (const s of created) queueStory(s._id);
    res.status(202).json({stories: created.map(s => ({_id: s._id, status: s.status})), batchId});
  } catch (e) { fail(res, e); }
});

r.get('/stories/:id', async (req, res) => {
  try {
    if (!isId(req.params.id)) return res.status(404).json({error: 'Story not found.'});
    await failStale();
    const story = await StudioStory.findById(req.params.id).lean();
    if (!story) return res.status(404).json({error: 'Story not found.'});
    const [validations, history] = await Promise.all([
      StoryValidation.find({storyId: story._id}).sort({createdAt: -1}).limit(8).select('round reason score pass threshold criticProvider languageProvider createdAt').lean(),
      StoryGenerationHistory.find({storyId: story._id}).sort({createdAt: -1}).limit(40).lean()
    ]);
    res.json({story, validations, history, running: isQueued(story._id)});
  } catch (e) { fail(res, e); }
});

r.put('/stories/:id', async (req, res) => {
  try {
    if (!isId(req.params.id)) return res.status(404).json({error: 'Story not found.'});
    const story = await StudioStory.findById(req.params.id);
    if (!story) return res.status(404).json({error: 'Story not found.'});
    if (['queued', 'generating'].includes(story.status)) return res.status(409).json({error: 'This story is still being made; wait until it is done.'});
    applyManualEdit(story, req.body || {});
    await story.save();
    res.json({story});
  } catch (e) { fail(res, e); }
});

r.delete('/stories/:id', async (req, res) => {
  try {
    if (!isId(req.params.id)) return res.status(404).json({error: 'Story not found.'});
    if (isQueued(req.params.id)) return res.status(409).json({error: 'This story is still being made; wait until it is done.'});
    const out = await StudioStory.deleteOne({_id: req.params.id});
    if (!out.deletedCount) return res.status(404).json({error: 'Story not found.'});
    await Promise.all([StoryValidation.deleteMany({storyId: req.params.id}), StoryGenerationHistory.deleteMany({storyId: req.params.id})]);
    res.json({deleted: true});
  } catch (e) { fail(res, e); }
});

// Retry: from the failed stage (default) or from a chosen stage.
r.post('/stories/:id/retry', async (req, res) => {
  try {
    if (!isId(req.params.id)) return res.status(404).json({error: 'Story not found.'});
    const story = await StudioStory.findById(req.params.id);
    if (!story) return res.status(404).json({error: 'Story not found.'});
    if (isQueued(story._id)) return res.status(409).json({error: 'This story is already being made.'});
    const from = req.body?.stage || STAGES.find(s => story.stages?.[s]?.status !== 'done') || 'concept';
    resetFrom(story, from);
    story.status = 'queued'; story.error = '';
    story.log.push({at: new Date(), level: 'info', message: `Retry from “${from}”.`});
    await story.save();
    queueStory(story._id);
    res.status(202).json({status: 'queued', from});
  } catch (e) { fail(res, e); }
});

r.post('/stories/:id/action', async (req, res) => {
  try {
    if (!isId(req.params.id)) return res.status(404).json({error: 'Story not found.'});
    const story = await editStory(req.params.id, req.body || {});
    res.json({story});
  } catch (e) { fail(res, e); }
});

r.get('/stories/:id/export', async (req, res) => {
  try {
    if (!isId(req.params.id)) return res.status(404).json({error: 'Story not found.'});
    const story = await StudioStory.findById(req.params.id).lean();
    if (!story) return res.status(404).json({error: 'Story not found.'});
    const format = String(req.query.format || 'json');
    const send = (type, ext, body) => { res.setHeader('Content-Type', `${type}; charset=utf-8`); res.setHeader('Content-Disposition', `attachment; filename="story.${ext}"; filename*=UTF-8''${encodeURIComponent(fileName(story, ext))}`); res.send(body); };
    if (format === 'json') return send('application/json', 'json', JSON.stringify(storyJson(story), null, 2));
    if (format === 'txt') return send('text/plain', 'txt', storyTxt(story));
    if (format === 'csv') return send('text/csv', 'csv', storyCsv(story));
    res.status(400).json({error: 'Format must be json, txt or csv.'});
  } catch (e) { fail(res, e); }
});

r.post('/stories/:id/send', async (req, res) => {
  try {
    if (!isId(req.params.id)) return res.status(404).json({error: 'Story not found.'});
    if (!isId(req.body?.seriesId)) return res.status(400).json({error: 'Pick a channel profile for the video.'});
    res.status(202).json(await sendToVideo(req.params.id, {seriesId: req.body.seriesId, force: Boolean(req.body.force)}));
  } catch (e) { fail(res, e); }
});

export default r;
