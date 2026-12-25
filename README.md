# Zodokarte

Andhra vegetarian catering bookings and snacks ordering, on one website.

| Folder | What it is | Runs on |
|---|---|---|
| `frontend/` | Next.js website and admin dashboard | Vercel |
| `backend/` | NestJS REST API, Prisma, PostgreSQL | Railway or similar |
| `docs/` | [Architecture](docs/architecture.md), [plan and status](docs/plan.md), [current site](docs/reference-site.md), [database](docs/database.md), [API](docs/api.md), [deployment](docs/deployment.md) | |

**Status:** Phase 1 (foundation) is done. No customer or admin feature exists yet; see the [plan](docs/plan.md).

## Run it locally

You need Node 22.12+ and Docker (or your own PostgreSQL 16).

```bash
docker compose up -d
```

```bash
cd backend && cp .env.example .env && npm ci && npm run db:deploy && npm run db:seed && npm run dev
```

In a second terminal:

```bash
cd frontend && cp .env.example .env.local && npm ci && npm run dev
```

- Website: http://localhost:3000
- API docs: http://localhost:4000/docs

## Checks

Run in either folder: `npm run lint`, `npm run typecheck`, `npm run build`.

Backend tests: `npm test` (unit) and `npm run test:e2e` (API and database). The second needs a database whose name ends in `_test`:

```bash
docker compose exec postgres createdb -U zodokarte zodokarte_test
```
