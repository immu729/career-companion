const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { fail } = require('../utils/validation');

const cookieName = 'career_session';
const tokenOptions = { algorithm: 'HS256', issuer: 'career-companion', audience: 'career-client' };

function cookieSettings() {
  return { httpOnly: true, sameSite: 'strict', secure: process.env.COOKIE_SECURE === 'true', path: '/' };
}

function createSession(res, user) {
  const token = jwt.sign({ sub: String(user._id), sv: user.sessionVersion || 0 }, process.env.JWT_SECRET, {
    ...tokenOptions, expiresIn: '2h',
  });
  res.cookie(cookieName, token, { ...cookieSettings(), maxAge: 7200000 });
}

function clearSession(res) {
  res.clearCookie(cookieName, cookieSettings());
}

async function auth(req, _res, next) {
  const cookie = req.headers.cookie?.split(/;\s*/).find((entry) => entry.startsWith(`${cookieName}=`));
  const token = cookie?.slice(cookieName.length + 1);
  let claims;
  try {
    claims = jwt.verify(token, process.env.JWT_SECRET, {
      algorithms: [tokenOptions.algorithm], issuer: tokenOptions.issuer, audience: tokenOptions.audience,
    });
  } catch {
    fail(401, 'SESSION_REQUIRED', 'Sign in to continue. Your session may have expired.');
  }
  const user = await User.findById(claims.sub);
  if (!user || user.disabled || (user.sessionVersion || 0) !== claims.sv) {
    fail(401, 'SESSION_REQUIRED', 'Sign in to continue. This session is no longer active.');
  }
  req.user = { id: user._id, name: user.name, email: user.email, role: user.role };
  next();
}

module.exports = { auth, createSession, clearSession };
