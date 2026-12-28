# Database

PostgreSQL 16 through Prisma. The schema is `backend/prisma/schema.prisma`; its comments explain individual columns.

| Area | Tables |
|---|---|
| Identity | users, customer_profiles, addresses, otp_verifications, sessions |
| Catering catalogue | menu_categories, catering_menus, dish_categories, dishes, menu_items, menu_customization_options, menu_addons, daily_menus, daily_menu_items |
| Bookings | booking_availability, bookings, booking_items, booking_customizations, booking_status_updates, booking_notes |
| Snacks | product_categories, products, product_images, product_variants, inventory, delivery_zones, delivery_pincodes |
| Cart and orders | carts, cart_items, coupons, snack_orders, order_items, delivery_status_updates |
| Payments | payments, payment_transactions, webhook_events |
| Operations | callback_requests, notifications, notification_templates, reviews, business_settings, audit_logs |

## Rules worth knowing

- A customer has a verified phone number, a Google account (`google_subject`) or both. Staff never have a Google account.
- **Role is an enum, not a table.** Permissions are enforced in code, so a new role needs code anyway.
- **Snapshots.** Bookings and orders copy names, prices, address and policy at purchase time.
- **Balance is not stored.** It is `total_amount - amount_paid`.
- **`booking_availability`** has one row per date and meal slot. It holds the owner's blocks and limits and the running totals. Create the row if missing, then reserve with one conditional `UPDATE`; zero rows updated means full or blocked. Cancelling subtracts the same amounts and sets `capacity_released_at`, so it cannot be released twice.
- **`inventory`**: sellable stock is `quantity - reserved`. Reserve with one conditional `UPDATE`, as above.
- **`delivery_zones`** are for snacks. An empty `min_order_amount` takes no orders. Zero is a decision, empty is not. `base_charge` and `per_km_charge` only count until the owner saves delivery charges for a category (see `docs/architecture.md`); `free_above_amount` is no longer read.
- **`delivery_pincodes`** holds road distances only, entered by the owner.
- **Soft deletion** (`deleted_at`) covers users, addresses, dishes, menus, products and variants. Every public query must filter on it.

## Constraints outside the Prisma schema

The `integrity_constraints` migration adds checks Prisma cannot express. Tests in `backend/test/database.e2e-spec.ts` cover the main ones.

- Booking, order and line totals must add up; nobody can pay more than the total.
- A payment belongs to exactly one booking or order, matching its purpose.
- Customers need a phone; staff need an email and password.
- Stock cannot go negative; reserved stock cannot exceed stock on hand.
- Active delivery zones cannot overlap.
- One default address per customer.

## Changing the schema

```bash
npm run db:migrate -- --name describe_the_change
```

Commit the migration. Never edit one that has been deployed. `npm run db:seed` fills only empty tables, so it never overwrites the owner's edits.
