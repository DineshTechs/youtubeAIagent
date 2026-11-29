import Character from "../models/Character.js";
import Series from "../models/Series.js";
import {cleanCharacterInput} from "../utils/characterRules.js";

const MAX_CHARACTERS = 5;
async function seriesOr404(req, res) {
  const s = await Series.findById(req.params.id).select('_id').lean().catch(() => null);
  if (!s) res.status(404).json({error: 'Channel profile not found.'});
  return s;
}
export async function listCharacters(req, res, next) {
  try { if (!(await seriesOr404(req, res))) return; res.json(await Character.find({seriesId: req.params.id}).sort({role: 1, createdAt: 1}).lean()); } catch (e) { next(e); }
}
export async function createCharacter(req, res, next) {
  try {
    if (!(await seriesOr404(req, res))) return;
    const {value, error} = cleanCharacterInput(req.body);
    if (error) return res.status(400).json({error});
    if (await Character.countDocuments({seriesId: req.params.id}) >= MAX_CHARACTERS) return res.status(400).json({error: `A profile can have up to ${MAX_CHARACTERS} characters.`});
    if (value.role === 'main') await Character.updateMany({seriesId: req.params.id, role: 'main'}, {$set: {role: 'supporting', narration: 'none'}});
    res.status(201).json(await Character.create({...value, seriesId: req.params.id}));
  } catch (e) { next(e); }
}
export async function updateCharacter(req, res, next) {
  try {
    const {value, error} = cleanCharacterInput(req.body);
    if (error) return res.status(400).json({error});
    const c = await Character.findOne({_id: req.params.cid, seriesId: req.params.id}).catch(() => null);
    if (!c) return res.status(404).json({error: 'Character not found.'});
    if (value.role === 'main') await Character.updateMany({seriesId: req.params.id, role: 'main', _id: {$ne: c._id}}, {$set: {role: 'supporting', narration: 'none'}});
    Object.assign(c, value); await c.save();
    res.json(c);
  } catch (e) { next(e); }
}
export async function deleteCharacter(req, res, next) {
  try { const r = await Character.deleteOne({_id: req.params.cid, seriesId: req.params.id}).catch(() => ({deletedCount: 0})); res.json({deleted: r.deletedCount > 0}); } catch (e) { next(e); }
}
