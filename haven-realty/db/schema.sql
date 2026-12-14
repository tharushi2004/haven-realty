CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  name          VARCHAR(100) NOT NULL,
  email         VARCHAR(255) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role          VARCHAR(10) NOT NULL DEFAULT 'user' CHECK (role IN ('admin', 'agent', 'user')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS properties (
  id           SERIAL PRIMARY KEY,
  title        VARCHAR(150) NOT NULL,
  description  TEXT NOT NULL DEFAULT '',
  price        NUMERIC(14,2) NOT NULL CHECK (price >= 0),
  listing_type VARCHAR(10) NOT NULL CHECK (listing_type IN ('sale', 'rent')),
  type         VARCHAR(20) NOT NULL CHECK (type IN ('house','apartment','condo','townhouse','land','commercial')),
  status       VARCHAR(10) NOT NULL DEFAULT 'active' CHECK (status IN ('active','pending','sold','rented','draft')),
  bedrooms     INTEGER NOT NULL DEFAULT 0 CHECK (bedrooms >= 0),
  bathrooms    NUMERIC(3,1) NOT NULL DEFAULT 0 CHECK (bathrooms >= 0),
  area_sqft    INTEGER CHECK (area_sqft IS NULL OR area_sqft >= 0),
  address      VARCHAR(200) NOT NULL,
  city         VARCHAR(100) NOT NULL,
  state        VARCHAR(50)  NOT NULL DEFAULT '',
  image_url    TEXT,
  featured     BOOLEAN NOT NULL DEFAULT false,
  agent_id     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS favorites (
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  property_id INTEGER NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, property_id)
);

CREATE TABLE IF NOT EXISTS inquiries (
  id          SERIAL PRIMARY KEY,
  property_id INTEGER NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  user_id     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  name        VARCHAR(100) NOT NULL,
  email       VARCHAR(255) NOT NULL,
  message     TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_properties_status   ON properties (status);
CREATE INDEX IF NOT EXISTS idx_properties_city     ON properties (lower(city));
CREATE INDEX IF NOT EXISTS idx_properties_price    ON properties (price);
CREATE INDEX IF NOT EXISTS idx_properties_agent    ON properties (agent_id);
CREATE INDEX IF NOT EXISTS idx_properties_type     ON properties (type, listing_type);
CREATE INDEX IF NOT EXISTS idx_inquiries_property  ON inquiries (property_id);
