

















import bcrypt from 'bcryptjs';
import { createHash, randomInt, timingSafeEqual } from 'crypto';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import { env } from './env.js';
import { fetchOne, fetchAll, tx } from './db.js';
import { touchLastSignIn } from './account-deletion.js';
import {
  buildOtpauthUrl,
  decryptTotpSecret,
  encryptTotpSecret,
  generateBackupCodes,
  generateTotpSecret,
  hashBackupCode,
  hashBackupCodes,
  normalizeBackupCode,
  verifyTotpCode,
} from './totp.js';







const BCRYPT_COST = 10;







const pwdChangedAtCache = new Map<
  string,
  { exists: boolean; value: string | null; expiresAt: number }
>();
const PWD_CHANGED_AT_CACHE_TTL_MS = 5_000;

async function getPasswordState(
  userId: string,
): Promise<{ exists: boolean; changedAt: string | null }> {
  const cached = pwdChangedAtCache.get(userId);
  const now = Date.now();
  if (cached && cached.expiresAt > now) {
    return { exists: cached.exists, changedAt: cached.value };
  }
  const profile = await fetchOne<{ password_changed_at: string | null }>(
    `SELECT password_changed_at FROM profiles WHERE id = $1`,
    [userId],
  );
  const exists = !!profile;
  const value = profile?.password_changed_at ?? null;
  pwdChangedAtCache.set(userId, {
    exists,
    value,
    expiresAt: now + PWD_CHANGED_AT_CACHE_TTL_MS,
  });
  return { exists, changedAt: value };
}

export function invalidatePasswordChangedAtCache(userId: string): void {
  pwdChangedAtCache.delete(userId);
}

export function hashPassword(password: string): string {
  return bcrypt.hashSync(password, BCRYPT_COST);
}

export function comparePassword(password: string, hash: string): boolean {
  return bcrypt.compareSync(password, hash);
}





interface AccessTokenClaims {
  sub: string;
  username: string;
  lastSignInAt: string | null;
  
  
  
  iat?: number;
  type: 'access';
}

interface RefreshTokenClaims {
  sub: string;
  jti: string;
  type: 'refresh';
}


export function signAccessToken(
  userId: string,
  username: string,
  lastSignInAt: string | null,
): string {
  const claims: AccessTokenClaims = {
    sub: userId,
    username,
    lastSignInAt,
    type: 'access',
  };
  return jwt.sign(claims, env.JWT_SECRET, {
    expiresIn: Math.floor(env.ACCESS_TOKEN_TTL_MS / 1000),
    algorithm: 'HS256',
  });
}


export function signRefreshToken(userId: string): {
  plaintext: string;
  hash: string;
  jti: string;
  expiresAt: Date;
} {
  const jti = uuidv4();
  const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_MS);

  const claims: RefreshTokenClaims = {
    sub: userId,
    jti,
    type: 'refresh',
  };
  const plaintext = jwt.sign(claims, env.JWT_SECRET, {
    expiresIn: Math.floor(env.REFRESH_TOKEN_TTL_MS / 1000),
    algorithm: 'HS256',
  });
  const hash = createHash('sha256').update(plaintext).digest('hex');
  return { plaintext, hash, jti, expiresAt };
}


export async function verifyAccessToken(
  token: string,
): Promise<{ userId: string; lastSignInAt: string | null; username: string } | null> {
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET) as AccessTokenClaims;
    if (decoded.type !== 'access') return null;
    
    
    
    
    
    
    const state = await getPasswordState(decoded.sub);
    if (!state.exists) return null;
    if (state.changedAt) {
      const iatSec = decoded.iat ?? 0;
      const pwdChangedSec = Math.floor(new Date(state.changedAt).getTime() / 1000);
      if (iatSec < pwdChangedSec) return null;
    }
    return {
      userId: decoded.sub,
      lastSignInAt: decoded.lastSignInAt ?? null,
      username: decoded.username,
    };
  } catch {
    return null;
  }
}


export async function verifyRefreshToken(token: string): Promise<string | null> {
  let decoded: RefreshTokenClaims;
  try {
    decoded = jwt.verify(token, env.JWT_SECRET) as RefreshTokenClaims;
    if (decoded.type !== 'refresh') return null;
  } catch {
    return null;
  }
  const hash = createHash('sha256').update(token).digest('hex');
  const row = await fetchOne<{ user_id: string }>(
    `SELECT user_id FROM refresh_tokens
       WHERE token_hash = $1
         AND expires_at > NOW()`,
    [hash],
  );
  return row?.user_id ?? null;
}


type RotatedSession = {
  ok: true;
  userId: string;
  access: string;
  refresh: string;
  refreshExpiresAt: Date;
};

// Browsers share cookies across tabs. If two tabs refresh at the same time, the
// second request presents the token that the first request just rotated.
// Return the same new session for a short grace window so the tabs do not log
// each other out.
const ROTATE_REFRESH_GRACE_MS = 10_000;
const ROTATE_REFRESH_GRACE_MAX = 2000;
const rotatedRefreshGrace = new Map<string, { result: RotatedSession; expiresAt: number }>();

