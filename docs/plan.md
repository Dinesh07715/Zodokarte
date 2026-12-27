# Plan and status

Each phase ends with builds, lint and tests passing, and this file updated.

| Phase | Delivers | Status |
|---|---|---|
| 1. Foundation | Architecture, database, API core, website shell, CI | **Done** |
| 2. Design system and homepage | Navigation, footer, UI components, homepage from real data, About, Contact, policy pages | **Done** |
| 3. Catering | Customer OTP and staff sign-in; dish swaps and extras; availability, booking, confirmation and timeline; admin screens for bookings, dates, booking settings and menu changes | **Done**; closed to customers until configured |
| 4. Snacks | Catalogue with search, filters and sorting; delivery by road distance; cart, checkout, orders and their timeline; admin screens for products, categories, prices, stock, delivery and snack orders | **Done**; closed to customers until configured |
| 5. Customer accounts | Profile, saved addresses used by booking and checkout, payment history, ordering again, tracking page | **Done** |
| 6. Payments, messages and contact | Razorpay with webhooks, refunds and deadlines; WhatsApp, email and SMS messages with history and wording; WhatsApp, call and callback options; address suggestions | **Done** in code; **no provider connected or tried live** |
| 7. Admin dashboard | Dashboard, search and alerts; menus, dishes, daily menu, categories, customers, staff accounts, reports, reviews and all settings; changes visible to visitors at once | **Done**; photograph upload waits for Cloudinary |
| 8. Production readiness | Security review, SEO, performance, accessibility, deployment, monitoring, backups, final documentation | **Done** in code and rehearsed locally; **nothing is deployed** |

**Changes from the brief:** sign-in moved from Phase 5 to Phase 3, because a booking belongs to a customer. The admin screens that booking and snack ordering depend on moved from Phase 7 to Phases 3 and 4. Order history and progress came with Phase 4.

## Before online booking can open

The API keeps booking closed, and `/admin/settings` shows **Pending configuration**, until every item below exists. `/catering/book` offers an enquiry form and WhatsApp meanwhile.

