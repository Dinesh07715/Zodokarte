# Zodokarte

South Indian vegetarian catering bookings and snacks ordering, on one website.

| Folder | What it is | Runs on |
|---|---|---|
| `frontend/` | Next.js website and admin dashboard | Vercel |
| `backend/` | NestJS REST API, Prisma, PostgreSQL | Railway or similar |
| `ops/` | Backup and restore of the database | Your own computer |
| `docs/` | [Architecture](docs/architecture.md), [plan and status](docs/plan.md), [current site](docs/reference-site.md), [database](docs/database.md), [API](docs/api.md), [deployment](docs/deployment.md), [launch checklist](docs/launch-checklist.md), [security](docs/security.md), [owner's guide](docs/owner-guide.md) | |

**Status:** Phases 1 (foundation), 2 (public pages), 3 (sign-in, custom menus and online event booking), 4 (snacks ordering), 5 (customer accounts and tracking), 6 (payments, messages and contact), 7 (admin dashboard) and 8 (production readiness) are done. Nothing is deployed. No outside provider is connected yet; the [plan](docs/plan.md) lists what each waits for. Online booking and snack ordering stay closed, with WhatsApp in their place, until the owner supplies the values in the [plan](docs/plan.md).

## Run it locally

You need Node 22 (22.12 or later) and Docker (or your own PostgreSQL 16).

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

### Try booking and ordering

Both are closed until their limits, prices and terms are set. For a **local** database, this loads invented sample values and products. Deliverable sample PIN codes are 500001 (10 km), 506002 (150 km) and 530001 (620 km):

```bash
npm run db:demo
```

Create the owner's account (there is no public registration; the owner adds staff under Admin, Staff):

```bash
STAFF_PASSWORD='at least 12 characters' npm run staff:create -- --email you@example.com --role SUPER_ADMIN
```

Run both in `backend/`. Customer sign-in codes are not texted in development: they appear in the API's terminal, as do the emails and messages it would send. Payments are simulated.

## Checks

The website is built from live data, so start the API before `npm run build` or the browser tests in `frontend/`.

Run in either folder: `npm run lint`, `npm run typecheck`, `npm run build`.

Website tests: `npx playwright install chromium` once, then `npm run build && npm run test:e2e` in `frontend/`. The booking and ordering tests are skipped unless demo data is loaded, `STAFF_EMAIL` and `STAFF_PASSWORD` name a super admin, `API_LOG` is the path of a file receiving the API's output, and the API runs with a high `RATE_LIMIT_PER_MINUTE`.

The Google sign-in tests also need the API started with a stand-in for Google: `GOOGLE_CLIENT_ID=1-test.apps.googleusercontent.com GOOGLE_CLIENT_SECRET=test-google-secret node --import ./test/fake-google-preload.js dist/main.js` in `backend/`.

The map tests need the website built and tested with any `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`, `NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID` and `NEXT_PUBLIC_GEOAPIFY_API_KEY`, such as `test`.

Backend tests: `npm test` (unit) and `npm run test:e2e` (API and database). The second needs a database whose name ends in `_test`:

```bash
docker compose exec postgres createdb -U zodokarte zodokarte_test
```
