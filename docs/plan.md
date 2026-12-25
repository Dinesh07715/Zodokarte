# Plan and status

Each phase ends with builds, lint and tests passing, and this file updated.

| Phase | Delivers | Status |
|---|---|---|
| 1. Foundation | Architecture, database, API core, website shell, CI | **Done** |
| 2. Design system and homepage | Navigation, footer, UI components, homepage from real data, About, Contact, policy pages | **Done** |
| 3. Catering | Customer OTP and staff sign-in; dish swaps and extras; availability, booking, confirmation and timeline; admin screens for bookings, dates, booking settings and menu changes | **Done**; closed to customers until configured |
| 4. Snacks | Catalogue with search, filters and sorting; delivery by road distance; cart, checkout, orders and their timeline; admin screens for products, categories, prices, stock, delivery and snack orders | **Done**; closed to customers until configured |
| 5. Customer accounts | Profile, saved addresses used by booking and checkout, payment history, ordering again, tracking page | **Done** |
| 6. Payments and notifications | Razorpay, webhooks, refunds, WhatsApp, email, SMS | Next |
| 7. Admin dashboard | All management screens, reports, settings | |
| 8. Production readiness | Security review, SEO, performance, accessibility, deployment, restore test | |

**Changes from the brief:** sign-in moved from Phase 5 to Phase 3, because a booking belongs to a customer. The admin screens that booking and snack ordering depend on moved from Phase 7 to Phases 3 and 4. Order history and progress came with Phase 4.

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

## Before snack ordering can open

Snack ordering has its own switch in `/admin/settings`, which lists whatever is missing. Until it opens, snacks can be looked at and ordered on WhatsApp.

| Needed | Where it goes | Now |
|---|---|---|
| The 12 real snacks: names, descriptions, ingredients, packs, prices, stock and how each is packed | Admin, Products | 12 unpublished placeholders. At least one product must be published |
| Delivery charge and minimum order for each distance band (0 is a valid answer) | Admin, Delivery | Pending. A band without both takes no orders |
| Cancellation policy for snack orders | Admin, Settings | Pending |
| Road distances | Either PIN codes entered under Admin, Delivery, or a Google Maps key (`MAPS_PROVIDER`, `GOOGLE_MAPS_API_KEY`) with the kitchen location under Admin, Settings | Pending |
| SMS provider, for customer sign-in codes | As for booking, above | Pending |

Optional: free delivery from an order value, an extra charge per km, and photographs. Products without a photograph are shown without one.

**Not tested live:** the Google Maps lookup is covered by tests with prepared answers only, because there is no key yet. Try several PIN codes on staging before relying on it.

## Phase 5 notes

It adds to Phases 1 to 4: no database change, and sign-in is untouched. It needs no configuration of its own, but customers can only sign in once the SMS provider is connected.

- **Tracking asks for a code.** `/track` takes the order or booking number, then signs the customer in with their mobile number. Without that, anyone who sees a number could read an address. An unknown number and someone else's give the same answer.
- **Orders belong to the number the customer signed in with**, not to the contact number typed at checkout. Orders on WhatsApp or by phone are not in the system, so they cannot be tracked.
- **Editing an address never changes earlier orders**, which keep their own copy.
- **Payment history is empty** until Phase 6 records payments.

Decisions still open:

- **Changing a mobile number.** Customers cannot; it needs a code to the new number and a rule for lost phones.
- **Deleting an account.** There is no button. What must be kept for tax, and for how long, belongs in the privacy policy, which is still missing.

## Decisions still open in Phase 4

- **How customers pay until Phase 6.** Orders are placed unpaid, and the site says you will contact the customer about payment. Staff arrange it before accepting.
- **How long an unaccepted order holds its packs.** Today until staff accept or cancel it. Each customer can have three waiting.
- **When snacks arrive.** The site promises no delivery day or time, not even for fresh snacks.
- **Customers cancelling after you accept.** They can only cancel before it. Afterwards the site asks them to contact you.

## Left out of Phase 4 on purpose

- **No online payment and no messages** until Phase 6. The order status `PAYMENT_CONFIRMED`, the payment tables and the notification outbox are in place; nothing fills them yet. Staff must check Admin, Snack orders.
- **No photograph upload.** Admin accepts the address of a photograph already in Cloudinary. Uploading needs the Cloudinary account.
- **No courier tracking.** The timeline shows the steps staff record.
- **Coupons** have a table but no screens.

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
| Delivery charge and minimum order for each distance band; snack cancellation policy | 4 |
| Accounts: Razorpay, SMS/OTP, WhatsApp Business, email, Cloudinary, maps | 3–6 |

SMS (DLT registration) and WhatsApp Business approvals in India depend on outside review, so apply early.
