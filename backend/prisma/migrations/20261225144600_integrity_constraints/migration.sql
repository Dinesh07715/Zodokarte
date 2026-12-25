-- Invariants Prisma's schema language cannot express. See docs/database.md.
-- Prisma does not track these, so `migrate dev` leaves them alone; change them only by a new migration.

-- Identity
ALTER TABLE users ADD CONSTRAINT users_identity_check CHECK (
  (role = 'CUSTOMER' AND phone IS NOT NULL)
  OR (role <> 'CUSTOMER' AND email IS NOT NULL AND password_hash IS NOT NULL)
);
ALTER TABLE users ADD CONSTRAINT users_email_lowercase_check CHECK (email = lower(email));
ALTER TABLE users ADD CONSTRAINT users_phone_e164_check CHECK (phone ~ '^\+[1-9][0-9]{7,14}$');
ALTER TABLE addresses ADD CONSTRAINT addresses_pincode_check CHECK (pincode ~ '^[1-9][0-9]{5}$');
CREATE UNIQUE INDEX addresses_one_default_per_user ON addresses (user_id) WHERE is_default AND deleted_at IS NULL;

-- Catering
ALTER TABLE catering_menus ADD CONSTRAINT catering_menus_price_check CHECK (price_per_person > 0);
ALTER TABLE catering_menus ADD CONSTRAINT catering_menus_guests_check CHECK (
  min_guests > 0 AND (max_guests IS NULL OR max_guests >= min_guests)
);
ALTER TABLE menu_customization_options ADD CONSTRAINT menu_customization_options_extra_check CHECK (extra_per_person >= 0);
ALTER TABLE menu_addons ADD CONSTRAINT menu_addons_price_check CHECK (price >= 0);

-- Bookings
ALTER TABLE booking_availability ADD CONSTRAINT booking_availability_counts_check CHECK (
  booked_count >= 0 AND booked_guests >= 0
  AND (max_bookings IS NULL OR max_bookings >= 0)
  AND (max_guests IS NULL OR max_guests >= 0)
);
ALTER TABLE bookings ADD CONSTRAINT bookings_guests_check CHECK (guest_count > 0);
ALTER TABLE bookings ADD CONSTRAINT bookings_pincode_check CHECK (pincode ~ '^[1-9][0-9]{5}$');
ALTER TABLE bookings ADD CONSTRAINT bookings_total_check CHECK (
  additional_charges >= 0 AND base_price_per_person >= 0
  AND price_per_person >= base_price_per_person
  AND total_amount = price_per_person * guest_count + additional_charges
);
ALTER TABLE bookings ADD CONSTRAINT bookings_paid_check CHECK (
  advance_amount >= 0 AND advance_amount <= total_amount
  AND amount_paid >= 0 AND amount_paid <= total_amount
);
ALTER TABLE booking_customizations ADD CONSTRAINT booking_customizations_check CHECK (
  unit_price >= 0 AND total_price >= 0 AND (type <> 'SWAP' OR replaced_name IS NOT NULL)
);

-- Snacks
ALTER TABLE product_variants ADD CONSTRAINT product_variants_price_check CHECK (price > 0);
ALTER TABLE product_variants ADD CONSTRAINT product_variants_weight_check CHECK (weight_grams > 0);
ALTER TABLE inventory ADD CONSTRAINT inventory_stock_check CHECK (reserved >= 0 AND quantity >= reserved);
ALTER TABLE carts ADD CONSTRAINT carts_one_owner_check CHECK (num_nonnulls(user_id, guest_token_hash) = 1);
ALTER TABLE cart_items ADD CONSTRAINT cart_items_quantity_check CHECK (quantity > 0);
ALTER TABLE coupons ADD CONSTRAINT coupons_value_check CHECK (
  value > 0 AND (type <> 'PERCENTAGE' OR value <= 100)
  AND (max_discount IS NULL OR max_discount > 0)
);
ALTER TABLE coupons ADD CONSTRAINT coupons_usage_check CHECK (used_count >= 0 AND (usage_limit IS NULL OR used_count <= usage_limit));
ALTER TABLE coupons ADD CONSTRAINT coupons_code_uppercase_check CHECK (code = upper(code));
ALTER TABLE snack_orders ADD CONSTRAINT snack_orders_pincode_check CHECK (pincode ~ '^[1-9][0-9]{5}$');
ALTER TABLE snack_orders ADD CONSTRAINT snack_orders_total_check CHECK (
  subtotal >= 0 AND delivery_charge >= 0
  AND discount_amount >= 0 AND discount_amount <= subtotal
  AND total_amount = subtotal - discount_amount + delivery_charge
);
ALTER TABLE snack_orders ADD CONSTRAINT snack_orders_paid_check CHECK (amount_paid >= 0 AND amount_paid <= total_amount);
ALTER TABLE order_items ADD CONSTRAINT order_items_total_check CHECK (
  quantity > 0 AND unit_price >= 0 AND line_total = unit_price * quantity
);

-- Delivery
ALTER TABLE delivery_zones ADD CONSTRAINT delivery_zones_values_check CHECK (
  min_km >= 0 AND (max_km IS NULL OR max_km > min_km)
  AND (base_charge IS NULL OR base_charge >= 0) AND per_km_charge >= 0
  AND (free_above_amount IS NULL OR free_above_amount >= 0)
);
ALTER TABLE delivery_zones ADD CONSTRAINT delivery_zones_no_overlap
  EXCLUDE USING gist (numrange(min_km, max_km, '(]') WITH &&) WHERE (is_active);

-- Payments
ALTER TABLE payments ADD CONSTRAINT payments_one_target_check CHECK (
  (purpose = 'ORDER_FULL' AND order_id IS NOT NULL AND booking_id IS NULL)
  OR (purpose <> 'ORDER_FULL' AND booking_id IS NOT NULL AND order_id IS NULL)
);
ALTER TABLE payments ADD CONSTRAINT payments_amount_check CHECK (
  amount > 0 AND refunded_amount >= 0 AND refunded_amount <= amount
);
ALTER TABLE payment_transactions ADD CONSTRAINT payment_transactions_amount_check CHECK (amount > 0);

-- Reviews
ALTER TABLE reviews ADD CONSTRAINT reviews_rating_check CHECK (rating BETWEEN 1 AND 5);
