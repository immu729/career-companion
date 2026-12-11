const mongoose = require('mongoose');

module.exports = async function connectDB() {
  if (!process.env.MONGO_URI) throw new Error('Set MONGO_URI');
  await mongoose.connect(process.env.MONGO_URI, {
    dbName: process.env.MONGO_DB || 'careercompanion',
    serverSelectionTimeoutMS: 5000,
  });
};
