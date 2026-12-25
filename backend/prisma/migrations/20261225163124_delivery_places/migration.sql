-- AlterTable
ALTER TABLE "addresses" ADD COLUMN     "place_id" TEXT;

-- AlterTable
ALTER TABLE "bookings" ADD COLUMN     "place_id" TEXT,
ADD COLUMN     "state" TEXT;

-- AlterTable
ALTER TABLE "carts" ADD COLUMN     "place_id" TEXT;

-- AlterTable
ALTER TABLE "snack_orders" ADD COLUMN     "place_id" TEXT,
ADD COLUMN     "state" TEXT;
