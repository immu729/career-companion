const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const User = require('../models/User');

(async () => {
  const email = process.argv[2]?.toLowerCase().trim();
  if (!email) throw new Error('usage');
  await connectDB();
  const result = await User.updateOne({ email, disabled: { $ne: true } }, { role: 'admin', $inc: { sessionVersion: 1 } });
  if (!result.matchedCount) throw new Error('account');
  console.log('Account promoted. Sign in again to use administration.');
})().catch(() => {
  console.error('Promotion failed. Supply the email of an existing, active account and verify database settings.');
  process.exitCode = 1;
}).finally(() => mongoose.disconnect());
