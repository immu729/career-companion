const { createHash } = require('node:crypto');
const { resumeEvidence, employmentDuration, scoringSafe, noEvidence, degreeLevel, educationFields } = require('./extraction');
const { buildRecommendations } = require('./recommendations');
const nlp = require('./nlp');

const VERSION = 'compatibility-v1';
const DEFAULT_WEIGHTS = Object.freeze({ required: 35, preferred: 10, semantic: 25, experience: 15, projects: 10, education: 5 });
const LABELS = {
  required: 'Required skills', preferred: 'Preferred skills', semantic: 'Semantic alignment',
  experience: 'Experience', projects: 'Project relevance', education: 'Education',
};

function chunks(lines, max, { candidate = false } = {}) {
  const result = [];
  const seen = new Set();
  let limited = false;
  for (const line of lines) {
    const safe = scoringSafe(line.text);
    if (!safe || (candidate && noEvidence.test(safe))) continue;
    const parts = safe.match(/.{1,650}(?:\s|$)|.{1,650}/gu) || [];
    for (const part of parts) {
      const text = part.trim();
      const key = text.toLowerCase().replace(/\W+/g, ' ').trim();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      if (result.length >= max) {
        limited = true;
        continue;
      }
      result.push({ ...line, modelText: text });
    }
  }
  return { result, limited };
}

function targets(jd) {
  const known = jd.requirements.filter((item) => item.priority !== 'uncertain').flatMap((item) => item.evidence.slice(0, 1));
  const semantic = chunks([...jd.responsibilities, ...known], 12);
  const projects = chunks(jd.projectCriteria, 6);
  return { semantic, projects };
}

function knownRequirements(jd, skills) {
  const byName = new Map(skills.map((entry) => [entry.skill, entry.evidence]));
  return jd.requirements.map((requirement) => {
    const matchedOptions = requirement.options.filter((option) => byName.has(option));
    return {
      id: requirement.id, options: requirement.options, priority: requirement.priority,
      status: matchedOptions.length ? 'evidenced' : 'not-evidenced', matchedOptions,
      jd: requirement.evidence, resume: matchedOptions.flatMap((option) => byName.get(option)).slice(0, 5),
    };
  });
}

function cosineValue(value) {
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
}

function pairs(result, from, to) {
  return (result?.best || []).filter((item) => item.cosine >= 0.15 && from[item.candidate] && to[item.target])
    .sort((a, b) => b.cosine - a.cosine || a.target - b.target)
    .slice(0, 5).map(({ candidate, target, cosine }) => ({
      resume: from[candidate], jd: to[target], cosine,
    }));
}