function pruneRotatedRefreshGrace(now = Date.now()): void {
  for (const [hash, entry] of rotatedRefreshGrace) {
    if (entry.expiresAt <= now) rotatedRefreshGrace.delete(hash);
  }
  while (rotatedRefreshGrace.size > ROTATE_REFRESH_GRACE_MAX) {
    const oldest = rotatedRefreshGrace.keys().next().value;
    if (oldest === undefined) break;
    rotatedRefreshGrace.delete(oldest);
  }
}

export async function rotateRefreshToken(
  oldTokenPlaintext: string,
): Promise<RotatedSession | { ok: false }> {
  let decoded: RefreshTokenClaims;
  try {
    decoded = jwt.verify(oldTokenPlaintext, env.JWT_SECRET) as RefreshTokenClaims;
    if (decoded.type !== 'refresh') return { ok: false };
  } catch {
    return { ok: false };
  }

  const oldHash = createHash('sha256').update(oldTokenPlaintext).digest('hex');
  pruneRotatedRefreshGrace();
  const cached = rotatedRefreshGrace.get(oldHash);
  if (cached && cached.expiresAt > Date.now()) return cached.result;

  const profile = await fetchOne<{ username: string; last_sign_in_at: string | null }>(
    `SELECT username, last_sign_in_at FROM profiles WHERE id = $1`,
    [decoded.sub],
  );
  if (!profile) return { ok: false };

  const swap = await tx(async (client) => {
    const claimR = await client.query<{ user_id: string }>(
      `DELETE FROM refresh_tokens
         WHERE token_hash = $1 AND expires_at > NOW()
         RETURNING user_id`,
      [oldHash],
    );
    if (claimR.rows.length === 0) return null;
    const claimedUserId = claimR.rows[0].user_id;
    if (decoded.sub !== claimedUserId) return null;
    const next = signRefreshToken(claimedUserId);
    await client.query(
      `INSERT INTO refresh_tokens (user_id, token_hash, expires_at)
         VALUES ($1, $2, $3)`,
      [claimedUserId, next.hash, next.expiresAt],
    );
    return { userId: claimedUserId, next };
  });

  if (!swap) {
    // A concurrent request may still be completing the rotation and writing the
    // grace entry. Wait briefly for it before treating the token as invalid.
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const late = rotatedRefreshGrace.get(oldHash);
      if (late && late.expiresAt > Date.now()) return late.result;
      await new Promise<void>((resolve) => setTimeout(resolve, 40));
    }
    return { ok: false };
  }

  const access = signAccessToken(swap.userId, profile.username, profile.last_sign_in_at);
  const result: RotatedSession = {
    ok: true,
    userId: swap.userId,
    access,
    refresh: swap.next.plaintext,
    refreshExpiresAt: swap.next.expiresAt,
  };
  rotatedRefreshGrace.set(oldHash, {
    result,
    expiresAt: Date.now() + ROTATE_REFRESH_GRACE_MS,
  });
  pruneRotatedRefreshGrace();
  return result;
}

export async function revokeRefreshToken(token: string): Promise<void> {
  const hash = createHash('sha256').update(token).digest('hex');
  await tx(async (client) => {
    await client.query('DELETE FROM refresh_tokens WHERE token_hash = $1', [hash]);
  });
}





export interface UserRecord {
  id: string;
  username: string;
  avatar: string;
  online: boolean;
}

export interface AuthResult {
  access_token: string;
  refresh_token: string;
  user: UserRecord;
}

export async function registerUser(
  username: string,
  password: string,
  email: string,
  deviceId?: string,
  userAgent?: string,
): Promise<AuthResult> {
  
  
  
  
  password = password.trim();
  const cleanEmail = email?.trim() || null;
  const nowIso = new Date().toISOString();
  const newId = uuidv4();
  const passwordHash = hashPassword(password);

  const inserted = await fetchOne<{ id: string; username: string; avatar: string }>(
    `INSERT INTO profiles (id, username, password_hash, email, last_sign_in_at, created_at)
       VALUES ($1, $2, $3, $4, $5, $5)
       ON CONFLICT (username) DO NOTHING
       RETURNING id, username, avatar`,
    [newId, username, passwordHash, cleanEmail, nowIso],
  );
  if (!inserted) {
    
    const err = new Error('Username already taken');
    (err as any).code = 'USERNAME_TAKEN';
    throw err;
  }

  if (deviceId) {
    await recordDeviceFingerprint(inserted.id, deviceId, userAgent);
  }

  const refresh = signRefreshToken(inserted.id);
  await fetchOne(
    `INSERT INTO refresh_tokens (user_id, token_hash, expires_at)
       VALUES ($1, $2, $3)`,
    [inserted.id, refresh.hash, refresh.expiresAt],
  );

  const access = signAccessToken(inserted.id, inserted.username, nowIso);
  return {
    access_token: access,
    refresh_token: refresh.plaintext,
    user: { id: inserted.id, username: inserted.username, avatar: inserted.avatar, online: false },
  };
}

export type LoginResult =
  | ({ status: 'ok' } & AuthResult)
  | { status: 'requires_totp' }
  | { status: 'invalid_totp'; locked: boolean };

