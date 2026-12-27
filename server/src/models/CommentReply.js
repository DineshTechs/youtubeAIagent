// A viewer comment on one of the profile's YouTube videos, with the AI's draft reply (27 Dec 2026).
// One document per YouTube comment (unique), so the PC and the server never draft it twice.
import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  seriesId: {type: mongoose.Schema.Types.ObjectId, ref: 'Series', index: true},
  videoId: {type: mongoose.Schema.Types.ObjectId, ref: 'Video'},
  youtubeVideoId: String,
  videoTitle: String,
  commentId: {type: String, required: true, unique: true},   // the top-level comment (reply parent)
  author: String,
  text: String,
  likeCount: {type: Number, default: 0},
  publishedAt: Date,
  decision: {type: String, enum: ['reply', 'ignore', 'escalate'], default: 'reply'},
  reason: String,
  draft: String,
  status: {type: String, enum: ['PENDING', 'POSTED', 'SKIPPED', 'IGNORED', 'FAILED'], default: 'PENDING', index: true},
  postedText: String, postedAt: Date, replyId: String, error: String
}, {timestamps: true});

export default mongoose.model('CommentReply', schema);
