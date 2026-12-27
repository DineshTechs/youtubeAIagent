// Viewer comment replies (27 Dec 2026): used by the Telegram bot and the dashboard.
import {Router} from 'express';
import CommentReply from '../models/CommentReply.js';
import Series from '../models/Series.js';
import {postReply, syncComments} from '../services/youtube/comments.js';
const r = Router();
const wrap = fn => (req, res) => fn(req, res).catch(e => res.status(e.status || 500).json({error: e.message}));
const valid = id => /^[a-f0-9]{24}$/i.test(String(id));
r.get('/item/:id', wrap(async (req, res) => {
  if (!valid(req.params.id)) return res.status(404).json({error: 'Comment not found.'});
  const d = await CommentReply.findById(req.params.id).lean();
  if (!d) return res.status(404).json({error: 'Comment not found.'});
  res.json(d);
}));
r.post('/:id/draft', wrap(async (req, res) => {
  const text = String(req.body?.text || '').trim().slice(0, 1000);
  if (!valid(req.params.id) || !text) return res.status(400).json({error: 'Send the reply text.'});
  const d = await CommentReply.findOneAndUpdate({_id: req.params.id, status: {$in: ['PENDING', 'FAILED']}}, {$set: {draft: text, status: 'PENDING'}}, {new: true}).lean();
  if (!d) return res.status(409).json({error: 'That comment was already answered or skipped.'});
  res.json(d);
}));
r.post('/:id/post', wrap(async (req, res) => {
  if (!valid(req.params.id)) return res.status(404).json({error: 'Comment not found.'});
  const d = await CommentReply.findById(req.params.id).lean();
  if (d?.status === 'SKIPPED') return res.status(409).json({error: 'That comment was skipped.'});
  res.json(await postReply(req.params.id, {text: req.body?.text}));
}));
r.post('/:id/skip', wrap(async (req, res) => {
  if (!valid(req.params.id)) return res.status(404).json({error: 'Comment not found.'});
  const d = await CommentReply.findOneAndUpdate({_id: req.params.id, status: {$in: ['PENDING', 'FAILED']}}, {$set: {status: 'SKIPPED'}}, {new: true}).lean();
  if (!d) return res.status(409).json({error: 'That comment was already answered or skipped.'});
  res.json({ok: true});
}));
r.get('/series/:seriesId', wrap(async (req, res) => {
  if (!valid(req.params.seriesId)) return res.status(404).json({error: 'Profile not found.'});
  res.json(await CommentReply.find({seriesId: req.params.seriesId}).sort({createdAt: -1}).limit(50).lean());
}));
r.post('/series/:seriesId/sync', wrap(async (req, res) => {
  const s = valid(req.params.seriesId) ? await Series.findById(req.params.seriesId).lean() : null;
  if (!s) return res.status(404).json({error: 'Profile not found.'});
  res.json(await syncComments(s));
}));
export default r;
