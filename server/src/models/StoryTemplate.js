import mongoose from 'mongoose';
// Hindi Story Studio templates (30 Dec 2026): the beats a story follows, editable in the Studio.
const beat = new mongoose.Schema({key: {type: String, maxlength: 40}, label: {type: String, maxlength: 80}, guidance: {type: String, maxlength: 400}}, {_id: false});
const schema = new mongoose.Schema({
  key: {type: String, required: true, unique: true, trim: true, maxlength: 40},
  name: {type: String, required: true, trim: true, maxlength: 80},
  structureKey: {type: String, default: 'classic'}, beats: {type: [beat], default: []}, notes: {type: String, maxlength: 600, default: ''},
  builtIn: {type: Boolean, default: false}, archived: {type: Boolean, default: false}
}, {timestamps: true});
export default mongoose.models.StoryTemplate || mongoose.model('StoryTemplate', schema);
