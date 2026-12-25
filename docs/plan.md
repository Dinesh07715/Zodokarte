# Plan and status

Each phase ends with builds, lint and tests passing, and this file updated.

| Phase | Delivers | Status |
|---|---|---|
| 1. Foundation | Architecture, database, API core, website shell, CI | **Done** |
| 2. Design system and homepage | Navigation, footer, UI components, homepage from real data, About, Contact, policy pages | **Done** |
| 3. Catering | Customer OTP and staff sign-in; dish swaps and extras; availability, booking, confirmation and timeline; admin screens for bookings, dates, booking settings and menu changes | **Done**; closed to customers until configured |
| 4. Snacks | Catalogue, delivery eligibility, cart, checkout | Next |
| 5. Customer accounts | Profile, addresses, histories, tracking | |
| 6. Payments and notifications | Razorpay, webhooks, refunds, WhatsApp, email, SMS | |
| 7. Admin dashboard | All management screens, reports, settings | |
| 8. Production readiness | Security review, SEO, performance, accessibility, deployment, restore test | |

**Changes from the brief:** sign-in moved from Phase 5 to Phase 3, because a booking belongs to a customer. The admin screens that booking depends on moved from Phase 7 to Phase 3.

## Before online booking can open

The API keeps booking closed, and `/admin/settings` shows **Pending configuration**, until every item below exists. `/catering/book` offers WhatsApp meanwhile.

| Needed | Where it goes | Now |
|---|---|---|
| Most bookings per lunch or dinner | Admin, Settings | Pending |
| Most guests per lunch or dinner | Admin, Settings | Pending |
| Cancellation and refund policy | Admin, Settings | Pending |
| Advance payment | Admin, Settings | 25%, from the current site; confirm |
| Delivery times | Admin, Settings | Lunch 11:00–14:00, dinner 18:00–21:00, from the current site; confirm |
| SMS provider account and DLT registration, for customer sign-in codes | Code (`auth/otp-sender.ts`) and API variables | Pending |

Dish swaps with their prices, and extras with their charges, are set under Admin, Menu changes. No menu offers any until then, but booking can open without them.

## Decisions still open in Phase 3

- **How long an unanswered request holds its date.** Today it holds until staff confirm or cancel it. Each customer can have three waiting.
- **Refund amounts.** The policy is stored as text. Calculating refunds needs exact rules, in Phase 6.
- **Customers cancelling after confirmation.** They can only withdraw a request before it. Afterwards the site asks them to contact you.

## Left out of Phase 3 on purpose

- **No online payment.** Staff arrange the advance themselves before confirming, until Phase 6.
- **No messages.** Neither staff nor customers are notified of a new or changed booking until Phase 6. Staff must check Admin, Bookings.
- **Rotating dishes** are marked "changes daily" on menu pages. Showing the dish for the chosen date needs the daily-menu screens of Phase 7.
- **Full menu, price and staff management** stays in Phase 7.

## Left out of Phase 2 on purpose

- **Cart and Track Order** are not in the header yet, because their pages do not work yet. They join it in Phases 4 and 5.
- **Order Snacks** opens a prepared WhatsApp message until the real form exists.
- **Instagram gallery:** the homepage links to Instagram. A photo gallery needs the owner's photographs.
- **Policy pages** exist but say "not published yet" until the owner supplies approved text.
- **"Request a call back"** is on the current site but not in the brief, so it is not built.

## Needed from the owner

The current site already answers several questions; see [reference-site.md](reference-site.md). Nothing is guessed in the code: each item stays blank or switched off until supplied.

| Needed | For phase |
|---|---|
| Homepage reference image, logo, food photographs | Open from 2 |
| Privacy policy and terms | Before launch |
| Confirm the phone, address and Instagram on the current site; supply a real email | Open from 2 |
| Confirm the dish lists on the current site | 3 |
| The 12 snacks: names, weights, prices, stock, packaging, photographs | 4 |
| Delivery charge for each distance band | 4 |
| Accounts: Razorpay, SMS/OTP, WhatsApp Business, email, Cloudinary, maps | 3–6 |

SMS (DLT registration) and WhatsApp Business approvals in India depend on outside review, so apply early.
