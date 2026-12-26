import { assertMessageEncryptionKeyValid } from './message-crypto.js';

function required(name: string): string {
  const v = process.env[name];
  if (!v || v.trim().length === 0) {
    throw new Error(`Missing required env var: ${name}`);
  }
  return v;
}

function optionalString(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim().length > 0 ? v : undefined;
}

function intWithDefault(name: string, defaultMs: number): number {
  const raw = process.env[name];
  if (!raw) return defaultMs;
  const n = parseInt(raw, 10);
  if (!Number.isFinite(n) || n <= 0) {
    throw new Error(`Env var ${name} must be a positive integer (got: ${raw})`);
  }
  return n;
}

export const env = {
  DATABASE_URL: required('DATABASE_URL'),
  JWT_SECRET: required('JWT_SECRET'),

  PORT: intWithDefault('PORT', 3001),

  ACCESS_TOKEN_TTL_MS: intWithDefault('ACCESS_TOKEN_TTL_MS', 7 * 24 * 60 * 60 * 1000),
  REFRESH_TOKEN_TTL_MS: intWithDefault(
    'REFRESH_TOKEN_TTL_MS',
    365 * 24 * 60 * 60 * 1000,
  ),

  RENDER_EXTERNAL_URL: optionalString('RENDER_EXTERNAL_URL'),
  PAIR_BASE_URL: optionalString('PAIR_BASE_URL'),
  VAPID_PUBLIC_KEY: optionalString('VAPID_PUBLIC_KEY'),
  VAPID_PRIVATE_KEY: optionalString('VAPID_PRIVATE_KEY'),
  TURN_URL: optionalString('TURN_URL'),
  TURN_USERNAME: optionalString('TURN_USERNAME'),
  TURN_CREDENTIAL: optionalString('TURN_CREDENTIAL'),
  TURN_SECRET: optionalString('TURN_SECRET'),
  TURN_TLS_URL: optionalString('TURN_TLS_URL'),

  MONITORED_USERNAME: optionalString('MONITORED_USERNAME'),

  ADMIN_SECRET: optionalString('ADMIN_SECRET'),

  
  
  MESSAGE_ENC_KEY: optionalString('MESSAGE_ENC_KEY'),
  RESEND_API_KEY: optionalString('RESEND_API_KEY'),
  RECAPTCHA_SITE_KEY: optionalString('RECAPTCHA_SITE_KEY'),
  RECAPTCHA_SECRET_KEY: optionalString('RECAPTCHA_SECRET_KEY'),
  RECAPTCHA_V3_SITE_KEY: optionalString('RECAPTCHA_V3_SITE_KEY'),
  RECAPTCHA_V3_SECRET_KEY: optionalString('RECAPTCHA_V3_SECRET_KEY'),

  R2_ACCOUNT_ID: optionalString('R2_ACCOUNT_ID'),
  R2_ACCESS_KEY_ID: optionalString('R2_ACCESS_KEY_ID'),
  R2_SECRET_ACCESS_KEY: optionalString('R2_SECRET_ACCESS_KEY'),
  R2_BUCKET_NAME: optionalString('R2_BUCKET_NAME'),
  R2_PUBLIC_URL: optionalString('R2_PUBLIC_URL'),
};

export function logEnvSanity(): void {
  const ok: string[] = [];
  const missing: string[] = [];
  const set: string[] = [];
  ok.push('DATABASE_URL', 'JWT_SECRET', 'PORT');
  for (const k of [
    'RENDER_EXTERNAL_URL',
    'VAPID_PUBLIC_KEY',
    'VAPID_PRIVATE_KEY',
    'TURN_URL',
    'TURN_USERNAME',
    'TURN_CREDENTIAL',
    'TURN_SECRET',
    'TURN_TLS_URL',
    'MESSAGE_ENC_KEY',
    'R2_ACCOUNT_ID',
    'R2_ACCESS_KEY_ID',
    'R2_SECRET_ACCESS_KEY',
    'R2_BUCKET_NAME',
    'R2_PUBLIC_URL',
  ] as const) {
    if (env[k]) set.push(k);
  }

  void ok;
  void missing;
  console.log('[env] required OK; optional set:', set.join(', ') || 'none');
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) {
    console.warn('[env] VAPID keys missing — push notifications will be silently dropped.');
  }
  if (!env.ADMIN_SECRET) {
    console.warn('[env] ADMIN_SECRET missing — admin access is disabled.');
  }
  if (!env.MESSAGE_ENC_KEY) {
    console.warn('[env] MESSAGE_ENC_KEY missing — message text will be stored UNENCRYPTED. Generate one with: openssl rand -base64 32');
  } else {
    
    assertMessageEncryptionKeyValid();
  }
  if (!env.R2_ACCOUNT_ID || !env.R2_ACCESS_KEY_ID || !env.R2_SECRET_ACCESS_KEY || !env.R2_BUCKET_NAME) {
    console.warn('[env] R2 vars missing — uploads over 10MB will fail.');
  } else if (env.R2_ACCESS_KEY_ID && env.R2_ACCESS_KEY_ID.length < 16) {
    console.warn('[env] R2_ACCESS_KEY_ID looks too short — check the R2 API token values.');
  }
}
