/*
  Warnings:

  - Added the required column `policy_snapshot` to the `snack_orders` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "carts" ADD COLUMN     "pincode" CHAR(6);

-- AlterTable
ALTER TABLE "delivery_zones" ADD COLUMN     "min_order_amount" DECIMAL(10,2);

-- AlterTable
ALTER TABLE "snack_orders" ADD COLUMN     "policy_snapshot" JSONB NOT NULL;

-- CreateTable
CREATE TABLE "delivery_pincodes" (
    "pincode" CHAR(6) NOT NULL,
    "distance_km" DECIMAL(8,2) NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "delivery_pincodes_pkey" PRIMARY KEY ("pincode")
);

ALTER TABLE carts ADD CONSTRAINT carts_pincode_check CHECK (pincode ~ '^[1-9][0-9]{5}$');
ALTER TABLE delivery_pincodes ADD CONSTRAINT delivery_pincodes_check CHECK (pincode ~ '^[1-9][0-9]{5}$' AND distance_km >= 0);
ALTER TABLE delivery_zones ADD CONSTRAINT delivery_zones_min_order_check CHECK (min_order_amount >= 0);
