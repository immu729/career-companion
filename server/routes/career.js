const express = require('express');
const multer = require('multer');
const { rateLimit } = require('express-rate-limit');
const Resume = require('../models/Resume');
const JobDescription = require('../models/JobDescription');
const History = require('../models/History');
const Configuration = require('../models/Configuration');
const { auth } = require('../middleware/auth');
const { fail, found, id, integer, string } = require('../utils/validation');
const { readDocument } = require('../services/documents');
const { extractResume, editDraft, resumeEvidence, SECTION_LABELS } = require('../services/extraction');
const { analyzeJobs, DEFAULT_WEIGHTS } = require('../services/scoring');
const { interview } = require('../services/recommendations');
const { candidatePdf, reportPdf } = require('../services/exports');
const { jobInput, demoJobs, privateJob, getCatalog, importCsv } = require('../services/catalog');
const { invalidate } = require('../services/nlp');
const demo = require('../../evaluation/fixtures/demo.json');

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { files: 1, fileSize: 5 * 1024 * 1024, parts: 1, fields: 0 } });
const owner = (req) => ({ userId: req.user.id });
const active = (req) => ({ ...owner(req), deleting: { $ne: true } });
const keys = Object.keys(SECTION_LABELS);
const resumeList = 'filename draft.name revision approvedRevision updatedAt createdAt';
const historyList = 'title filename score mode comparisonKey version createdAt matched missing resumeId';
let parsers = 0;

const workload = rateLimit({
  windowMs: 60000, limit: 24, keyGenerator: (req) => String(req.user.id), standardHeaders: 'draft-7', legacyHeaders: false,
  handler: () => fail(429, 'RATE_LIMITED', 'Too many analysis requests. Try again in one minute.'),
});

function decorate(resume) {
  return { ...resume, evidence: resumeEvidence(resume) };
}

function historyItem(match) {
  const { userId: _owner, ...data } = match;
  return match.version ? data : {
    ...data, mode: 'legacy', title: data.title || data.jd?.split('\n')[0]?.slice(0, 100) || 'Saved keyword analysis',
    methodLabel: 'Legacy keyword match', comparisonKey: null,
  };
}

function resumeById(req, key = req.params.id) {
  return Resume.findOne({ ...active(req), _id: id(key) }).lean().then(found);
}

function historyById(req) {
  return History.findOne({ ...owner(req), _id: id(req.params.id) }).lean().then(found).then(historyItem);
}

async function weights() {
  return (await Configuration.findById('scoring').lean())?.weights || DEFAULT_WEIGHTS;
}

router.use(auth);
router.get('/resumes', async (req, res) => {
  const items = await Resume.find(active(req)).select(resumeList).sort({ updatedAt: -1, _id: -1 }).limit(60).lean();
  res.json({ items });
});
router.post(['/resumes/upload', '/parse-resume'], workload, upload.single('resume'), async (req, res) => {
  if (parsers >= 3) fail(503, 'PARSER_BUSY', 'Resume parsing is busy. Try again shortly.');
  parsers += 1;
  try {
    const source = await readDocument(req.file);
    const filename = req.file.originalname.split(/[\\/]/).at(-1).replace(/[\u0000-\u001f]/g, '').slice(0, 150);
    const data = await Resume.create({ ...owner(req), filename, ...extractResume(source) });
    const resume = decorate(data.toObject());
    res.status(201).json({ ...resume, extracted: { name: resume.draft.name, email: resume.draft.email, phone: resume.draft.phone, skills: resume.evidence.skills.map((item) => item.skill) } });
  } finally {
    parsers -= 1;
  }
});

router.post('/resumes', async (req, res) => {
  const blank = extractResume({ lines: [], warnings: [] });
  if (req.body.demo !== undefined && typeof req.body.demo !== 'boolean') fail(400, 'INVALID_INPUT', 'Demo must be true or false.');
  const draft = req.body.demo ? editDraft(blank.draft, demo) : blank.draft;
  const record = await Resume.create({
    ...owner(req), filename: req.body.demo ? 'Kai Sen · synthetic example' : 'Untitled resume', original: blank.original, draft,
  });
  res.status(201).json(decorate(record.toObject()));
});

