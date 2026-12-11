const { parentPort, workerData } = require('node:worker_threads');
const { createRequire } = require('node:module');
const { dirname, join } = require('node:path');
const yauzl = require('yauzl');
const { SaxesParser } = require('saxes');

class DocumentLimit extends Error {}

function readDocx(buffer) {
  return new Promise((resolve, reject) => {
    yauzl.fromBuffer(buffer, { lazyEntries: true, validateEntrySizes: true }, (error, zip) => {
      if (error) return reject(error);
      let bytes = 0;
      let document;
      const entries = new Set();
      zip.on('error', reject);
      zip.on('entry', (entry) => {
        bytes += entry.uncompressedSize;
        if (bytes > 20 * 1024 * 1024 || entries.size >= 250 || (entry.fileName === 'word/document.xml' && entry.uncompressedSize > 2 * 1024 * 1024)) {
          zip.close();
          return reject(new DocumentLimit());
        }
        if (entries.has(entry.fileName) || (entry.generalPurposeBitFlag & 1)) {
          zip.close();
          return reject(new Error('Invalid entries'));
        }
        entries.add(entry.fileName);
        if (entry.fileName !== 'word/document.xml') return zip.readEntry();
        zip.openReadStream(entry, (error, stream) => {
          if (error) return reject(error);
          const chunks = [];
          stream.on('data', (chunk) => chunks.push(chunk));
          stream.on('error', reject);
          stream.on('end', () => {
            document = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks));
            zip.readEntry();
          });
        });
      });
      zip.on('end', () => {
        if (document && entries.has('[Content_Types].xml')) resolve(document);
        else reject(new Error('Missing Word document'));
      });
      zip.readEntry();
    });
  });
}

function collectLines(text, page) {
  return text.split(/\r?\n/).flatMap((value, index) => {
    const line = value.replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ').trim();
    return line ? [{ text: line, line: index + 1, ...(page ? { page } : {}) }] : [];
  });
}

function wordLines(xml) {
  const lines = [];
  const paragraphs = [];
  let paragraph;
  let depth = 0;
  let readingText = false;
  const namespace = /^(?:http:\/\/schemas\.openxmlformats\.org\/wordprocessingml\/2006\/main|http:\/\/purl\.oclc\.org\/ooxml\/wordprocessingml\/main)$/;
  const parser = new SaxesParser({ xmlns: true });
  parser.on('doctype', () => { throw new Error('DOCTYPE unavailable'); });
  parser.on('opentag', (tag) => {
    if (++depth > 160) throw new DocumentLimit();
    if (!namespace.test(tag.uri)) return;
    if (tag.local === 'p') {
      paragraph = { text: '', bullet: false, heading: false };
      paragraphs.push(paragraph);
    }
    if (!paragraph) return;
    if (tag.local === 't') readingText = true;
    if (tag.local === 'numPr') paragraph.bullet = true;
    if (tag.local === 'pStyle' && Object.values(tag.attributes).some((attr) => attr.local === 'val' && /^heading/i.test(attr.value))) paragraph.heading = true;
    if (tag.local === 'br') paragraph.text += '\n';
    if (tag.local === 'tab') paragraph.text += ' ';
  });
  parser.on('text', (text) => { if (paragraph && readingText) paragraph.text += text; });
  parser.on('closetag', (tag) => {
    depth -= 1;
    if (!namespace.test(tag.uri)) return;
    if (tag.local === 't') readingText = false;
    if (tag.local === 'p') paragraph = undefined;
  });
  parser.write(xml).close();
  paragraphs.forEach(({ text, bullet, heading }, index) => {
    if (text.trim()) lines.push({
      line: index + 1, text: `${bullet ? '• ' : ''}${text.trim()}`, ...(heading ? { heading: true } : {}),
    });
  });
  return lines;
}

async function pdfLines(buffer, warnings) {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const pdfRoot = dirname(createRequire(__filename).resolve('pdfjs-dist/package.json'));
  const loading = getDocument({
    data: Uint8Array.from(buffer), verbosity: 0, isEvalSupported: false, useSystemFonts: false,
    standardFontDataUrl: join(pdfRoot, 'standard_fonts') + '/', maxImageSize: 16000000,
  });
  try {
    const pdf = await loading.promise;
    if (pdf.numPages > 20) throw new DocumentLimit();
    const lines = [];
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number);
      const content = await page.getTextContent();
      let text = '';
      let lastY;
      let lastEnd;
      for (const item of content.items) {
        if (!item.str && !item.hasEOL) continue;
        const [, , , , x, y] = item.transform;
        if (!text.endsWith('\n') && lastY !== undefined && Math.abs(lastY - y) > 2) text += '\n';
        else if (lastEnd !== undefined && x - lastEnd > 2 && !/[\s]$/.test(text)) text += ' ';
        text += item.str;
        if (item.hasEOL) text += '\n';
        lastEnd = x + item.width;
        lastY = y;
      }
      lines.push(...collectLines(text, number));
    }
    if (pdf.numPages > new Set(lines.map((line) => line.page)).size && lines.length) {
      warnings.push('Some PDF pages contain no selectable text. Review the extracted sections.');
    }
    warnings.push('PDF reading order follows embedded text. Check columns and section boundaries.');
    return lines;
  } finally {
    await loading.destroy();
  }
}

async function read() {
  const buffer = Buffer.from(workerData.buffer);
  const warnings = [];
  const lines = workerData.ext === '.pdf' ? await pdfLines(buffer, warnings) : wordLines(await readDocx(buffer));
  const full = lines.map((line) => line.text).join('\n');
  if (full.length > 35000 || lines.length > 700) throw new DocumentLimit();
  if ((full.match(/\p{L}/gu) || []).length < 5) return { code: 'NO_TEXT' };
  return { lines, warnings };
}

read().then((result) => parentPort.postMessage(result)).catch((error) => {
  parentPort.postMessage({ code: error instanceof DocumentLimit ? 'DOCUMENT_LIMIT' : 'INVALID_DOCUMENT' });
});
