const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { pool } = require('../db');
const { wrap, sign, requireAuth } = require('../auth');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

router.post('/register', wrap(async (req, res) => {
  const name = String(req.body.name || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  const details = {};
  if (name.length < 2 || name.length > 100) details.name = 'Enter your name (2–100 characters).';
  if (!EMAIL_RE.test(email)) details.email = 'Enter a valid email address.';
  if (password.length < 8) details.password = 'Use at least 8 characters.';
  if (Object.keys(details).length) return res.status(400).json({ error: 'Please check the highlighted fields.', details });

  try {
    const hash = await bcrypt.hash(password, 10);
    // Public sign-up always creates a basic "user". Admins promote people to agent/admin.
    const { rows } = await pool.query(
      `INSERT INTO users (name, email, password_hash, role) VALUES ($1,$2,$3,'user')
       RETURNING id, name, email, role`, [name, email, hash]);
    res.status(201).json({ token: sign(rows[0]), user: rows[0] });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'An account with that email already exists.', details: { email: 'Already in use.' } });
    throw err;
  }
}));

router.post('/login', wrap(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  const { rows } = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
  const user = rows[0];
  const ok = user && (await bcrypt.compare(password, user.password_hash));
  if (!ok) return res.status(401).json({ error: 'Email or password is incorrect.' });
  const { password_hash, ...safe } = user;
  res.json({ token: sign(safe), user: { id: safe.id, name: safe.name, email: safe.email, role: safe.role } });
}));

router.get('/me', requireAuth, (req, res) => res.json({ user: req.user }));

module.exports = router;
