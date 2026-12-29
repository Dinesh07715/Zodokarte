# API

Base path `/api/v1`. Swagger UI is at `/docs` on the API host (off in production unless `ENABLE_API_DOCS=true`).

| Method and path | Purpose |
|---|---|
| `GET /health/live` | The process is running |
| `GET /health/ready` | The database is reachable (503 if not) |
| `GET /health/work` | No message or payment has been waiting too long (503 if so) |
| `GET /settings/public` | Business details, booking rules and policy texts for visitors |
| `GET /catering/menus?featured=true` | Menus on sale, with dishes in course order |
| `GET /catering/menus/:slug` | One menu |
| `GET /catering/dishes?featured=true` | Dishes; featured ones appear on the homepage |
| `GET /catering/daily-menu/today` | Today's published kitchen menu |
| `GET /catering/menus/:slug/customization` | Dish swaps and extras offered on a menu |
| `POST /auth/otp/request`, `/auth/otp/verify` | Customer sign-in |
| `POST /auth/otp/connect` | **Customer.** Add a number, proven with a code, to an account that uses Google. If the number has an account, they continue in that one |
| `GET /auth/methods` | Which ways to sign in work now |
| `GET /auth/google/start?next&connect`, `/auth/google/callback` | Customer sign-in with Google. Pages for the browser itself: they answer with redirects |
| `POST /auth/staff/login`, `/auth/logout`; `GET /auth/session` | Staff sign-in, sign-out, who is signed in |
| `GET /bookings/window` | Whether online booking is open |
| `GET /bookings/availability?from&days&guests` | Which dates and meals are free |
| `GET /places/status`; `POST /places/suggestions`, `/places/choice`, `/places/at` | Addresses in India while typing, the parts and point of a chosen one, and the address nearest to a pin. Up to 300 an hour for each customer or visitor |
| `POST /bookings/check` | Whether an event can be booked: date, notice, capacity, guests and distance. Reserves nothing; `POST /bookings` checks it all again |
| `POST /bookings/quote` | Price and dishes of a menu with its changes. With a PIN code, and best the exact point, also the delivery charge, as part of the total |
| `POST /bookings`; `GET /bookings`, `/bookings/:number`; `POST /bookings/:number/cancel` | **Customer.** Request, see and withdraw their own bookings |
| `GET /admin/bookings`, `/admin/bookings/:number`; `PATCH …/status`; `POST …/notes` | **Staff.** Handle bookings |
| `GET /admin/availability` | **Staff.** Load and blocks by date |
| `PUT /admin/availability/:date/:slot`; `POST /admin/availability` | **Admin.** Close or limit a date; close or open many at once |
| `GET`, `PATCH /admin/settings` | **Admin.** Business settings; `null` is pending configuration |
| `/admin/menus`, `/admin/menus/:slug`, `…/status`, `…/dishes`, `…/swaps`, `…/addons` | **Admin.** Menus, their dishes and prices, swaps and extras. `DELETE` keeps the bookings of the menu |
| `/admin/dishes`, `/admin/courses`, `/admin/menu-categories` | **Admin** (staff may list dishes). Every change answers with the whole list, except `DELETE`. A course with dishes cannot be deleted |
| `GET /admin/daily-menus?from&days`; `PUT`, `DELETE …/:date` | **Staff.** What is cooked each day |
| `GET /admin/dashboard`, `/admin/attention`, `/admin/search?q` | **Staff.** Figures (money only for admins), what waits, finding things |
| `GET /admin/reports?from&to` | **Admin.** Revenue by day and month, sales, popular menus and snacks, open payments |
| `GET /admin/customers`, `…/:id`; `PATCH …/:id/status` | **Staff.** Customers and their history. **Admin.** Suspend or reactivate |
| `/admin/staff`, `…/:id`, `…/:id/password`; `POST /auth/staff/password` | **Super admin.** Staff accounts, also deleting them. **Staff.** Change their own password |
| `DELETE /admin/bookings/:number`, `/admin/orders/:number`, `/admin/callbacks/:id` | **Admin.** Bookings and orders only when cancelled and without any payment |
| `/admin/reviews` | **Admin.** What customers told the owner |
| `GET`, `POST /admin/uploads` | **Admin.** Permission to send one photograph to Cloudinary |
| `GET /snacks/products?search&category&packaging&inStock&sort&featured` | Published snacks that have a price |
| `GET /snacks/products/:slug`, `/snacks/categories` | One snack with its packs; categories in use |
| `GET`, `PUT /account/profile`; `GET /account/payments` | The signed-in customer's name and email, and their payments. The phone number cannot be edited |
| `POST /account/photo/upload`; `PUT`, `DELETE /account/photo` | One photo of the customer. The first signs one upload to Cloudinary, to a place only this customer has; the second accepts no other address. `canAddPhoto` in the profile is false while Cloudinary is not connected |
| `GET`, `POST /account/addresses`; `PUT`, `DELETE /account/addresses/:id`; `PUT /account/addresses/:id/default` | Saved addresses, at most ten. Every change answers with the whole list, default first |
| `POST /cart/reorder` | Puts an earlier order's items in the cart at today's prices, and names those that could not be added in full |
| `GET /cart`; `POST /cart/items`; `PUT /cart/items/:variantId`, `/cart/pincode` | The visitor's cart, with current prices, stock and delivery. Every change answers with the whole cart |
| `POST /orders`; `GET /orders`, `/orders/:number`; `POST /orders/:number/cancel` | **Customer.** Order what is in the cart, follow it, cancel it before it is accepted |
| `GET /admin/orders`, `/admin/orders/:number`; `PATCH …/status`; `PUT …/delivery` | **Staff.** Handle snack orders, correct the delivery details |
| `GET /admin/products`, `/admin/product-categories`; `POST …/variants/:id/stock` | **Staff.** See products and count stock |
| `/admin/products`, `…/status`, `…/variants`, `…/images`, `/admin/product-categories` | **Admin.** Change or delete products, packs, prices and categories |
| `GET /admin/delivery`; `PUT …/catering`, `…/snacks`; `PUT …/zones`; `PUT`, `DELETE …/pincodes/:pincode` | **Admin.** Delivery charges of catering and of snacks, each saved by itself; distance bands and minimum orders for snacks; road distances, and today's requests to Google Maps |
| `POST /admin/bookings/:number/delivery-charge` | **Staff.** Set the delivery charge of a booking whose distance was not known, once and before payment |
| `GET /delivery/zones` | Snack delivery bands |
| `POST /callbacks` | Ask for a call |
| `GET /admin/callbacks`, `…/:id`; `PATCH …/:id`; `POST …/:id/notes` | **Staff.** Handle callback requests |
| `GET /payments/status`, `/payments/due`; `POST /payments`, `/payments/:id/confirm`, `/payments/:id/check` | Whether online payment is on. **Customer.** What is due, start a payment, prove it. `…/simulate` exists only with the mock provider |
| `GET`, `POST /admin/payments`; `GET …/:id`; `POST …/:id/refunds` | **Staff.** See and record payments. **Admin.** Refund |
| `GET /admin/notifications`; `POST …/:id/retry` | **Staff.** Messages sent and what became of them |
| `GET`, `PUT`, `DELETE /admin/notifications/templates[/:event/:channel]` | **Admin.** Wording, on or off, and connected channels |
| `POST /webhooks/razorpay`, `/webhooks/resend`; `GET`, `POST /webhooks/whatsapp` | **Providers only.** Each call must carry a valid signature |
| `GET /reviews/featured` | Approved reviews picked for the homepage |