export async function loginUser(
  username: string,
  password: string,
  deviceId?: string,
  userAgent?: string,
  totpCode?: string,
): Promise<LoginResult> {
  
  
  
  
  
  username = username.trim();
  password = password.trim();
  const profile = await fetchOne<{
    id: string;
    username: string;
    avatar: string;
    password_hash: string | null;
    last_sign_in_at: string | null;
    totp_enabled: boolean;
    totp_require_login: boolean;
  }>(
    `SELECT id, username, avatar, password_hash, last_sign_in_at, totp_enabled, totp_require_login
       FROM profiles
       WHERE username = $1`,
    [username],
  );
  if (!profile) {
    throw new Error('Invalid username or password');
  }

  
  
  
  
  
  if (!profile.password_hash) {
    throw new Error('Invalid username or password');
  }

  if (!comparePassword(password, profile.password_hash)) {
    throw new Error('Invalid username or password');
  }

  if (profile.totp_enabled && profile.totp_require_login) {
    const cleanTotpCode = (totpCode || '').trim();
    if (!cleanTotpCode) return { status: 'requires_totp' };
    const proof = await consumeTotpProof(profile.id, cleanTotpCode);
    if (proof === 'locked') return { status: 'invalid_totp', locked: true };
    if (proof !== 'ok') return { status: 'invalid_totp', locked: false };
  }

  const nowIso = new Date().toISOString();
  await touchLastSignIn(profile.id);

  if (deviceId) {
    await recordDeviceFingerprint(profile.id, deviceId, userAgent);
  }

  const refresh = signRefreshToken(profile.id);
  await fetchOne(
    `INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)`,
    [profile.id, refresh.hash, refresh.expiresAt],
  );

  const access = signAccessToken(profile.id, profile.username, nowIso);
  return {
    status: 'ok',
    access_token: access,
    refresh_token: refresh.plaintext,
    user: {
      id: profile.id,
      username: profile.username,
      avatar: profile.avatar,
      online: false,
    },
  };
}





export async function issueSessionForUser(userId: string): Promise<AuthResult | null> {
  const profile = await fetchOne<{
    id: string;
    username: string;
    avatar: string;
    last_sign_in_at: string | null;
  }>(
    `SELECT id, username, avatar, last_sign_in_at FROM profiles WHERE id = $1`,
    [userId],
  );
  if (!profile) return null;

  const refresh = signRefreshToken(profile.id);
  await fetchOne(
    `INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)`,
    [profile.id, refresh.hash, refresh.expiresAt],
  );
  const access = signAccessToken(profile.id, profile.username, profile.last_sign_in_at);
  return {
    access_token: access,
    refresh_token: refresh.plaintext,
    user: {
      id: profile.id,
      username: profile.username,
      avatar: profile.avatar,
      online: false,
    },
  };
}

export async function getOrCreateDirectConversation(
  userAId: string,
  userBId: string,
): Promise<string> {
  const pair = [userAId, userBId].sort();
  const directPairKey = pair[0] + ':' + pair[1];

  const existing = await fetchOne<{ id: string }>(
    `SELECT id FROM conversations
       WHERE direct_pair_key = $1 AND is_group = FALSE`,
    [directPairKey],
  );
  if (existing?.id) return existing.id;

  const newId = uuidv4();
  const inserted = await fetchOne<{ id: string }>(
    `INSERT INTO conversations (id, is_group, direct_pair_key)
       VALUES ($1, FALSE, $2)
       ON CONFLICT (direct_pair_key) WHERE is_group = FALSE DO NOTHING
       RETURNING id`,
    [newId, directPairKey],
  );
  const convId = inserted?.id ?? newId;

  await fetchAll(
    `INSERT INTO participants (conversation_id, user_id)
       VALUES ($1, $2), ($1, $3)
       ON CONFLICT DO NOTHING`,
    [convId, userAId, userBId],
  );
  return convId;
}


void fetchAll;






export async function recordDeviceFingerprint(
  userId: string,
  deviceId: string,
  userAgent?: string,
): Promise<void> {
  if (!deviceId) return;
  await fetchOne(
    `INSERT INTO device_fingerprints (user_id, device_id, user_agent, last_used_at)
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (user_id, device_id)
       DO UPDATE SET last_used_at = NOW(), user_agent = EXCLUDED.user_agent`,
    [userId, deviceId, userAgent ?? null],
  );
}





const RESET_CODE_TTL_MS = 10 * 60 * 1000;
const RESET_CODE_MAX_ATTEMPTS = 5;
const RESET_CODE_LOCK_MS = 15 * 60 * 1000;
const resetCodeFailures = new Map<string, { count: number; lockedUntil: number }>();

export async function setPasswordResetCode(userId: string): Promise<{ plainCode: string; codeHash: string; expiresAt: Date }> {
  const plainCode = randomInt(0, 1_000_000).toString().padStart(6, '0');
  const codeHash = createHash('sha256').update(plainCode).digest('hex');
  const expiresAt = new Date(Date.now() + RESET_CODE_TTL_MS);
  const current = resetCodeFailures.get(userId);
  if (!current || current.lockedUntil <= Date.now()) {
    resetCodeFailures.delete(userId);
  }
  await fetchOne(
    `UPDATE profiles SET reset_code_hash = $1, reset_code_expires_at = $2 WHERE id = $3`,
    [codeHash, expiresAt, userId],
  );
  return { plainCode, codeHash, expiresAt };
}

