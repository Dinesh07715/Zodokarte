/*
  Warnings:

  - Added the required column `event_ends_at` to the `bookings` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "bookings" ADD COLUMN     "event_ends_at" TIMESTAMPTZ(3) NOT NULL;

-- AlterTable
ALTER TABLE "dishes" ADD COLUMN     "rotates_daily" BOOLEAN NOT NULL DEFAULT false;
