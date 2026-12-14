const { Pool, types } = require('pg');

// Return NUMERIC and BIGINT as JS numbers instead of strings.
types.setTypeParser(1700, parseFloat);
types.setTypeParser(20, (v) => parseInt(v, 10));

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
pool.on('error', (err) => console.error('Unexpected PostgreSQL error:', err.message));

module.exports = { pool };