router.get('/resumes/:id', async (req, res) => res.json(decorate(await resumeById(req))));
router.patch('/resumes/:id', async (req, res) => {
  const existing = await resumeById(req);
  const revision = integer(req.body.revision, 'Revision', 0, Number.MAX_SAFE_INTEGER);
  if (revision !== existing.revision) fail(409, 'RESUME_CHANGED', 'This resume changed. Reload it before saving your edits.');
  const draft = editDraft(existing.draft, req.body);
  const update = await Resume.findOneAndUpdate({ ...active(req), _id: existing._id, revision }, {
    $set: { draft }, $inc: { revision: 1 },
  }, { returnDocument: 'after' }).lean();
  if (!update) fail(409, 'RESUME_CHANGED', 'This resume changed. Reload it before saving your edits.');
  res.json(decorate(update));
});
router.delete('/resumes/:id', async (req, res) => {
  const target = { ...owner(req), _id: id(req.params.id) };
  const resume = found(await Resume.findOneAndUpdate(target, { deleting: true }).lean());
  await History.deleteMany({ ...owner(req), resumeId: resume._id });
  await Resume.deleteOne(target);
  res.status(204).end();
});
router.post('/resumes/:id/approve', async (req, res) => {
  const resume = await resumeById(req);
  if (!resume.draft.name || !keys.some((key) => resume.draft.sections[key])) fail(400, 'EMPTY_RESUME', 'Add your name and at least one resume section first.');
  if (req.body.revision !== resume.revision) fail(409, 'RESUME_CHANGED', 'Review the latest revision before approving the PDF.');
  const update = await Resume.findOneAndUpdate({ ...active(req), _id: resume._id, revision: resume.revision }, {
    $set: { approvedRevision: resume.revision },
  }, { returnDocument: 'after' }).lean();
  if (!update) fail(409, 'RESUME_CHANGED', 'Review the latest revision before approving the PDF.');
  res.json(decorate(update));
});
async function exportResume(req, res) {
  const resume = await resumeById(req, req.params.id || req.body.resumeId);
  if (resume.approvedRevision !== resume.revision) fail(409, 'APPROVAL_REQUIRED', 'Review and approve this resume revision before exporting.');
  candidatePdf(res, resume.draft);
}
router.get('/resumes/:id/export', exportResume);
router.post('/tailor-resume', exportResume);

router.post('/jds/analyze', workload, (req, res) => res.json(jobInput(req.body)));
router.post(['/jds', '/catalog/manual'], workload, async (req, res) => {
  const source = req.path === '/jds' ? 'pasted' : 'manual';
  const count = await JobDescription.countDocuments({ ...owner(req), source: source === 'manual' ? { $in: ['manual', 'csv'] } : 'pasted' });
  if (count >= 100) fail(409, 'JD_LIMIT', 'Remove a saved job before going over the 100-job limit.');
  const record = await JobDescription.create({ ...jobInput(req.body), ...owner(req), source });
  res.status(201).json(privateJob(record));
});
router.get('/jds', async (req, res) => {
  const items = await JobDescription.find(owner(req)).sort({ createdAt: -1, _id: -1 }).limit(200).lean();
  res.json({ items: items.map(privateJob) });
});
router.get('/jds/:id', async (req, res) => {
  res.json(privateJob(found(await JobDescription.findOne({ ...owner(req), _id: id(req.params.id) }).lean())));
});
router.patch('/jds/:id', workload, async (req, res) => {
  const current = found(await JobDescription.findOneAndUpdate({ ...owner(req), _id: id(req.params.id) }, jobInput(req.body), { returnDocument: 'after' }).lean());
  const job = privateJob(current);
  await invalidate(job.key);
  res.json(job);
});
router.delete('/jds/:id', async (req, res) => {
  const job = privateJob(found(await JobDescription.findOneAndDelete({ ...owner(req), _id: id(req.params.id) }).lean()));
  await invalidate(job.key);
  res.status(204).end();
});

