import mongoose from "mongoose";

const schema = new mongoose.Schema({
  videoId: { type: mongoose.Schema.Types.ObjectId, ref: "Video", required: true },
  youtubeVideoId: String,
  views: { type: Number, default: 0 },
  likes: { type: Number, default: 0 },
  comments: { type: Number, default: 0 },
  averageViewDurationSec: { type: Number, default: 0 },
  retentionPct: { type: Number, default: 0 },          // average % of the video watched (YouTube Analytics)
  seriesId: { type: mongoose.Schema.Types.ObjectId, ref: "Series", index: true },
  watchTimeAvailable: { type: Boolean, default: false },
  retentionCurve: { type: mongoose.Schema.Types.Mixed, default: null },  // [[elapsedRatio, audienceWatchRatio]] (27 Dec 2026)
  curveAt: Date,
  capturedAt: { type: Date, default: Date.now }
}, { timestamps: true });
schema.index({ videoId: 1 }, { unique: true });

export default mongoose.model("AnalyticsSnapshot", schema);
