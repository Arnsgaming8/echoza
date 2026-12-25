import rateLimit from 'express-rate-limit';

export const globalApiLimiter = rateLimit({
  windowMs: 60_000,
  limit: 120,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) =>
    req.method === 'GET' && /^\/api\/files\/progress\//.test(req.originalUrl.split('?')[0]),
  message: { error: 'Too many requests. Try again later.' },
});

export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts. Try again later.' },
});

const ACCOUNT_LOCK_MAX_FAILS = 5;
const ACCOUNT_LOCK_WINDOW_MS = 15 * 60 * 1000;

const accountFails = new Map<string, { count: number; lockedUntil: number }>();

function accountKey(username: string, ip: string): string {
  return `${username.toLowerCase()}:${ip}`;
}

export function checkAccountLock(username: string, ip: string): { locked: boolean; retryAfterMs: number } {
  const entry = accountFails.get(accountKey(username, ip));
  if (!entry) return { locked: false, retryAfterMs: 0 };
  const remaining = entry.lockedUntil - Date.now();
  if (remaining > 0) return { locked: true, retryAfterMs: remaining };
  accountFails.delete(accountKey(username, ip));
  return { locked: false, retryAfterMs: 0 };
}

export function recordAccountFailure(username: string, ip: string): { locked: boolean; retryAfterMs: number } {
  const key = accountKey(username, ip);
  const now = Date.now();
  const entry = accountFails.get(key);
  const count = entry && entry.lockedUntil <= now ? 0 : entry?.count || 0;
  const next = count + 1;
  if (next >= ACCOUNT_LOCK_MAX_FAILS) {
    accountFails.set(key, { count: next, lockedUntil: now + ACCOUNT_LOCK_WINDOW_MS });
    return { locked: true, retryAfterMs: ACCOUNT_LOCK_WINDOW_MS };
  }
  accountFails.set(key, { count: next, lockedUntil: 0 });
  return { locked: false, retryAfterMs: 0 };
}

export function clearAccountFailures(username: string, ip: string): void {
  accountFails.delete(accountKey(username, ip));
}

export function getRequestIp(req: { ip?: string; headers?: Record<string, string | string[] | undefined> }): string {
  const fwd = req.headers?.['x-forwarded-for'];
  const first = Array.isArray(fwd) ? fwd[0] : fwd;
  if (typeof first === 'string' && first.length > 0) return first.split(',')[0].trim();
  return req.ip || '';
}

const SOCKET_BUCKET_CAPACITY = 60;
const SOCKET_BUCKET_REFILL_PER_SEC = 30;

const socketBuckets = new WeakMap<object, { tokens: number; lastRefill: number }>();

export function throttleSocketEvent(socket: object): boolean {
  let bucket = socketBuckets.get(socket);
  const now = Date.now();
  if (!bucket) {
    bucket = { tokens: SOCKET_BUCKET_CAPACITY, lastRefill: now };
    socketBuckets.set(socket, bucket);
  }
  const elapsedSec = (now - bucket.lastRefill) / 1000;
  bucket.tokens = Math.min(
    SOCKET_BUCKET_CAPACITY,
    bucket.tokens + elapsedSec * SOCKET_BUCKET_REFILL_PER_SEC,
  );
  bucket.lastRefill = now;
  if (bucket.tokens < 1) return true;
  bucket.tokens -= 1;
  return false;
}
