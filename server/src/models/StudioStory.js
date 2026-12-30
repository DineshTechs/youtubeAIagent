import mongoose from 'mongoose';
// A story made in the Hindi Story Studio (30 Dec 2026). Separate from the Story collection,
// which holds the scripts of made videos; "Send to video" copies a Studio story into one.
const M = mongoose.Schema.Types.Mixed;
const character = new mongoose.Schema({name: String, age: Number, gender: String, role: String, personality: String, appearance: String, clothing: String, speakingStyle: String, relationships: String, background: String}, {_id: false});
const scene = new mongoose.Schema({sceneNumber: Number, narration: String, durationSec: Number, words: Number, charactersPresent: [String], location: String, visualDescription: String, imagePrompt: String, cameraAngle: String, mood: String, background: String, stale: Boolean}, {_id: false});
const stage = new mongoose.Schema({status: {type: String, enum: ['pending', 'running', 'done', 'failed', 'skipped'], default: 'pending'}, provider: String, at: Date, ms: Number, error: String}, {_id: false});
const schema = new mongoose.Schema({
  title: {type: String, default: ''},
  idea: {type: String, default: ''},
  categoryKey: {type: String, default: 'moral'}, templateKey: {type: String, default: ''}, structureKey: {type: String, default: ''},
  language: {type: String, default: 'hi'}, style: {type: String, default: 'simple'},
  durationSec: {type: Number, default: 60}, wpm: {type: Number, default: 135}, targetWords: Number,
  audience: {type: String, default: ''}, tone: {type: String, default: ''}, endingStyle: {type: String, default: 'auto'},
  characterNotes: {type: String, default: ''},
  // 30 Dec 2026: 'original' or 'adapt' (retell a public-domain classic; see classics.js), and its setting.
  mode: {type: String, enum: ['original', 'adapt'], default: 'original'}, classicKey: {type: String, default: ''}, setting: {type: String, enum: ['modern', 'classic'], default: 'modern'},
  concept: M, outline: M, hook: {type: String, default: ''}, paragraphs: {type: [String], default: []}, script: {type: String, default: ''},
  characters: {type: [character], default: []}, scenes: {type: [scene], default: []},
  quality: M, critic: M, languageCheck: M, deterministic: M,
  validationStale: {type: Boolean, default: false}, scenesStale: {type: Boolean, default: false},
  status: {type: String, enum: ['queued', 'generating', 'ready', 'needs-review', 'failed'], default: 'queued'},
  currentStage: String, error: String, lastWriter: String,
  stages: {concept: stage, outline: stage, write: stage, check: stage, scenes: stage},
  revisions: {type: Number, default: 0},
  log: {type: [{at: Date, level: String, message: String, _id: false}], default: []},
  usage: {calls: {type: Number, default: 0}, input: {type: Number, default: 0}, output: {type: Number, default: 0}, thinking: {type: Number, default: 0}},
  batchId: String, inLibrary: {type: Boolean, default: false}, tags: {type: [String], default: []},
  sentToVideo: {videoId: mongoose.Schema.Types.ObjectId, jobId: mongoose.Schema.Types.ObjectId, seriesId: mongoose.Schema.Types.ObjectId, at: Date},
  heartbeatAt: Date
}, {timestamps: true});
schema.index({createdAt: -1});
schema.index({categoryKey: 1, createdAt: -1});
export default mongoose.models.StudioStory || mongoose.model('StudioStory', schema);
