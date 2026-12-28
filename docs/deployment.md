# Deployment

Nothing is deployed yet. The steps were rehearsed on a development machine in production mode; confirm them on staging. The order of work is in [launch-checklist.md](launch-checklist.md). The business owner should own every account. Use separate databases and credentials for development, staging and production.

## API (Railway or similar)

| Setting | Value |
|---|---|
| Root directory | `backend` |
| Build | `npm ci --include=dev && npm run build` (with `NODE_ENV=production`, npm otherwise leaves out the build tools) |
| Before each release | `npm run db:deploy` (on Neon it leaves out the pooler by itself) |
| Start | `node dist/main.js` |
| Node.js | 22, as `package.json` says |
| Region | As near to India as offered; database in the same region |
| Health check | `/api/v1/health/ready` |

Variables are listed in `backend/.env.example`. In production set `NODE_ENV=production`, `PAYMENT_PROVIDER=razorpay` with its three secrets, `CORS_ORIGINS` to the website's address, and `TRUST_PROXY_HOPS` to the real number of proxies. Set `OTP_HASH_SECRET` to a new random value (`openssl rand -hex 32`). For road distances from Geoapify, set `MAPS_PROVIDER=geoapify` and `GEOAPIFY_API_KEY`: a second Geoapify key without allowed origins, kept on the API server only, because the website's key works only from the website. The kitchen location must be set under Admin, Settings. For road distances from Google, set `MAPS_PROVIDER=google` and `GOOGLE_MAPS_API_KEY`: turn on billing, the Routes API and Places API (New), restrict the key to those two and to the API server's address if it is fixed, and set a daily quota, because visitors' PIN codes and typing cause paid lookups. A bad value stops startup with a message naming it.

Run `npm run db:seed` once on a new database. Never run `db:demo` there: its limits, products, prices, distances and terms are invented, and it refuses any database that is not local.

Create the owner's account from a trusted machine with `npm run staff:create` and `--role SUPER_ADMIN` (see the README). Everyone else is added under Admin, Staff. An owner who is locked out gets a new password the same way with `--reset` in place of `--role`. If the owner's account was made earlier as Admin, raise it once in the database, then sign in again:

```sql
UPDATE users SET role = 'SUPER_ADMIN' WHERE email = 'owner@example.com';
```

## Connecting the providers

Do each on staging first. The API names any missing variable and does not start. `<api>` is the API's public address. Put keys only in the hosting service's variables, never in the repository.

**Razorpay**
1. Set `PAYMENT_PROVIDER=razorpay` and the three `RAZORPAY_*` variables, with **test** keys.
2. In Razorpay, add the webhook `https://<api>/api/v1/webhooks/razorpay` with the same secret and the events `payment.captured`, `payment.failed`, `order.paid`, `payment.authorized`, `refund.processed` and `refund.failed`.
3. Turn on "Let customers pay online" under Admin, Settings. Try a payment, a failed payment, a refund, and closing the window half-way.
4. Only then use live keys, with their own webhook, and make one small real payment and refund. Payments opened with the test keys are closed by themselves; cancel test bookings and orders before, because what was "paid" with test keys counts as paid.

**Email (Resend):** verify the domain; set `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, `EMAIL_FROM` and `RESEND_WEBHOOK_SECRET`; add the webhook `https://<api>/api/v1/webhooks/resend` for `email.delivered` and `email.bounced`.

**WhatsApp (Meta Cloud API)**
1. Set `WHATSAPP_PROVIDER=meta` and its variables. `WHATSAPP_VERIFY_TOKEN` is any random text you choose.
2. Add the webhook `https://<api>/api/v1/webhooks/whatsapp` with that text, and subscribe to `messages`.
3. Copy each wording from Admin, Messages into a WhatsApp template, numbering its variables in order of first appearance. Lines without a value cannot be left out there and show "-".
4. After approval, enter each template's name under Admin, Messages.

**Sign-in codes by WhatsApp (Meta Cloud API):** separate from the updates above, so either works without the other. Codes never go by SMS instead.

