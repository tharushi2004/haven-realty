const jwt = require('jsonwebtoken');
const { pool } = require('./db');

const SECRET = process.env.JWT_SECRET;
if (!SECRET || SECRET.length < 16) {
  console.error('JWT_SECRET is missing or too short. Set it in your .env file.');
  process.exit(1);
}

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const sign = (user) => jwt.sign({ id: user.id }, SECRET, { expiresIn: '7d' });

// Loads the current user from the database on every request, so role changes
// and deletions take effect immediately instead of waiting for the token to expire.
const optionalAuth = wrap(async (req, _res, next) => {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) {
    try {
      const { id } = jwt.verify(header.slice(7), SECRET);
      const { rows } = await pool.query('SELECT id, name, email, role FROM users WHERE id = $1', [id]);
      if (rows[0]) req.user = rows[0];
    } catch { /* invalid or expired token: treat as signed out */ }
  }
  next();
});

const requireAuth = (req, res, next) =>
  optionalAuth(req, res, (err) => {
    if (err) return next(err);
    if (!req.user) return res.status(401).json({ error: 'Please sign in to continue.' });
    next();
  });

const requireRole = (...roles) => (req, res, next) =>
  requireAuth(req, res, (err) => {
    if (err) return next(err);
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'You do not have permission to do that.' });
    }
    next();
  });

module.exports = { wrap, sign, optionalAuth, requireAuth, requireRole };
