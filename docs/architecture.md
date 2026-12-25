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
| **CSRF: `SameSite=Lax` plus an `Origin` check on every state-changing request** | No token plumbing. Webhooks are exempt because they are signed. Built with sessions in Phase 3. |
| **The server computes all prices** | Requests carry only ids and quantities. Unknown fields such as `totalAmount` are rejected, and the database checks that totals add up. |
| **Capacity and stock are reserved by one conditional `UPDATE`** in the same transaction as the booking or order | PostgreSQL's row lock prevents double booking. Unpaid holds expire and give the capacity back. |
| **Payments count only after server-side signature or webhook verification** | Provider ids are unique, so replays do nothing. The API will not start in production with mock payments. |
| **Notifications go through a database outbox** | Queued in the same transaction as the change, sent afterwards, retried. A provider outage cannot lose or block an order. |
| **Delivery rules are data** | A product goes to a zone if they share a packaging type. The owner edits both. |
| **Settings have a typed registry with `null` for "not decided"** | The site never shows an invented phone number, advance amount or delivery charge. |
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
- Each read has a cache tag (`settings`, `menus`, `daily-menu`, `products`, `delivery-zones`, `reviews`). Phase 7 clears these when the owner saves a change.
- An unknown menu address shows "Page not found" with `noindex`, but its HTTP status is 200, because the page shell is sent first.

## Design system

- **Type:** Young Serif for headings, Hind for text. **Colour:** the six brand colours plus three mixes of them (`sand`, `line`, `muted`). Spice orange is too light for text on cream.
- **Banana-leaf drawing** (`features/catering/leaf-meal.tsx`): drawn from a menu's real dishes wherever no photograph is uploaded. Setting a menu's cover image or `business.heroImage` replaces it.
- Sections without content (reviews, popular dishes, products) are left out. Nothing is made up to fill them.

## Known limits to handle

- **Rate limiting** is 120 requests per minute per IP and per API instance. Server rendering reaches the API from Vercel's few IPs, so every public read is cached (`use cache`). Keep it that way.
- **Client IP** depends on `TRUST_PROXY_HOPS`. Too high lets callers forge their address. Verify it on staging.
- **Pinned versions:** Prisma stays on 7.10.1 until `@prisma/client` 8 is stable. TypeScript stays on 5.9 until typescript-eslint supports 7. `overrides` in `backend/package.json` patch two vulnerable packages inside the Prisma CLI; drop them when Prisma updates.
