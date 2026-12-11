const { occurrences } = require('../utils/skillsCache');
const { fail, string } = require('../utils/validation');

const SECTION_LABELS = {
  summary: 'Summary', skills: 'Skills', experience: 'Experience', projects: 'Projects',
  education: 'Education', certifications: 'Certifications', other: 'Other',
};
const sectionPatterns = {
  summary: /^(profile|summary|professional summary|career objective|objective|about me)$/i,
  skills: /^(skills|technical skills|core competencies|technologies|tools|technical proficiencies)$/i,
  experience: /^(experience|work experience|professional experience|employment|internships|work history)$/i,
  projects: /^(projects|selected projects|academic projects|personal projects|portfolio)$/i,
  education: /^(education|academic background|qualifications|academic qualifications)$/i,
  certifications: /^(certifications?|certificates?|credentials|licenses)$/i,
};
const emailPattern = /[\w.!#$%&'*+/=?^{}|`~-]+@[\w.-]+\.[a-z]{2,}/i;
const phonePattern = /(?:\+\d{1,3}[ .-]?)?(?:\(\d{3}\)|\d{3})[ .-]?\d{3}[ .-]?\d{4}(?!\d)/;
const identityPattern = /(?:https?:\/\/|www\.|linkedin\.com|github\.com|date of birth|\bdob\b|\b(?:aadhaar|passport number|social security|national id|home address|street address)\b|\b(?:gender|sex|age|race|ethnicity|religion|citizenship|nationality|marital status|disability|pronouns)\b\s*:|\b(?:years? old|\d{1,3}[- ]year[- ]old|gender identity|sexual orientation)\b)/i;
const protectiveClause = /\b(?:married|unmarried|male|female|nonbinary|non-binary|christian|muslim|hindu|buddhist|jewish|christianity|islam|hinduism|buddhism|judaism|citizen(?:ship)?|disabled|disability|race|ethnicity|nationality|pregnan\w+|lgbtq\w*|black|white|asian|latino|latina|latinx|caucasian|african american|indian|immigrant|religion|religious)\b/i;
const bullet = /^(?:[•●▪◦*–—-]|\d{1,2}[.)])\s*/;
const noEvidence = /\b(?:no (?:experience|knowledge)(?: (?:with|in|of))?|(?:do|did) not (?:use|know|have)|never (?:used|worked)|(?:not|never) (?:evidenced|familiar|experienced)|currently learning|learning goals?|self-study|studying for|want to learn|plan to learn|interested in learning|beginner in training)\b|^\s*(?:learning|studying|upskilling)\s+/i;

const stripBullet = (text) => text.replace(bullet, '').trim();
const statuses = (fields) => Object.fromEntries(Object.entries(fields).map(([key, value]) => [
  key, (Array.isArray(value) ? value.length : value) ? 'extracted' : 'absent',
]));

