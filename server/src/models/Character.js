import mongoose from "mongoose";

// A recurring character of a channel profile (e.g. Chanakya): the same look in every
// picture and the same role in every script.
const schema = new mongoose.Schema({
  name: { type: String, required: true },
  seriesId: { type: mongoose.Schema.Types.ObjectId, ref: "Series", required: true },
  aliases: { type: String, default: "" },          // other spellings, e.g. "चाणक्य, Kautilya"
  personality: String,
  appearance: String,                                // English: image models only read English
  voiceProfile: String,                              // how they speak (tone), for the script writer
  role: { type: String, enum: ["main", "supporting"], default: "main" },
  presence: { type: String, enum: ["always", "mentioned"], default: "always" },
  narration: { type: String, enum: ["first", "third", "none"], default: "third" },
  closingLine: { type: String, default: "" },        // spoken at the end of every video
  active: { type: Boolean, default: true }
}, { timestamps: true });

export default mongoose.model("Character", schema);
