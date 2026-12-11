const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs/promises');
const path = require('node:path');
const { compile, occurrences } = require('../utils/skillsCache');
const { extractResume, extractJD, employmentDuration, editDraft, resumeEvidence } = require('../services/extraction');
const { analyzeJobs } = require('../services/scoring');
const { readDocument } = require('../services/documents');
const { keyword, comparison } = require('../services/nlp');

const dictionary = compile([
  { name: 'c' }, { name: 'c++', synonyms: ['cpp'] }, { name: 'c#' }, { name: '.net' },
  { name: 'java' }, { name: 'javascript', synonyms: ['js'] }, { name: 'node.js', synonyms: ['node', 'nodejs'] },
  { name: 'machine learning', synonyms: ['ml'] }, { name: 'python' }, { name: 'docker' }, { name: 'sql', synonyms: ['postgresql'] },
]);
const file = async (originalname) => ({ originalname, buffer: await fs.readFile(path.join(__dirname, '../../evaluation/fixtures', originalname)) });
const resumeFrom = (...lines) => extractResume({ lines: lines.map((text, index) => ({ text, line: index + 1 })), warnings: [] });
const nodeJD = extractJD('Node Developer\nRequired skills:\nNode.js and JavaScript\nResponsibilities:\nBuild reliable HTTP backend services.', '', dictionary);

test('dictionary preserves punctuation, canonical IDs and alias spelling', () => {
  const text = 'C C++ C# .NET JavaScript Java NodeJS node PostgreSQL CPP';
  const hits = occurrences(text, dictionary);
  assert.deepEqual(hits.map((item) => item.skill), ['c', 'c++', 'c#', '.net', 'javascript', 'java', 'node.js', 'sql', 'c++']);
  assert.equal(hits[6].alias, 'NodeJS');
  assert.equal(hits[6].id, 'node.js');
  assert.equal(occurrences('Java Script and matchword.net are different keywords', dictionary).some((item) => item.skill === 'java' || item.skill === '.net'), false);
});

test('JD preserves alternatives, explicit negation, repeated mentions and unknown priority', () => {
  const jd = extractJD([
    'Applications Engineer', 'Required:', 'Python or Java', 'Python or Java',
    'JavaScript is mandatory, Docker is not required', '12 months of experience',
    'Preferred:', 'SQL would be a plus', 'Responsibilities:', 'Build reliable applications with C#.',
  ].join('\n'), '', dictionary);
  assert.equal(jd.title, 'Applications Engineer');
  assert.deepEqual(jd.requirements.map((item) => [item.id, item.priority]), [
    ['java|python', 'required'], ['javascript', 'required'], ['sql', 'preferred'], ['c#', 'uncertain'],
  ]);
  assert.equal(jd.requirements[0].evidence.length, 2);
  assert.deepEqual(jd.excluded[0].skills, ['docker']);
  assert.equal(jd.experienceCriteria[0].months, 12);
});

test('employment duration unions overlapping ranges and marks approximate years', () => {
  const interval = (text) => ({ text });
  const result = employmentDuration([
    interval('Jan 2023 – Dec 2023'), interval('Jun 2023 – May 2024'), interval('Jan 2023 – Dec 2023'),
    interval('2019 – 2019'), interval('Date of birth: 2022-2024'),
  ], new Date('2025-01-15Z'));
  assert.equal(result.months, 29);
  assert.equal(result.uncertain, true);
});

