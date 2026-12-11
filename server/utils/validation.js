const { Types } = require('mongoose');

function fail(status, code, message) {
  throw Object.assign(new Error(message), { status, code, public: true });
}

function string(value, field, { min = 0, max = 200 } = {}) {
  if (typeof value !== 'string' || value.trim().length < min || value.length > max) {
    fail(400, 'INVALID_INPUT', `${field} must contain ${min}–${max} characters.`);
  }
  return value.trim();
}

function id(value) {
  if (!Types.ObjectId.isValid(value) || typeof value !== 'string') {
    fail(400, 'INVALID_ID', 'Provide a valid record ID.');
  }
  return value;
}

function integer(value, name, fallback, max) {
  const parsed = value === undefined ? fallback : Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > max) {
    fail(400, 'INVALID_INPUT', `${name} must be between 1 and ${max}.`);
  }
  return parsed;
}

function found(value) {
  if (!value) fail(404, 'NOT_FOUND', 'This record could not be found.');
  return value;
}

module.exports = { fail, string, id, integer, found };
