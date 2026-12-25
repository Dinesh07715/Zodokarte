-- CreateEnum
CREATE TYPE "CallbackReason" AS ENUM ('CATERING', 'SNACKS', 'EXISTING_ORDER', 'OTHER');

-- CreateEnum
CREATE TYPE "CallbackStatus" AS ENUM ('NEW', 'CONTACTED', 'COMPLETED', 'CANCELLED');

-- CreateTable
CREATE TABLE "callback_requests" (
    "id" UUID NOT NULL,
    "idempotency_key" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "reason" "CallbackReason" NOT NULL,
    "preferred_at" TIMESTAMPTZ(3) NOT NULL,
    "message" TEXT,
    "status" "CallbackStatus" NOT NULL DEFAULT 'NEW',
    "ip_address" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "callback_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "callback_notes" (
    "id" UUID NOT NULL,
    "callback_id" UUID NOT NULL,
    "author_id" UUID,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "callback_notes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "callback_requests_idempotency_key_key" ON "callback_requests"("idempotency_key");

-- CreateIndex
CREATE INDEX "callback_requests_status_preferred_at_idx" ON "callback_requests"("status", "preferred_at");

-- CreateIndex
CREATE INDEX "callback_requests_phone_created_at_idx" ON "callback_requests"("phone", "created_at");

-- CreateIndex
CREATE INDEX "callback_requests_ip_address_created_at_idx" ON "callback_requests"("ip_address", "created_at");

-- CreateIndex
CREATE INDEX "callback_notes_callback_id_idx" ON "callback_notes"("callback_id");

-- CreateIndex
CREATE INDEX "callback_notes_author_id_idx" ON "callback_notes"("author_id");

-- AddForeignKey
ALTER TABLE "callback_notes" ADD CONSTRAINT "callback_notes_callback_id_fkey" FOREIGN KEY ("callback_id") REFERENCES "callback_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "callback_notes" ADD CONSTRAINT "callback_notes_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
