const { Schema, model } = require('mongoose');

const schema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  title: { type: String, required: true },
  text: { type: String, required: true },
  location: { type: String, default: '' },
  source: { type: String, enum: ['pasted', 'manual', 'csv'], required: true },
  extraction: { type: Schema.Types.Mixed, required: true },
}, { timestamps: true });
schema.index({ userId: 1, source: 1, createdAt: -1 });
module.exports = model('JobDescription', schema);