| Needed | Where it goes | Now |
|---|---|---|
| Most bookings per lunch or dinner | Admin, Settings | Pending |
| Most guests per lunch or dinner | Admin, Settings | Pending |
| Cancellation and refund policy | Admin, Settings | Pending |
| Delivery times | Admin, Settings | Lunch 11:00–14:00, dinner 18:00–21:00, from the current site; confirm. Customers choose a fixed slot inside them: 11:30–12:00, 12:00–12:30, 12:30–13:00, or 18:00–19:00, 19:00–20:00 |
| A way for customers to sign in: Google (free), WhatsApp codes, or an SMS provider with DLT registration | API variables `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, or `OTP_PROVIDER=msg91_widget` and `MSG91_*`; see [deployment.md](deployment.md) | Pending |

Dish swaps with their prices, and extras with their charges, are set under Admin, Menus. No menu offers any until then, but booking can open without them.

## Before snack ordering can open

Snack ordering has its own switch in `/admin/settings`, which lists whatever is missing. Until it opens, snacks can be looked at and ordered on WhatsApp.

| Needed | Where it goes | Now |
|---|---|---|
| The 12 real snacks: names, descriptions, ingredients, packs, prices, stock and how each is packed | Admin, Products | 12 unpublished placeholders. At least one product must be published |
| Delivery charge and minimum order for each distance band (0 is a valid answer) | Admin, Delivery | Pending. A band without both takes no orders. The charges, and free delivery from an order value, also apply to catering |
| Cancellation policy for snack orders | Admin, Settings | Pending |
| Road distances | Either PIN codes entered under Admin, Delivery, or a Google key (`MAPS_PROVIDER`, `GOOGLE_MAPS_API_KEY`) with the kitchen location under Admin, Settings | Pending |
| A way for customers to sign in | As for booking, above | Pending |

Optional: free delivery from an order value, an extra charge per km, and photographs. Products without a photograph are shown without one.

**Not tested live:** everything Google Maps does is covered by tests with prepared answers only, because there is no key yet. Follow the live check in [deployment.md](deployment.md) before relying on it.

## Phase 8 notes

- **Rehearsed:** a fresh copy of the code was installed, built and run in production mode with an empty database, following [deployment.md](deployment.md). The owner's account, sign-in with secure cookies, an API outage and a restart were tried there. A backup was restored and every table compared.
- **Not done, because it needs accounts and approval:** hosting, domain, live providers, uptime monitor, scheduled backups. [launch-checklist.md](launch-checklist.md) lists the steps. The GitHub checks (CI) have never run either: they start with the first pull request.
- **Security review:** [security.md](security.md) has the findings, fixes and accepted risks.
- **Speed**, measured with Lighthouse for a simulated phone on the development machine: 98 to 100 for performance, 100 for accessibility and best practices, 100 for search once indexing is allowed. Photographs will lower the first figure somewhat. Check again on the real site.
- **Load**, 50 visitors at once on one small machine: about 600 menu pages, 330 availability checks or 40 homepages a second. The homepage is heavier because today's menu is loaded per visit.
- **Search engines:** each page has its own title, description, address and share image; menus and snacks have breadcrumbs, snacks have product data, the homepage has the business data the owner supplied. Nobody can promise a position on Google.

## Phase 7 notes

The owner can now run the business from `/admin` without a developer. No database change was needed.

| Role | May do |
|---|---|
| Staff | Bookings, orders, recording payments, stock, daily menu, callbacks, messages, customers. No revenue totals |
| Admin | All of that, and menus, dishes, prices, dates, delivery, refunds, suspending customers, reports, reviews, settings |
| Super admin | All of that, and staff accounts |

- **The owner's own account must be a super admin.** An account made earlier as Admin cannot add staff. [deployment.md](deployment.md) shows how to raise it.
- **Photograph upload** is built and tested with a simulated Cloudinary only. Until the three `CLOUDINARY_` variables are set, the pages take the address of a photograph in Cloudinary instead.
- **Revenue** is money received less money sent back, on the day it moved in Hyderabad. The value of bookings and orders is shown separately.
- **Reviews** are only what the owner enters, with a box to confirm that a customer really said it and agreed.
- **Snacks** are under `/admin/products`, not `/admin/snacks` as in the brief, because that page existed since Phase 4.

Left out on purpose:

- **Coupons** have a table but no screens. They need rules first: who gets them, and what they reduce.
- **The dish cooked on a chosen date.** Booking still says "changes daily". It needs a rule for days when several dishes of one course are cooked.
- **Reviews written by customers on the site.** They need a moderation rule.
- **A page for the change log.** Every admin change is recorded in `audit_logs`; there is no screen to read it.

Decision open: a menu or dish photograph that is replaced stays in Cloudinary. Clean up there by hand now and then.

## Phase 6: built, and what each part still waits for

Everything below is covered by tests against **simulated** providers. None has run against the real service, because there are no keys yet. Each part has a fallback until it is connected. Setup steps are in [deployment.md](deployment.md).

| Part | Works now, without any account | Waits for |
|---|---|---|
| WhatsApp and call buttons | Yes. Numbers come from Admin, Settings; without a number the button is not shown | Confirm the numbers |
| Callback requests | Yes: form, spam limits, Admin, Callbacks | Business hours and callback settings under Admin, Settings |
| Address suggestions and the map | Typing the address by hand | Google Maps: a server key and a browser key, see [deployment.md](deployment.md). Until then a Geoapify key on the website |
| Distance from the chosen address | Your own figures for PIN codes | The same key with Routes API, and the kitchen location |
| Online payment | Staff record payments and refunds under Admin, Payments | Razorpay test keys, then live keys; "Let customers pay online" under Admin, Settings |
| Email updates | Off | Resend account and a verified domain |
| WhatsApp updates | Off | WhatsApp Business account and Meta's approval of each wording |
| Google sign-in | Off; **without it or SMS, customers cannot sign in on a live site** | Google client id and secret |
| Sign-in codes by WhatsApp | Off | Verified Meta business, permanent token and an approved authentication template |
| Sign-in codes by SMS | Off | MSG91 OTP Widget with its id and token, an auth key, and DLT registration |
| SMS updates | Off | MSG91 account and DLT registration |

How it behaves:

- **Bookings** wait for your approval before payment is asked for ("Look at bookings before payment"). Turn that off to let customers pay straight away. Bookings are paid in full, and the verified payment confirms them. Bookings made earlier with an advance keep it.
- **Unpaid snack orders** are cancelled after 30 minutes and unpaid bookings after the hours you set (no limit by default), but only when online payment is on.
- **Money that arrives too late, or twice,** is refunded by itself.
- **Messages** say "Sent, not yet confirmed" until the provider reports delivery. MSG91's delivery reports are not connected, so SMS stays at "sent".
- **Wording** is under Admin, Messages. SMS updates are off until you turn each one on, because each costs money.

Decisions still open:

- How long to hold unpaid snacks (30 minutes) and how many hours customers get to pay for a booking.
- Whether you review bookings before customers pay.
- How far you travel for events ("Farthest event" under Admin, Settings). While it is empty, no address is refused online and you check each one yourself.
- How customers pay while online payment is off ("How to pay without online payment" under Admin, Settings).
- Refund amounts for each kind of cancellation.
- WhatsApp needs customers to agree to messages. The forms say the number is used for them; your privacy policy should say so too.

## Phase 5 notes

It adds to Phases 1 to 4: no database change, and sign-in is untouched. It needs no configuration of its own, but customers can only sign in once the SMS provider is connected.

- **Tracking asks for a code.** `/track` takes the order or booking number, then signs the customer in with their mobile number. Without that, anyone who sees a number could read an address. An unknown number and someone else's give the same answer.
- **Orders belong to the number the customer signed in with**, not to the contact number typed at checkout. Orders on WhatsApp or by phone are not in the system, so they cannot be tracked.
- **Editing an address never changes earlier orders**, which keep their own copy.

Decisions still open:

- **Changing a mobile number.** Customers cannot; it needs a code to the new number and a rule for lost phones.
- **Deleting an account.** There is no button. What must be kept for tax, and for how long, belongs in the privacy policy, which is still missing.

## Decisions still open in Phase 4

- **How long an unaccepted order holds its packs** when online payment is off. Today until staff accept or cancel it. Each customer can have three waiting.
- **When snacks arrive.** The site promises no delivery day or time, not even for fresh snacks.
- **Customers cancelling after you accept.** They can only cancel before it. Afterwards the site asks them to contact you.

## Left out of Phase 4 on purpose

- **No courier tracking.** The timeline shows the steps staff record.

## Decisions still open in Phase 3

- **How long an unanswered request holds its date.** Today it holds until staff confirm or cancel it. Each customer can have three waiting.
- **Refund amounts.** The policy is stored as text. Staff type the amount of each refund; calculating it needs exact rules.
- **Customers cancelling after confirmation.** They can only withdraw a request before it. Afterwards the site asks them to contact you.

## Left out of Phase 3 on purpose

- **Rotating dishes** are marked "changes daily" on menu pages. See Phase 7.

## Left out of Phase 2 on purpose

- **Instagram gallery:** the homepage links to Instagram. A photo gallery needs the owner's photographs.
- **Policy pages** exist but say "not published yet" until the owner supplies approved text.

## Needed from the owner

The current site already answers several questions; see [reference-site.md](reference-site.md). Nothing is guessed in the code: each item stays blank or switched off until supplied.

| Needed | For phase |
|---|---|
| Homepage reference image, logo, food photographs | Open from 2 |
| Privacy policy and terms | Before launch |
| Confirm the phone, address and Instagram on the current site; supply a real email | Open from 2 |
| Confirm the dish lists on the current site | 3 |
| The 12 snacks: names, weights, prices, stock, packaging, photographs | 4 |
| Delivery charge and minimum order for each distance band; snack cancellation policy | 4 |
| Accounts: Razorpay, MSG91, WhatsApp Business, Resend, Cloudinary, Google Maps | 3–6 |

SMS (DLT registration) and WhatsApp Business approvals in India depend on outside review, so apply early.