1. In [Meta Business Suite](https://business.facebook.com/settings), verify the business and add a payment method to the WhatsApp account. Meta may refuse authentication templates until then.
2. In [Meta for Developers](https://developers.facebook.com/apps), create a Business app with WhatsApp and register the real phone number. A number that is used in the WhatsApp app must first be moved.
3. In WhatsApp Manager, create a template: category **Authentication**, code delivery **Copy code**, name such as `login_code`, language **English** (`en`), expiry 5 minutes, security recommendation on. Meta writes the text. Wait for **Active**.
4. In Business settings, make a system user, give it the app and the WhatsApp account, and generate a token that never expires with `whatsapp_business_messaging` and `whatsapp_business_management`.
5. On the API set `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_BUSINESS_ACCOUNT_ID`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_OTP_TEMPLATE_NAME`, `WHATSAPP_OTP_TEMPLATE_LANGUAGE` and, last, `OTP_PROVIDER=whatsapp`. The website needs nothing. If one is missing, the API does not start and says which.

The API asks Meta whether the token, number and template are good, at the start and then every hour. `/api/v1/auth/methods` shows the answer as `whatsapp`; if it is `false`, the log says why, and no code is sent. To turn it off, set `OTP_PROVIDER=sms`. Before launch, check `TRUST_PROXY_HOPS` (see [launch-checklist.md](launch-checklist.md)): if it is wrong, all customers share the limit of 20 codes an hour.

Meta reports later if a message was not delivered. To see that in the log, also set `WHATSAPP_APP_SECRET` and `WHATSAPP_VERIFY_TOKEN` and add the webhook described above.

**SMS (MSG91):** complete DLT registration, have an OTP template approved, then set `SMS_PROVIDER=msg91`, `MSG91_AUTH_KEY` and `MSG91_OTP_TEMPLATE_ID`. Not needed when Google or WhatsApp sign-in works. Codes go by SMS only with `OTP_PROVIDER=sms`. From then on the sign-in page offers the mobile number too, and customers who came with Google verify a number before their first booking or order. Each code costs money; `OTP_MAX_PER_HOUR` limits how many are sent.

**Sign-in codes with an MSG91 OTP Widget:** MSG91 makes, sends and checks the code. The API talks to MSG91; the website never does, so it needs no variable and must not get any of these values.

1. In MSG91, under OTP, open the widget and set: mobile numbers, channel SMS with a DLT-approved template, **OTP length 6**, expiry 5 minutes, **captcha validation off, invisible OTP off** (MSG91 supports neither with its server API), enabled. Our own limits on sending replace the captcha.
2. Copy the widget's id, and a token from its Tokens section ("Token Auth").
3. Under Authkey, copy or make an auth key. Its IP security must know every outbound address of the API (Render: Connect, Outbound), or be off for this key; otherwise MSG91 refuses with code 418. Turned off, anybody who gets the key can use it, so keep it on the API only.
4. On the API set `MSG91_WIDGET_ID`, `MSG91_WIDGET_TOKEN`, `MSG91_AUTH_KEY` and, last, `OTP_PROVIDER=msg91_widget`. `SMS_PROVIDER` may stay `none`. If one is missing, the API does not start and says which.

The API asks MSG91 whether the token, key and widget settings are good, at the start and then every hour, without sending anything. `/api/v1/auth/methods` shows the answer as `sms`; if it is `false`, the log says what to change. To turn it off, set `OTP_PROVIDER=sms`. Then sign in once with a real phone.

**Sign-in with Google (free):** customers need this or SMS before booking or ordering can open. In [Google Cloud](https://console.cloud.google.com):

1. Create a project. Under Google Auth Platform, fill in the branding (name, support email, website, privacy policy) with audience **External**. Only `openid`, `email` and `profile` are asked for, so no scopes need Google's review.
2. Under Clients, create a client of type **Web application**. Add one authorized redirect URI, exactly `<website>/api/v1/auth/google/callback`: the website's address, not the API's, because the session cookie belongs to the website. It must equal `WEBSITE_URL` (or, without that, the first of `CORS_ORIGINS`) plus that path. JavaScript origins stay empty.
3. On the API set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `WEBSITE_URL`. The website needs no variable and must never get the secret.
4. Under Audience, publish the app. While it is in testing, only the test users you list can sign in.

The API asks Google whether it accepts the id and secret, at the start and then every hour. `/api/v1/auth/methods` shows the answer; if it is `false`, the log says why. That check cannot see a wrong redirect URI, which Google shows as `redirect_uri_mismatch`. **Sign in once yourself before opening booking.** Vercel previews have other addresses, so Google sign-in works on the main address only.

**Google Maps:** address search, the map with the pin, and road distances. It needs a Google Cloud project with a billing account; nothing is asked of Google until the variables below are set.
1. Under APIs & Services, enable **Places API (New)**, **Geocoding API**, **Routes API** and **Maps JavaScript API**.
2. Make the **server key**. API restrictions: only the first three. Google cannot limit it to one website; limit it to Render's outbound IP addresses (Render lists them under Connect, Outbound) if they stay the same. On Render set `MAPS_PROVIDER=google` and `GOOGLE_MAPS_API_KEY`. Never put it on Vercel.
3. Make the **browser key**. Application restriction: Websites, with only the website's own addresses, such as `https://www.threewomenskitchen.com/*`. API restriction: only the Maps JavaScript API. Under Map management make a map ID of type JavaScript. On Vercel set `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` and `NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID` and redeploy. Every visitor can see both.
4. **Quotas are what really stops the bill.** Under Google Maps Platform, Quotas, set requests per day for each API. The API also stops by itself at `GOOGLE_MAPS_DAILY_LIMIT` (2000 a day for each of search, chosen addresses, geocoding and routes), but its count starts again whenever it restarts, and it does not see the map.
5. Under Billing, Budgets & alerts, make a small monthly budget with mails at 50, 90 and 100 %. An alert only tells you; it stops nothing.
6. In Admin, Settings, set the kitchen location. Admin, Delivery shows whether Google is connected and today's requests.
7. **Cost.** With India prices (billing and main use in India) Google gives 70,000 requests a month free for each of search, chosen addresses, geocoding, routes and maps ([price list](https://developers.google.com/maps/billing-and-pricing/pricing-india)). Limits of 2,000 a day stay under that: at most 62,000 a month. Set the map loads quota to 2,000 a day too.
8. **Try it yourself, because it was built without a key:** find an address, move the pin, compare the kilometres with Google Maps, and look in the browser's console for refused addresses (Content-Security-Policy). Without the browser key the search still works, only without a map.

If Google fails or a limit is reached, addresses are typed and distances go by the PIN codes entered under Admin, Delivery. Enter the usual ones there. To go back, set `MAPS_PROVIDER=none`: Geoapify takes over if its key is still set.

**Address suggestions (Geoapify, free plan), only while the API is not connected to Google:** set `NEXT_PUBLIC_GEOAPIFY_API_KEY` on the website and redeploy it, because the key is built into the pages. Every visitor can see it, so open the key at Geoapify and enter the website's address under Allowed origins. Without a key, or when Geoapify refuses it, addresses are typed by hand. Deploy the API first: an older one refuses the coordinates that the website now sends. Suggestions do not set delivery distances; those still come from the PIN code. The same key draws the map and looks up the address at the pin, so every opened map uses some of the daily allowance: watch it at Geoapify after launch. If it runs out, customers are told and type the address.

**Event times and the map (December 2026):** deploy the API first, with its migration `20261226150000_booking_schedule`, and the website right after. In between, the old website cannot send a booking, because the new API needs the event times.

**Photographs (Cloudinary):** set `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` and `CLOUDINARY_API_SECRET`. Then upload one under Admin, Menus, and check that it appears on the website. Not tried with a real account yet.

Also set `WEBSITE_URL`, which messages link to.

## Website (Vercel)

Root directory `frontend`. `vercel.json` places it in Mumbai (`bom1`). Set the variables from `frontend/.env.example`. `API_URL` is read at build time, so changing it needs a redeploy. Deploy the API first: a website build fails if the API is unreachable, and the previous version stays live. Search engines may list the main site as soon as `ALLOW_INDEXING` is `true` or not set; `false` keeps them away. It is built into the pages, so redeploy after changing it. Vercel previews are never listed, whatever is set.

Add the custom domain in Vercel, and set `NEXT_PUBLIC_SITE_URL` here and `CORS_ORIGINS` and `WEBSITE_URL` on the API to it. HTTPS comes with both hosting services. Redirect the bare domain to `www`, or the other way round, so that there is one address.

### On Hostinger's Node.js hosting

Two websites from this repository, each with its own root directory: `backend` (NestJS, output `dist`, entry file `main.js`) and `frontend` (Next.js, output `.next`). Give both `NPM_CONFIG_INCLUDE=dev`, so that the build tools are installed. The servers run an old Linux (glibc before 2.29), where Turbopack does not work, so the website is built with `next build --webpack`. Search engines list the site only with `ALLOW_INDEXING=true`. Adding or deleting a website there can reset the domain's DNS records: check them afterwards.

## Monitoring

Use any uptime service that can send you a message. Ask every five minutes, through the website's address, so that both halves are tested:

| Address | An alarm means |
|---|---|
| `https://<site>/` | The website is down |
| `https://<site>/api/v1/health/ready` | The API or its database is down. Pages can still be read; signing in, booking and ordering fail |
| `https://<site>/api/v1/health/work` | Messages or payment reports have waited for over 30 minutes. The answer says which. Look at Admin, Messages and the API's log |

The API logs one JSON object per line. Send yourself an alert for `level` 50 or higher (errors). Customers see a reference with every error; search the log for it as `req.id`.

## Updates and going back

Merge only when CI is green. Deploy the API first, then the website. Keep database changes compatible with the version before, so that the API can go back to its earlier deployment without touching the database. The website goes back with Vercel's instant rollback.

## Backups

Turn on the database provider's daily backups and keep at least 7 days. Also keep a copy elsewhere, in case the hosting account itself is lost. It needs PostgreSQL's own tools in the same version as the server, or newer:

```bash
DATABASE_URL='postgresql://…' BACKUP_PASSPHRASE='…' ops/backup.sh ~/zodokarte-backups
```

Keep the passphrase in a password manager: without it the copy is useless. The file holds personal data, so never put it in this repository, which is public.

**Restoring**

1. Stop the API, so that nothing is written meanwhile. The website stays readable.
2. Create a **new, empty** database. The script refuses any other.
3. Restore, and compare the figures it prints with what you expect:

```bash
TARGET_DATABASE_URL='postgresql://…' BACKUP_PASSPHRASE='…' ops/restore.sh ~/zodokarte-backups/<file>
```

4. Point `DATABASE_URL` to the new database, run `npm run db:deploy`, start the API and check `/health/ready`.
5. Compare Razorpay with Admin, Payments: money received after the backup was made is missing. Open the payment there and record it by hand. Call customers whose bookings are missing.

Do this once before launch and then twice a year. A backup that has never been restored is not a backup.
