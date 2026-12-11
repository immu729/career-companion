const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '.env'), quiet: true });

async function start() {
  const connectDB = require('./config/db');
  const { loadSkills } = require('./utils/skillsCache');
  const { createApp } = require('./app');
  if ((process.env.JWT_SECRET || '').length < 32) throw new Error('Set JWT_SECRET to at least 32 characters');
  await connectDB();
  await loadSkills();
  const port = Number(process.env.PORT || 5050);
  createApp().listen(port, '0.0.0.0', () => console.log(`Career Companion API listening on ${port}`));
}

if (require.main === module) {
  start().catch((error) => {
    console.error(/^Set /.test(error.message) ? error.message : 'Startup failed. Check database availability and service settings.');
    process.exit(1);
  });
}

module.exports = { start };
