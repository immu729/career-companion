const Skill = require('../models/Skill');

let cache = [];
const escape = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const word = '\\p{L}\\p{N}_';

function buildRegex(term) {
  const special = {
    c: 'C(?![+#])',
    java: 'java(?![ \\t-]*script)',
    'node.js': 'node[. \\t-]*js',
    'rest api': 'rest[ \\t-]*apis?',
  };
  const pattern = special[term] || escape(term).replace(/\s+/g, '[ \\t]+');
  return new RegExp(`(?<![${word}])(?:${pattern})(?![${word}])`, term === 'c' ? 'gu' : 'giu');
}

function compile(items) {
  return items.map(({ _id, name, category, synonyms = [], negativeGuards = [] }) => ({
    id: String(_id || name), name, category,
    patterns: [...new Set([name, ...synonyms].map((term) => term.toLowerCase().trim()))]
      .filter((term) => term && !(name === 'node.js' && term === 'node'))
      .map(buildRegex),
    // Legacy guards are guard literals. Canonical C and Java boundaries handle their historical guards.
    guards: negativeGuards.filter((guard) => /^[\w -]+$/.test(guard) && !(name === 'java' && guard === 'script')),
  }));
}

async function loadSkills() {
  cache = compile(await Skill.find().sort({ name: 1 }).lean());
}

function occurrences(text, dictionary = cache) {
  const hits = [];
  for (const skill of dictionary) {
    const byOffset = new Map();
    for (const regex of skill.patterns) {
      for (const match of text.matchAll(regex)) {
        if (skill.guards.some((guard) => text.slice(match.index, match.index + match[0].length + 12).toLowerCase().includes(guard))) continue;
        const previous = byOffset.get(match.index);
        if (!previous || previous.alias.length < match[0].length) {
          byOffset.set(match.index, {
            id: skill.id, skill: skill.name, category: skill.category, offset: match.index, alias: match[0],
          });
        }
      }
    }
    hits.push(...byOffset.values());
  }
  return hits.sort((a, b) => a.offset - b.offset || b.alias.length - a.alias.length || a.skill.localeCompare(b.skill));
}

function extractSkillsWithCounts(text) {
  const counts = {};
  for (const { skill } of occurrences(text)) counts[skill] = Math.min((counts[skill] || 0) + 1, 3);
  return { skills: Object.keys(counts).sort(), counts };
}

module.exports = {
  compile, occurrences, loadSkills, extractSkillsWithCounts,
  getSkills: () => cache,
  extractSkills: (text) => extractSkillsWithCounts(text).skills,
};