test('PDF and DOCX preserve source line or paragraph with actionable parsing failures', async () => {
  for (const name of ['kai-sen-resume.pdf', 'kai-sen-resume.docx']) {
    const source = await readDocument(await file(name));
    const resume = extractResume(source);
    assert.equal(resume.draft.name, 'Kai Sen');
    assert.equal(resume.draft.email, 'kai.sen@example.test');
    assert.match(resume.draft.sections.experience, /Built backend services/);
    assert.equal(resume.original.status.certifications, 'absent');
    if (name.endsWith('.pdf')) assert.equal(source.lines[0].page, 1);
    assert.ok(source.lines[0].line >= 1);
  }
  await assert.rejects(readDocument(await file('image-only.pdf')), { code: 'NO_TEXT' });
  await assert.rejects(readDocument(await file('malformed.docx')), { code: 'INVALID_DOCUMENT' });
  await assert.rejects(readDocument({ originalname: 'fake.pdf', buffer: Buffer.from('not a PDF') }), { code: 'UNSUPPORTED_DOCUMENT' });
  await assert.rejects(readDocument({ originalname: 'bad.pdf', buffer: Buffer.from('%PDF-broken') }), { code: 'INVALID_DOCUMENT' });
  await assert.rejects(readDocument({ originalname: 'empty.pdf', buffer: Buffer.alloc(0) }), { code: 'FILE_REQUIRED' });
});

test('candidate evidence excludes learning goals and keeps user-confirmed source distinct', () => {
  const resume = resumeFrom('Kai Sen', 'Summary', 'Learning Node.js', 'Skills', 'JavaScript', 'Projects', 'Used SQL in a tracker. Experimented with machine learning.');
  assert.deepEqual(resumeEvidence(resume, dictionary).skills.map((item) => item.skill), ['javascript', 'machine learning', 'sql']);
  resume.draft = editDraft(resume.draft, { sections: { projects: 'Used NodeJS in the tracker.' } });
  assert.equal(resumeEvidence(resume, dictionary).skills.find((item) => item.skill === 'node.js').evidence[0].source, 'user-confirmed');
});

test('semantic relevance leaves a named mandatory gap and weights reconstruct the score', async () => {
  const resume = resumeFrom('Kai Sen', 'kai.sen@example.test', 'Experience', 'Built backend services in JavaScript', 'Gender: female');
  const compare = async (payload) => {
    assert.equal(payload.candidate.join(' '), 'Built backend services in JavaScript');
    return { mode: 'hybrid', revision: 'test', model: 'test double', results: [{
      semantic: { similarity: 0.8, best: [{ target: 0, candidate: 0, cosine: 0.8 }] },
      projects: { similarity: 0, best: [] },
    }] };
  };
  const [result] = await analyzeJobs({ resume, jobs: [{ extraction: nodeJD }], dictionary, compare });
  assert.equal(result.recommendations.missingMandatory[0].id, 'node.js');
  assert.equal(result.recommendations.related[0].resume.text, 'Built backend services in JavaScript');
  assert.equal(result.denominator, 60);
  assert.equal(result.score, 63);
  assert.equal(Math.round(result.components.reduce((sum, part) => sum + part.contribution, 0)), result.score);
  assert.equal(result.recommendations.edits.some((edit) => /node\.js/i.test(edit.proposed)), false);
});

test('unavailable NLP uses explicit canonical fallback and handles no applicable criteria', async () => {
  const resume = resumeFrom('Kai Sen', 'Skills', 'JavaScript');
  const [result, empty] = await analyzeJobs({
    resume, jobs: [{ extraction: nodeJD }, { extraction: extractJD('About this confidential opening. Details to follow.', '', dictionary) }],
    dictionary, compare: async () => keyword('Unavailable'),
  });
  assert.equal(result.mode, 'keyword');
  assert.equal(result.fallbackReason, 'Unavailable');
  assert.equal(result.components.find((part) => part.key === 'semantic').status, 'unavailable');
  assert.equal(result.score, 50);
  assert.equal(empty.score, null);
  const previous = process.env.NLP_URL;
  try {
    process.env.NLP_URL = 'http://127.0.0.1:1';
    const fallback = await comparison({ method: 'auto' });
    assert.equal(fallback.mode, 'keyword');
    assert.match(fallback.reason, /unavailable/);
  } finally {
    if (previous === undefined) delete process.env.NLP_URL;
    else process.env.NLP_URL = previous;
  }
});
