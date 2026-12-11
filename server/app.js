const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const mongoose = require('mongoose');
const fs = require('node:fs');
const path = require('node:path');
const { fail } = require('./utils/validation');
const { getSkills } = require('./utils/skillsCache');
const nlp = require('./services/nlp');
const career = require('./routes/career');

function createApp({ staticDirectory = path.join(__dirname, '..', 'client', 'dist') } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', Number(process.env.TRUST_PROXY || 0));
  const origins = new Set((process.env.CORS_ORIGINS || 'http://localhost:3000,http://localhost:5173').split(',').map((value) => value.trim()).filter(Boolean));
  const secure = process.env.COOKIE_SECURE === 'true';
  app.use(helmet({
    strictTransportSecurity: secure ? undefined : false,
    contentSecurityPolicy: {
      directives: {
        'upgrade-insecure-requests': secure ? [] : null,
        'style-src': ["'self'", "'unsafe-inline'"],
        'img-src': ["'self'", 'data:', 'blob:'],
      },
    },
  }));
  app.use(cors({ origin: (origin, callback) => callback(null, Boolean(origin && origins.has(origin))), credentials: true }));
  app.use((req, res, next) => {
    const origin = req.get('Origin');
    const destination = req.protocol + '://' + req.get('host');
    const sameOrigin = req.get('Sec-Fetch-Site') === 'same-origin';
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && origin && origin !== destination && !origins.has(origin) && !sameOrigin) {
      fail(403, 'ORIGIN_REJECTED', 'This request origin is not permitted.');
    }
    if (req.path.startsWith('/api/') || !['GET', 'HEAD'].includes(req.method)) res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.use(express.json({ limit: '160kb' }));
  app.use((req, _res, next) => {
    req.body ??= {};
    if (typeof req.body !== 'object' || Array.isArray(req.body)) fail(400, 'INVALID_BODY', 'Provide a JSON object.');
    next();
  });

  const api = express.Router();
  api.use((_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
  api.get('/', (_req, res) => res.json({ ok: true, name: 'Career Companion', skillsLoaded: getSkills().length }));
  api.get('/health', async (_req, res) => {
    const database = mongoose.connection.readyState === 1;
    const model = await nlp.health();
    res.status(database ? 200 : 503).json({ ready: database, database, model, skillsLoaded: getSkills().length });
  });
  for (const name of ['auth', 'skills', 'admin']) api.use(`/${name}`, require(`./routes/${name}`));
  api.use((req, res, next) => {
    if (/^\/(?:resumes|parse-resume|score-match|suggest|tailor-resume|history|matches|jds|catalog|dashboard|demo)(?:\/|$)/.test(req.path)) {
      return career(req, res, next);
    }
    next();
  });
  app.use('/api', api, (_req, _res) => fail(404, 'NOT_FOUND', 'This API route could not be found.'));
  app.post('/admin/login', (_req, _res) => fail(410, 'ADMIN_LOGIN_MOVED', 'Sign in with your promoted account.'));
  app.use((req, res, next) => {
    if (/^\/(?:auth|skills|parse-resume|score-match|suggest|tailor-resume|history)(?:\/|$)/.test(req.path) &&
        (req.method !== 'GET' || !req.accepts('html') || req.get('Accept') !== undefined && !req.get('Accept').includes('text/html'))) {
      return api(req, res, next);
    }
    next();
  });
  if (staticDirectory && fs.existsSync(path.join(staticDirectory, 'index.html'))) {
    app.use(express.static(staticDirectory, { index: false }));
    app.get(/.*/, (req, res, next) => {
      if (!req.accepts('html') || /\.[a-z0-9]+$/i.test(req.path)) return next();
      res.sendFile(path.join(staticDirectory, 'index.html'));
    });
  }
  app.use((_req, _res) => fail(404, 'NOT_FOUND', 'This route could not be found.'));
  app.use((error, _req, res, next) => {
    if (res.headersSent) return next(error);
    if (error.public) return res.status(error.status).json({ error: { code: error.code, message: error.message } });
    if (error.code === 11000) return res.status(409).json({ error: { code: 'DUPLICATE_RECORD', message: 'A matching record already exists.' } });
    if (error.code === 'LIMIT_FILE_SIZE' || error.type === 'entity.too.large') {
      return res.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'Upload PDF or DOCX files up to 5 MB and keep text input within its limit.' } });
    }
    if (error.name === 'MulterError' || error.type === 'entity.parse.failed' || error.status === 400) {
      return res.status(400).json({ error: { code: 'INVALID_REQUEST', message: 'Provide a valid request with the expected fields.' } });
    }
    const unavailable = /Mongo(?:ServerSelection|Network|NotConnected|TopologyClosed)/.test(error.name);
    return res.status(unavailable ? 503 : 500).json({
      error: { code: unavailable ? 'DATABASE_UNAVAILABLE' : 'INTERNAL_ERROR', message: unavailable ? 'The database is temporarily unavailable.' : 'Something went wrong. Try again.' },
    });
  });
  return app;
}

module.exports = { createApp };
