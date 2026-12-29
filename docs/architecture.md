# Architecture

```
Browser ──► Next.js (Vercel) ──/api/* proxy──► NestJS API (Railway) ──► PostgreSQL
                 └── server rendering ────────►      │
                                                     └──► Razorpay, WhatsApp, email, SMS, Cloudinary, maps
```

One Next.js app serves customers and the owner. One NestJS modular monolith owns every business rule. One database holds both catering and snacks. Customers, payments, notifications and settings are shared; bookings and snack orders have separate tables, statuses and workflows.

## Decisions

| Decision | Why |
|---|---|
| **The browser calls the API through the website's own origin** (`/api/*` rewrite) | Session cookies are first-party everywhere, including Vercel previews. Separate `vercel.app` and `railway.app` domains would make them third-party, which browsers block. |
| **Opaque session tokens in the database, not JWTs** | Signing out, suspending a user or changing a role takes effect at once. Only a SHA-256 hash is stored. The cookie is `HttpOnly`, `Secure`, `SameSite=Lax`. |
| **CSRF: `SameSite=Lax` plus an `Origin` check on every state-changing request** | No token plumbing. Requests without an `Origin` are not from another website's page, so they pass; webhooks are checked by their signature instead. |
| **The server computes all prices** | Requests carry only ids and quantities. Unknown fields such as `totalAmount` are rejected, and the database checks that totals add up. |
| **Capacity and stock are reserved by one conditional `UPDATE`** in the same transaction as the booking or order | PostgreSQL's row lock prevents double booking. Confirming locks the same row and checks the date and price again. Unpaid holds expire and give the capacity back. |
| **Payments count only after server-side signature or webhook verification** | Provider ids are unique, so replays do nothing. The API will not start in production with mock payments. |
| **Notifications go through a database outbox** | Queued in the same transaction as the change, sent afterwards, retried. A provider outage cannot lose or block an order. |
| **Delivery rules are data** | A product goes to a zone if they share a packaging type. The owner edits both. |
| **Settings have a typed registry with `null` for "not decided"** | The site never shows an invented phone number, cancellation policy or delivery charge. |
| **No Redis or queue service** | PostgreSQL covers sessions, holds, OTP limits and the outbox at this scale. |

## Backend layout

`src/<feature>/` holds a module, controller, service and DTOs. Controllers validate and map; services hold the rules. `src/common/` has the validation pipe and the error filter. `src/config/env.ts` is the only place that defines environment variables. Feature modules arrive with their phase, so there are no empty ones.

## Frontend layout

- `app/`: routes. Server Components by default.
- `features/<name>/`: components and data access for one feature.
- `lib/`: environment and API client.
- `app/globals.css`: brand tokens. Tailwind's stock colours are switched off, so only brand colours exist.

`frontend/AGENTS.md` points to the Next.js docs matching the installed version. Read them before using a Next.js API: this version uses Cache Components, so data is dynamic unless marked `use cache`.

## Public content and caching

- Public pages are prerendered from the API at build time, then refreshed in the background about once a minute (the `content` profile in `next.config.ts`). If the API goes down they keep being served for up to a week. **The API must be up during a build.**
- Today's menu is loaded per visit, so an old cached page never shows yesterday's food.
- Each read has a cache tag (`settings`, `menus`, `daily-menu`, `products`, `delivery-zones`, `reviews`). Admin pages call `POST /refresh-content` after a change (`requestChange` in `features/admin/api.ts`). That route asks the API whether the visitor is staff, then clears every tag, so the next visitor gets the new page. If the call fails, the change still shows within about a minute.
- `/catering/[slug]` and `/snacks/[slug]` export `instant = false`. Without it Next.js cannot rebuild them after a clearing and answers 500; `e2e/admin.spec.ts` guards this.
- An unknown menu address shows "Page not found" with `noindex`, but its HTTP status is 200, because the page shell is sent first.

## Bookings

`bookings/pricing.ts` is the only code that prices a booking, and `bookings/booking-rules.ts` holds when booking is open, which dates are free and which status may follow which. `BookingsService.create` runs in one transaction: lock the customer, return the earlier booking if this is a repeat, price again, reserve the place, save. Every status change goes through `changeStatus`, which also gives the place back and writes the timeline. Admin changes to settings, dates and menus are written to `audit_logs` in the same transaction.

## Snack orders

