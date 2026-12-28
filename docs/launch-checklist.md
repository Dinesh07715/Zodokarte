# Launch checklist

Work through this in order. Try everything on **staging** first (its own database, test keys, `ALLOW_INDEXING=false`), then repeat for production. How to do each step is in [deployment.md](deployment.md).

## 1. Accounts, in the owner's name

- [ ] Domain name, hosting for the website (Vercel), hosting for the API and its database
- [ ] Razorpay, MSG91 with DLT registration, Meta WhatsApp Business, Resend with the domain verified, Cloudinary, Google Maps
- [ ] Two-step sign-in turned on for every one of them, and for GitHub

DLT, WhatsApp wording and Razorpay activation need outside approval and can take weeks. **Without Google sign-in (free, no approval by others) or MSG91, customers cannot sign in**, so neither booking nor ordering can open. The site can still go live before that: visitors see the menus and use WhatsApp, calls and callbacks.

## 2. What only the owner can supply

- [ ] Privacy policy and terms, checked by someone who knows Indian law
- [ ] Cancellation and refund policies for catering and for snacks
- [ ] Most bookings and most guests per lunch and dinner; delivery times
- [ ] Optional: farthest event in kilometres, with the PIN codes you serve under Admin, Delivery Settings; how to pay without online payment
- [ ] Real snacks with prices, packs, stock and photographs
- [ ] Delivery charges for catering and for snacks (minimum, maximum, per kilometre); minimum order for each distance band; road distances or a Maps key
- [ ] Phone, WhatsApp, email, address, business hours, confirmed as correct
- [ ] Menus and dish lists, confirmed as correct; photographs

`/admin/settings` marks what is missing as **Pending configuration**.

## 3. On staging, with real providers in test mode

- [ ] On a phone, search a real address, move the pin on the map, and check that the driver's map link opens at the pin
- [ ] Sign in with Google, and with a code sent to a real phone if WhatsApp or MSG91 is used
- [ ] Book an event, pay the full amount with a Razorpay test card, see it confirmed, refund it
- [ ] Order snacks, let a payment fail, pay again, move the order to delivered
- [ ] Close the payment window half-way; the order can still be paid
- [ ] Look at the browser console during a payment: no "Content Security Policy" errors
- [ ] A WhatsApp message and an email arrive and turn to "Delivered" under Admin, Messages
- [ ] Upload a photograph under Admin, Menus
- [ ] Choose an address from the suggestions; the distance is plausible for several PIN codes
- [ ] On a real phone, outdoors and indoors: use the current location, compare the pin and its circle with where you stand, move and confirm it
- [ ] `TRUST_PROXY_HOPS` is right: sign in from a phone and look at the newest row of `sessions`; `ip_address` is the phone's public address
- [ ] Restore a backup into an empty database

## 4. Going live

- [ ] New random `OTP_HASH_SECRET`; live keys; live webhooks; `CORS_ORIGINS` and `WEBSITE_URL` set to the real domain
- [ ] `npm run db:deploy`, `npm run db:seed`, then the owner's super admin account. **Never** `db:demo`
- [ ] API and website answer; `/api/v1/health/ready` and `/api/v1/health/work` answer `ok` through the website's address
- [ ] Uptime monitor and log alerts on; a test alarm reached a person
- [ ] Daily backups on, and one copy kept outside the hosting company
- [ ] One small real payment and its refund
- [ ] Open booking and snack ordering under Admin, Settings
- [ ] `ALLOW_INDEXING=true` for Production and redeploy the website; `/robots.txt` then closes `/admin`, and the homepage has no `noindex`; add the site to Google Search Console and submit `/sitemap.xml`

## 5. In the first weeks

- [ ] Look at the monitor, the API's error log and Admin, Messages every day
- [ ] Check Search Console for pages that cannot be indexed
- [ ] Compare Razorpay's settlements with Admin, Payments
