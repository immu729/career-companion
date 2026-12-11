const { Schema, model } = require('mongoose');

module.exports = model('Configuration', new Schema({
  _id: String,
  weights: Schema.Types.Mixed,
}, { timestamps: true }));
