const path = require('node:path');
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');
const PDFDocument = require('node:module').createRequire(path.join(__dirname, '../server/package.json'))('pdfkit');
const { finished } = require('node:stream/promises');
const demo = require('./fixtures/demo.json');

const output = path.resolve(process.argv[2] || path.join(__dirname, 'fixtures'));
const labels = {
  summary: 'Summary', skills: 'Technical Skills', experience: 'Experience',
  projects: 'Projects', education: 'Education', certifications: 'Certifications',
};
fs.mkdirSync(output, { recursive: true });

async function generate(filename, write) {
  const doc = new PDFDocument({ margin: 52 });
  const stream = fs.createWriteStream(path.join(output, filename));
  doc.pipe(stream);
  write(doc);
  doc.end();
  await finished(stream);
}

async function main() {
  await generate('kai-sen-resume.pdf', (doc) => {
    doc.font('Helvetica-Bold').fontSize(24).text(demo.name);
    doc.font('Helvetica').fontSize(11).text(demo.email).text(demo.phone);
    for (const [key, title] of Object.entries(labels)) {
      if (!demo.sections[key]) continue;
      doc.moveDown().font('Helvetica-Bold').fontSize(12).text(title);
      doc.font('Helvetica').fontSize(11).text(demo.sections[key]);
    }
  });
  await generate('image-only.pdf', (doc) => {
    doc.image(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR4kAAAAASUVORK5CYII=', 'base64'), 50, 50, { width: 300, height: 200 });
  });
  const result = spawnSync(process.env.PYTHON || 'python3', [path.join(__dirname, 'generate_docx.py'), output], { stdio: 'inherit' });
  if (result.status !== 0) throw new Error('DOCX fixture generation failed.');
}
main().catch((error) => { console.error(error.message); process.exitCode = 1; });
