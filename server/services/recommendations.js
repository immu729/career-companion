const { SECTION_LABELS, noEvidence, scoringSafe } = require('./extraction');

const display = (options) => options.join(' or ');
const projectBySkill = {
  'node.js': 'Build a small request-validation API with two integration tests.',
  react: 'Build an accessible form, then test invalid input and keyboard navigation.',
  docker: 'Containerize an existing project and write a reproducible run command with a health check.',
  kubernetes: 'Deploy a small service and demonstrate readiness checks and a rollback.',
  sql: 'Design a small application schema and add queries with test records and constraints.',
  nlp: 'Rank a small collection of public-domain passages and document false matches.',
  'machine learning': 'Train a small baseline and document results on a held-out split.',
  python: 'Build a command-line data transformation and test malformed input.',
  aws: 'Draft a minimal deployment with least-privilege roles and run the components locally where possible.',
};

function buildRecommendations(requirements, resume, related) {
  const evidenced = requirements.filter((row) => row.status === 'evidenced');
  const missingMandatory = requirements.filter((row) => row.priority === 'required' && row.status === 'not-evidenced');
  const missingPreferred = requirements.filter((row) => row.priority === 'preferred' && row.status === 'not-evidenced');
  const weak = evidenced.filter((row) => row.resume.every((item) => item.section === 'skills' || item.section === 'other'));
  const actions = [...missingMandatory, ...missingPreferred].slice(0, 10).map((row, index) => ({
    priority: row.priority,
    title: `Demonstrate ${display(row.options)}`,
    reason: row.jd[0].text,
    steps: [
      `Week ${index * 2 + 1} · Complete an introductory exercise using ${row.options[0]} and explain one trade-off.`,
      `Week ${index * 2 + 2} · ${projectBySkill[row.options[0]] || `Build a small project with ${row.options[0]} that solves one task from the job description.`} Record your contribution and how you verified it.`,
    ],
  }));
  const highlight = evidenced.map((row) => ({
    skill: display(row.options), reason: row.jd[0].text, evidence: row.resume[0],
  }));
  const feedback = ['summary', 'experience', 'projects', 'education'].flatMap((key) => {
    const lines = resume.sections[key];
    if (!lines.length) return [{ section: SECTION_LABELS[key], text: 'Add this section if you have relevant evidence to share.' }];
    if (lines.some((line) => line.text.length > 200)) return [{ section: SECTION_LABELS[key], text: 'Split long entries into one action or idea per line.' }];
    return [];
  });
  const edits = [];
  const skills = [...new Set(evidenced.flatMap((row) => row.matchedOptions))];
  const bySection = ['summary', 'experience', 'projects'];
  for (const key of bySection) {
    const selected = evidenced.flatMap((row) => row.resume)
      .find((item) => item.section === key && !noEvidence.test(item.text));
    if (!selected || !skills.length) continue;
    const existing = resume.sections[key].map((line) => line.text);
    const source = existing.find((text) => text.startsWith(selected.text));
    if (!source) continue;
    edits.push({
      section: key, title: `Lead with the relevant ${SECTION_LABELS[key].toLowerCase()} evidence`,
      reason: `The role mentions ${selected.alias}. Move your existing evidence earlier in this section.`,
      proposed: [source, ...existing.filter((text) => text !== source)].join('\n'),
      source,
    });
  }
  if (skills.length && !edits.some((edit) => edit.section === 'summary')) {
    const match = evidenced.flatMap((row) => row.resume).find((item) =>
      ['experience', 'projects'].includes(item.section) && /^(?:built|developed|implemented|maintained|designed|wrote|tested|created|automated)\b/i.test(item.text),
    );
    const full = match && resume.sections[match.section].find((item) => item.text.startsWith(match.text));
    const excerpt = full && scoringSafe(full.text);
    if (excerpt && !noEvidence.test(excerpt)) {
      edits.unshift({
        section: 'summary', title: 'Add a relevant example to the summary',
        reason: `This existing work sample mentions ${match.alias}, which the job asks for.`,
        proposed: [excerpt, ...resume.sections.summary.map((line) => line.text)].filter(Boolean).join('\n'),
        source: full.text,
      });
    }
  }
  if (skills.length) {
    edits.push({
      section: 'skills', title: 'Bring evidenced job skills forward',
      reason: 'These skills already appear in your resume and in this job description.',
      proposed: [skills.join(', '), ...resume.sections.skills.map((line) => line.text)].join('\n'),
      source: resume.sections.skills.map((line) => line.text).join('\n'),
    });
  }
  return { highlight, missingMandatory, missingPreferred, related, weak, actions, feedback, edits };
}

function interview(result) {
  const first = result.requirements.find((item) => item.status === 'evidenced');
  const gap = result.requirements.find((item) => item.priority === 'required' && item.status === 'not-evidenced');
  const project = result.projectEvidence?.[0];
  return [
    { category: 'Technical', question: first ? `How did you use ${display(first.options)}? Explain one design decision and how you tested it.` : 'Explain a technical decision from your resume. What alternatives did you consider?', evidence: first?.resume[0]?.text },
    { category: 'Project', question: 'Walk through a relevant project, your contribution, and a limitation you would address next.', evidence: project?.text },
    { category: 'Role', question: `How would you approach a first assignment as ${result.jd.title}?`, evidence: result.jd.responsibilities[0]?.text },
    { category: 'Skill gap', question: gap ? `How would you build and validate a first example using ${display(gap.options)}?` : 'Which skill would you strengthen next for this role and how would you demonstrate progress?', evidence: gap?.jd[0]?.text },
    { category: 'Behavioral', question: 'Describe a time you received difficult feedback. What did you change, and what did you learn?' },
  ];
}

module.exports = { buildRecommendations, interview };
