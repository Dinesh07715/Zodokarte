-- Existing menus stay for lunch and dinner. Adding a value rewrites nothing.
ALTER TYPE "MealSlot" ADD VALUE IF NOT EXISTS 'BREAKFAST' BEFORE 'LUNCH';

-- AlterTable
ALTER TABLE "catering_menus" ADD COLUMN     "meals" "MealSlot"[] DEFAULT ARRAY['LUNCH', 'DINNER']::"MealSlot"[];

-- AlterTable: earlier bookings were not promised boxes.
ALTER TABLE "bookings" ADD COLUMN     "is_boxed" BOOLEAN NOT NULL DEFAULT false;