export async function verifyResetCode(userId: string, code: string): Promise<boolean> {
  const now = Date.now();
  const failure = resetCodeFailures.get(userId);
  if (failure && failure.lockedUntil > now) return false;

  const cleanCode = String(code || '').trim();
  const codeHash = createHash('sha256').update(cleanCode).digest('hex');
  const row = await fetchOne<{ reset_code_hash: string; reset_code_expires_at: string }>(
    `SELECT reset_code_hash, reset_code_expires_at FROM profiles WHERE id = $1`,
    [userId],
  );
  const storedHash = row?.reset_code_hash || '';
  const expiresMs = row?.reset_code_expires_at ? new Date(row.reset_code_expires_at).getTime() : 0;
  if (!storedHash || !Number.isFinite(expiresMs) || expiresMs < now) return false;

  const expected = Buffer.from(storedHash, 'hex');
  const actual = Buffer.from(codeHash, 'hex');
  const ok = expected.length === actual.length && timingSafeEqual(expected, actual);
  if (ok) {
    resetCodeFailures.delete(userId);
    return true;
  }

  const priorCount = failure && failure.lockedUntil === 0 ? failure.count : 0;
  const nextCount = priorCount + 1;
  if (nextCount >= RESET_CODE_MAX_ATTEMPTS) {
    resetCodeFailures.set(userId, { count: nextCount, lockedUntil: now + RESET_CODE_LOCK_MS });
    // Invalidate the code after too many wrong guesses.
    await clearResetCode(userId);
  } else {
    resetCodeFailures.set(userId, { count: nextCount, lockedUntil: 0 });
  }
  return false;
}

export async function clearResetCode(userId: string): Promise<void> {
  await fetchOne(
    `UPDATE profiles SET reset_code_hash = NULL, reset_code_expires_at = NULL WHERE id = $1`,
    [userId],
  );
}

export async function resetPasswordWithCode(
  userId: string,
  code: string,
  newPassword: string,
): Promise<{ ok: true; access: string; refresh: string; user: UserRecord } | { ok: false; reason: string }> {
  newPassword = newPassword.trim();
  if (newPassword.length < 8) return { ok: false, reason: 'password_too_short' };

  const valid = await verifyResetCode(userId, code);
  if (!valid) return { ok: false, reason: 'invalid_or_expired_code' };

  const nowIso = new Date().toISOString();
  const newHash = hashPassword(newPassword);

  await tx(async (client) => {
    await client.query(
      `UPDATE profiles
         SET password_hash = $1,
             password_changed_at = $2,
             last_sign_in_at = $2,
             reset_code_hash = NULL,
             reset_code_expires_at = NULL
         WHERE id = $3`,
      [newHash, nowIso, userId],
    );
    await client.query(`DELETE FROM refresh_tokens WHERE user_id = $1`, [userId]);
    invalidatePasswordChangedAtCache(userId);
  });

  const profile = await fetchOne<{ id: string; username: string; avatar: string }>(
    `SELECT id, username, avatar FROM profiles WHERE id = $1`,
    [userId],
  );
  if (!profile) return { ok: false, reason: 'user_not_found' };

  const refresh = signRefreshToken(profile.id);
  await fetchOne(
    `INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)`,
    [profile.id, refresh.hash, refresh.expiresAt],
  );
  const access = signAccessToken(profile.id, profile.username, nowIso);
  return {
    ok: true,
    access,
    refresh: refresh.plaintext,
    user: { id: profile.id, username: profile.username, avatar: profile.avatar, online: false },
  };
}

export interface TotpStatus {
  enabled: boolean;
  backupCodesRemaining: number;
  requireLogin: boolean;
  reminderDismissed: boolean;
}

function parseBackupCodes(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((h): h is string => typeof h === 'string') : [];
  } catch {
    return [];
  }
}

export type SetTotpRequireLoginResult =
  | { ok: true; requireLogin: boolean }
  | { ok: false; error: 'not_enabled' | 'not_found' };

export async function setTotpRequireLogin(
  userId: string,
  required: boolean,
): Promise<SetTotpRequireLoginResult> {
  const row = await fetchOne<{ totp_enabled: boolean }>(
    `SELECT totp_enabled FROM profiles WHERE id = $1`,
    [userId],
  );
  if (!row) return { ok: false, error: 'not_found' };
  if (!row.totp_enabled) return { ok: false, error: 'not_enabled' };
  await fetchOne(`UPDATE profiles SET totp_require_login = $1 WHERE id = $2`, [
    required,
    userId,
  ]);
  return { ok: true, requireLogin: required };
}

