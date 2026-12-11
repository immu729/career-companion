import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { mkdir, mkdtemp } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';
import { AxeBuilder } from '@axe-core/playwright';

const root = fileURLToPath(new URL('../../', import.meta.url));
const fixtures = path.join(root, 'evaluation/fixtures');
const screenshotDir = process.env.SCREENSHOT_DIR || path.join(root, 'docs/screenshots');
const downloadDir = await mkdtemp(path.join(os.tmpdir(), 'career-exports-'));
const origin = process.env.BROWSER_BASE_URL || 'http://127.0.0.1:3000';
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ['--no-sandbox'],
});
const context = await browser.newContext({ viewport: { width: 1440, height: 1040 }, reducedMotion: 'reduce' });
const page = await context.newPage();
const errors = [];
const failedRequests = [];
page.on('pageerror', (error) => errors.push(error.message));
page.on('response', (response) => {
  if (response.status() >= 500) failedRequests.push([new URL(response.url()).pathname, response.status()]);
});
page.on('dialog', (dialog) => dialog.accept());
const text = (value) => page.getByText(value, { exact: true });
const button = (name) => page.getByRole('button', { name, exact: true });
const heading = (name) => page.getByRole('heading', { name, exact: true });
const nav = (name) => page.getByRole('navigation', { name: 'Workspace' }).getByRole('link', { name, exact: true });
const label = (name) => page.getByLabel(name, { exact: true });
const jd = `Backend Software Engineer
Required skills:
Node.js and JavaScript
REST APIs and SQL
2 years of professional experience
Preferred skills:
Docker
Responsibilities:
Build backend services to validate HTTP requests and save application records.
Write integration tests for a reliable REST API.`;
const backendId = () => page.url().split('/').at(-1);

async function visible(locator) {
  await locator.waitFor({ state: 'visible' });
}
async function submitWithResponse(control, route, method = 'POST') {
  const [response] = await Promise.all([
    page.waitForResponse((result) => new URL(result.url()).pathname === '/api' + route && result.request().method() === method),
    control.click(),
  ]);
  assert.ok(response.ok(), `${method} ${route} failed with ${response.status()}`);
  return response.json();
}
async function download(buttonName, filename) {
  const [item] = await Promise.all([page.waitForEvent('download'), button(buttonName).click()]);
  const output = path.join(downloadDir, filename);
  await item.saveAs(output);
  return execFileSync('pdftotext', [output, '-'], { encoding: 'utf8' });
}
async function screenshot(name) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(screenshotDir, name), fullPage: false });
}
async function accessibility(surface) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  assert.deepEqual(violations.map((item) => [item.id, item.nodes.map((node) => node.target)]), [], surface);
}
async function upload(filename) {
  const [response] = await Promise.all([
    page.waitForResponse((result) => new URL(result.url()).pathname === '/api/resumes/upload'),
    label('Upload resume file').setInputFiles(path.join(fixtures, filename)),
  ]);
  assert.equal(response.status(), 201);
  return response.json();
}

