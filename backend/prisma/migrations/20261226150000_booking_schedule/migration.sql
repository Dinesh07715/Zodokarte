-- AlterTable: empty for earlier bookings, so nothing is rewritten.
ALTER TABLE "bookings" ADD COLUMN     "delivery_at" TIMESTAMPTZ(3),
ADD COLUMN     "function_starts_at" TIMESTAMPTZ(3),
ADD COLUMN     "serving_at" TIMESTAMPTZ(3),
ADD COLUMN     "setup_at" TIMESTAMPTZ(3);

-- Food cannot be served before it has arrived, or before the event and the setting up have started.
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_schedule_check"
  CHECK ("delivery_at" <= "serving_at" AND "function_starts_at" <= "serving_at" AND ("setup_at" IS NULL OR "setup_at" <= "serving_at"));
