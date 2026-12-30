import mongoose from 'mongoose';
// One AI call's token use (26 Dec 2026). Kept 120 days.
const schema = new mongoose.Schema({
  at: {type: Date, default: Date.now}, provider: String, model: String, label: String, task: String,
  input: {type: Number, default: 0}, output: {type: Number, default: 0}, thinking: {type: Number, default: 0}, neurons: {type: Number, default: 0},
  jobId: {type: mongoose.Schema.Types.ObjectId, ref: 'GenerationJob'}, testId: String,
  studioId: {type: mongoose.Schema.Types.ObjectId, ref: 'StudioStory'}
});
schema.index({at: -1});
schema.index({at: 1}, {expireAfterSeconds: 120 * 24 * 3600, name: 'expire_after_120_days'});
schema.index({jobId: 1});
export default mongoose.model('AiUsage', schema);