function extractResume({ lines, warnings }) {
  const fields = { name: '', email: '', phone: '' };
  const sections = Object.fromEntries(Object.keys(SECTION_LABELS).map((key) => [key, []]));
  let section = 'other';
  const outline = [];
  const headingWarnings = [...warnings];
  for (const [index, source] of lines.entries()) {
    const text = stripBullet(source.text);
    const [heading, ...remainder] = text.split(':');
    const inline = remainder.join(':').trim();
    const next = Object.keys(sectionPatterns).find((key) => sectionPatterns[key].test(heading.trim()));
    if (next) {
      section = next;
      outline.push({ ...source, text: heading.trim(), section });
      if (inline) sections[section].push({ ...source, text: inline });
      continue;
    }
    if (index < 8 && section === 'other') {
      const email = text.match(emailPattern)?.[0];
      const phone = text.match(phonePattern)?.[0];
      if (email || phone || identityPattern.test(text)) {
        fields.email ||= email || '';
        fields.phone ||= phone || '';
        continue;
      }
      if (index === 0 && /^(?:[\p{L}][\p{L}.'’-]*\s+){1,4}[\p{L}][\p{L}.'’-]*$/u.test(text)) {
        fields.name = text;
        continue;
      }
    }
    if (source.heading) {
      section = 'other';
      outline.push({ ...source, text, section });
    }
    if (text) sections[section].push({ ...source, text, bullet: bullet.test(source.text) });
  }
  if (!fields.name) headingWarnings.push('Name could not be identified confidently. Add it in the editor.');
  if (sections.other.length) headingWarnings.push('Some lines could not be assigned to a section.');
  const status = { ...statuses(fields), ...statuses(sections) };
  if (!fields.name && lines[0] && !emailPattern.test(lines[0].text)) status.name = 'unparsed';
  for (const key of ['education', 'experience', 'projects', 'certifications']) {
    if (!sections[key].length && sections.other.length) status[key] = 'unparsed';
  }
  const draft = {
    ...fields,
    sections: Object.fromEntries(Object.entries(sections).map(([key, value]) => [
      key, value.map((line) => line.bullet ? '• ' + line.text : line.text).join('\n'),
    ])),
    corrected: [], layout: 'classic',
  };
  return { original: { ...fields, sections, outline, status, warnings: headingWarnings }, draft };
}

function editDraft(current, input) {
  const draft = structuredClone(current);
  const corrected = new Set(draft.corrected);
  for (const key of ['name', 'email', 'phone']) {
    if (input[key] === undefined) continue;
    const value = string(input[key], key, { max: 120 });
    if (value !== draft[key]) corrected.add(key);
    draft[key] = value;
  }
  if (input.sections !== undefined) {
    if (!input.sections || typeof input.sections !== 'object' || Array.isArray(input.sections)) {
      fail(400, 'INVALID_SECTIONS', 'Provide a valid set of resume sections.');
    }
    for (const key of Object.keys(SECTION_LABELS)) {
      if (input.sections[key] === undefined) continue;
      const value = string(input.sections[key], SECTION_LABELS[key], { max: 35000 });
      if (value !== draft.sections[key]) corrected.add(key);
      draft.sections[key] = value;
    }
  }
  if (Object.values(draft.sections).join('').length > 35000) fail(400, 'RESUME_LIMIT', 'Keep resume text within 35,000 characters.');
  if (input.layout !== undefined) {
    if (!['classic', 'compact'].includes(input.layout)) fail(400, 'INVALID_LAYOUT', 'Choose Classic or Compact.');
    draft.layout = input.layout;
  }
  draft.corrected = [...corrected];
  return draft;
}

function skillContext(text) {
  return text.split(/;\s*|[.!?]\s+|,\s+(?=(?:but|however|no|learning|currently)\b)|\s+but\s+/i).filter(Boolean);
}

function scoringSafe(text) {
  return skillContext(text).filter((clause) => (
    !identityPattern.test(clause) && !emailPattern.test(clause) && !phonePattern.test(clause) && !protectiveClause.test(clause)
  )).join('. ');
}

function resumeEvidence(resume, dictionary) {
  const { draft, original } = resume;
  const sections = Object.fromEntries(Object.keys(SECTION_LABELS).map((key) => {
    const corrected = draft.corrected.includes(key);
    const lines = corrected
      ? draft.sections[key].split('\n').flatMap((text, index) => text.trim() ? [{ text: text.trim(), line: index + 1 }] : [])
      : (original.sections[key] || []);
    return [key, lines.map((line) => ({ ...line, section: key, source: corrected ? 'user-confirmed' : 'extracted' }))];
  }));
  const skills = new Map();
  for (const line of Object.values(sections).flat()) {
    for (const text of skillContext(scoringSafe(line.text)).filter((part) => !noEvidence.test(part))) {
      for (const hit of occurrences(text, dictionary)) {
        const entry = skills.get(hit.skill) || { id: hit.id, skill: hit.skill, evidence: [] };
        if (entry.evidence.length < 5 && !entry.evidence.some((item) => item.section === line.section && item.line === line.line && item.page === line.page)) {
          entry.evidence.push({ ...line, text: line.text.slice(0, 420), alias: hit.alias });
        }
        skills.set(hit.skill, entry);
      }
    }
  }

  const employment = employmentDuration(sections.experience);
  const education = sections.education.flatMap((line) => {
    const degree = degreeLevel(line.text);
    return degree ? [{ degree, fields: educationFields(line.text), evidence: line }] : [];
  });
  return {
    sections, skills: [...skills.values()].sort((a, b) => a.skill.localeCompare(b.skill)),
    employment, education,
  };
}

const NEGATIVE = /\b(?:not (?:required|necessary|needed|mandatory|essential|expected)|no (?:prior )?(?:experience|knowledge|proficiency)\b.{0,80}\b(?:required|needed)|no need|without (?:any |prior )?(?:experience|knowledge)|need not|do not require)\b/i;
const PREFERRED = /\b(?:preferred|nice[- ]to[- ]have|desirable|bonus|a plus|optional|ideally|advantage(?:ous)?)\b/i;
const REQUIRED = /\b(?:must(?:[- ]have)?|mandatory|required|essential|minimum|need(?:s|ed)? to|requirements?|prerequisite)\b/i;
const DEGREE = /\b(?:ph\.?d\.?|doctorate|master'?s?|m\.?[st]\.?c?\.?|m\.?tech\.?|bachelor'?s?|b\.?[es]\.?c?\.?|b\.?tech\.?|bsc|bca|associate(?: degree)?)\b/i;
const EDUCATION_FIELD = /\b(?:computer science|information technology|software engineering|computer engineering|data science|[\w-]+ engineering|mathematics|statistics|physics|finance|marketing|business(?: administration)?)\b/gi;
const DEGREE_FULL = /(?:\bph\.?d\b|\bdoctorate\b|\bmaster(?:'s|s)?\b|\bm\s*\.?\s*(?:sc|s|tech|e)\b|\bbachelor(?:'s|s)?\b|\bb\s*\.?\s*(?:sc|s|tech|e|ca)\b|\bassociate degree\b)/i;

function splitClauses(text) {
  return text.split(/\s*;\s*|(?<=[.!?])\s+(?=[A-Z])|,?\s+(?:but|however|whereas)\s+|,\s+(?=[^,;]{1,55}\b(?:preferred|optional|is a plus|not required|is required)\b)/i);
}

function extractJD(text, suppliedTitle = '', dictionary) {
  const source = text.split(/\r?\n/);
  const requirements = new Map();
  const excluded = [];
  const responsibilities = [];
  const qualifications = [];
  const projectCriteria = [];
  const experienceCriteria = [];
  const educationCriteria = [];
  const uncertain = [];
  let context = 'uncertain';
  let title = suppliedTitle;
  let titleLine = -1;
  const head = /^(required(?: skills| qualifications| technologies)?|requirements?|must[- ]haves?|minimum qualifications|preferred(?: skills| qualifications| technologies)?|nice[- ]to[- ]have(?:s)?|desired skills|optional|responsibilities|duties|what you(?:'ll| will) do|qualifications|about the role)(?:\s*:\s*(.*))?$/i;
  for (const [index, raw] of source.entries()) {
    let line = stripBullet(raw);
    if (!line) continue;
    const header = line.match(head);
    const explicitTitle = line.match(/^(?:job title|title|role)\s*:\s*(.+)$/i);
    if (explicitTitle || (!title && !header && index <= 2 && line.length <= 85 && /\b(?:engineer|developer|analyst|designer|manager|scientist|specialist|intern|consultant|administrator|architect)\b/i.test(line) && !/[.!?]$|\b(?:must|required|seeking|looking|with|needs?|experience in)\b/i.test(line))) {
      title ||= (explicitTitle?.[1] || line).slice(0, 120);
      titleLine = index;
      continue;
    }
    if (header) {
      const name = header[1];
      context = PREFERRED.test(name) || /^desired/i.test(name) ? 'preferred'
        : REQUIRED.test(name) ? 'required'
          : /responsibilities|duties|what you/i.test(name) ? 'responsibility' : 'uncertain';
      line = header[2] || '';
    }
    for (const clause of splitClauses(line)) {
      const text = clause.trim();
      if (!text) continue;
      const evidence = { text: text.slice(0, 420), line: index + 1 };
      const hits = occurrences(text, dictionary);
      if (NEGATIVE.test(text)) {
        excluded.push({ ...evidence, skills: [...new Set(hits.map((hit) => hit.skill))] });
        continue;
      }
      const priority = PREFERRED.test(text) ? 'preferred' : REQUIRED.test(text) ? 'required'
        : context === 'responsibility' ? 'uncertain' : context;
      const groups = [];
      let lastHit;
      for (const hit of hits) {
        if (lastHit && hit.offset < lastHit.offset + lastHit.alias.length) continue;
        const separator = lastHit && text.slice(lastHit.offset + lastHit.alias.length, hit.offset);
        if (separator && /^\s*(?:or|\/)\s*$/i.test(separator)) groups.at(-1).push(hit);
        else groups.push([hit]);
        lastHit = hit;
      }
      for (const group of groups) {
        const names = [...new Set(group.map((hit) => hit.skill))].sort();
        const key = names.join('|');
        const previous = requirements.get(key);
        if (!previous) {
          requirements.set(key, { id: key, options: names, skillIds: [...new Set(group.map((hit) => hit.id))], priority, evidence: [evidence] });
          continue;
        }
        const priorities = ['uncertain', 'preferred', 'required'];
        if (priorities.indexOf(priority) > priorities.indexOf(previous.priority)) previous.priority = priority;
        if (previous.evidence.length < 6 && !previous.evidence.some((item) => item.line === evidence.line && item.text === evidence.text)) {
          previous.evidence.push(evidence);
        }
      }

      const duration = text.match(/\b(\d{1,2}(?:\.\d)?)\s*\+?\s*(?:[-–]\s*\d{1,2}\s*)?\+?\s*(years?|yrs?|months?|mos?)\b/i);
      if (duration && /\b(?:experience|professional|employment)\b/i.test(text)) {
        const months = Math.round(Number(duration[1]) * (/^y/i.test(duration[2]) ? 12 : 1));
        if (months > 0 && months <= 480) experienceCriteria.push({ ...evidence, priority, months });
      }
      if (/\b(?:degree|diploma|certification)\b/i.test(text) || DEGREE_FULL.test(text)) {
        qualifications.push({ ...evidence, priority });
        if (/\b(?:degree|diploma)\b/i.test(text) || DEGREE_FULL.test(text)) {
          educationCriteria.push({ ...evidence, priority, degree: degreeLevel(text), fields: educationFields(text), equivalent: /equivalent experience/i.test(text) });
        }
      }
      if (context === 'responsibility' || /^(?:build|design|maintain|develop|implement|collaborate|write|support|test|analyze|deploy|own|lead|create)\b/i.test(text)) {
        if (scoringSafe(text)) responsibilities.push(evidence);
      }
      if (/\b(?:portfolio|project samples?|projects? (?:demonstrat|using|with|in)|project experience)\b/i.test(text)) projectCriteria.push({ ...evidence, priority });
      if (priority === 'required' && !hits.length && !duration && !DEGREE.test(text)) uncertain.push(evidence);
    }
  }
  const allRequirements = [...requirements.values()];
  const requiredSingles = new Set(allRequirements.filter((item) => item.options.length === 1 && item.priority === 'required').map((item) => item.options[0]));
  return {
    title: title || 'Untitled role',
    titleLine: titleLine < 0 ? null : titleLine + 1,
    requirements: allRequirements.filter((item) => !(item.options.length > 1 && item.options.some((name) => requiredSingles.has(name)))),
    excluded, responsibilities, qualifications, experienceCriteria, educationCriteria, projectCriteria,
    uncertain: uncertain.slice(0, 20),
  };
}

function degreeLevel(text) {
  const degree = text.match(DEGREE_FULL)?.[0]?.toLowerCase().replace(/[.\s']/g, '') || '';
  if (/^(phd|doctorate)/.test(degree)) return 4;
  if (/^m/.test(degree)) return 3;
  if (/^b/.test(degree)) return 2;
  if (/^a/.test(degree) || /\bdiploma\b/i.test(text)) return 1;
  return 0;
}

function educationFields(text) {
  return [...new Set([...text.matchAll(EDUCATION_FIELD)].map((match) => match[0].toLowerCase()))];
}

const monthNames = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function employmentDuration(lines, now = new Date()) {
  const token = `(?:(?:${monthNames})[ .]+(?:19|20)\\d{2}|(?:0?[1-9]|1[0-2])[/.-](?:19|20)\\d{2}|(?:19|20)\\d{2})`;
  const range = new RegExp(`(?<!\\d)(${token})\\s*(?:[-–—]|\\bto\\b)\\s*(present|current|now|${token})(?!\\d)`, 'i');
  const endNow = now.getUTCFullYear() * 12 + now.getUTCMonth() + 1;
  const intervals = [];
  let uncertain = false;
  function date(raw, isEnd) {
    if (/^(present|current|now)$/i.test(raw)) return endNow;
    const year = Number(raw.slice(-4));
    const prefix = raw.slice(0, -4).trim();
    if (!prefix) {
      uncertain = true;
      return year * 12 + (isEnd ? 12 : 0);
    }
    const month = /^\d/.test(prefix) ? Number.parseInt(prefix, 10) - 1 : months.indexOf(prefix.slice(0, 3).toLowerCase());
    return year * 12 + month + Number(isEnd);
  }
  for (const line of lines) {
    const match = scoringSafe(line.text).match(range);
    if (!match) continue;
    const start = date(match[1], false);
    const end = Math.min(date(match[2], true), endNow);
    if (end > start) intervals.push({ start, end, evidence: line });
  }
  let monthsTotal = 0;
  let last = -1;
  for (const { start, end } of intervals.sort((a, b) => a.start - b.start)) {
    monthsTotal += Math.max(0, end - Math.max(start, last));
    last = Math.max(end, last);
  }

  const monthLabel = (month) => `${Math.floor(month / 12)}-${String(month % 12 + 1).padStart(2, '0')}`;
  return {
    months: monthsTotal, evidence: intervals.slice(0, 12).map((item) => item.evidence), uncertain,
    ranges: intervals.slice(0, 20).map(({ start, end, evidence }) => ({ from: monthLabel(start), to: monthLabel(end - 1), evidence })),
  };
}

module.exports = {
  SECTION_LABELS, extractResume, editDraft, resumeEvidence, extractJD, employmentDuration,
  degreeLevel, educationFields, scoringSafe, noEvidence,
};
