const express = require('express');
const User = require('../models/User');
const Resume = require('../models/Resume');
const History = require('../models/History');
const Configuration = require('../models/Configuration');
const { DEFAULT_WEIGHTS } = require('../services/scoring');
const adminAuth = require('../middleware/adminAuth');
const { fail, found, id, integer } = require('../utils/validation');

const router = express.Router();
router.post('/login', (_req, _res) => fail(410, 'ADMIN_LOGIN_MOVED', 'Sign in through the regular account screen with a promoted admin account.'));
router.use(adminAuth);
router.get('/users', async (req, res) => {
  const page = integer(req.query.page, 'Page', 1, 10000);
  const fields = 'name email role disabled createdAt';
  const [total, items] = await Promise.all([
    User.countDocuments(),
    User.find().select(fields).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * 25).limit(25).lean(),
  ]);
  res.json({ page, total, items });
});
router.patch('/users/:id', async (req, res) => {
  if (typeof req.body.disabled !== 'boolean') fail(400, 'INVALID_STATUS', 'Specify whether this candidate account should be disabled.');
  const user = found(await User.findOneAndUpdate({ _id: id(req.params.id), role: { $ne: 'admin' } }, {
    $set: { disabled: req.body.disabled }, $inc: { sessionVersion: 1 },
  }, { returnDocument: 'after' }).select('name email role disabled').lean());
  res.json(user);
});
router.get('/configuration', async (_req, res) => {
  res.json({ weights: (await Configuration.findById('scoring').lean())?.weights || DEFAULT_WEIGHTS, defaults: DEFAULT_WEIGHTS });
});
router.put('/configuration', async (req, res) => {
  const keys = Object.keys(DEFAULT_WEIGHTS);
  const body = req.body.weights;
  if (!body || Object.keys(body).length !== keys.length || keys.some((key) => !Number.isInteger(body[key]) || body[key] < 0 || body[key] > 100)
      || keys.reduce((sum, key) => sum + body[key], 0) !== 100) {
    fail(400, 'INVALID_WEIGHTS', 'Use six whole-number scoring weights that add up to 100.');
  }
  const weights = Object.fromEntries(keys.map((key) => [key, body[key]]));
  await Configuration.findByIdAndUpdate('scoring', { weights }, { upsert: true });
  res.json({ weights });
});
router.get('/analytics', async (_req, res) => {
  const [accounts, resumes, analyses] = await Promise.all([
    User.countDocuments(), Resume.countDocuments({ deleting: { $ne: true } }),
    History.aggregate([{ $group: { _id: { $ifNull: ['$mode', 'legacy'] }, count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
  ]);
  res.json({ accounts, resumes, analyses: analyses.map(({ _id, count }) => ({ mode: _id, count })) });
});
module.exports = router;
