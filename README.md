# Zodokarte

Andhra vegetarian catering bookings and snacks ordering, on one website.

| Folder | What it is | Runs on |
|---|---|---|
| `frontend/` | Next.js website and admin dashboard | Vercel |
| `backend/` | NestJS REST API, Prisma, PostgreSQL | Railway or similar |
| `docs/` | [Architecture](docs/architecture.md), [plan and status](docs/plan.md), [current site](docs/reference-site.md), [database](docs/database.md), [API](docs/api.md), [deployment](docs/deployment.md) | |

**Status:** Phases 1 (foundation), 2 (public pages) and 3 (sign-in, custom menus and online event booking) are done. Online booking stays closed, with WhatsApp in its place, until the owner supplies the values in the [plan](docs/plan.md). Snack orders go through WhatsApp until Phase 4.

## Run it locally

You need Node 22.12+ and Docker (or your own PostgreSQL 16).

```bash
docker compose up -d
```

```bash
cd backend && cp .env.example .env && echo "OTP_HASH_SECRET=$(openssl rand -hex 32)" >> .env && npm ci && npm run db:deploy && npm run db:seed && npm run dev
```

In a second terminal:

```bash
cd frontend && cp .env.example .env.local && npm ci && npm run dev
```

- Website: http://localhost:3000
- API docs: http://localhost:4000/docs
- Staff area: http://localhost:3000/admin

### Try online booking

Booking is closed until its limits, prices and terms are set. For a **local** database, this loads invented sample values:

```bash
npm run db:demo
```

Create a staff account (there is no public registration):

```bash
STAFF_PASSWORD='at least 12 characters' npm run staff:create -- --email you@example.com --role ADMIN
```

Run both in `backend/`. Customer sign-in codes are not texted in development: they appear in the API's terminal.

## Checks

The website is built from live data, so start the API before `npm run build` or the browser tests in `frontend/`.

Run in either folder: `npm run lint`, `npm run typecheck`, `npm run build`.

Website tests: `npx playwright install chromium` once, then `npm run build && npm run test:e2e` in `frontend/`. The booking tests are skipped unless demo data is loaded, `STAFF_EMAIL` and `STAFF_PASSWORD` name a staff account, `API_LOG` is the path of a file receiving the API's output, and the API runs with a high `RATE_LIMIT_PER_MINUTE`.

Backend tests: `npm test` (unit) and `npm run test:e2e` (API and database). The second needs a database whose name ends in `_test`:

```bash
docker compose exec postgres createdb -U zodokarte zodokarte_test
```
