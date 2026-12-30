import mongoose from 'mongoose';
// Hindi Story Studio categories (30 Dec 2026). Built-ins are added once and can be edited;
// admins can add their own. "archived" hides one without deleting stories that use it.
const schema = new mongoose.Schema({
  key: {type: String, required: true, unique: true, trim: true, maxlength: 40},
  name: {type: String, required: true, trim: true, maxlength: 80}, nameHi: {type: String, trim: true, maxlength: 80},
  structureKey: {type: String, default: 'classic'}, templateKey: {type: String, default: ''},
  tone: {type: String, maxlength: 120, default: ''}, notes: {type: String, maxlength: 600, default: ''},
  builtIn: {type: Boolean, default: false}, archived: {type: Boolean, default: false}, order: {type: Number, default: 100}
}, {timestamps: true});
export default mongoose.models.StoryCategory || mongoose.model('StoryCategory', schema);
