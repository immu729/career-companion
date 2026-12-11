const { parse } = require('csv-parse/sync');
const catalog = require('../../evaluation/fixtures/catalog.json');
const JobDescription = require('../models/JobDescription');
const { extractJD } = require('./extraction');
const { string, fail } = require('../utils/validation');

function jobInput(input) {
  const text = string(input.text, 'Job description', { min: 30, max: 14000 });
  const title = string(input.title ?? '', 'Job title', { max: 120 });
  const location = string(input.location ?? '', 'Location', { max: 80 });
  const extraction = extractJD(text, title);
  return { title: extraction.title, text, location, extraction };
}

function demoJobs() {
  return catalog.map((job) => ({
    ...jobInput(job), id: job.id, key: `demo:${job.id}`, source: 'demo', track: job.track, sourceLabel: 'Career Companion synthetic catalog',
  }));
}

function privateJob(job) {
  return {
    id: String(job._id), title: job.title, text: job.text, location: job.location, extraction: job.extraction,
    key: `private:${job.userId}:${job._id}`, source: job.source, sourceLabel: job.source === 'csv' ? 'Private CSV' : 'Private manual',
    track: 'Private',
  };
}

async function getCatalog(userId) {
  const jobs = await JobDescription.find({ userId, source: { $in: ['manual', 'csv'] } }).sort({ createdAt: -1, _id: -1 }).limit(100).lean();
  return [...demoJobs(), ...jobs.map(privateJob)];
}

async function importCsv(csv, userId) {
  let rows;
  try {
    rows = parse(string(csv, 'CSV', { min: 5, max: 100000 }), {
      bom: true, skip_empty_lines: true, relax_column_count: true, trim: true, info: true, max_record_size: 16000,
    });
  } catch (error) {
    if (error.public) throw error;
    fail(400, 'CSV_INVALID', `Invalid CSV syntax near line ${Number(error.lines) || 1}. Check quotes and separators.`);
  }
  const header = rows.shift()?.record.map((key) => key.toLowerCase());
  if (!header || !header.includes('title') || !header.includes('description') || new Set(header).size !== header.length || header.some((key) => !['title', 'description', 'location'].includes(key))) {
    fail(400, 'CSV_HEADER', 'Use the headers title, description, and optionally location.');
  }
  if (!rows.length || rows.length > 50) fail(400, 'CSV_ROW_LIMIT', 'The CSV must include 1 to 50 job rows.');
  const errors = [];
  const jobs = [];
  const seen = new Set();
  for (const { record, info } of rows) {
    const row = info.lines;
    try {
      if (record.length !== header.length) fail(400, 'CSV_COLUMNS', 'Wrong number of columns.');
      const data = Object.fromEntries(header.map((key, index) => [key, record[index]]));
      string(data.title, 'Title', { min: 1, max: 120 });
      const job = jobInput({ ...data, text: data.description });
      const key = `${job.title}|${job.location}|${job.text}`.toLowerCase();
      if (seen.has(key)) fail(400, 'CSV_DUPLICATE', 'Duplicate of a previous row in this file.');
      seen.add(key);
      jobs.push({ ...job, userId, source: 'csv' });
    } catch (error) {
      if (!error.public) throw error;
      errors.push({ row, message: error.message });
    }
  }
  const existing = await JobDescription.countDocuments({ userId, source: { $in: ['manual', 'csv'] } });
  if (existing + jobs.length > 100) fail(409, 'CATALOG_LIMIT', 'Remove private jobs before going over the 100-job limit.');
  const saved = await JobDescription.insertMany(jobs);
  return { imported: saved.length, errors, jobs: saved.map(privateJob) };
}

module.exports = { jobInput, demoJobs, privateJob, getCatalog, importCsv };