function detail(resume, candidate, project, jd, target, output, comparison, weights, now) {
  const requirements = knownRequirements(jd, resume.skills);
  const components = [];
  function add(key, value, status, evidence = [], uncertainty = '') {
    components.push({ key, label: LABELS[key], configuredWeight: weights[key], applicableWeight: value === null ? 0 : weights[key],
      value, status, evidence, uncertainty });
  }
  for (const key of ['required', 'preferred']) {
    const rows = requirements.filter((item) => item.priority === key);
    const matched = rows.filter((row) => row.status === 'evidenced');
    add(key, rows.length ? matched.length / rows.length : null, rows.length ? matched.length ? 'evidenced' : 'not-evidenced' : 'omitted',
      rows.flatMap((row) => [row.jd[0], ...row.resume.slice(0, 1)]).slice(0, 12));
  }
  const related = pairs(comparison?.semantic, candidate.result, target.semantic.result);
  if (!target.semantic.result.length) add('semantic', null, 'omitted');
  else if (!comparison) add('semantic', null, 'unavailable', [], output.reason);
  else add('semantic', cosineValue(comparison.semantic.similarity), candidate.result.length ? 'compared' : 'not-evidenced',
    related.flatMap((pair) => [pair.jd, pair.resume]), 'Related passages cannot verify a named skill.');
  const explicitExperience = jd.experienceCriteria.filter((item) => item.priority !== 'preferred');
  const monthsNeeded = Math.max(0, ...explicitExperience.map((item) => item.months));
  const experience = employmentDuration(resume.sections.experience, now);
  add('experience', monthsNeeded ? Math.min(1, experience.months / monthsNeeded) : null,
    monthsNeeded ? experience.months ? 'compared' : 'not-evidenced' : 'omitted',
    [...explicitExperience, ...experience.evidence].slice(0, 12),
    monthsNeeded ? `${experience.months} evidenced month(s) against ${monthsNeeded} requested. ${experience.uncertain ? 'Year-only ranges are approximate. ' : ''}Dates do not establish technology-specific tenure.` : '');

  const projectRelated = pairs(comparison?.projects, project.result, target.projects.result);
  if (!target.projects.result.length) add('projects', null, 'omitted');
  else if (!project.result.length) add('projects', 0, 'not-evidenced', jd.projectCriteria.slice(0, 8));
  else if (!comparison) add('projects', null, 'unavailable', [], output.reason);
  else add('projects', cosineValue(comparison.projects.similarity), 'compared', projectRelated.flatMap((pair) => [pair.jd, pair.resume]));

  const education = jd.educationCriteria.filter((item) => item.priority !== 'preferred');
  const qualified = education.filter((requirement) => resume.sections.education.some(({ text }) =>
    degreeLevel(text) >= Math.max(requirement.degree, 1) &&
    (!requirement.fields.length || educationFields(text).some((field) => requirement.fields.includes(field))) &&
    !/\b(?:pursuing|expected|in progress|candidate for)\b/i.test(text),
  ));
  add('education', education.length ? qualified.length / education.length : null,
    education.length ? qualified.length ? 'evidenced' : 'not-evidenced' : 'omitted',
    [...education, ...resume.sections.education].slice(0, 12),
    education.length ? 'Only directly stated completed credentials count. Equivalent experience or related fields require review.' : '');

  const denominator = components.reduce((sum, row) => sum + row.applicableWeight, 0);
  for (const row of components) {
    row.normalizedWeight = denominator ? row.applicableWeight / denominator : 0;
    row.contribution = row.value === null ? 0 : 100 * row.value * row.normalizedWeight;
  }
  const scoreExact = denominator ? components.reduce((score, row) => score + row.contribution, 0) : null;
  const warnings = [];
  if ([candidate, project, target.semantic, target.projects].some((entry) => entry.limited)) {
    warnings.push('The similarity comparison used the first bounded set of distinct passages. All supported lines still count for dictionary evidence.');
  }
  if (!denominator) warnings.push('This description has too little usable evidence for a score in the current mode.');
  if (jd.uncertain.length || requirements.some((row) => row.priority === 'uncertain')) {
    warnings.push('Requirements with uncertain priority are visible but do not contribute to skill coverage.');
  }
  const comparisonKey = createHash('sha256').update(JSON.stringify([VERSION, output.mode, output.model, output.revision, weights])).digest('hex').slice(0, 20);
  return {
    version: VERSION, comparisonKey, title: jd.title, mode: output.mode, model: output.model, modelRevision: output.revision,
    fallbackReason: output.reason || null, label: 'Career Companion compatibility estimate',
    score: scoreExact === null ? null : Math.round(scoreExact), scoreExact, denominator, components, weights, requirements,
    jd, skills: resume.skills, projectEvidence: resume.sections.projects.slice(0, 4), warnings,
    recommendations: buildRecommendations(requirements, resume, related), asOf: now.toISOString(),
  };
}

async function analyzeJobs({ resume, jobs, weights = DEFAULT_WEIGHTS, method = 'auto', compare = nlp.comparison, dictionary, now = new Date() }) {
  if (!jobs.length) return [];
  const structured = resumeEvidence(resume, dictionary);
  const { sections } = structured;
  const candidate = chunks(['summary', 'experience', 'projects', 'skills'].flatMap((key) => sections[key]), 28, { candidate: true });
  const project = chunks(sections.projects, 12, { candidate: true });
  const prepared = jobs.map((job) => targets(job.extraction));
  const output = await compare({
    method, candidate: candidate.result.map((line) => line.modelText), projects: project.result.map((line) => line.modelText),
    targets: prepared.map((target, index) => ({
      key: jobs[index].key,
      semantic: target.semantic.result.map((line) => line.modelText),
      projects: target.projects.result.map((line) => line.modelText),
    })),
  });
  return jobs.map((job, index) => detail(structured, candidate, project, job.extraction, prepared[index], output, output.results[index], weights, now));
}

function keywordOverlap(requirements) {
  const known = requirements.filter((row) => row.priority !== 'uncertain');
  return known.length ? known.filter((row) => row.status === 'evidenced').length / known.length : 0;
}

module.exports = { analyzeJobs, keywordOverlap, DEFAULT_WEIGHTS, VERSION };