async function consumeTotpProof(
  userId: string,
  code: string,
): Promise<'ok' | 'invalid' | 'locked'> {
  const now = Date.now();
  const failure = totpFailures.get(userId);
  if (failure && failure.lockedUntil > now) return 'locked';

  const cleanCode = String(code || '').trim();
  type ProofOutcome = 'ok' | 'invalid';
  const outcome = await tx(async (client): Promise<ProofOutcome> => {
    const rowRes = await client.query<{
      totp_enabled: boolean;
      totp_secret_enc: string | null;
      totp_backup_codes: string | null;
      totp_last_used_step: string | null;
    }>(
      `SELECT totp_enabled, totp_secret_enc, totp_backup_codes, totp_last_used_step
         FROM profiles WHERE id = $1 FOR UPDATE`,
      [userId],
    );
    const row = rowRes.rows[0];
    if (!row || !row.totp_enabled || !row.totp_secret_enc) return 'invalid';

    const lastUsed = row.totp_last_used_step != null ? Number(row.totp_last_used_step) : null;
    let matchedStep: number | null = null;
    if (/^\d{6}$/.test(cleanCode)) {
      try {
        const secret = decryptTotpSecret(row.totp_secret_enc);
        matchedStep = verifyTotpCode(secret, cleanCode, { minStepExclusive: lastUsed });
      } catch {
        matchedStep = null;
      }
    }

    const backupCodes = parseBackupCodes(row.totp_backup_codes);
    let usedBackupHash: string | null = null;
    if (matchedStep === null && normalizeBackupCode(cleanCode).length === 8) {
      const hash = hashBackupCode(cleanCode);
      if (backupCodes.includes(hash)) usedBackupHash = hash;
    }
    if (matchedStep === null && !usedBackupHash) return 'invalid';

    if (matchedStep !== null) {
      await client.query(`UPDATE profiles SET totp_last_used_step = $1 WHERE id = $2`, [
        matchedStep,
        userId,
      ]);
    }
    if (usedBackupHash) {
      await client.query(`UPDATE profiles SET totp_backup_codes = $1 WHERE id = $2`, [
        JSON.stringify(backupCodes.filter(h => h !== usedBackupHash)),
        userId,
      ]);
    }
    return 'ok';
  });

  if (outcome === 'ok') {
    totpFailures.delete(userId);
    return 'ok';
  }

  const priorCount = failure && failure.lockedUntil === 0 ? failure.count : 0;
  const nextCount = priorCount + 1;
  if (nextCount >= TOTP_MAX_ATTEMPTS) {
    totpFailures.set(userId, { count: nextCount, lockedUntil: now + TOTP_LOCK_MS });
  } else {
    totpFailures.set(userId, { count: nextCount, lockedUntil: 0 });
  }
  return 'invalid';
}

export async function getTotpStatus(userId: string): Promise<TotpStatus | null> {
  const row = await fetchOne<{
    totp_enabled: boolean;
    totp_backup_codes: string | null;
    totp_require_login: boolean;
    totp_reminder_dismissed: boolean;
  }>(
    `SELECT totp_enabled, totp_backup_codes, totp_require_login, totp_reminder_dismissed FROM profiles WHERE id = $1`,
    [userId],
  );
  if (!row) return null;
  return {
    enabled: !!row.totp_enabled,
    backupCodesRemaining: row.totp_enabled ? parseBackupCodes(row.totp_backup_codes).length : 0,
    requireLogin: !!(row.totp_enabled && row.totp_require_login),
    reminderDismissed: !!row.totp_reminder_dismissed,
  };
}

export async function dismissTotpReminder(userId: string): Promise<boolean> {
  const row = await fetchOne<{ id: string }>(
    `UPDATE profiles SET totp_reminder_dismissed = TRUE WHERE id = $1 RETURNING id`,
    [userId],
  );
  return !!row;
}

export async function beginTotpSetup(
  userId: string,
  username: string,
): Promise<{ secret: string; otpauthUrl: string } | null> {
  const row = await fetchOne<{ totp_enabled: boolean }>(
    `SELECT totp_enabled FROM profiles WHERE id = $1`,
    [userId],
  );
  if (!row || row.totp_enabled) return null;
  const secret = generateTotpSecret();
  await fetchOne(
    `UPDATE profiles SET totp_pending_secret_enc = $1 WHERE id = $2`,
    [encryptTotpSecret(secret), userId],
  );
  return { secret, otpauthUrl: buildOtpauthUrl(username, secret) };
}

export type EnableTotpResult =
  | { ok: true; backupCodes: string[] }
  | { ok: false; error: 'not_started' | 'already_enabled' | 'invalid_code' };

