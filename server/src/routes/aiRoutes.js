import { Router } from 'express';
import { getSettings, updateSettings, updateMediaSettings, updateConfig, test, testMedia, updateTtsKeys, ttsVoices, updateTextKey, textModels, updateTextPriority, updateMediaPriority, getKeys, updateKey, testStt } from '../controllers/aiController.js';
import express from 'express';
import {listTracks, saveTrack, deleteTrack, MAX_TRACK_BYTES} from '../services/media/musicLibrary.js';
const r = Router();
// Background music library (Settings → Video output → Engagement & retention).
const fail = (res, e) => res.status(e.status || 500).json({error: e.message});
r.get('/music', async (req, res) => { try { res.json({tracks: await listTracks()}); } catch (e) { fail(res, e); } });
r.post('/music', express.raw({type: () => true, limit: MAX_TRACK_BYTES + 1024}), async (req, res) => {
  try { res.json(await saveTrack(req.query.mood, req.query.name, Buffer.isBuffer(req.body) ? req.body : null)); } catch (e) { fail(res, e); }
});
r.delete('/music/:mood/:name', async (req, res) => { try { res.json(await deleteTrack(req.params.mood, req.params.name)); } catch (e) { fail(res, e); } });
r.get('/settings', getSettings);
r.put('/settings', updateSettings);
r.put('/media-settings', updateMediaSettings);
r.put('/config', updateConfig);
r.post('/test/:provider', test);
r.post('/test-media/:type/:provider', testMedia);
r.put('/tts-keys', updateTtsKeys);
r.put('/text-keys', updateTextKey);
r.get('/text-models/:provider', textModels);
r.put('/text-priority', updateTextPriority);
r.put('/media-priority', updateMediaPriority);
r.post('/test-stt', testStt);
r.get('/keys', getKeys);
r.put('/keys/:id', updateKey);
r.get('/tts-voices/:provider', ttsVoices);
export default r;