async function targetForMatch(req) {
  if (req.body.jdId) {
    return privateJob(found(await JobDescription.findOne({ ...owner(req), _id: id(req.body.jdId) }).lean()));
  }
  if (req.body.demoId) return found(demoJobs().find((job) => job.id === req.body.demoId));
  return jobInput({ text: req.body.text || req.body.jd, title: req.body.title });
}

router.post(['/matches', '/score-match'], workload, async (req, res) => {
  if (!req.body.resumeId) fail(400, 'RESUME_ID_REQUIRED', 'Upload or select a saved resume before calculating a match.');
  const resume = await resumeById(req, req.body.resumeId);
  if (!keys.some((key) => resume.draft.sections[key])) fail(400, 'EMPTY_RESUME', 'Add resume evidence before calculating a match.');
  if (req.body.revision !== undefined && req.body.revision !== resume.revision) fail(409, 'RESUME_CHANGED', 'Save or reload the latest resume before matching.');
  const job = await targetForMatch(req);
  const [result] = await analyzeJobs({ resume, jobs: [job], weights: await weights() });
  const matched = result.requirements.filter((item) => item.status === 'evidenced').flatMap((item) => item.matchedOptions);
  const missing = result.requirements.filter((item) => item.priority === 'required' && item.status === 'not-evidenced').map((item) => item.options.join(' or '));
  const record = await History.create({
    ...owner(req), resumeId: resume._id, resumeRevision: resume.revision,
    jdId: job.source && job.source !== 'demo' ? job.id : undefined,
    filename: resume.filename, title: job.title, score: result.score, mode: result.mode, version: result.version,
    comparisonKey: result.comparisonKey, matched: [...new Set(matched)], missing, result,
  });
  if (!(await Resume.exists({ ...active(req), _id: resume._id }))) {
    await History.deleteOne({ _id: record._id });
    fail(409, 'RESUME_REMOVED', 'The resume was removed before the analysis finished.');
  }
  res.status(201).json(historyItem(record.toObject()));
});

router.get('/history', async (req, res) => {
  const page = integer(req.query.page, 'Page', 1, 10000);
  const limit = integer(req.query.limit, 'Limit', 10, 30);
  const [total, items] = await Promise.all([
    History.countDocuments(owner(req)),
    History.find(owner(req)).select(`${historyList} jd`).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
  ]);
  res.json({ page, limit, total, items: items.map(({ jd, ...item }) => historyItem({ ...item, ...(jd ? { title: item.title || jd.split('\n')[0].slice(0, 100) } : {}) })) });
});
router.get('/history/compare', async (req, res) => {
  const ids = typeof req.query.ids === 'string' ? [...new Set(req.query.ids.split(','))] : [];
  if (ids.length !== 2) fail(400, 'COMPARE_COUNT', 'Select two saved analyses to compare.');
  const records = await History.find({ ...owner(req), _id: { $in: ids.map(id) } }).lean();
  if (records.length !== 2) fail(404, 'NOT_FOUND', 'One or more analyses could not be found.');
  const items = ids.map((value) => historyItem(records.find((record) => String(record._id) === value)));
  const comparable = Boolean(items[0].comparisonKey && items[0].comparisonKey === items[1].comparisonKey && items.every((item) => item.score !== null));
  res.json({ items, comparable, difference: comparable ? items[1].score - items[0].score : null });
});
router.get(['/matches/:id', '/history/:id'], async (req, res) => res.json(await historyById(req)));
router.delete('/history/:id', async (req, res) => {
  found(await History.findOneAndDelete({ ...owner(req), _id: id(req.params.id) }));
  res.status(204).end();
});
router.get('/matches/:id/report', async (req, res) => reportPdf(res, await historyById(req)));
router.get('/matches/:id/recommendations', async (req, res) => {
  const match = await historyById(req);
  if (!match.result) fail(409, 'LEGACY_ANALYSIS', 'Run a new analysis to generate recommendations from resume evidence.');
  res.json({ ...match.result.recommendations, resumeId: match.resumeId, resumeRevision: match.resumeRevision });
});
router.post('/suggest', async (req, res) => {
  req.params.id = req.body.matchId;
  const match = await historyById(req);
  if (!match.result) fail(409, 'LEGACY_ANALYSIS', 'Run a new analysis to generate evidence-based suggestions.');
  res.json(match.result.recommendations);
});
router.get('/matches/:id/interview', async (req, res) => {
  const match = await historyById(req);
  if (!match.result) fail(409, 'LEGACY_ANALYSIS', 'Run a new analysis to prepare role-specific questions.');
  res.json({ method: 'Local rule-based preparation', items: interview(match.result) });
});

