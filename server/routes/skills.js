const express = require('express');
const Skill = require('../models/Skill');
const adminAuth = require('../middleware/adminAuth');
const { loadSkills } = require('../utils/skillsCache');
const { fail, found, id, string } = require('../utils/validation');

const router = express.Router();
router.get('/', async (_req, res) => res.json(await Skill.find().sort({ name: 1 }).lean()));
router.post('/', adminAuth, async (req, res) => {
  const name = string(req.body.name, 'Skill', { min: 1, max: 60 }).toLowerCase();
  const category = string(req.body.category || 'General', 'Category', { max: 60 });
  const aliases = req.body.synonyms || [];
  if (!Array.isArray(aliases) || aliases.length > 15) fail(400, 'INVALID_ALIASES', 'Provide at most 15 aliases.');
  const synonyms = [...new Set(aliases.map((alias) => string(alias, 'Alias', { min: 1, max: 60 }).toLowerCase()))].filter((alias) => alias !== name);
  await Skill.updateOne({ name }, { $set: { name, synonyms, category } }, { upsert: true });
  await loadSkills();
  res.json({ ok: true });
});
router.post('/refresh', adminAuth, async (_req, res) => {
  await loadSkills();
  res.json({ ok: true });
});
router.delete('/:id', adminAuth, async (req, res) => {
  found(await Skill.findByIdAndDelete(id(req.params.id)));
  await loadSkills();
  res.status(204).end();
});
module.exports = router;
