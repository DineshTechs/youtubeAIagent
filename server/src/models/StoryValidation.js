import mongoose from 'mongoose';
// Every check of a Studio story (30 Dec 2026): AI critic, AI language check and the app's own checks.
const schema = new mongoose.Schema({
  storyId: {type: mongoose.Schema.Types.ObjectId, ref: 'StudioStory', index: true}, round: Number, reason: String,
  score: Number, pass: Boolean, threshold: Number, critic: mongoose.Schema.Types.Mixed, language: mongoose.Schema.Types.Mixed, deterministic: mongoose.Schema.Types.Mixed,
  criticProvider: String, languageProvider: String
}, {timestamps: true});
export default mongoose.models.StoryValidation || mongoose.model('StoryValidation', schema);
