# आपले सरकार — Gram Panchayat Admin Dashboard

Super-admin dashboard for managing Gram Panchayats, users, roles/privileges and the tax & rate masters used by panchayat accounting.

| Layer | Tech | Folder |
|---|---|---|
| Web client | React 18 + Vite + Tailwind CSS | [`frontend/`](frontend/) |
| REST API | Node.js + Express 5 + Knex | [`backend/`](backend/) |
| Database | MySQL 8 (utf8mb4) | migrations in `backend/src/db` |
| API contract | Markdown | [`docs/API.md`](docs/API.md) |

The API is fully independent of the web app (JSON only, Bearer-token auth, versioned at `/api/v1`), so a future mobile app can use it unchanged.

## Run locally

Prerequisites: Node 20+, MySQL 8.

```bash
npm run install:all
# backend/.env: DB credentials + JWT secret (see backend/.env.example)
npm run db:setup        # create tables + seed
npm run dev             # API :5000  +  web :5173
```

Open http://localhost:5173 and sign in as `superadmin` / `Admin@123` (dev seed — change it).

## Repository layout

```
backend/     REST API (see backend/README.md for architecture, auth and data model)
frontend/    React web client (see frontend/README.md)
docs/API.md  endpoint contract shared by web and mobile clients
ROADMAP.md   original analysis of the reference dashboard
```
