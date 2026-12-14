require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { pool } = require('../src/db');

(async () => {
  try {
    await pool.query(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
    console.log('Schema is ready.');
  } catch (err) {
    console.error('Could not create schema:', err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
