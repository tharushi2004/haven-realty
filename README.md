# Haven Realty

Real estate listings with an admin dashboard. Node.js + Express + PostgreSQL, with a no-build-step frontend (plain JavaScript, served by Express).

## Quick start

Requires Node 18+ and PostgreSQL 13+ (or Docker).

```bash
# 1. Database 
docker compose up -d

# 2. Install and configure
npm install
cp .env.example .env        

# 3. Create tables and load demo data
npm run db:setup

# 4. Run
npm start                   # http://localhost:3000
```

## Roles

| Capability                          | Visitor | User | Agent        | Admin |
|-------------------------------------|:-------:|:----:|:------------:|:-----:|
| Browse, filter, view active listings | yes    | yes  | yes          | yes   |
| Send an inquiry                      | yes    | yes  | yes          | yes   |
| Save favourites                      |        | yes  | yes          | yes   |
| Create listings                      |        |      | yes          | yes   |
| Edit / delete listings               |        |      | own only     | all   |
| See draft listings                   |        |      | own only     | all   |
| View / delete inquiries              |        |      | own listings | all   |
| Dashboard overview                   |        |      | own numbers  | all   |
| Manage users and roles               |        |      |              | yes   |

Public sign-up always creates a "user". Admins promote people to agent or admin on the Users tab. Roles are checked on the server for every request (the user is re-read from the database each time), so a demotion or deletion takes effect immediately.

## Filtering

`GET /api/properties` accepts: `q` (title/address/city), `listing_type` (sale|rent), `type`, `city`, `min_price`, `max_price`, `beds` (minimum), `baths` (minimum), `sort` (featured|newest|price_asc|price_desc|area_desc), `page`, `limit`.
Add `manage=1` (agent/admin only) to include every status, plus `status=`.

## API overview

| Method | Path                              | Access          |
|--------|-----------------------------------|-----------------|
| POST   | /api/auth/register, /login        | public          |
| GET    | /api/auth/me                      | signed in       |
| GET    | /api/properties, /:id, /cities    | public          |
| POST   | /api/properties                   | agent, admin    |
| PUT    | /api/properties/:id               | owner, admin    |
| DELETE | /api/properties/:id               | owner, admin    |
| POST   | /api/properties/:id/inquiries     | public          |
| GET/DELETE | /api/inquiries                | agent, admin    |
| GET/PUT/DELETE | /api/favorites        | signed in       |
| GET    | /api/dashboard/stats              | agent, admin    |
| CRUD   | /api/admin/users                  | admin           |

## Project layout

```
server.js            Express app, security headers, rate limit on /api/auth
db/schema.sql        Tables, constraints, indexes
db/seed.js           Demo users and listings
src/auth.js          JWT + role middleware
src/routes/*.js      API routes
public/              Frontend (index.html, styles.css, app.js)
```
