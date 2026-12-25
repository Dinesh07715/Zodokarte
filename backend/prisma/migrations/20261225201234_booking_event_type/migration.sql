-- CreateEnum
CREATE TYPE "EventType" AS ENUM ('WEDDING', 'HOUSE_WARMING', 'BIRTHDAY', 'OFFICE', 'FESTIVAL', 'OTHER');

-- AlterTable
ALTER TABLE "bookings" ADD COLUMN     "event_type" "EventType";
