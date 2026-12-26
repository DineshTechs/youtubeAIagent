// Test tab API (26 Dec 2026): run script / picture / voice tests and read their results.
// Behind the admin login like every /api route.
import {Router} from 'express';
import fs from 'node:fs/promises';
import Series from '../models/Series.js';
import {createAiTestRunner} from '../services/aiTest/aiTestRunner.js';
import {realDeps} from '../services/aiTest/aiTestDeps.js';

export function createAiTestRouter({runner = createAiTestRunner(realDeps), profiles = () => Series.find({archived: {$ne: true}}).select('name').sort({updatedAt: -1}).lean(), options = realDeps.options} = {}) {
  const r = Router();
  const fail = (res, e) => res.status(e?.status || 500).json({error: String(e?.message || e)});
  r.get('/options', async (req, res) => { try { res.json({profiles: (await profiles()).map(p => ({id: String(p._id), name: p.name})), ...(await options())}); } catch (e) { fail(res, e); } });
  r.get('/runs', (req, res) => res.json({runs: runner.list()}));
  r.post('/runs', async (req, res) => { try { res.status(202).json(await runner.start(req.body || {})); } catch (e) { fail(res, e); } });
  r.get('/runs/:id', (req, res) => { const run = runner.get(req.params.id); return run ? res.json(run) : res.status(404).json({error: 'This test is no longer kept (only the last 10 are).'}); });
  r.post('/runs/:id/stop', (req, res) => { const run = runner.stop(req.params.id); return run ? res.json(run) : res.status(404).json({error: 'Test not found.'}); });
  r.get('/runs/:id/files/:name', async (req, res) => {
    const file = runner.filePath(req.params.id, req.params.name);
    if (!file) return res.status(404).json({error: 'File not found.'});
    try { await fs.access(file); res.set('Cache-Control', 'no-store'); res.sendFile(file); } catch { res.status(404).json({error: 'File not found.'}); }
  });
  return r;
}
export default createAiTestRouter();
