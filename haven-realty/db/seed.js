require('dotenv').config();
const bcrypt = require('bcryptjs');
const { pool } = require('../src/db');

const USERS = [
  ['Ada Admin',   'admin@example.com',  'Admin123!', 'admin'],
  ['Maya Perera', 'agent@example.com',  'Agent123!', 'agent'],
  ['Leo Brandt',  'agent2@example.com', 'Agent123!', 'agent'],
  ['Sam Visitor', 'user@example.com',   'User123!',  'user'],
];

// title, listing_type, type, status, price, beds, baths, sqft, address, city, state, featured, agent index
const PROPS = [
  ['Sunlit craftsman with a deep porch', 'sale', 'house', 'active', 685000, 4, 2.5, 2450, '214 Alder Street', 'Portland', 'OR', true, 1],
  ['Loft above the old brewery district', 'rent', 'apartment', 'active', 2400, 1, 1, 880, '48 Mill Race Lane', 'Denver', 'CO', false, 2],
  ['Corner condo with skyline terrace', 'sale', 'condo', 'active', 512000, 2, 2, 1180, '900 Lakeshore Drive #14B', 'Chicago', 'IL', true, 1],
  ['Quiet townhouse near the greenbelt', 'sale', 'townhouse', 'active', 439000, 3, 2.5, 1620, '7 Cedar Court', 'Austin', 'TX', false, 2],
  ['Studio steps from the waterfront', 'rent', 'apartment', 'active', 1650, 0, 1, 520, '12 Harbor Row', 'Seattle', 'WA', false, 1],
  ['Mid-century ranch with a pool', 'sale', 'house', 'active', 799000, 4, 3, 2900, '3150 Palmetto Way', 'Miami', 'FL', true, 2],
  ['Two-acre lot with mountain views', 'sale', 'land', 'active', 215000, 0, 0, 87120, 'Ridge Road, Lot 9', 'Denver', 'CO', false, 1],
  ['Ground-floor retail on a busy corner', 'rent', 'commercial', 'active', 5800, 0, 1, 1900, '301 Congress Avenue', 'Austin', 'TX', false, 2],
  ['Family home with a garden studio', 'rent', 'house', 'active', 3900, 3, 2, 1850, '62 Willow Bend', 'Portland', 'OR', false, 1],
  ['Renovated two-bed by the market', 'sale', 'apartment', 'pending', 389000, 2, 1, 940, '55 Pike Place Alley', 'Seattle', 'WA', false, 2],
  ['Lakefront cottage, newly listed', 'sale', 'house', 'draft', 560000, 3, 2, 1500, '18 Shoreline Path', 'Chicago', 'IL', false, 1],
  ['Penthouse with private elevator', 'sale', 'condo', 'sold', 1250000, 3, 3.5, 2600, '1 Biscayne Tower PH', 'Miami', 'FL', false, 2],
];

(async () => {
  try {
    const ids = [];
    for (const [name, email, pw, role] of USERS) {
      const hash = await bcrypt.hash(pw, 10);
      const r = await pool.query(
        `INSERT INTO users (name, email, password_hash, role) VALUES ($1,$2,$3,$4)
         ON CONFLICT (email) DO UPDATE SET email = EXCLUDED.email RETURNING id`,
        [name, email, hash, role]
      );
      ids.push(r.rows[0].id);
    }
    const { rows } = await pool.query('SELECT COUNT(*)::int AS n FROM properties');
    if (rows[0].n === 0) {
      for (const p of PROPS) {
        await pool.query(
          `INSERT INTO properties
           (title, listing_type, type, status, price, bedrooms, bathrooms, area_sqft, address, city, state, featured, agent_id, description)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
          [p[0], p[1], p[2], p[3], p[4], p[5], p[6], p[7], p[8], p[9], p[10], p[11], ids[p[12]],
           'A well-kept property in a sought-after neighbourhood, close to transit, schools and everyday shops. Contact the listing agent to arrange a viewing.']
        );
      }
      console.log(`Seeded ${PROPS.length} properties.`);
    } else {
      console.log('Properties already exist, skipping sample listings.');
    }
    console.log('Demo accounts:\n  admin@example.com / Admin123!\n  agent@example.com / Agent123!\n  user@example.com  / User123!');
  } catch (err) {
    console.error('Seeding failed:', err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
