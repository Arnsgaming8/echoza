import { randomBytes } from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import { fetchOne } from './db.js';
import { hashPassword } from './auth.js';

export const SYSTEM_ACCOUNT_USERNAME = 'Echoza Accounts';

export async function bootstrapSchema(): Promise<void> {
  await fetchOne(
    `ALTER TABLE conversations ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ`,
  );
  await fetchOne(
    `ALTER TABLE profiles ADD COLUMN IF NOT EXISTS is_system BOOLEAN NOT NULL DEFAULT FALSE`,
  );
  await fetchOne(
    `ALTER TABLE profiles ADD COLUMN IF NOT EXISTS last_inactive_notified_at TIMESTAMPTZ`,
  );
  await fetchOne(
    `ALTER TABLE profiles ADD COLUMN IF NOT EXISTS last_expiry_warned_at TIMESTAMPTZ`,
  );
  await fetchOne(
    `ALTER TABLE profiles ADD COLUMN IF NOT EXISTS email TEXT`,
  );
  await fetchOne(
    `ALTER TABLE profiles ADD COLUMN IF NOT EXISTS reset_code_hash TEXT`,
  );
  await fetchOne(
    `ALTER TABLE profiles ADD COLUMN IF NOT EXISTS reset_code_expires_at TIMESTAMPTZ`,
  );
  await fetchOne(
    `ALTER TABLE profiles ADD COLUMN IF NOT EXISTS totp_secret_enc TEXT`,
  );
  await fetchOne(
    `ALTER TABLE profiles ADD COLUMN IF NOT EXISTS totp_pending_secret_enc TEXT`,
  );
  await fetchOne(
    `ALTER TABLE profiles ADD COLUMN IF NOT EXISTS totp_enabled BOOLEAN NOT NULL DEFAULT FALSE`,
  );
  await fetchOne(
    `ALTER TABLE profiles ADD COLUMN IF NOT EXISTS totp_require_login BOOLEAN NOT NULL DEFAULT FALSE`,
  );
  await fetchOne(
    `ALTER TABLE profiles ADD COLUMN IF NOT EXISTS totp_backup_codes TEXT`,
  );
  await fetchOne(
    `ALTER TABLE profiles ADD COLUMN IF NOT EXISTS totp_last_used_step BIGINT`,
  );
  await fetchOne(
    `ALTER TABLE profiles ADD COLUMN IF NOT EXISTS totp_reminder_dismissed BOOLEAN NOT NULL DEFAULT FALSE`,
  );

  await fetchOne(
    `ALTER TABLE push_subscriptions ADD COLUMN IF NOT EXISTS device_id TEXT`,
  );
  await fetchOne(
    `CREATE TABLE IF NOT EXISTS upload_quota (
       user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
       quota_day DATE NOT NULL,
       file_count INTEGER NOT NULL DEFAULT 0,
       bytes BIGINT NOT NULL DEFAULT 0,
       PRIMARY KEY (user_id, quota_day)
     )`,
  );
  await fetchOne(
    `CREATE TABLE IF NOT EXISTS device_fingerprints (
       user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
       device_id TEXT NOT NULL,
       user_agent TEXT,
       last_used_at TIMESTAMPTZ,
       created_at TIMESTAMPTZ DEFAULT NOW(),
       PRIMARY KEY (user_id, device_id)
     )`,
  );
  await fetchOne(
    `DELETE FROM device_fingerprints df
       WHERE NOT EXISTS (
         SELECT 1 FROM profiles p WHERE p.id = df.user_id
       )`,
  );
  await fetchOne(
    `DO $$ BEGIN
       IF NOT EXISTS (
         SELECT 1 FROM pg_constraint
          WHERE conrelid = 'device_fingerprints'::regclass AND contype = 'p'
       ) THEN
         ALTER TABLE device_fingerprints ADD PRIMARY KEY (user_id, device_id);
       END IF;
     END $$`,
  );
  await fetchOne(
    `DO $$ BEGIN
       IF NOT EXISTS (
         SELECT 1 FROM pg_constraint
          WHERE conrelid = 'device_fingerprints'::regclass
            AND conname = 'device_fingerprints_user_id_fkey'
       ) THEN
         ALTER TABLE device_fingerprints
           ADD CONSTRAINT device_fingerprints_user_id_fkey
           FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
       END IF;
     END $$`,
  );

  const existing = await fetchOne<{ id: string }>(
    `SELECT id FROM profiles WHERE username = $1`,
    [SYSTEM_ACCOUNT_USERNAME],
  );
  if (!existing) {
    const passwordHash = hashPassword(randomBytes(32).toString('hex'));
    await fetchOne(
      `INSERT INTO profiles (id, username, password_hash, is_system, created_at)
         VALUES ($1, $2, $3, TRUE, NOW())
         ON CONFLICT (username) DO NOTHING`,
      [uuidv4(), SYSTEM_ACCOUNT_USERNAME, passwordHash],
    );
  }
}