export async function enableTotp(userId: string, code: string): Promise<EnableTotpResult> {
  const row = await fetchOne<{ totp_enabled: boolean; totp_pending_secret_enc: string | null }>(
    `SELECT totp_enabled, totp_pending_secret_enc FROM profiles WHERE id = $1`,
    [userId],
  );
  if (!row) return { ok: false, error: 'not_started' };
  if (row.totp_enabled) return { ok: false, error: 'already_enabled' };
  if (!row.totp_pending_secret_enc) return { ok: false, error: 'not_started' };

  let step: number | null = null;
  try {
    step = verifyTotpCode(decryptTotpSecret(row.totp_pending_secret_enc), code);
  } catch {
    return { ok: false, error: 'not_started' };
  }
  if (step === null) return { ok: false, error: 'invalid_code' };

  const backupCodes = generateBackupCodes();
  const updated = await fetchOne<{ id: string }>(
    `UPDATE profiles
        SET totp_secret_enc = $1,
            totp_pending_secret_enc = NULL,
            totp_enabled = TRUE,
            totp_backup_codes = $2,
            totp_last_used_step = $3,
            reset_code_hash = NULL,
            reset_code_expires_at = NULL
      WHERE id = $4 AND totp_enabled = FALSE
      RETURNING id`,
    [row.totp_pending_secret_enc, JSON.stringify(hashBackupCodes(backupCodes)), step, userId],
  );
  if (!updated) return { ok: false, error: 'already_enabled' };
  return { ok: true, backupCodes };
}

export async function disableTotp(userId: string): Promise<void> {
  await fetchOne(
    `UPDATE profiles
        SET totp_secret_enc = NULL,
            totp_pending_secret_enc = NULL,
            totp_enabled = FALSE,
            totp_require_login = FALSE,
            totp_backup_codes = NULL,
            totp_last_used_step = NULL
      WHERE id = $1`,
    [userId],
  );
  totpFailures.delete(userId);
}

const TOTP_MAX_ATTEMPTS = 5;
const TOTP_LOCK_MS = 15 * 60 * 1000;
const totpFailures = new Map<string, { count: number; lockedUntil: number }>();

export async function resetPasswordWithAuthenticator(
  userId: string,
  code: string,
  newPassword: string,
): Promise<{ ok: true; access: string; refresh: string; user: UserRecord } | { ok: false; reason: string }> {
  newPassword = newPassword.trim();
  if (newPassword.length < 8) return { ok: false, reason: 'password_too_short' };

  const now = Date.now();
  const failure = totpFailures.get(userId);
  if (failure && failure.lockedUntil > now) return { ok: false, reason: 'locked' };

  const nowIso = new Date().toISOString();
  const newHash = hashPassword(newPassword);
  const cleanCode = String(code || '').trim();

  type Outcome = { ok: true } | { ok: false; reason: string };
  const outcome = await tx(async (client): Promise<Outcome> => {
    const rowRes = await client.query<{
      totp_enabled: boolean;
      totp_secret_enc: string | null;
      totp_backup_codes: string | null;
      totp_last_used_step: string | null;
    }>(
      `SELECT totp_enabled, totp_secret_enc, totp_backup_codes, totp_last_used_step
         FROM profiles WHERE id = $1 FOR UPDATE`,
      [userId],
    );
    const row = rowRes.rows[0];
    if (!row || !row.totp_enabled || !row.totp_secret_enc) {
      return { ok: false, reason: 'invalid_or_expired_code' };
    }

    const lastUsed = row.totp_last_used_step != null ? Number(row.totp_last_used_step) : null;
    let matchedStep: number | null = null;
    if (/^\d{6}$/.test(cleanCode)) {
      try {
        const secret = decryptTotpSecret(row.totp_secret_enc);
        matchedStep = verifyTotpCode(secret, cleanCode, { minStepExclusive: lastUsed });
      } catch {
        matchedStep = null;
      }
    }

    const backupCodes = parseBackupCodes(row.totp_backup_codes);
    let usedBackupHash: string | null = null;
    if (matchedStep === null && normalizeBackupCode(cleanCode).length === 8) {
      const hash = hashBackupCode(cleanCode);
      if (backupCodes.includes(hash)) usedBackupHash = hash;
    }
    if (matchedStep === null && !usedBackupHash) {
      return { ok: false, reason: 'invalid_or_expired_code' };
    }

    if (matchedStep !== null) {
      await client.query(`UPDATE profiles SET totp_last_used_step = $1 WHERE id = $2`, [
        matchedStep,
        userId,
      ]);
    }
    if (usedBackupHash) {
      await client.query(`UPDATE profiles SET totp_backup_codes = $1 WHERE id = $2`, [
        JSON.stringify(backupCodes.filter(h => h !== usedBackupHash)),
        userId,
      ]);
    }
    await client.query(
      `UPDATE profiles
          SET password_hash = $1,
              password_changed_at = $2,
              last_sign_in_at = $2,
              reset_code_hash = NULL,
              reset_code_expires_at = NULL
        WHERE id = $3`,
      [newHash, nowIso, userId],
    );
    await client.query(`DELETE FROM refresh_tokens WHERE user_id = $1`, [userId]);
    return { ok: true };
  });

  if (!outcome.ok) {
    if (outcome.reason === 'invalid_or_expired_code') {
      const priorCount = failure && failure.lockedUntil === 0 ? failure.count : 0;
      const nextCount = priorCount + 1;
      if (nextCount >= TOTP_MAX_ATTEMPTS) {
        totpFailures.set(userId, { count: nextCount, lockedUntil: now + TOTP_LOCK_MS });
      } else {
        totpFailures.set(userId, { count: nextCount, lockedUntil: 0 });
      }
    }
    return outcome;
  }

  totpFailures.delete(userId);
  invalidatePasswordChangedAtCache(userId);

  const profile = await fetchOne<{ id: string; username: string; avatar: string }>(
    `SELECT id, username, avatar FROM profiles WHERE id = $1`,
    [userId],
  );
  if (!profile) return { ok: false, reason: 'user_not_found' };

  const refresh = signRefreshToken(profile.id);
  await fetchOne(
    `INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)`,
    [profile.id, refresh.hash, refresh.expiresAt],
  );
  const access = signAccessToken(profile.id, profile.username, nowIso);
  return {
    ok: true,
    access,
    refresh: refresh.plaintext,
    user: { id: profile.id, username: profile.username, avatar: profile.avatar, online: false },
  };
}

