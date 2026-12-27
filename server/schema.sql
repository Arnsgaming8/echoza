-- Echoza PostgreSQL schema
-- Matches the production database schema. Run once on a fresh database:
--   psql "$DATABASE_URL" -f server/schema.sql
-- The server also runs bootstrapSchema() at startup to add any newer columns.

CREATE TABLE IF NOT EXISTS conversations (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  is_group boolean DEFAULT false,
  group_name text DEFAULT ''::text,
  group_avatar text DEFAULT ''::text,
  created_by uuid,
  last_message text DEFAULT ''::text,
  last_message_sender_id uuid,
  last_message_at timestamptz,
  direct_pair_key text,
  created_at timestamptz DEFAULT now(),
  deleted_at timestamptz,
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS device_fingerprints (
  user_id uuid NOT NULL,
  device_id text NOT NULL,
  user_agent text,
  last_used_at timestamptz DEFAULT now(),
  created_at timestamptz DEFAULT now(),
  PRIMARY KEY (user_id, device_id)
);

CREATE TABLE IF NOT EXISTS maintenance_runs (
  name text NOT NULL,
  last_run_at timestamptz NOT NULL DEFAULT to_timestamp((0)::double precision),
  last_summary text,
  PRIMARY KEY (name)
);

CREATE TABLE IF NOT EXISTS messages (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL,
  sender_id uuid NOT NULL,
  content text NOT NULL DEFAULT ''::text,
  attachments jsonb DEFAULT '[]'::jsonb,
  read boolean DEFAULT false,
  created_at timestamptz DEFAULT now(),
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS participants (
  conversation_id uuid NOT NULL,
  user_id uuid NOT NULL,
  joined_at timestamptz DEFAULT now(),
  last_read_at timestamptz,
  PRIMARY KEY (conversation_id, user_id)
);

CREATE TABLE IF NOT EXISTS profiles (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  username text NOT NULL,
  password_hash text,
  display_name text DEFAULT ''::text,
  avatar text DEFAULT ''::text,
  last_sign_in_at timestamptz,
  created_at timestamptz DEFAULT now(),
  password_changed_at timestamptz,
  reset_nonce text,
  is_system boolean NOT NULL DEFAULT false,
  last_inactive_notified_at timestamptz,
  email text,
  reset_code_hash text,
  reset_code_expires_at timestamptz,
  totp_secret_enc text,
  totp_pending_secret_enc text,
  totp_enabled boolean NOT NULL DEFAULT false,
  totp_require_login boolean NOT NULL DEFAULT false,
  totp_backup_codes text,
  totp_last_used_step bigint,
  totp_reminder_dismissed boolean NOT NULL DEFAULT false,
  last_expiry_warned_at timestamptz,
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  user_id uuid NOT NULL,
  endpoint text NOT NULL,
  p256dh text NOT NULL,
  auth text NOT NULL,
  created_at timestamptz DEFAULT now(),
  device_id text,
  PRIMARY KEY (user_id, endpoint)
);

CREATE TABLE IF NOT EXISTS read_receipts (
  message_id uuid NOT NULL,
  user_id uuid NOT NULL,
  read_at timestamptz DEFAULT now(),
  PRIMARY KEY (message_id, user_id)
);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  token_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz DEFAULT now(),
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS vapid_keys (
  id text NOT NULL DEFAULT 'current'::text,
  public_key text NOT NULL,
  private_key text NOT NULL,
  created_at timestamptz DEFAULT now(),
  PRIMARY KEY (id)
);

-- Constraints and indexes
ALTER TABLE conversations ADD CONSTRAINT conversations_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id) ON DELETE SET NULL;
ALTER TABLE conversations ADD CONSTRAINT conversations_last_message_sender_id_fkey FOREIGN KEY (last_message_sender_id) REFERENCES profiles(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_conv_created_by ON conversations USING btree (created_by);
CREATE INDEX IF NOT EXISTS idx_conv_is_group ON conversations USING btree (is_group);
CREATE INDEX IF NOT EXISTS idx_conv_last_msg ON conversations USING btree (last_message_at DESC NULLS LAST);
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_conversation_per_pair ON conversations USING btree (direct_pair_key) WHERE (is_group = false);
ALTER TABLE device_fingerprints ADD CONSTRAINT device_fingerprints_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_device_fp_user_time ON device_fingerprints USING btree (user_id, last_used_at DESC);
ALTER TABLE messages ADD CONSTRAINT messages_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE;
ALTER TABLE messages ADD CONSTRAINT messages_sender_id_fkey FOREIGN KEY (sender_id) REFERENCES profiles(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_messages_conv_time ON messages USING btree (conversation_id, created_at);
CREATE INDEX IF NOT EXISTS idx_messages_sender ON messages USING btree (sender_id);
ALTER TABLE participants ADD CONSTRAINT participants_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE;
ALTER TABLE participants ADD CONSTRAINT participants_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_participants_conv ON participants USING btree (conversation_id);
CREATE INDEX IF NOT EXISTS idx_participants_user ON participants USING btree (user_id);
ALTER TABLE profiles ADD CONSTRAINT profiles_username_key UNIQUE (username);
CREATE INDEX IF NOT EXISTS idx_profiles_username_lower ON profiles USING btree (lower(username));
ALTER TABLE push_subscriptions ADD CONSTRAINT push_subscriptions_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_push_user ON push_subscriptions USING btree (user_id);
ALTER TABLE read_receipts ADD CONSTRAINT read_receipts_message_id_fkey FOREIGN KEY (message_id) REFERENCES messages(id) ON DELETE CASCADE;
ALTER TABLE read_receipts ADD CONSTRAINT read_receipts_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_read_receipts_msg ON read_receipts USING btree (message_id);
CREATE INDEX IF NOT EXISTS idx_read_receipts_user ON read_receipts USING btree (user_id);
ALTER TABLE refresh_tokens ADD CONSTRAINT refresh_tokens_token_hash_key UNIQUE (token_hash);
ALTER TABLE refresh_tokens ADD CONSTRAINT refresh_tokens_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_refresh_expires ON refresh_tokens USING btree (expires_at);
CREATE INDEX IF NOT EXISTS idx_refresh_user ON refresh_tokens USING btree (user_id);
