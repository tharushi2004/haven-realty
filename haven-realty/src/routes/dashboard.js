const router = require('express').Router();
const { pool } = require('../db');
const { wrap, requireRole } = require('../auth');

// Overview numbers. Admins see everything; agents see only their own listings.
router.get('/stats', requireRole('admin', 'agent'), wrap(async (req, res) => {
  const admin = req.user.role === 'admin';
  const params = admin ? [] : [req.user.id];
  const own = admin ? '' : 'WHERE agent_id = $1';
  const ownJoin = admin ? '' : 'WHERE p.agent_id = $1';

  const byStatus = await pool.query(`SELECT status, COUNT(*)::int AS n FROM properties ${own} GROUP BY status`, params);
  const listings = { total: 0, active: 0, pending: 0, sold: 0, rented: 0, draft: 0 };
  byStatus.rows.forEach((r) => { listings[r.status] = r.n; listings.total += r.n; });

  const value = await pool.query(
    `SELECT COALESCE(SUM(price),0) AS v FROM properties
     WHERE status = 'active' AND listing_type = 'sale' ${admin ? '' : 'AND agent_id = $1'}`, params);

  const inq = await pool.query(
    `SELECT COUNT(*)::int AS n FROM inquiries i JOIN properties p ON p.id = i.property_id ${ownJoin}`, params);

  const recent = await pool.query(
    `SELECT i.id, i.name, i.message, i.created_at, p.id AS property_id, p.title AS property_title
     FROM inquiries i JOIN properties p ON p.id = i.property_id ${ownJoin}
     ORDER BY i.created_at DESC LIMIT 5`, params);

  const out = { listings, active_value: value.rows[0].v, inquiries: inq.rows[0].n, recent: recent.rows };

  if (admin) {
    const u = await pool.query('SELECT role, COUNT(*)::int AS n FROM users GROUP BY role');
    out.users = { admin: 0, agent: 0, user: 0, total: 0 };
    u.rows.forEach((r) => { out.users[r.role] = r.n; out.users.total += r.n; });
  }
  res.json(out);
}));

module.exports = router;
