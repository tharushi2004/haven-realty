const router = require('express').Router();
const { pool } = require('../db');
const { wrap, optionalAuth, requireRole } = require('../auth');

const TYPES = ['house', 'apartment', 'condo', 'townhouse', 'land', 'commercial'];
const LISTING_TYPES = ['sale', 'rent'];
const STATUSES = ['active', 'pending', 'sold', 'rented', 'draft'];

const SORTS = {
  featured: 'p.featured DESC, p.created_at DESC',
  newest: 'p.created_at DESC',
  price_asc: 'p.price ASC, p.id',
  price_desc: 'p.price DESC, p.id',
  area_desc: 'p.area_sqft DESC NULLS LAST, p.id',
};

const BASE_SELECT = `SELECT p.*, u.name AS agent_name FROM properties p LEFT JOIN users u ON u.id = p.agent_id`;

// ---------- validation ----------
const str = (v) => String(v ?? '').trim();
const num = (v) => (v === '' || v === null || v === undefined ? null : Number(v));

function validate(b) {
  const errors = {};
  const v = {};

  v.title = str(b.title);
  if (v.title.length < 3 || v.title.length > 150) errors.title = 'Title must be 3–150 characters.';

  v.description = str(b.description).slice(0, 5000);

  v.price = num(b.price);
  if (v.price === null || !Number.isFinite(v.price) || v.price < 0 || v.price > 1e10) errors.price = 'Enter a valid price.';

  v.listing_type = str(b.listing_type) || 'sale';
  if (!LISTING_TYPES.includes(v.listing_type)) errors.listing_type = 'Choose sale or rent.';

  v.type = str(b.type);
  if (!TYPES.includes(v.type)) errors.type = 'Choose a property type.';

  v.status = str(b.status) || 'active';
  if (!STATUSES.includes(v.status)) errors.status = 'Choose a valid status.';

  v.bedrooms = num(b.bedrooms) ?? 0;
  if (!Number.isInteger(v.bedrooms) || v.bedrooms < 0 || v.bedrooms > 50) errors.bedrooms = 'Enter a whole number from 0 to 50.';

  v.bathrooms = num(b.bathrooms) ?? 0;
  if (!Number.isFinite(v.bathrooms) || v.bathrooms < 0 || v.bathrooms > 50 || (v.bathrooms * 2) % 1 !== 0) errors.bathrooms = 'Use whole or half numbers (e.g. 2 or 2.5).';

  v.area_sqft = num(b.area_sqft);
  if (v.area_sqft !== null && (!Number.isInteger(v.area_sqft) || v.area_sqft < 0 || v.area_sqft > 100000000)) errors.area_sqft = 'Enter a whole number.';

  v.address = str(b.address);
  if (!v.address || v.address.length > 200) errors.address = 'Enter the street address.';
  v.city = str(b.city);
  if (!v.city || v.city.length > 100) errors.city = 'Enter the city.';
  v.state = str(b.state).slice(0, 50);

  v.image_url = str(b.image_url) || null;
  if (v.image_url) {
    try {
      const u = new URL(v.image_url);
      if (!['http:', 'https:'].includes(u.protocol)) throw new Error();
    } catch { errors.image_url = 'Enter a full web address starting with http:// or https://.'; }
  }

  v.featured = b.featured === true || b.featured === 'true' || b.featured === 'on';
  return { v, errors };
}

const invalid = (res, errors) =>
  res.status(400).json({ error: 'Please check the highlighted fields.', details: errors });

const canManage = (user, property) =>
  user && (user.role === 'admin' || (user.role === 'agent' && property.agent_id === user.id));

// ---------- list + filter ----------
router.get('/', optionalAuth, wrap(async (req, res) => {
  const q = req.query;
  const where = [];
  const params = [];
  const add = (sql, value) => { params.push(value); where.push(sql.replaceAll('?', `$${params.length}`)); };

  if (q.manage === '1') {
    if (!req.user || !['admin', 'agent'].includes(req.user.role)) {
      return res.status(403).json({ error: 'You do not have permission to do that.' });
    }
    if (req.user.role === 'agent') add('p.agent_id = ?', req.user.id);
    if (STATUSES.includes(q.status)) add('p.status = ?', q.status);
  } else {
    where.push("p.status = 'active'");
  }

  if (q.q && String(q.q).trim()) {
    const like = `%${String(q.q).trim().replace(/[\\%_]/g, '\\$&')}%`;
    add('(p.title ILIKE ? OR p.address ILIKE ? OR p.city ILIKE ?)', like);
  }
  if (q.city) add('lower(p.city) = lower(?)', String(q.city));
  if (TYPES.includes(q.type)) add('p.type = ?', q.type);
  if (LISTING_TYPES.includes(q.listing_type)) add('p.listing_type = ?', q.listing_type);
  if (q.min_price !== undefined && q.min_price !== '' && Number.isFinite(+q.min_price)) add('p.price >= ?', +q.min_price);
  if (q.max_price !== undefined && q.max_price !== '' && Number.isFinite(+q.max_price)) add('p.price <= ?', +q.max_price);
  if (q.beds !== undefined && q.beds !== '' && Number.isFinite(+q.beds)) add('p.bedrooms >= ?', +q.beds);
  if (q.baths !== undefined && q.baths !== '' && Number.isFinite(+q.baths)) add('p.bathrooms >= ?', +q.baths);

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const orderSql = SORTS[q.sort] || (q.manage === '1' ? SORTS.newest : SORTS.featured);
  const limit = Math.min(Math.max(parseInt(q.limit, 10) || 9, 1), 50);
  const page = Math.max(parseInt(q.page, 10) || 1, 1);

  const total = (await pool.query(`SELECT COUNT(*)::int AS n FROM properties p ${whereSql}`, params)).rows[0].n;
  const { rows } = await pool.query(
    `${BASE_SELECT} ${whereSql} ORDER BY ${orderSql} LIMIT ${limit} OFFSET ${(page - 1) * limit}`, params);

  res.json({ items: rows, total, page, pages: Math.max(Math.ceil(total / limit), 1) });
}));

