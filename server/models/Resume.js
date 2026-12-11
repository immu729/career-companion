const { Schema, model } = require('mongoose');

const schema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  filename: { type: String, required: true },
  original: { type: Schema.Types.Mixed, required: true },
  draft: { type: Schema.Types.Mixed, required: true },
  revision: { type: Number, default: 1 },
  approvedRevision: Number,
  deleting: { type: Boolean, default: false },
}, { timestamps: true });
schema.index({ userId: 1, updatedAt: -1 });
module.exports = model('Resume', schema);