type PasswordResetProofRow = {
  reset_code_hash: string | null;
  reset_code_expires_at: string | null;
  totp_enabled: boolean;
  totp_secret_enc: string | null;
  totp_backup_codes: string | null;
  totp_last_used_step: string | null;
};

function matchPasswordResetTotp(row: PasswordResetProofRow, cleanCode: string): {
  matchedStep: number | null;
  usedBackupHash: string | null;
  backupCodes: string[];
} {
  const lastUsed = row.totp_last_used_step != null ? Number(row.totp_last_used_step) : null;
  let matchedStep: number | null = null;
  if (/^\d{6}$/.test(cleanCode) && row.totp_secret_enc) {
    try {
      const secret = decryptTotpSecret(row.totp_secret_enc);
      matchedStep = verifyTotpCode(secret, cleanCode, { minStepExclusive: lastUsed });
    } catch {
      matchedStep = null;
    }
  }
  const backupCodes = parseBackupCodes(row.totp_backup_codes);
  let usedBackupHash: string | null = null;
  if (matchedStep === null && normalizeBackupCode(cleanCode).length === 8) {
    const hash = hashBackupCode(cleanCode);
    if (backupCodes.includes(hash)) usedBackupHash = hash;
  }
  return { matchedStep, usedBackupHash, backupCodes };
}

