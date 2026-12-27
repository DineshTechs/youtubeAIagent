// Daily report text (27 Dec 2026), for the Telegram /report command.
import {Router} from 'express';
import {reportText, setReportTime} from '../services/telegram/dailyReport.js';
const r = Router();
r.get('/:seriesId/daily', (req, res) => {
  if (!/^[a-f0-9]{24}$/i.test(String(req.params.seriesId))) return res.status(404).json({error: 'Profile not found.'});
  reportText(req.params.seriesId).then(html => res.json({html})).catch(e => res.status(e.status || 500).json({error: e.message}));
});
r.put('/:seriesId/time', (req, res) => {
  if (!/^[a-f0-9]{24}$/i.test(String(req.params.seriesId))) return res.status(404).json({error: 'Profile not found.'});
  setReportTime(req.params.seriesId, req.body?.reportTime).then(x => res.json(x)).catch(e => res.status(e.status || 500).json({error: e.message}));
});
export default r;
