const express = require('express');
const bcrypt = require('bcryptjs');
const { rateLimit } = require('express-rate-limit');
const User = require('../models/User');
const { auth, createSession, clearSession } = require('../middleware/auth');
const { fail, string } = require('../utils/validation');

const router = express.Router();
const HASH_FOR_UNKNOWN_ACCOUNT = '$2a$10$L2RypYLMVVrpTN.WZ/h0tutDlGsAX4oE.t3vjQUWGEYfsCVg6WP2W';
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 35, standardHeaders: 'draft-7', legacyHeaders: false,
  handler: () => fail(429, 'RATE_LIMITED', 'Too many sign-in attempts. Try again in 15 minutes.'),
});
const publicUser = (user) => ({ id: user._id, name: user.name, email: user.email, role: user.role });

function credentials(body = {}) {
  const email = string(body.email, 'Email', { min: 3, max: 254 }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'INVALID_EMAIL', 'Enter a valid email address.');
  const { password } = body;
  if (typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password) > 72) {
    fail(400, 'INVALID_PASSWORD', 'Use a password with at least 8 characters and at most 72 UTF-8 bytes.');
  }
  return { email, password };
}

router.post('/register', limiter, async (req, res) => {
  const { email, password } = credentials(req.body);
  const name = string(req.body.name ?? '', 'Name', { max: 100 });
  if (await User.exists({ email })) fail(409, 'EMAIL_EXISTS', 'This email is already registered.');
  const user = await User.create({ email, name, passwordHash: await bcrypt.hash(password, 12) });
  createSession(res, user);
  res.status(201).json({ user: publicUser(user) });
});

router.post('/login', limiter, async (req, res) => {
  const { email, password } = credentials(req.body);
  const user = await User.findOne({ email }).select('+passwordHash');
  const valid = await bcrypt.compare(password, user?.passwordHash || HASH_FOR_UNKNOWN_ACCOUNT);
  if (!valid || !user || user.disabled) fail(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
  createSession(res, user);
  res.json({ user: publicUser(user) });
});

router.get('/me', auth, (req, res) => res.json(req.user));
router.post('/logout', (_req, res) => {
  clearSession(res);
  res.status(204).end();
});

module.exports = router;
