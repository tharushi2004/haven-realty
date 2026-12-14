const router = require('express').Router();
const { pool } = require('../db');
const { wrap, requireAuth } = require('../auth');

router.use(requireAuth);

router.get('/ids', wrap(async (req, res) => {
  const { rows } = await pool.query('SELECT property_id FROM favorites WHERE user_id = $1', [req.user.id]);
  res.json(rows.map((r) => r.property_id));
}));

router.get('/', wrap(async (req, res) => {
  const { rows } = await pool.query(
    `SELECT p.*, u.name AS agent_name
     FROM favorites f JOIN properties p ON p.id = f.property_id
     LEFT JOIN users u ON u.id = p.agent_id
     WHERE f.user_id = $1 AND p.status <> 'draft' ORDER BY f.created_at DESC`, [req.user.id]);
  res.json(rows);
}));

router.put('/:propertyId(\\d+)', wrap(async (req, res) => {
  try {
    await pool.query(
      'INSERT INTO favorites (user_id, property_id) VALUES ($1,$2) ON CONFLICT DO NOTHING',
      [req.user.id, req.params.propertyId]);
    res.status(204).end();
  } catch (err) {
    if (err.code === '23503') return res.status(404).json({ error: 'That property could not be found.' });
    throw err;
  }
}));

router.delete('/:propertyId(\\d+)', wrap(async (req, res) => {
  await pool.query('DELETE FROM favorites WHERE user_id = $1 AND property_id = $2', [req.user.id, req.params.propertyId]);
  res.status(204).end();
}));

module.exports = router;
