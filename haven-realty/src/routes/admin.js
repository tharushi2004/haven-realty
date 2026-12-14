const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { pool } = require('../db');
const { wrap, requireRole } = require('../auth');

const ROLES = ['admin', 'agent', 'user'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

router.use(requireRole('admin'));

router.get('/users', wrap(async (req, res) => {
  const where = [];
  const params = [];
  if (req.query.q && String(req.query.q).trim()) {
    params.push(`%${String(req.query.q).trim().replace(/[\\%_]/g, '\\$&')}%`);
    where.push(`(u.name ILIKE $${params.length} OR u.email ILIKE $${params.length})`);
  }
  if (ROLES.includes(req.query.role)) { params.push(req.query.role); where.push(`u.role = $${params.length}`); }
  const { rows } = await pool.query(
    `SELECT u.id, u.name, u.email, u.role, u.created_at,
            (SELECT COUNT(*)::int FROM properties p WHERE p.agent_id = u.id) AS listings
     FROM users u ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY u.created_at DESC LIMIT 200`, params);
  res.json(rows);
}));

router.post('/users', wrap(async (req, res) => {
  const name = String(req.body.name || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  const role = String(req.body.role || 'user');
  const details = {};
  if (name.length < 2 || name.length > 100) details.name = 'Enter a name (2–100 characters).';
  if (!EMAIL_RE.test(email)) details.email = 'Enter a valid email address.';
  if (password.length < 8) details.password = 'Use at least 8 characters.';
  if (!ROLES.includes(role)) details.role = 'Choose a role.';
  if (Object.keys(details).length) return res.status(400).json({ error: 'Please check the highlighted fields.', details });
  try {
    const { rows } = await pool.query(
      `INSERT INTO users (name, email, password_hash, role) VALUES ($1,$2,$3,$4)
       RETURNING id, name, email, role, created_at`, [name, email, await bcrypt.hash(password, 10), role]);
    res.status(201).json(rows[0]);
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'An account with that email already exists.', details: { email: 'Already in use.' } });
    throw err;
  }
}));

router.patch('/users/:id(\\d+)', wrap(async (req, res) => {
  const id = Number(req.params.id);
  const { role, name } = req.body;
  if (role !== undefined) {
    if (!ROLES.includes(role)) return res.status(400).json({ error: 'Choose a valid role.' });
    if (id === req.user.id && role !== 'admin') {
      return res.status(400).json({ error: "You can't remove your own admin access." });
    }
  }
  if (name !== undefined && (String(name).trim().length < 2 || String(name).trim().length > 100)) {
    return res.status(400).json({ error: 'Enter a name (2–100 characters).' });
  }
  const { rows } = await pool.query(
    `UPDATE users SET role = COALESCE($1, role), name = COALESCE($2, name)
     WHERE id = $3 RETURNING id, name, email, role, created_at`,
    [role ?? null, name !== undefined ? String(name).trim() : null, id]);
  if (!rows[0]) return res.status(404).json({ error: 'That user could not be found.' });
  res.json(rows[0]);
}));

router.delete('/users/:id(\\d+)', wrap(async (req, res) => {
  const id = Number(req.params.id);
  if (id === req.user.id) return res.status(400).json({ error: "You can't delete your own account." });
  const { rowCount } = await pool.query('DELETE FROM users WHERE id = $1', [id]);
  if (!rowCount) return res.status(404).json({ error: 'That user could not be found.' });
  res.status(204).end();
}));

module.exports = router;
