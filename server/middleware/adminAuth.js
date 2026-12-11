const { auth } = require('./auth');
const { fail } = require('../utils/validation');

module.exports = [auth, (req, _res, next) => {
  if (req.user.role !== 'admin') fail(403, 'ADMIN_REQUIRED', 'Administrator access is required.');
  next();
}];
