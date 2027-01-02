# Gov Dashboard API

Node.js + Express 5 + MySQL 8 (via Knex) REST API. Serves the React web app today and is designed to serve a mobile app later without changes.

## Quick start

```bash
cp .env.example .env        # set DB_PASSWORD and JWT_ACCESS_SECRET
npm install
npm run migrate             # create tables
npm run seed                # roles, modules, super admin, sample data
npm run dev                 # http://localhost:5000/api/v1
```

Seeded login: **`superadmin@example.com`** (or username `superadmin`) / value of `SEED_ADMIN_PASSWORD` (default `Admin@123`). Change it after first login.

Feature parity with the legacy panel is documented in [`../docs/PARITY.md`](../docs/PARITY.md).

| Script | What it does |
|---|---|
| `npm run dev` | Start with auto-reload |
| `npm start` | Start (production) |
| `npm run migrate` / `migrate:rollback` | Apply / undo all migrations |
| `npm run seed` | Idempotent seed (safe to re-run) |
| `npm run db:reset` | Drop everything, migrate, seed |
| `npm run import:gp -- file.csv` | Bulk-load the official LGD Gram Panchayat list |
| `npm test` | End-to-end parity tests on a throw-away database (`<DB_NAME>_test`, made and dropped by the run) |

## Architecture

```
src/
  app.js                 express app: security middleware, routing, error handling
  server.js              boots HTTP server after a DB check, graceful shutdown
  config/                env, knex instance, masters registry, permission-module catalogue
  middleware/            authenticate (JWT) + authorize (RBAC), zod validation, error handler
  modules/<feature>/     routes (HTTP + validation) and service (DB logic) per feature
  utils/                 ApiError, response envelope, generic paginated-list runner
  db/migrations, seeds   schema + starter data
  scripts/               one-off CLI tools (LGD import)
```

### Mobile-ready by design
- **Stateless Bearer auth**: 15-min JWT access token + 30-day opaque refresh token per device (`deviceName`), stored hashed, rotated on every refresh, reuse of an old token revokes all that user's sessions. No cookies, so native apps work as-is.
- **Pure JSON, no HTML**: the API returns data only; clients render (incl. Marathi digits).
- **Uniform envelopes**: `{ success, data, meta }` / `{ success:false, error:{ code, message, details[] } }` with field-level validation errors.
- **Uniform list params** everywhere: `page, limit, search, sort, order, status` + filters; `meta` has `total, filtered, active, inactive`.
- **Versioned** under `/api/v1`. CORS allows configured browser origins and any no-Origin client (mobile).
- **RBAC** enforced server-side on every route (module × action), so a mobile client gets exactly the same rules. `GET /auth/me` returns the permission map for UI gating.
- Password change, deactivation and deletion bump `token_version`, instantly invalidating outstanding access tokens.

### Data model
- `roles`, `modules` (17 panel modules + 89 legacy e-Gram modules), `role_permissions` (list/create/edit/view/delete/toggle per module), `refresh_tokens`
- `users`: **email is the unique identifier and login id** (it replaced the legacy Surname field), plus all legacy fields: GP status (single/cluster), operator/CSC block, bank/IFSC, GP-users form fields (pincode, office, address, profile picture), verification flag. Derived values (PAN/Aadhaar/CSC/IFSC length, mid, last) are computed, not stored.
- `divisions → districts → blocks → grampanchayats`, `user_grampanchayats` (many-to-many)
- 9 dropdown masters (`m_*` tables) driven by `src/config/masters.js`, including extra fields (property-type rates, account-head type/fund/main head). `GET /masters` returns field metadata so clients render forms generically.
- `light_water_taxes` (district × year × tax type × area slab, with resolution date/no)
- `pincode_cache` (India Post lookups via api.postalpincode.in)
- `financial_years`, `construction_rates` (unique per year × district × property type, min/max required), `depreciation_rates` (per building type, non-overlapping age bands, calculation value)
- Uploaded profile pictures live in `backend/uploads/` (served at `/api/v1/uploads/…`)
- Soft deletes with "live-row" unique keys (`username_key`, `lgd_key`, `name_key`) so deleted names/codes can be reused.

Full endpoint reference: [`../docs/API.md`](../docs/API.md).

> Seeded geography names are real; GP LGD codes in the seed (900001…) are placeholders. Load real data with `import:gp`.