- **Road distance** (`delivery/road-distance.service.ts`): see "Addresses" below for the order. If no road distance is known the order cannot be placed online. A straight line is never used: it is always shorter, so it would promise fresh food to places it cannot reach in time. Lookups happen outside database transactions and are remembered for an hour in memory only.
- **What may go where** (`delivery/delivery-rules.ts`): each zone lists the packaging it allows, and a product goes there if it has one of them. A limit belongs to the nearer zone: exactly 30 km is local.
- **Price** (`cart/cart-pricing.ts`): one function prices the cart, both to show it and to place the order.
- **Cart:** kept in the database. Visitors are recognised by an `HttpOnly` cookie whose hash is stored; signing in moves its contents into the customer's own cart. Carts never hold stock.
- **Ordering** (`OrdersService.create`): one transaction that locks the customer, returns the earlier order if this is a repeat, checks every item, the minimum and the total, reserves the packs, saves and empties the cart. Packs are always reserved in the same order, so simultaneous orders cannot deadlock.
- **Stock:** an order sets packs aside. Sending it out removes them from the stock; cancelling puts them back on sale. Staff add or take away packs instead of typing a total, so orders arriving meanwhile are not lost.
- **Open or closed** (`orders/ordering-gate.service.ts`): the owner's switch, and nothing that ordering needs may be missing.

## Payments

- **Ledger** (`payments/payment-ledger.service.ts`): the only code that changes what is paid. It locks the booking or order first, records the charge or refund once per provider id, then works out the paid amount again from all charges and refunds.
- **Proof:** a payment counts after a valid signature and after asking Razorpay for its amount and status, or after a signed webhook. Webhooks can come twice or in any order.
- **Sweeper** (`payment-sweeper.service.ts`, each minute): cancels what was not paid in time, asks Razorpay about payments whose webhook never came, and follows refunds.
- `PAYMENT_PROVIDER`: `mock` (refused in production), `razorpay`, or `none` (staff record payments).

## Messages

- **Outbox** (`notifications/notifications.service.ts`): `queue` runs inside the transaction of the change it reports, and stores the finished text. Nothing is queued for a channel that is off.
- **Sender** (`notification-sender.service.ts`, every ten seconds): claims each message for five minutes, so several servers do not send it twice. A refusal ends it; anything else is tried up to five times. If a server stops between sending and saving, a WhatsApp or SMS message can go out twice; Resend recognises the repeat.
- **Wording** (`notifications/events.ts`): standard text in code, the owner's changes in `notification_templates`.

## Admin

- **Frames:** public pages live in `app/(site)`, whose layout adds the header and footer. `app/admin/(staff)` has its own frame with the sidebar. `ITEMS` in `admin-shell.tsx` lists the few lines of the sidebar and the tabs behind each, with who may see them.
- **Permissions** are decided by the API (`@StaffOnly`, `@Roles`). The website only hides what would be refused. A change of role, a suspension or a new password ends that person's sessions. Nobody can change their own role.
- **Reports** (`reports/reports.service.ts`) only read. Revenue comes from `payment_transactions`: successful charges less refunds, including refunds still on their way, by calendar day in the business time zone. "Outstanding" is what is unpaid on confirmed bookings and accepted orders.
- **Photographs:** the API signs an upload (folder, allowed formats, time) and the browser sends the file straight to Cloudinary. The database stores the address only. The secret never leaves the API.
- **Prices of past bookings and orders** do not change with a menu or product, because they keep their own copies.

## Addresses

Google Maps finds addresses, reads the address at a pin and measures the road. All of that goes through our API (`src/maps/google-maps.service.ts`), so the key never reaches the browser and one place counts and limits the requests. The browser itself only draws the map, with a key of its own.

**What a distance is measured to** (`delivery/road-distance.service.ts`), always by road and never a straight line:
1. The customer's pin, to the metre. The browser sends the point and never a distance or a charge.
2. The API asks Google which PIN code the pin lies in. If that is not the PIN code of the address, the longer of the two ways counts, so naming a nearer one gains nothing.
3. Without a pin, or while Google cannot be reached: the owner's distance for the PIN code, else Google's route to the PIN code. If neither is known the order cannot be placed online.

The cart keeps the point as `geo:latitude,longitude` in `carts.place_id`, so no migration was needed. An order works the distance and the charge out again and refuses a total that differs. Answers are remembered in memory for an hour.

Next.js keeps earlier pages alive in the background. A page that redirects visitors must therefore see a fresh session, and signing out reloads the site to drop personal data from memory.

## Operations

