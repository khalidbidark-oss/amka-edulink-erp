-- Idempotent Migration: Optional 2-Step Verification (2FA)
-- Safe to run multiple times. Does NOT alter or delete any existing user rows.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'TwoFaMethod') THEN
    CREATE TYPE "TwoFaMethod" AS ENUM ('AUTHENTICATOR_APP', 'EMAIL_OTP');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "user_2fa_settings" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "two_fa_enabled" BOOLEAN NOT NULL DEFAULT false,
  "two_fa_method" "TwoFaMethod" NOT NULL DEFAULT 'AUTHENTICATOR_APP',
  "totp_secret_encrypted" TEXT,
  "pending_totp_secret_encrypted" TEXT,
  "backup_codes_hashed" JSONB,
  "two_fa_enabled_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "user_2fa_settings_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "user_2fa_settings_user_id_key"
  ON "user_2fa_settings"("user_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'user_2fa_settings_user_id_fkey'
  ) THEN
    ALTER TABLE "user_2fa_settings"
      ADD CONSTRAINT "user_2fa_settings_user_id_fkey"
      FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "user_trusted_devices" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "device_token_hash" TEXT NOT NULL,
  "device_label" TEXT NOT NULL,
  "ip_address" TEXT,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "last_used_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "user_trusted_devices_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "user_trusted_devices_device_token_hash_key"
  ON "user_trusted_devices"("device_token_hash");

CREATE INDEX IF NOT EXISTS "user_trusted_devices_user_id_expires_at_idx"
  ON "user_trusted_devices"("user_id", "expires_at");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'user_trusted_devices_user_id_fkey'
  ) THEN
    ALTER TABLE "user_trusted_devices"
      ADD CONSTRAINT "user_trusted_devices_user_id_fkey"
      FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "email_otp_challenges" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "otp_hash" TEXT NOT NULL,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "used" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "email_otp_challenges_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "email_otp_challenges_otp_hash_key"
  ON "email_otp_challenges"("otp_hash");

CREATE INDEX IF NOT EXISTS "email_otp_challenges_user_id_used_expires_at_idx"
  ON "email_otp_challenges"("user_id", "used", "expires_at");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'email_otp_challenges_user_id_fkey'
  ) THEN
    ALTER TABLE "email_otp_challenges"
      ADD CONSTRAINT "email_otp_challenges_user_id_fkey"
      FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
