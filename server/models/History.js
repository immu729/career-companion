const mongoose = require('mongoose');
const { Schema } = mongoose;

const historySchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
  filename: String,
  name: String,
  email: String,
  phone: String,
  skills: [String],
  jd: String,
  matched: [String],
  missing: [String],
  score: Number,
  resumeId: { type: Schema.Types.ObjectId, ref: 'Resume' },
  jdId: { type: Schema.Types.ObjectId, ref: 'JobDescription' },
  resumeRevision: Number,
  version: String,
  comparisonKey: String,
  mode: String,
  title: String,
  result: Schema.Types.Mixed,
  createdAt: { type: Date, default: Date.now },
});
historySchema.index({ userId: 1, createdAt: -1, _id: -1 });
historySchema.index({ userId: 1, resumeId: 1 });
module.exports = mongoose.model('History', historySchema);
