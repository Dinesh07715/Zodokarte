# Deployment

Nothing is deployed yet. These settings follow from the Phase 1 build; confirm them on staging. The business owner should own every account. Use separate databases and credentials for development, staging and production.

## API (Railway or similar)

| Setting | Value |
|---|---|
| Root directory | `backend` |
| Build | `npm ci && npm run build` |
| Before each release | `npm run db:deploy` |
| Start | `npm run start:prod` |
| Health check | `/api/v1/health/ready` |

Variables are listed in `backend/.env.example`. In production set `NODE_ENV=production`, `PAYMENT_PROVIDER=razorpay` with its three secrets, `CORS_ORIGINS` to the website's address, and `TRUST_PROXY_HOPS` to the real number of proxies. Set `OTP_HASH_SECRET` to a new random value (`openssl rand -hex 32`). For road distances from Google, set `MAPS_PROVIDER=google` and `GOOGLE_MAPS_API_KEY`: turn on the Routes API and billing, restrict the key to that API and to the API server's address if it is fixed, and set a daily quota, because visitors' PIN codes cause paid lookups. A bad value stops startup with a message naming it.

Run `npm run db:seed` once on a new database. Never run `db:demo` there: its limits, products, prices, distances and terms are invented, and it refuses any database that is not local.

Create the first owner account from a trusted machine with `npm run staff:create` (see the README).

## Website (Vercel)

Root directory `frontend`. Set the variables from `frontend/.env.example`. `API_URL` is read at build time, so changing it needs a redeploy. Deploy the API first: a website build fails if the API is unreachable, and the previous version stays live. Keep `ALLOW_INDEXING=false` until launch.

## Backups

Turn on the database provider's daily backups and keep at least 7 days. Before launch, restore one into an empty database, point a staging API at it, and check `/health/ready` and a few recent bookings. A backup that has never been restored is not a backup.