// Distinct cities for the filter dropdown
router.get('/cities', wrap(async (_req, res) => {
  const { rows } = await pool.query(
    `SELECT DISTINCT city FROM properties WHERE status = 'active' ORDER BY city`);
  res.json(rows.map((r) => r.city));
}));

// ---------- read one ----------
router.get('/:id(\\d+)', optionalAuth, wrap(async (req, res) => {
  const { rows } = await pool.query(`${BASE_SELECT} WHERE p.id = $1`, [req.params.id]);
  const property = rows[0];
  if (!property || (property.status === 'draft' && !canManage(req.user, property))) {
    return res.status(404).json({ error: 'That property could not be found.' });
  }
  res.json({ ...property, can_edit: !!canManage(req.user, property) });
}));

// ---------- create ----------
router.post('/', requireRole('admin', 'agent'), wrap(async (req, res) => {
  const { v, errors } = validate(req.body);
  if (Object.keys(errors).length) return invalid(res, errors);

  let agentId = req.user.id;
  if (req.user.role === 'admin' && req.body.agent_id) {
    const a = await pool.query(`SELECT id FROM users WHERE id = $1 AND role IN ('admin','agent')`, [req.body.agent_id]);
    if (!a.rows[0]) return invalid(res, { agent_id: 'Choose an agent or admin.' });
    agentId = a.rows[0].id;
  }

  const { rows } = await pool.query(
    `INSERT INTO properties
     (title, description, price, listing_type, type, status, bedrooms, bathrooms, area_sqft,
      address, city, state, image_url, featured, agent_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING *`,
    [v.title, v.description, v.price, v.listing_type, v.type, v.status, v.bedrooms, v.bathrooms,
     v.area_sqft, v.address, v.city, v.state, v.image_url, v.featured, agentId]);
  res.status(201).json(rows[0]);
}));

// ---------- update ----------
router.put('/:id(\\d+)', requireRole('admin', 'agent'), wrap(async (req, res) => {
  const existing = (await pool.query('SELECT * FROM properties WHERE id = $1', [req.params.id])).rows[0];
  if (!existing) return res.status(404).json({ error: 'That property could not be found.' });
  if (!canManage(req.user, existing)) return res.status(403).json({ error: 'You can only edit your own listings.' });

  const { v, errors } = validate(req.body);
  if (Object.keys(errors).length) return invalid(res, errors);

  let agentId = existing.agent_id;
  if (req.user.role === 'admin' && req.body.agent_id) {
    const a = await pool.query(`SELECT id FROM users WHERE id = $1 AND role IN ('admin','agent')`, [req.body.agent_id]);
    if (!a.rows[0]) return invalid(res, { agent_id: 'Choose an agent or admin.' });
    agentId = a.rows[0].id;
  }

  const { rows } = await pool.query(
    `UPDATE properties SET title=$1, description=$2, price=$3, listing_type=$4, type=$5, status=$6,
       bedrooms=$7, bathrooms=$8, area_sqft=$9, address=$10, city=$11, state=$12, image_url=$13,
       featured=$14, agent_id=$15, updated_at=now()
     WHERE id=$16 RETURNING *`,
    [v.title, v.description, v.price, v.listing_type, v.type, v.status, v.bedrooms, v.bathrooms,
     v.area_sqft, v.address, v.city, v.state, v.image_url, v.featured, agentId, req.params.id]);
  res.json(rows[0]);
}));

// ---------- delete ----------
router.delete('/:id(\\d+)', requireRole('admin', 'agent'), wrap(async (req, res) => {
  const existing = (await pool.query('SELECT id, agent_id FROM properties WHERE id = $1', [req.params.id])).rows[0];
  if (!existing) return res.status(404).json({ error: 'That property could not be found.' });
  if (!canManage(req.user, existing)) return res.status(403).json({ error: 'You can only delete your own listings.' });
  await pool.query('DELETE FROM properties WHERE id = $1', [req.params.id]);
  res.status(204).end();
}));

// ---------- send an inquiry (open to visitors; signed-in users are linked) ----------
router.post('/:id(\\d+)/inquiries', optionalAuth, wrap(async (req, res) => {
  const name = str(req.body.name);
  const email = str(req.body.email).toLowerCase();
  const message = str(req.body.message);
  const details = {};
  if (name.length < 2 || name.length > 100) details.name = 'Enter your name.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) details.email = 'Enter a valid email address.';
  if (message.length < 5 || message.length > 2000) details.message = 'Write a message (5–2000 characters).';
  if (Object.keys(details).length) return invalid(res, details);

  const p = (await pool.query('SELECT id, status FROM properties WHERE id = $1', [req.params.id])).rows[0];
  if (!p || p.status === 'draft') return res.status(404).json({ error: 'That property could not be found.' });

  await pool.query(
    'INSERT INTO inquiries (property_id, user_id, name, email, message) VALUES ($1,$2,$3,$4,$5)',
    [p.id, req.user?.id || null, name, email, message]);
  res.status(201).json({ ok: true });
}));

module.exports = router;