function passwordResetEmailMatches(row: PasswordResetProofRow, cleanCode: string, now: number): boolean {
  const storedHash = row.reset_code_hash || '';
  const expiresMs = row.reset_code_expires_at ? new Date(row.reset_code_expires_at).getTime() : 0;
  if (!storedHash || !Number.isFinite(expiresMs) || expiresMs < now) return false;
  const expected = Buffer.from(storedHash, 'hex');
  const actual = Buffer.from(createHash('sha256').update(cleanCode).digest('hex'), 'hex');
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function passwordResetEmailAvailable(row: PasswordResetProofRow, now: number): boolean {
  const expiresMs = row.reset_code_expires_at ? new Date(row.reset_code_expires_at).getTime() : 0;
  return !!row.reset_code_hash && Number.isFinite(expiresMs) && expiresMs >= now;
}

function isEmailResetLocked(userId: string, now: number): boolean {
  const failure = resetCodeFailures.get(userId);
  return !!(failure && failure.lockedUntil > now);
}

function isTotpResetLocked(userId: string, now: number): boolean {
  const failure = totpFailures.get(userId);
  return !!(failure && failure.lockedUntil > now);
}

function recordEmailResetAttemptFailure(userId: string, now: number): boolean {
  const failure = resetCodeFailures.get(userId);
  const priorCount = failure && failure.lockedUntil === 0 ? failure.count : 0;
  const nextCount = priorCount + 1;
  if (nextCount >= RESET_CODE_MAX_ATTEMPTS) {
    resetCodeFailures.set(userId, { count: nextCount, lockedUntil: now + RESET_CODE_LOCK_MS });
    return true;
  }
  resetCodeFailures.set(userId, { count: nextCount, lockedUntil: 0 });
  return false;
}

function recordTotpResetAttemptFailure(userId: string, now: number): boolean {
  const failure = totpFailures.get(userId);
  const priorCount = failure && failure.lockedUntil === 0 ? failure.count : 0;
  const nextCount = priorCount + 1;
  if (nextCount >= TOTP_MAX_ATTEMPTS) {
    totpFailures.set(userId, { count: nextCount, lockedUntil: now + TOTP_LOCK_MS });
    return true;
  }
  totpFailures.set(userId, { count: nextCount, lockedUntil: 0 });
  return false;
}

export async function verifyPasswordResetProof(
  userId: string,
  code: string,
): Promise<'ok' | 'invalid' | 'locked'> {
  const now = Date.now();
  const cleanCode = String(code || '').trim();
  const emailLocked = isEmailResetLocked(userId, now);
  const totpLocked = isTotpResetLocked(userId, now);

  const row = await fetchOne<PasswordResetProofRow>(
    `SELECT reset_code_hash, reset_code_expires_at, totp_enabled, totp_secret_enc,
            totp_backup_codes, totp_last_used_step
       FROM profiles WHERE id = $1`,
    [userId],
  );
  if (!row) return 'invalid';

  const emailAvailable = !emailLocked && passwordResetEmailAvailable(row, now);
  if (emailAvailable && passwordResetEmailMatches(row, cleanCode, now)) {
    resetCodeFailures.delete(userId);
    return 'ok';
  }

  const totpAvailable = !totpLocked && !!row.totp_enabled && !!row.totp_secret_enc;
  if (totpAvailable) {
    const proof = matchPasswordResetTotp(row, cleanCode);
    if (proof.matchedStep !== null || proof.usedBackupHash !== null) {
      totpFailures.delete(userId);
      return 'ok';
    }
  }

  if (!emailAvailable && !totpAvailable) {
    return emailLocked || totpLocked ? 'locked' : 'invalid';
  }

  let nowLocked = false;
  if (emailAvailable && recordEmailResetAttemptFailure(userId, now)) {
    await clearResetCode(userId);
    nowLocked = true;
  }
  if (totpAvailable && recordTotpResetAttemptFailure(userId, now)) {
    nowLocked = true;
  }
  return nowLocked ? 'locked' : 'invalid';
}

export async function resetPasswordWithProof(
  userId: string,
  code: string,
  newPassword: string,
): Promise<{ ok: true; access: string; refresh: string; user: UserRecord } | { ok: false; reason: string }> {
  newPassword = newPassword.trim();
  if (newPassword.length < 8) return { ok: false, reason: 'password_too_short' };

  const now = Date.now();
  const nowIso = new Date().toISOString();
  const newHash = hashPassword(newPassword);
  const cleanCode = String(code || '').trim();
  const emailLocked = isEmailResetLocked(userId, now);
  const totpLocked = isTotpResetLocked(userId, now);

  type Outcome = { ok: true } | { ok: false; reason: 'invalid_or_expired_code' | 'locked' };
  const outcome = await tx(async (client): Promise<Outcome> => {
    const rowRes = await client.query<PasswordResetProofRow & { id: string }>(
      `SELECT id, reset_code_hash, reset_code_expires_at, totp_enabled, totp_secret_enc,
              totp_backup_codes, totp_last_used_step
         FROM profiles WHERE id = $1 FOR UPDATE`,
      [userId],
    );
    const row = rowRes.rows[0];
    if (!row) return { ok: false, reason: 'invalid_or_expired_code' };

    const emailAvailable = !emailLocked && passwordResetEmailAvailable(row, now);
    const emailOk = emailAvailable && passwordResetEmailMatches(row, cleanCode, now);
    const totpAvailable = !totpLocked && !!row.totp_enabled && !!row.totp_secret_enc;
    const proof = !emailOk && totpAvailable
      ? matchPasswordResetTotp(row, cleanCode)
      : { matchedStep: null, usedBackupHash: null, backupCodes: [] as string[] };
    const totpOk = proof.matchedStep !== null || proof.usedBackupHash !== null;

    if (!emailOk && !totpOk) {
      let nowLocked = false;
      if (emailAvailable && recordEmailResetAttemptFailure(userId, now)) {
        await client.query(
          `UPDATE profiles SET reset_code_hash = NULL, reset_code_expires_at = NULL WHERE id = $1`,
          [userId],
        );
        nowLocked = true;
      }
      if (totpAvailable && recordTotpResetAttemptFailure(userId, now)) {
        nowLocked = true;
      }
      if (!emailAvailable && !totpAvailable && (emailLocked || totpLocked)) nowLocked = true;
      return nowLocked
        ? { ok: false, reason: 'locked' }
        : { ok: false, reason: 'invalid_or_expired_code' };
    }

    if (emailOk) resetCodeFailures.delete(userId);
    if (totpOk) {
      totpFailures.delete(userId);
      if (proof.matchedStep !== null) {
        await client.query(`UPDATE profiles SET totp_last_used_step = $1 WHERE id = $2`, [
          proof.matchedStep,
          userId,
        ]);
      }
      if (proof.usedBackupHash) {
        await client.query(`UPDATE profiles SET totp_backup_codes = $1 WHERE id = $2`, [
          JSON.stringify(proof.backupCodes.filter(h => h !== proof.usedBackupHash)),
          userId,
        ]);
      }
    }

    await client.query(
      `UPDATE profiles
          SET password_hash = $1,
              password_changed_at = $2,
              last_sign_in_at = $2,
              reset_code_hash = NULL,
              reset_code_expires_at = NULL
        WHERE id = $3`,
      [newHash, nowIso, userId],
    );
    await client.query(`DELETE FROM refresh_tokens WHERE user_id = $1`, [userId]);
    return { ok: true };
  });

  if (!outcome.ok) return outcome;

  invalidatePasswordChangedAtCache(userId);

  const profile = await fetchOne<{ id: string; username: string; avatar: string }>(
    `SELECT id, username, avatar FROM profiles WHERE id = $1`,
    [userId],
  );
  if (!profile) return { ok: false, reason: 'user_not_found' };

  const refresh = signRefreshToken(profile.id);
  await fetchOne(
    `INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)`,
    [profile.id, refresh.hash, refresh.expiresAt],
  );
  const access = signAccessToken(profile.id, profile.username, nowIso);
  return {
    ok: true,
    access,
    refresh: refresh.plaintext,
    user: { id: profile.id, username: profile.username, avatar: profile.avatar, online: false },
  };
}

