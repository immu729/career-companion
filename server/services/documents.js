const path = require('node:path');
const { Worker } = require('node:worker_threads');
const { fail } = require('../utils/validation');

async function readDocument(file) {
  if (!file?.buffer.length) fail(400, 'FILE_REQUIRED', 'Choose a PDF or DOCX resume.');
  const ext = path.extname(file.originalname).toLowerCase();
  const pdf = file.buffer.subarray(0, 5).toString() === '%PDF-';
  const docx = file.buffer.subarray(0, 4).equals(Buffer.from([80, 75, 3, 4]));
  if ((ext !== '.pdf' || !pdf) && (ext !== '.docx' || !docx)) {
    fail(415, 'UNSUPPORTED_DOCUMENT', 'Upload a valid PDF or DOCX file with its original extension.');
  }
  const result = await new Promise((resolve) => {
    const worker = new Worker(path.join(__dirname, 'documentWorker.js'), {
      workerData: { buffer: file.buffer, ext },
      resourceLimits: { maxOldGenerationSizeMb: 128 },
    });
    const finish = (value) => {
      clearTimeout(timer);
      worker.terminate().catch(() => {});
      resolve(value);
    };
    const timer = setTimeout(() => finish({ code: 'DOCUMENT_TIMEOUT' }), 8000);
    worker.once('message', finish);
    worker.once('error', () => finish({ code: 'INVALID_DOCUMENT' }));
    worker.once('exit', () => finish({ code: 'INVALID_DOCUMENT' }));
  });
  const errors = {
    INVALID_DOCUMENT: 'The document is corrupted, encrypted, or not a readable resume. Open it locally and save a fresh copy.',
    DOCUMENT_TIMEOUT: 'Parsing timed out. Try a shorter, text-based document.',
    DOCUMENT_LIMIT: 'Use a resume with up to 20 pages and 35,000 extracted characters.',
    NO_TEXT: 'No selectable text was found. For a scan or image-only PDF, run OCR locally or upload a text-based PDF or DOCX.',
  };
  if (result.code) fail(422, result.code, errors[result.code]);
  return result;
}

module.exports = { readDocument };
