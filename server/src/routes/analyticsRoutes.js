import {Router} from 'express';
import Series from '../models/Series.js';
import {syncSeries, insightRows, buildInsights} from '../services/analytics/analyticsService.js';
const r = Router();
// What worked on a channel: per-video stats and the summary the script writer gets.
r.get('/insights/:seriesId', async (req, res) => {
  try {
    const s = await Series.findById(req.params.seriesId).select('name analyticsSync').lean();
    if (!s) return res.status(404).json({error: 'Channel profile not found.'});
    const rows = await insightRows(req.params.seriesId);
    res.json({seriesId: req.params.seriesId, name: s.name, sync: s.analyticsSync || null, rows: rows.sort((a, b) => (b.retentionPct - a.retentionPct) || (b.views - a.views)), insights: buildInsights(rows)});
  } catch (e) { res.status(500).json({error: e.message}); }
});
r.post('/sync/:seriesId', async (req, res) => {
  try {
    const s = await Series.findById(req.params.seriesId);
    if (!s) return res.status(404).json({error: 'Channel profile not found.'});
    res.json(await syncSeries(s));
  } catch (e) { res.status(e.status && e.status < 500 ? e.status : 500).json({error: e.message}); }
});
export default r;
