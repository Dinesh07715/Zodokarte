-- AlterTable
ALTER TABLE "users" ADD COLUMN     "google_email" TEXT,
ADD COLUMN     "google_subject" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "users_google_subject_key" ON "users"("google_subject");

-- A customer is known by a phone number, a Google account or both. Staff never have a Google account here:
-- only their password opens the admin area.
ALTER TABLE users DROP CONSTRAINT users_identity_check;
ALTER TABLE users ADD CONSTRAINT users_identity_check CHECK (
  (role = 'CUSTOMER' AND (phone IS NOT NULL OR google_subject IS NOT NULL))
  OR (role <> 'CUSTOMER' AND email IS NOT NULL AND password_hash IS NOT NULL AND google_subject IS NULL)
);
ALTER TABLE users ADD CONSTRAINT users_google_check CHECK (
  (google_subject IS NULL) = (google_email IS NULL) AND google_email = lower(google_email)
);