router.get('/catalog', async (req, res) => {
  const items = await getCatalog(req.user.id);
  res.json({ items: items.map(({ key, ...job }) => job) });
});
router.post('/catalog/import', workload, async (req, res) => {
  const result = await importCsv(req.body.csv, req.user.id);
  res.status(result.errors.length ? 207 : 201).json(result);
});
router.post('/catalog/rank', workload, async (req, res) => {
  const resume = await resumeById(req, req.body.resumeId);
  if (!keys.some((key) => resume.draft.sections[key])) fail(400, 'EMPTY_RESUME', 'Add resume evidence before ranking jobs.');
  const filters = req.body.filters || {};
  const search = string(filters.search || '', 'Search', { max: 120 }).toLowerCase();
  const location = string(filters.location || '', 'Location', { max: 80 }).toLowerCase();
  const source = string(filters.source || '', 'Source', { max: 30 });
  if (source && !['demo', 'private'].includes(source)) fail(400, 'INVALID_SOURCE', 'Choose demo or private jobs.');
  const eligible = (await getCatalog(req.user.id)).filter((job) => (
    (!source || (source === 'demo') === (job.source === 'demo'))
    && (!location || job.location.toLowerCase().includes(location))
    && (!search || `${job.title} ${job.track} ${job.text}`.toLowerCase().includes(search))
  ));
  const ranked = eligible.slice(0, 32);
  const results = await analyzeJobs({ resume, jobs: ranked, weights: await weights() });
  const items = ranked.map(({ key, ...job }, index) => {
    const result = results[index];
    return {
      ...job, score: result.score, scoreExact: result.scoreExact, mode: result.mode, fallbackReason: result.fallbackReason,
      model: result.model, modelRevision: result.modelRevision, components: result.components,
      matched: result.requirements.filter((item) => item.status === 'evidenced').slice(0, 6),
      gaps: result.recommendations.missingMandatory.slice(0, 6), evidence: result.recommendations.related.slice(0, 1),
    };
  }).sort((a, b) => (b.scoreExact ?? -1) - (a.scoreExact ?? -1) || a.gaps.length - b.gaps.length || a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
  res.json({ items, total: eligible.length, ranked: items.length });
});
router.get('/demo', (_req, res) => res.json({ resume: demo, job: demoJobs()[0] }));

router.get('/dashboard', async (req, res) => {
  const [resumeCount, analysisCount, savedCount, history, latest] = await Promise.all([
    Resume.countDocuments(active(req)), History.countDocuments(owner(req)), JobDescription.countDocuments(owner(req)),
    History.find(owner(req)).select(historyList).sort({ createdAt: -1, _id: -1 }).limit(8).lean(),
    History.findOne({ ...owner(req), version: { $exists: true } }).sort({ createdAt: -1, _id: -1 }).lean(),
  ]);
  const trends = latest?.comparisonKey ? await History.find({
    ...owner(req), comparisonKey: latest.comparisonKey, score: { $type: 'number' },
  }).select(historyList).sort({ createdAt: -1, _id: -1 }).limit(8).lean() : [];
  res.json({
    resumeCount, analysisCount, savedCount, history: history.slice(0, 5).map(historyItem),
    trends: trends.reverse().map(historyItem), insights: latest?.result?.recommendations?.highlight?.slice(0, 8) || [],
    gaps: latest?.result?.recommendations?.missingMandatory?.slice(0, 5) || [],
    demo: demoJobs().slice(0, 3).map(({ id, title, location, track, source }) => ({ id, title, location, track, source })),
  });
});

module.exports = router;
