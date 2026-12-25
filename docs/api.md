# API

Base path `/api/v1`. Swagger UI is at `/docs` on the API host (off in production unless `ENABLE_API_DOCS=true`).

| Method and path | Purpose |
|---|---|
| `GET /health/live` | The process is running |
| `GET /health/ready` | The database is reachable (503 if not) |
| `GET /settings/public` | Business details, booking rules and policy texts for visitors |
| `GET /catering/menus?featured=true` | Menus on sale, with dishes in course order |
| `GET /catering/menus/:slug` | One menu |
| `GET /catering/dishes?featured=true` | Dishes; featured ones appear on the homepage |
| `GET /catering/daily-menu/today` | Today's published kitchen menu |
| `GET /catering/menus/:slug/customization` | Dish swaps and extras offered on a menu |
| `POST /auth/otp/request`, `/auth/otp/verify` | Customer sign-in |
| `POST /auth/staff/login`, `/auth/logout`; `GET /auth/session` | Staff sign-in, sign-out, who is signed in |
| `GET /bookings/window` | Whether online booking is open |
| `GET /bookings/availability?from&days&guests` | Which dates and meals are free |
| `POST /bookings/quote` | Price of a menu with its changes |
| `POST /bookings`; `GET /bookings`, `/bookings/:number`; `POST /bookings/:number/cancel` | **Customer.** Request, see and withdraw their own bookings |
| `GET /admin/bookings`, `/admin/bookings/:number`; `PATCH …/status`; `POST …/notes` | **Staff.** Handle bookings |
| `GET /admin/availability` | **Staff.** Load and blocks by date |
| `PUT /admin/availability/:date/:slot` | **Admin.** Close or limit a date |
| `GET`, `PATCH /admin/settings` | **Admin.** Business settings; `null` is pending configuration |
| `/admin/menus`, `/admin/menus/:slug`, `…/swaps`, `…/addons` | **Admin.** Swaps, extras and their prices |
| `GET /snacks/products?featured=true` | Published snacks that have a price |
| `GET /delivery/zones` | Snack delivery bands |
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
- Logs record method, path and status only: no query strings, headers or bodies.
- Every route is closed unless its code marks it public. 401 means not signed in, 403 not allowed. Another customer's booking answers 404.
- Requests that change something must come from an address in `CORS_ORIGINS`.
- `POST /bookings` takes choices and the total the customer saw. The server works out its own price and answers `PRICE_CHANGED` if they differ. Repeating an `idempotencyKey` returns the first booking.
- Money is sent as a decimal string (`"149.00"`), instants as ISO 8601 UTC, calendar days as `YYYY-MM-DD`. Lists take `page` and `pageSize`.
