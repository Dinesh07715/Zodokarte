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

Variables are listed in `backend/.env.example`. In production set `NODE_ENV=production`, `PAYMENT_PROVIDER=razorpay` with its three secrets, `CORS_ORIGINS` to the website's address, and `TRUST_PROXY_HOPS` to the real number of proxies. Set `OTP_HASH_SECRET` to a new random value (`openssl rand -hex 32`). For road distances from Google, set `MAPS_PROVIDER=google` and `GOOGLE_MAPS_API_KEY`: turn on billing, the Routes API and Places API (New), restrict the key to those two and to the API server's address if it is fixed, and set a daily quota, because visitors' PIN codes and typing cause paid lookups. A bad value stops startup with a message naming it.

Run `npm run db:seed` once on a new database. Never run `db:demo` there: its limits, products, prices, distances and terms are invented, and it refuses any database that is not local.

Create the owner's account from a trusted machine with `npm run staff:create` and `--role SUPER_ADMIN` (see the README). Everyone else is added under Admin, Staff. If the owner's account was made earlier as Admin, raise it once in the database, then sign in again:

```sql
UPDATE users SET role = 'SUPER_ADMIN' WHERE email = 'owner@example.com';
```

## Connecting the providers

Do each on staging first. The API names any missing variable and does not start. `<api>` is the API's public address. Put keys only in the hosting service's variables, never in the repository.

**Razorpay**
1. Set `PAYMENT_PROVIDER=razorpay` and the three `RAZORPAY_*` variables, with **test** keys.
2. In Razorpay, add the webhook `https://<api>/api/v1/webhooks/razorpay` with the same secret and the events `payment.captured`, `payment.failed`, `refund.processed` and `refund.failed`.
3. Turn on "Let customers pay online" under Admin, Settings. Try a payment, a failed payment, a refund, and closing the window half-way.
4. Only then use live keys, with their own webhook, and make one small real payment and refund.

**Email (Resend):** verify the domain; set `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, `EMAIL_FROM` and `RESEND_WEBHOOK_SECRET`; add the webhook `https://<api>/api/v1/webhooks/resend` for `email.delivered` and `email.bounced`.

**WhatsApp (Meta Cloud API)**
1. Set `WHATSAPP_PROVIDER=meta` and its variables. `WHATSAPP_VERIFY_TOKEN` is any random text you choose.
2. Add the webhook `https://<api>/api/v1/webhooks/whatsapp` with that text, and subscribe to `messages`.
3. Copy each wording from Admin, Messages into a WhatsApp template, numbering its variables in order of first appearance. Lines without a value cannot be left out there and show "-".
4. After approval, enter each template's name under Admin, Messages.

**SMS (MSG91):** complete DLT registration, have an OTP template approved, then set `SMS_PROVIDER=msg91`, `MSG91_AUTH_KEY` and `MSG91_OTP_TEMPLATE_ID`. Test sign-in before launch: nobody can order without it.

**Photographs (Cloudinary):** set `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` and `CLOUDINARY_API_SECRET`. Then upload one under Admin, Menus, and check that it appears on the website. Not tried with a real account yet.

Also set `WEBSITE_URL`, which messages link to.

## Website (Vercel)

Root directory `frontend`. Set the variables from `frontend/.env.example`. `API_URL` is read at build time, so changing it needs a redeploy. Deploy the API first: a website build fails if the API is unreachable, and the previous version stays live. Keep `ALLOW_INDEXING=false` until launch.

## Backups

Turn on the database provider's daily backups and keep at least 7 days. Before launch, restore one into an empty database, point a staging API at it, and check `/health/ready` and a few recent bookings. A backup that has never been restored is not a backup.
