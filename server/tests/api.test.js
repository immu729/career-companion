const assert = require('node:assert/strict');
const { test } = require('node:test');
const { once } = require('node:events');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const { createApp } = require('../app');
const Skill = require('../models/Skill');
const User = require('../models/User');
const History = require('../models/History');
const { loadSkills } = require('../utils/skillsCache');

test('real API with MongoDB, expired sessions, role separation, ownership, exports and deletion', { skip: !process.env.TEST_MONGO_URI }, async (t) => {
  const secret = randomBytes(40).toString('hex');
  process.env.JWT_SECRET = secret;
  process.env.COOKIE_SECURE = 'false';
  process.env.CORS_ORIGINS = 'http://localhost:3000';
  await mongoose.connect(process.env.TEST_MONGO_URI, { dbName: `careercompanion_test_${process.pid}_${randomBytes(4).toString('hex')}` });
  const server = createApp({ staticDirectory: null }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    server.close();
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const calls = [];
  async function request(route, { method = 'GET', cookie, data, expect = 200, headers } = {}) {
    const json = data !== undefined && !(data instanceof FormData);
    const response = await fetch(base + route, {
      method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(json ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: json ? JSON.stringify(data) : data,
    });
    calls.push([method, route, response.status]);
    assert.equal(response.status, expect, `${method} ${route}`);
    const type = response.headers.get('content-type');
    return {
      response,
      body: response.status === 204 ? null : type?.includes('application/pdf') ? Buffer.from(await response.arrayBuffer()) : await response.json(),
    };
  }
  async function register(name, slug) {
    const data = { name, email: `${slug}@example.test`, password: randomBytes(16).toString('hex') };
    const { response, body } = await request('/auth/register', { method: 'POST', data, expect: 201 });
    const header = response.headers.get('set-cookie');
    assert.match(header, /HttpOnly/);
    assert.match(header, /SameSite=Strict/);
    assert.equal(body.token, undefined);
    return { data, id: body.user.id, cookie: header.split(';')[0] };
  }
  async function upload(name, cookie, expect = 201) {
    const data = new FormData();
    const bytes = await readFile(path.join(__dirname, '../../evaluation/fixtures', name));
    data.append('resume', new Blob([bytes]), name);
    return (await request('/resumes/upload', { method: 'POST', cookie, data, expect })).body;
  }

  await Skill.insertMany([
    { name: 'javascript' }, { name: 'node.js', synonyms: ['nodejs'] }, { name: 'python' }, { name: 'react' }, { name: 'sql', synonyms: ['postgresql'] },
  ]);
  await loadSkills();
  const kai = await register('Kai Sen', 'kai');
  const lee = await register('Lee Sky', 'lee');
  const admin = await register('Admin Example', 'admin');
  await request('/auth/me', { expect: 401 });
  const expired = jwt.sign({ sub: kai.id, sv: 0 }, secret, {
    algorithm: 'HS256', issuer: 'career-companion', audience: 'career-client', expiresIn: -10,
  });
  await request('/auth/me', { cookie: `career_session=${expired}`, expect: 401 });
  await request('/auth/login', { method: 'POST', data: { ...kai.data, password: 'wrong-example' }, expect: 401 });
  await request('/auth/logout', { method: 'POST', cookie: kai.cookie, expect: 204 });
  await request('/resumes', { method: 'POST', cookie: kai.cookie, data: {}, headers: { Origin: 'https://unrelated.example.test' }, expect: 403 });

  const pdf = await upload('kai-sen-resume.pdf', kai.cookie);
  const docx = await upload('kai-sen-resume.docx', kai.cookie);
  await upload('image-only.pdf', kai.cookie, 422);
  await upload('malformed.docx', kai.cookie, 422);
  const oversize = new FormData();
  oversize.append('resume', new Blob([Buffer.alloc(5 * 1024 * 1024 + 1)]), 'large.pdf');
  await request('/resumes/upload', { method: 'POST', cookie: kai.cookie, data: oversize, expect: 413 });
  const resource = `/resumes/${pdf._id}`;
  await request(resource, { cookie: lee.cookie, expect: 404 });
  await request(resource, { method: 'PATCH', cookie: lee.cookie, data: { revision: 1, name: 'Other user' }, expect: 404 });
  await request(resource, { method: 'DELETE', cookie: lee.cookie, expect: 404 });
  await request(`${resource}/export`, { cookie: lee.cookie, expect: 404 });
  await request(`${resource}/export`, { cookie: kai.cookie, expect: 409 });
  const edited = (await request(resource, { method: 'PATCH', cookie: kai.cookie, data: { revision: pdf.revision, layout: 'compact' } })).body;
  await request(resource, { method: 'PATCH', cookie: kai.cookie, data: { revision: 1, name: 'Stale edit' }, expect: 409 });
  await request(`${resource}/approve`, { method: 'POST', cookie: kai.cookie, data: { revision: edited.revision } });
  const candidate = (await request(`${resource}/export`, { cookie: kai.cookie })).body;
  assert.equal(candidate.subarray(0, 5).toString(), '%PDF-');

  const text = 'Required skills:\nNode.js and JavaScript\nResponsibilities:\nBuild backend services and validate requests.';
  const saved = (await request('/jds', { method: 'POST', cookie: kai.cookie, data: { text, title: 'Backend Test' }, expect: 201 })).body;
  await request(`/jds/${saved.id}`, { cookie: lee.cookie, expect: 404 });
  const first = (await request('/matches', { method: 'POST', cookie: kai.cookie, data: {
    resumeId: pdf._id, jdId: saved.id, resumeSkills: ['node.js'],
  }, expect: 201 })).body;
  if (process.env.EXPECTED_MATCH_MODE) assert.equal(first.mode, process.env.EXPECTED_MATCH_MODE);
  if (first.mode !== 'hybrid') assert.ok(first.result.fallbackReason);
  assert.ok(first.result.recommendations.missingMandatory.some((item) => item.id === 'node.js'));
  const second = (await request('/matches', { method: 'POST', cookie: kai.cookie, data: {
    resumeId: docx._id, jdId: saved.id,
  }, expect: 201 })).body;
  assert.equal(first.score, second.score);
  await request(`/matches/${first._id}`, { cookie: lee.cookie, expect: 404 });
  await request(`/matches/${first._id}/report`, { cookie: lee.cookie, expect: 404 });
  assert.equal((await request(`/matches/${first._id}/report`, { cookie: kai.cookie })).body.subarray(0, 5).toString(), '%PDF-');
  await request(`/matches/${first._id}/interview`, { cookie: kai.cookie });
  await request(`/matches/${first._id}/recommendations`, { cookie: kai.cookie });
  const compared = (await request(`/history/compare?ids=${first._id},${second._id}`, { cookie: kai.cookie })).body;
  assert.equal(compared.comparable, true);
  assert.equal(compared.difference, 0);
  await request(`/history/compare?ids=${first._id},${second._id}`, { cookie: lee.cookie, expect: 404 });
  const legacy = await History.create({ userId: kai.id, score: 72, jd: 'Old text', matched: ['javascript'] });
  const listed = (await request('/history?page=1&limit=1', { cookie: kai.cookie })).body;
  assert.equal(listed.total, 3);
  assert.equal(listed.items[0].methodLabel, 'Legacy keyword match');
  const legacyDetail = (await request(`/matches/${legacy._id}`, { cookie: kai.cookie })).body;
  assert.equal(legacyDetail.score, 72);
  assert.equal(legacyDetail.comparisonKey, null);

  const manual = (await request('/catalog/manual', { method: 'POST', cookie: kai.cookie, data: { title: 'Private backend', text }, expect: 201 })).body;
  const csv = 'title,description,location\nCSV Backend,"We require JavaScript and Python. Build HTTP services.",Remote\nIncomplete,short,Remote';
  const imported = (await request('/catalog/import', { method: 'POST', cookie: kai.cookie, data: { csv }, expect: 207 })).body;
  assert.equal(imported.imported, 1);
  assert.equal(imported.errors[0].row, 3);
  const ranked = (await request('/catalog/rank', { method: 'POST', cookie: kai.cookie, data: { resumeId: pdf._id, filters: { source: 'private' } } })).body;
  assert.equal(ranked.total, 2);
  assert.equal((await request('/catalog', { cookie: lee.cookie })).body.items.some((item) => item.id === manual.id), false);
  await request(`/jds/${saved.id}`, { method: 'DELETE', cookie: kai.cookie, expect: 204 });
  assert.equal((await request(`/matches/${first._id}`, { cookie: kai.cookie })).body.score, first.score);
  await request(resource, { method: 'DELETE', cookie: kai.cookie, expect: 204 });
  await request(`/matches/${first._id}`, { cookie: kai.cookie, expect: 404 });
  await request(`/matches/${second._id}`, { cookie: kai.cookie });
  await request(`/history/${second._id}`, { method: 'DELETE', cookie: kai.cookie, expect: 204 });

  await request('/admin/users', { cookie: kai.cookie, expect: 403 });
  await request('/skills', { method: 'POST', cookie: kai.cookie, data: { name: 'test' }, expect: 403 });
  await User.updateOne({ _id: admin.id }, { role: 'admin' });
  await request('/skills', { method: 'POST', cookie: admin.cookie, data: { name: 'svelte', synonyms: ['sveltekit'] } });
  const skill = (await request('/skills')).body.find((item) => item.name === 'svelte');
  assert.ok(skill);
  const parsed = (await request('/jds/analyze', { method: 'POST', cookie: kai.cookie, data: { text: 'Required skills: SvelteKit application development.' } })).body;
  assert.equal(parsed.extraction.requirements[0].id, 'svelte');
  await request(`/skills/${skill._id}`, { method: 'DELETE', cookie: admin.cookie, expect: 204 });
  await request('/admin/analytics', { cookie: admin.cookie });
  await request('/admin/configuration', { cookie: admin.cookie });
  await request('/admin/configuration', { method: 'PUT', cookie: admin.cookie, data: { weights: { required: 100 } }, expect: 400 });
  const adjusted = { required: 40, preferred: 10, semantic: 20, experience: 15, projects: 10, education: 5 };
  await request('/admin/configuration', { method: 'PUT', cookie: admin.cookie, data: { weights: adjusted } });
  assert.deepEqual((await request('/admin/configuration', { cookie: admin.cookie })).body.weights, adjusted);
  await request(`/admin/users/${lee.id}`, { method: 'PATCH', cookie: admin.cookie, data: { disabled: true } });
  await request('/auth/me', { cookie: lee.cookie, expect: 401 });
  assert.ok(calls.length > 40);
});
