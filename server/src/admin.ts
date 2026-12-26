import { timingSafeEqual } from 'crypto';
import jwt from 'jsonwebtoken';
import { env } from './env.js';
import { fetchAll, fetchOne, tx } from './db.js';
import { signAccessToken, signRefreshToken, invalidatePasswordChangedAtCache, AuthResult } from './auth.js';

const ADMIN_SECRET = env.ADMIN_SECRET || '';
export const ADMIN_TOKEN_TTL_SECONDS = 15 * 60;

export function isAdminConfigured(): boolean {
  return ADMIN_SECRET.length > 0;
}

interface AdminTokenClaims {
  sub: string;
  type: 'admin';
}

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

export function verifyAdminSecret(secret: string): boolean {
  if (!ADMIN_SECRET || typeof secret !== 'string') return false;
  return safeEqual(secret, ADMIN_SECRET);
}

export function signAdminToken(): string {
  if (!ADMIN_SECRET) throw new Error('Admin access is disabled');
  const claims: AdminTokenClaims = { sub: 'admin', type: 'admin' };
  return jwt.sign(claims, ADMIN_SECRET, {
    expiresIn: ADMIN_TOKEN_TTL_SECONDS,
    algorithm: 'HS256',
  });
}

export function verifyAdminToken(token: string): boolean {
  if (!ADMIN_SECRET) return false;
  try {
    const decoded = jwt.verify(token, ADMIN_SECRET, { algorithms: ['HS256'] }) as AdminTokenClaims;
    return decoded.type === 'admin' && decoded.sub === 'admin';
  } catch {
    return false;
  }
}

export interface AdminAccountRow {
  id: string;
  username: string;
  avatar: string;
  last_sign_in_at: string | null;
  created_at: string | null;
  is_system: boolean;
}

export async function adminSearchAccounts(q: string): Promise<AdminAccountRow[]> {
  const like = '%' + q + '%';
  return fetchAll<AdminAccountRow>(
    `SELECT id, username, avatar, last_sign_in_at, created_at, is_system
       FROM profiles
      WHERE LOWER(username) LIKE LOWER($1)
      ORDER BY is_system DESC, last_sign_in_at DESC NULLS LAST
      LIMIT 30`,
    [like],
  );
}

export async function adminDeleteAccount(userId: string): Promise<boolean> {
  try {
    const deleted = await tx(async (client) => {
      const res = await client.query(
        `DELETE FROM profiles WHERE id = $1 AND is_system = FALSE`,
        [userId],
      );
      if ((res.rowCount ?? 0) === 0) return false;
      await client.query(
        `DELETE FROM conversations
          WHERE is_group = FALSE
            AND NOT EXISTS (
              SELECT 1 FROM participants p WHERE p.conversation_id = conversations.id
            )`,
      );
      return true;
    });
    if (deleted) invalidatePasswordChangedAtCache(userId);
    return true;
  } catch (err: any) {
    console.error('[admin] deleteAccount failed:', err?.message || err);
    return false;
  }
}

export async function adminAccessAccount(
  userId: string,
): Promise<AuthResult | null> {
  const profile = await fetchOne<{
    id: string;
    username: string;
    avatar: string;
    last_sign_in_at: string | null;
  }>(
    `SELECT id, username, avatar, last_sign_in_at
       FROM profiles
      WHERE id = $1`,
    [userId],
  );
  if (!profile) return null;

  const refresh = signRefreshToken(profile.id);
  await fetchOne(
    `INSERT INTO refresh_tokens (user_id, token_hash, expires_at)
       VALUES ($1, $2, $3)`,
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
