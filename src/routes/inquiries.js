const router = require('express').Router();
const { pool } = require('../db');
const { wrap, requireRole } = require('../auth');

// Admins see every inquiry; agents see inquiries on their own listings.
router.get('/', requireRole('admin', 'agent'), wrap(async (req, res) => {
  const params = [];
  let where = '';
  if (req.user.role === 'agent') { params.push(req.user.id); where = 'WHERE p.agent_id = $1'; }
  const { rows } = await pool.query(
    `SELECT i.*, p.title AS property_title
     FROM inquiries i JOIN properties p ON p.id = i.property_id
     ${where} ORDER BY i.created_at DESC LIMIT 200`, params);
  res.json(rows);
}));

router.delete('/:id(\\d+)', requireRole('admin', 'agent'), wrap(async (req, res) => {
  const { rows } = await pool.query(
    `SELECT i.id, p.agent_id FROM inquiries i JOIN properties p ON p.id = i.property_id WHERE i.id = $1`,
    [req.params.id]);
  if (!rows[0]) return res.status(404).json({ error: 'That inquiry could not be found.' });
  if (req.user.role === 'agent' && rows[0].agent_id !== req.user.id) {
    return res.status(403).json({ error: 'You can only manage inquiries on your own listings.' });
  }
  await pool.query('DELETE FROM inquiries WHERE id = $1', [req.params.id]);
  res.status(204).end();
}));

module.exports = router;