try {
  await mkdir(screenshotDir, { recursive: true });
  await page.goto(origin + '/register');
  await visible(heading('Create your workspace'));
  await label('Name').fill('Kai Sen');
  await label('Email address').fill(`kai.demo.${randomBytes(4).toString('hex')}@example.test`);
  await label('Password').fill(randomBytes(18).toString('hex'));
  await button('Create account').click();
  await visible(heading('Dashboard'));
  await visible(text('Your first match starts here'));
  await accessibility('fresh dashboard');
  await nav('Resume analyzer').click();
  const pdf = await upload('kai-sen-resume.pdf');
  await visible(text('Extracted or confirmed skills'));
  await text('Inspect evidence and field status').click();
  await visible(text('name · extracted'));
  await label('Job description').fill(jd);
  await button('Review requirements').click();
  await visible(text('Node.js'));
  const saved = await submitWithResponse(button('Save description'), '/jds');
  await button('Calculate compatibility').click();
  await visible(heading('Career Companion compatibility estimate'));
  const first = backendId();
  const gap = page.locator('section').filter({ has: heading('Priority gaps') }).getByText('Node.js', { exact: true });
  await visible(gap);
  await gap.click();
  await visible(text('Not evidenced').first());
  await visible(text('Hybrid · MiniLM embeddings'));
  await accessibility('match detail');
  await screenshot('match-detail.png');

  const report = await download('Private report', 'report.pdf');
  assert.match(report, /Private career analysis/);
  assert.match(report, /Private recommendations/);
  assert.match(report, /node\.js \(required\): not-evidenced/i);
  await page.getByRole('link', { name: 'Open skill roadmap', exact: true }).click();
  await visible(heading('Learn or demonstrate first'));
  await visible(heading('Demonstrate node.js'));
  await nav('Interview prep').click();
  await visible(heading('Practice questions'));
  await visible(text('Local rule-based preparation'));
  await nav('Job explorer').click();
  await visible(heading('Available jobs'));
  await label('Selected resume').selectOption(pdf._id);
  await button('Rank jobs').click();
  await visible(heading('Ranked jobs'));
  await visible(page.getByText(/Mandatory gaps/).first());
  await screenshot('job-explorer.png');
  await label('Location').fill('no such location');
  await visible(text('No jobs match these filters'));
  await button('Clear filters').click();
  await visible(heading('Available jobs'));
  await button('Add a job').click();
  await label('Job title').fill('Synthetic Private Role');
  await page.getByRole('textbox', { name: 'Location', exact: true }).first().fill('Remote');
  await label('Job description').fill('Requirements: React and JavaScript. Build accessible web components.');
  await button('Save private job').click();
  await visible(heading('Synthetic Private Role'));
  await button('Remove job').click();
  await heading('Synthetic Private Role').waitFor({ state: 'hidden' });
  await button('Import CSV').click();
  await label('Or paste CSV content').fill('title,description,location\nSynthetic CSV Role,"Required: Python. Build tested web services for analysts.",Remote\nBad,short,Remote');
  await button('Import jobs').click();
  await visible(heading('Synthetic CSV Role'));
  await visible(page.getByText(/Line 3/));
  await button('Remove job').click();
  await heading('Synthetic CSV Role').waitFor({ state: 'hidden' });

  await page.goto(origin + `/builder?resume=${pdf._id}`);
  await visible(heading('Resume editor'));
  await label('Summary').fill('Software engineer building accessible interfaces and tested HTTP services.');
  await button('Save resume').click();
  await visible(text('Resume saved.'));
  await label('PDF layout').selectOption('compact');
  await button('Save resume').click();
  await visible(text('Resume saved.'));
  await button('Approve this revision').click();
  await visible(text('Approved this resume revision.'));
  const candidate = await download('Export resume PDF', 'resume.pdf');
  assert.match(candidate, /Kai Sen/);
  assert.match(candidate, /accessible interfaces and tested HTTP services/);
  assert.doesNotMatch(candidate, /Private recommendations|Recommended Additions|compatibility estimate|Demonstrate node\.js/i);
  await screenshot('resume-builder.png');

  await nav('Resume analyzer').click();
  const docx = await upload('kai-sen-resume.docx');
  await visible(text('Extracted or confirmed skills'));
  const frontend = `Frontend Engineer
Required skills:
React and JavaScript
Preferred:
TypeScript
Responsibilities:
Build accessible forms with keyboard navigation and test error states.`;
  await label('Job description').fill(frontend);
  await button('Calculate compatibility').click();
  await visible(heading('Frontend Engineer'));
  const second = backendId();
  assert.notEqual(first, second);
  await nav('History').click();
  await visible(heading('Saved analyses'));
  await page.reload();
  await visible(text('Backend Software Engineer').first());
  await visible(text('Frontend Engineer'));
  await label('Select Backend Software Engineer for comparison').check();
  await label('Select Frontend Engineer for comparison').check();
  await button('Compare selected').click();
  await visible(heading('Analysis comparison'));
  await visible(page.getByText(/Difference: /));
  await nav('Dashboard').click();
  await visible(heading('Recommended jobs'));
  await visible(heading('Compatibility trend'));
  await screenshot('dashboard.png');

  await page.setViewportSize({ width: 390, height: 844 });
  await button('Menu').click();
  await nav('Resume analyzer').click();
  await visible(heading('Resume analyzer'));
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  await accessibility('narrow analyzer');
  await screenshot('analyzer-mobile.png');
  await page.goto(origin + `/builder?resume=${pdf._id}`);
  await visible(button('Delete resume'));
  await button('Delete resume').click();
  await page.waitForURL((url) => url.pathname === '/builder' && !url.search);
  assert.equal((await context.request.get(origin + `/api/matches/${first}`)).status(), 404);
  await page.goto(origin + `/builder?resume=${docx._id}`);
  await button('Delete resume').click();
  await page.waitForURL((url) => url.pathname === '/builder' && !url.search);
  await page.goto(origin + '/history');
  await visible(text('No saved analyses'));
  if (process.env.BROWSER_TEST_MONGO_URI) {
    const { id: ownerId, email } = await (await context.request.get(origin + '/api/auth/me')).json();
    assert.match(email, /^kai\.demo\.[a-f0-9]+@example\.test$/);
    const requireServer = createRequire(path.join(root, 'server/package.json'));
    const mongo = requireServer('mongoose');
    await mongo.connect(process.env.BROWSER_TEST_MONGO_URI, { dbName: process.env.BROWSER_TEST_MONGO_DB || 'careercompanion' });
    try {
      const match = await requireServer('./models/History').create({
        userId: ownerId, jd: 'Synthetic legacy role', score: 72, matched: ['javascript'], missing: ['node.js'],
      });
      await page.reload();
      await visible(page.getByText(/Legacy keyword match/));
      await text('Synthetic legacy role').click();
      await visible(heading('Legacy keyword match'));
      await visible(text('72%'));
      await button('Delete analysis').click();
      await visible(text('No saved analyses'));
      console.log('Verified legacy keyword history rendering and deletion.');
      assert.equal(await requireServer('./models/History').countDocuments({ _id: match._id }), 0);
    } finally {
      await mongo.disconnect();
    }
  }
  const removed = await context.request.delete(origin + `/api/jds/${saved.id}`);
  assert.equal(removed.status(), 204);
  await button('Menu').click();
  await button('Sign out').click();
  await visible(heading('Welcome back'));
  assert.deepEqual(errors, []);
  assert.deepEqual(failedRequests, []);
  console.log('Browser journey passed, including both PDF contents, mobile layout, three axe scans, and deletion.');
} finally {
  await browser.close();
}