## Conventions

- Every failure has the same body. Branch on `code`, not on `message`.

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Some fields are invalid.",
    "details": [{ "field": "guestCount", "messages": ["guestCount must not be less than 10"] }],
    "requestId": "bc868f2d-040b-44f9-9f9f-56344a576262"
  }
}
```

- `requestId` also appears in the `X-Request-Id` header and the server logs.
- Unknown request fields are rejected with 400.
- Too many requests answer 429: 120 a minute per visitor and route, 10 for passwords and codes.
- Logs record method, path and status only: no query strings, headers or bodies.
- Every route is closed unless its code marks it public. 401 means not signed in, 403 not allowed. Another customer's booking or order answers 404.
- Requests that change something from a browser must come from an address in `CORS_ORIGINS`. Webhooks send no `Origin` and are checked by signature.
- `POST /bookings` and `POST /orders` take the total the customer saw. The server works out its own price and answers `PRICE_CHANGED` if they differ. Repeating an `idempotencyKey` returns the first booking or order.
- `POST /orders` sends no items: they come from the cart in the database. An item that cannot be ordered answers `ITEM_UNAVAILABLE`, `ITEM_OUT_OF_STOCK`, `ITEM_NOT_ENOUGH_STOCK` or `ITEM_CANNOT_TRAVEL`.
- Money is sent as a decimal string (`"149.00"`), instants as ISO 8601 UTC, calendar days as `YYYY-MM-DD`. Lists take `page` and `pageSize`.

The role **Staff** only looks: every request of theirs that would change something is answered with 403 `VIEW_ONLY`, unless the route has `@StaffMayChange()` (their own password).

Settings that hold lists or switches: `website.offers`, `catering.events` (one with the `slug` of a built-in event changes it, others are added; its `minGuests` counts on the website only) and `website.showTodaysMenu`.
