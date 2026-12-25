# Plan and status

Each phase ends with builds, lint and tests passing, and this file updated.

| Phase | Delivers | Status |
|---|---|---|
| 1. Foundation | Architecture, database, API core, website shell, CI | **Done** |
| 2. Design system and homepage | Navigation, footer, UI components, homepage from real data, About, Contact, policy pages | **Done** |
| 3. Catering | Sessions, customer OTP and staff sign-in; menus, menu builder, daily menu, availability, booking | Next |
| 4. Snacks | Catalogue, delivery eligibility, cart, checkout | |
| 5. Customer accounts | Profile, addresses, histories, tracking | |
| 6. Payments and notifications | Razorpay, webhooks, refunds, WhatsApp, email, SMS | |
| 7. Admin dashboard | All management screens, reports, settings | |
| 8. Production readiness | Security review, SEO, performance, accessibility, deployment, restore test | |

**One change from the brief:** sign-in moves from Phase 5 to the start of Phase 3. A booking belongs to a customer, so it cannot be built or tested securely without sessions.

## Left out of Phase 2 on purpose

- **Sign in, Cart and Track Order** are not in the header yet, because their pages do not work yet. They join it in Phases 3, 4 and 5.
- **Book an Event and Order Snacks** open a prepared WhatsApp message until the real forms exist.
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
| Confirm the dish lists on the current site; permitted swaps and extra charges | 3 |
| Most bookings and guests per meal slot | 3 |
| Confirm the 25% advance; cancellation and refund terms | 3 |
| The 12 snacks: names, weights, prices, stock, packaging, photographs | 4 |
| Delivery charge for each distance band | 4 |
| Accounts: Razorpay, SMS/OTP, WhatsApp Business, email, Cloudinary, maps | 3–6 |

SMS (DLT registration) and WhatsApp Business approvals in India depend on outside review, so apply early.
