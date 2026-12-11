const path = require('node:path');
const os = require('node:os');
const { writeFile } = require('node:fs/promises');
const { performance } = require('node:perf_hooks');
const { randomBytes } = require('node:crypto');
const requireServer = require('node:module').createRequire(path.join(__dirname, '../server/package.json'));
requireServer('dotenv').config({ path: path.join(__dirname, '../server/.env'), quiet: true });
const mongoose = requireServer('mongoose');
const connect = require('../server/config/db');
const { loadSkills, getSkills } = require('../server/utils/skillsCache');
const { extractJD, extractResume, resumeEvidence } = require('../server/services/extraction');
const { analyzeJobs, keywordOverlap, VERSION } = require('../server/services/scoring');
const { comparison, health } = require('../server/services/nlp');
const { demoJobs } = require('../server/services/catalog');
const dataset = require('./fixtures/held-out-v1.json');

const modelInput = (lines) => extractResume({ warnings: [], lines: lines.map((text, index) => ({ text, line: index + 1 })) });
const round = (value) => Number(value.toFixed(4));

function extraction(records) {
  const cases = records.map(({ id, expected, actual }) => ({
    id, correct: actual.filter((item) => expected.includes(item)).length,
    predicted: actual.length, labeled: expected.length,
    falsePositives: actual.filter((item) => !expected.includes(item)),
    falseNegatives: expected.filter((item) => !actual.includes(item)),
  }));
  const sum = (key) => cases.reduce((total, item) => total + item[key], 0);
  return { precision: round(sum('correct') / sum('predicted')), recall: round(sum('correct') / sum('labeled')),
    truePositives: sum('correct'), predicted: sum('predicted'), labeled: sum('labeled'), cases };
}

function ndcg(order, labels, k) {
  const gain = (values) => values.slice(0, k).reduce((sum, rating, index) => sum + (2 ** rating - 1) / Math.log2(index + 2), 0);
  return gain(order.map((id) => labels[id])) / (gain(Object.values(labels).sort((a, b) => b - a)) || 1);
}

async function rank(resume, jobs, method) {
  let mode;
  const started = performance.now();
  const results = await analyzeJobs({
    resume, jobs, method, now: new Date('2025-12-31T00:00:00Z'), compare: async (payload) => {
      const response = await comparison(payload);
      mode = response.mode;
      return response;
    },
  });
  const score = (item) => method === 'keyword' ? keywordOverlap(item.requirements)
    : method === 'tfidf' ? item.components.find((entry) => entry.key === 'semantic').value
      : item.scoreExact;
  const elapsedMs = round(performance.now() - started);
  if ((method === 'hybrid' && mode !== 'hybrid') || (method === 'tfidf' && mode !== 'tfidf')) {
    return { verified: false, observedMode: mode, elapsedMs };
  }
  return {
    verified: true, observedMode: mode, elapsedMs,
    order: jobs.map((job, index) => ({ id: job.id, score: round(score(results[index]) || 0) }))
      .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id)),
  };
}

async function main() {
  await connect();
  await loadSkills();
  if (!getSkills().length) throw new Error('Seed the dictionary before evaluation.');
  const model = await health();
  const runKey = randomBytes(6).toString('hex');
  const jobs = demoJobs().map((job) => ({ ...job, key: `evaluation:${runKey}:${job.id}` }));
  const prepared = dataset.resumes.map((record) => ({ ...record, resume: modelInput(record.lines) }));
  const resumeMetrics = extraction(prepared.map(({ id, skills, resume }) => ({
    id, expected: skills, actual: resumeEvidence(resume).skills.map((item) => item.skill),
  })));
  const jdMetrics = extraction(dataset.jobRequirements.map(({ id, title, text, requirements }) => ({
    id, expected: requirements.map((entry) => entry.join(':')),
    actual: extractJD(text, title).requirements.map(({ id, priority }) => `${id}:${priority}`),
  })));
  const results = {};
  let cacheTiming;
  for (const method of ['keyword', 'tfidf', 'hybrid']) {
    const examples = [];
    for (const record of prepared) {
      const result = await rank(record.resume, jobs, method);
      const quality = result.verified ? round(ndcg(result.order.map((item) => item.id), record.relevance, 3)) : null;
      examples.push({ resumeId: record.id, ndcgAt3: quality, ...result });
    }
    const verified = examples.every((example) => example.verified);
    results[method] = {
      verified, meanNdcgAt3: verified ? round(examples.reduce((sum, value) => sum + value.ndcgAt3, 0) / examples.length) : null,
      examples,
    };
    if (method === 'hybrid' && verified) {
      const warmed = await rank(prepared[0].resume, jobs, method);
      cacheTiming = { coldTargetCacheMs: examples[0].elapsedMs, warmTargetCacheMs: warmed.elapsedMs };
    }
  }
  const report = {
    dataset: dataset.version, scoreVersion: VERSION, resumes: prepared.length, jobs: jobs.length,
    relevanceLabels: prepared.length * jobs.length, extractionJobTexts: dataset.jobRequirements.length,
    dictionarySize: getSkills().length,
    runtime: { node: process.version, platform: process.platform, arch: process.arch, cpu: os.cpus()[0].model, availableParallelism: os.availableParallelism() },
    model, extraction: { resumeSkills: resumeMetrics, jdSkillPriority: jdMetrics }, ranking: results, cacheTiming,
  };
  const output = process.argv[2] || path.join(__dirname, 'results/local.json');
  await writeFile(output, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({
    output, resumePrecision: resumeMetrics.precision, resumeRecall: resumeMetrics.recall,
    jdPrecision: jdMetrics.precision, jdRecall: jdMetrics.recall,
    ndcgAt3: Object.fromEntries(Object.entries(results).map(([key, value]) => [key, value.meanNdcgAt3])), cacheTiming,
  }, null, 2));
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; }).finally(() => mongoose.disconnect());
