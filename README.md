# Zodokarte

Andhra vegetarian catering bookings and snacks ordering, on one website.

| Folder | What it is | Runs on |
|---|---|---|
| `frontend/` | Next.js website and admin dashboard | Vercel |
| `backend/` | NestJS REST API, Prisma, PostgreSQL | Railway or similar |
| `docs/` | [Architecture](docs/architecture.md), [plan and status](docs/plan.md), [current site](docs/reference-site.md), [database](docs/database.md), [API](docs/api.md), [deployment](docs/deployment.md) | |

**Status:** Phases 1 (foundation) and 2 (design system, homepage and public pages) are done. Booking and snack orders go through WhatsApp until Phases 3 and 4; see the [plan](docs/plan.md).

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

The website is built from live data, so start the API before `npm run build` or the browser tests in `frontend/`.

Run in either folder: `npm run lint`, `npm run typecheck`, `npm run build`.

Website tests: `npx playwright install chromium` once, then `npm run build && npm run test:e2e` in `frontend/`.

Backend tests: `npm test` (unit) and `npm run test:e2e` (API and database). The second needs a database whose name ends in `_test`:

```bash
docker compose exec postgres createdb -U zodokarte zodokarte_test
```
