import mongoose from "mongoose";
import { publicAccount } from "../services/youtube/youtubeAccount.js";
import { publicSettings as publicTelegram } from "../services/telegram/telegramFormat.js";

const schema = new mongoose.Schema({
  name: { type: String, required: true, unique: true },
  premise: { type: String, required: true },
  niche: { type: String, default: "" },
  targetAge: { type: String, default: "General audience" },
  language: { type: String, default: "English" },
  visualStyle: { type: String, default: "Cinematic, high-quality visuals" },
  channelProfile: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
  // YouTube upload defaults for videos made with this profile (services/uploadSettings.js).
  uploadSettings: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
  // This profile's own YouTube OAuth client + channel connection. Secret and
  // tokens are encrypted (services/secretBox.js) and never returned by the API.
  youtubeAccount: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
  // This profile's Telegram notifications (own bot token, chats, events). Token encrypted.
  telegram: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
  // Automatic create + upload schedule (services/autopilot/autopilotRules.js).
  autopilot: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
  rules: { type: [String], default: [] },
  active: { type: Boolean, default: true },
  channelResearch: { type: mongoose.Schema.Types.Mixed, default: null },
  contentStrategy: { type: mongoose.Schema.Types.Mixed, default: null },
  topicIdeas: { type: [String], default: [] },
  // Topics already made (27 Dec 2026): the queue refills itself and never repeats these.
  topicHistory: { type: [String], default: [] },
  topicRefill: { type: mongoose.Schema.Types.Mixed, default: null },   // {at, added, left, error}
  dailyReport: { type: mongoose.Schema.Types.Mixed, default: null },   // {lastDay, lastViews, lastSubs, sentAt}
  commentsSync: { type: mongoose.Schema.Types.Mixed, default: null },  // {at, found, drafted, error}
  topicCursor: { type: Number, default: 0 },
  // Which video format comes next when the profile rotates formats (30 Dec 2026).
  formatCursor: { type: Number, default: 0 },
  // A queued topic whose script failed once is kept for one more try ({cursor, fails, reason, at}).
  topicRetry: { type: mongoose.Schema.Types.Mixed, default: null },
  // Deleted profiles that still have videos are archived (hidden), so older
  // videos can still be continued, re-rendered and regenerated.
  archived: { type: Boolean, default: false },
  archivedAt: { type: Date, default: null }
}, { timestamps: true });

// API responses only ever see the public view of the YouTube account.
schema.set("toJSON", { transform: (_doc, ret) => { ret.youtubeAccount = publicAccount(ret.youtubeAccount); ret.telegram = publicTelegram(ret.telegram); return ret; } });

export default mongoose.model("Series", schema);
