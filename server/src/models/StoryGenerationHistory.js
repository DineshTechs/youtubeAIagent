import mongoose from 'mongoose';
// One AI step of a Studio story (30 Dec 2026): which stage, which AI answered, how long, any error.
const schema = new mongoose.Schema({
  storyId: {type: mongoose.Schema.Types.ObjectId, ref: 'StudioStory', index: true}, stage: String, action: String,
  provider: String, ok: Boolean, ms: Number, error: String, attempt: Number
}, {timestamps: true});
schema.index({createdAt: 1}, {expireAfterSeconds: 180 * 24 * 3600, name: 'expire_after_180_days'});
export default mongoose.models.StoryGenerationHistory || mongoose.model('StoryGenerationHistory', schema);