`src/health/` holds what keeps the system healthy: readiness for the hosting service, `work-monitor.service.ts` (finds work that has waited over 30 minutes, for an uptime monitor) and `housekeeping.service.ts` (hourly, deletes expired codes, sessions and visitors' carts). `ops/` has the backup and restore scripts. Security is described in [security.md](security.md).

The website's Content-Security-Policy is in `frontend/next.config.ts`. A new outside service needs its address there, or the browser blocks it. Google's addresses are allowed only on a website built with a Google key. With Geoapify, suggestions, the map's pictures and the address at a pin go straight from the browser.


**Signing in** (`backend/src/auth`): Google or a code to a mobile number, with no form to sign up. The first time makes the account.
- Google's own account id decides whose account it is, never an email address.
- A customer without a mobile number proves one before their first booking or order (`PHONE_NEEDED`), but only while codes can be sent. Without a provider, the number typed for that booking or order has to do.
- If that number already has an account and theirs was never used, the two become one: they continue in the older account, with their cart, and Google opens it from then on. Both were proven by then. Two accounts that were both used are never joined automatically.

**Codes from MSG91's widget** (`msg91-widget.service.ts`): the browser sends us the number and later the code, and never MSG91's verdict. The API has MSG91 check the code, then exchanges the access token it returns, with the secret auth key, for the number it was given for. Only the same number signs in, and MSG91 accepts each token once. `otp_verifications` keeps MSG91's request id in place of a hash, so our limits, expiry and count of tries work the same for every provider.

**Address search and pin** (`frontend/features/places`), the same for bookings, checkout and saved addresses:
- `provider.ts` decides who answers: Google wherever `GET /places/status` says the API is connected to it, otherwise Geoapify if its key is set, never both. Geoapify goes once Google has proven itself on the live site.
- The search covers all of India. Google puts places near the customer's device first, or near the kitchen before the device has said where it is, and leaves none out.
- An area (a town, a locality, a PIN code) is no address: the customer moves the pin, and until then the PIN code decides.
- With Google the pin is dragged, or put down with a tap, or moved with the arrow keys. Geoapify's map moves under a fixed pin.
- Geoapify: the first results show at once. Where they do not contain every typed word, a full search and one for named places (hostels, shops) follow.
- A PIN code that cannot belong to its state (`pincodes.ts`) is left out, and the customer types it.
- The device is listened to for up to 15 seconds and the best position kept (`locate.ts`). Beyond 100 metres it is not sent until the customer moves or confirms the pin. The pin is where the device or the customer put it, never where the address is.
- Buildings the search does not know are typed, and the customer places the pin.

**Finding an address and delivering there are separate questions.** The search and the map cover all of India. Whether we cater at a PIN code is answered by `POST /bookings/reach`, and for snacks by the cart; both are checked again when the booking or order is saved.

**Delivery charges** are set apart for catering and for snacks: the settings `catering.delivery` and `snacks.delivery`, each a minimum, a maximum and a charge per kilometre, or `null` while the owner has not decided. `tariffCharge` in `delivery/delivery-rules.ts` multiplies the road distance and keeps the result between the two. Delivery is never free, and an unknown distance gives no charge (`null`), never 0. The two share only the road distance. How far they go is separate too: `delivery_zones` is for snacks, `catering.maxDistanceKm` for catering.

Before, both went by the charges in `delivery_zones`. A category without a tariff still does, except that nothing is free any more. If the zones for snacks change while catering has no tariff, `catering.earlierDelivery` first keeps the old charges for catering. No column was dropped or migrated.

**Delivery of catering** has its own line and is never part of the menu price. `addDelivery` in `bookings/pricing.ts` adds it. If the charge is not known, the booking always waits for staff, who set it once with `POST /admin/bookings/:number/delivery-charge` before payment. The booking keeps the charge as one of its lines (`Delivery charge`) and inside `additional_charges`, so the lines still add up to the total, and what was agreed in `policy_snapshot.delivery`. Without a known distance or a configured zone the charge is `null`: it is said to be missing and is not in the total. Bookings without that entry were made while delivery was part of the price, and still say so. The website sends the address with `/bookings/quote` only if `/bookings/window` has `chargesDelivery`, because an older API refuses it. The **onion preference** works the same way: it is kept in `policy_snapshot.onionPreference`, so it needed no migration, is absent when the customer did not say, and is only asked for if `/bookings/window` has `takesOnionPreference`.

**Menu changes on request.** Set menus are fixed on the website: it offers no changes, swaps or extras, and `/catering/<menu>/customise` leads to the menu. Only a menu of one's own can differ. The API still takes and decides on changes, for bookings made before and for own menus. These are wishes (`menuRequest` in `POST /bookings`) and never priced: the booking starts as the original package at its own price, and always as `PENDING`, also where others pay at once. Until staff decide (`POST /admin/bookings/:number/menu-request`: approve, alter or reject, with charges per person or once), it can be neither paid nor confirmed. An approval rewrites the booked dishes (`booking_items`), adds its charges as lines (`booking_customizations`), so that the lines still add up to the total, and emails the customer. A decision can be changed until payment is asked for, each time from the original package. The package, the request and the decision are kept in `policy_snapshot.menuRequest`, so this needed no migration. Swaps and extras with a set price stay in the API and the database, without pages for them. `takesMenuRequests` in `/bookings/window` tells the website that the API knows all this.

**Own menus.** At `/catering/make-your-own` the customer chooses every dish, and may name some that are not on the list. It is booked with `ownMenu` in place of `menuSlug`. Dishes have no price, so the food counts as ₹0 and `isPriceOpen` is true: the booking waits as a menu request, and cannot be paid or confirmed until staff approve it with a charge above zero. It cannot be rejected, because there is no package to go back to; staff cancel it instead. Such bookings point to one hidden row of `catering_menus` (`_own`), made with the first of them.

**Categories.** `/categories/<slug>` lists the menus that suit a kind of event, the menus of one of the owner's menu categories, or the menus with a dish of one course. The events, their photos and their menus are in `features/catering/events.ts`. A menu category with the name of an event adds its menus to that event. Photos need an entry on `/photo-credits`. Only categories with a menu on sale appear. A snack category with the same name adds its products to that page. The cards on the home page are the events, the owner's menu categories and "Make your own menu"; courses have pages but no cards. In the admin pages a menu or product can be put in any kind of event or dish the website has: `category-field.tsx` makes the category when it is first chosen.

**Delivery slots.** Customers choose a meal and one of its fixed slots (`DELIVERY_SLOTS` in `booking-rules.ts`), offered only inside the owner's delivery times; `GET /bookings/window` lists them. The slot is kept in `event_starts_at` and `event_ends_at`, and its start in `delivery_at`. Older bookings also have `function_starts_at`, `serving_at` and `setup_at`, or none of these; they are shown as they were agreed. So are their floor, lift and parking, which are no longer asked.

**Tiffin.** Besides lunch and dinner there are breakfast, also called morning tiffin (`BREAKFAST`), and evening tiffin (`EVENING`), each with its own delivery window in the settings. The database knows only two slots, `LUNCH` and `DINNER`: they are the halves of a day in which places are counted and dates closed, and tiffin shares the half of the meal beside it (`HALF_OF` in `common/meals.ts`). The meal itself is in `policy_snapshot.meal`, absent on older bookings. So this needed no migration. A menu suits every meal unless the setting `catering.menuMeals` says otherwise.

**The invoice** is part of the email that says "delivered". It is fixed when the message is queued. An email address is required for new bookings and orders.

**Bookings are paid in full.** `advance_amount` is what confirms a booking. For new ones it equals `total_amount`, and their payment is stored as `BOOKING_ADVANCE` and shown as `BOOKING_FULL`. Older bookings keep their advance and balance. The setting `payments.advance` is no longer used.

`bookings.event_type` is no longer asked, returned or required; the column only keeps what older bookings hold.

**Unfinished forms** (`frontend/lib/draft.ts`) stay in `sessionStorage` for 30 minutes, so that signing in or reloading loses nothing. Signing out clears them.

## Design system

- **Type:** Young Serif for headings, Hind for text. **Colour:** the six brand colours plus three mixes of them (`sand`, `line`, `muted`), and two for charts (`catering`, `snacks`) that stay distinguishable for colour-blind readers. Spice orange is too light for text on cream.
- **Banana-leaf drawing** (`features/catering/leaf-meal.tsx`): drawn from a menu's real dishes wherever no photograph is uploaded. Setting a menu's cover image or `business.heroImage` replaces it.
- Sections without content (popular dishes, products) are left out. Without reviews, that section only asks for them.
- **Reviews**: a customer can write one for each delivered booking or order, on `/reviews`. It is public at once, and the owner can hide or delete it, but not change its words. The home, catering and snacks pages show the newest six, `/reviews` shows all. Nothing is made up to fill them.

## Known limits to handle

- **Rate limiting** is 120 requests per minute per IP, route and API instance (`RATE_LIMIT_PER_MINUTE`). Server rendering reaches the API from Vercel's few IPs, so every public read is cached (`use cache`). Keep it that way.
- **Client IP** depends on `TRUST_PROXY_HOPS`. Browser calls pass through Vercel and then Railway, so the wrong number makes all visitors look like one, and they would share one limit on requests and sign-in codes. Too high lets callers forge their address. Verify it on staging. The limits per phone number do not depend on it.
- **Pinned versions:** Prisma stays on 7.10.1 until `@prisma/client` 8 is stable. TypeScript stays on 5.9 until typescript-eslint supports 7. `overrides` in `backend/package.json` patch two vulnerable packages inside the Prisma CLI; drop them when Prisma updates.
