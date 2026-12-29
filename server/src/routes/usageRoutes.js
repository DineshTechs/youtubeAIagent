// Token usage totals for the Analytics page (26 Dec 2026). Behind the admin login.
import {Router} from 'express';
import {usageSummary, usageReport} from '../services/ai/usageLog.js';
const r = Router();
r.get('/report', async (req, res) => { try { res.json(await usageReport({days: req.query.days, profileId: req.query.profileId || null})); } catch (e) { res.status(500).json({error: String(e?.message || e)}); } });
r.get('/', async (req, res) => { try { res.json(await usageSummary({days: req.query.days})); } catch (e) { res.status(500).json({error: String(e?.message || e)}); } });
export default r;
