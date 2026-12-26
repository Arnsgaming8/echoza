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
  const key = accountKey(username, ip);
  const entry = accountFails.get(key);
  if (!entry) return { locked: false, retryAfterMs: 0 };
  const now = Date.now();
  if (entry.lockedUntil > now) {
    return { locked: true, retryAfterMs: entry.lockedUntil - now };
  }
  // A lock that has expired starts a fresh count. A zero lockedUntil means
  // the failure count is still building and must not be discarded.
  if (entry.lockedUntil !== 0) accountFails.delete(key);
  return { locked: false, retryAfterMs: 0 };
}

export function recordAccountFailure(username: string, ip: string): { locked: boolean; retryAfterMs: number } {
  const key = accountKey(username, ip);
  const now = Date.now();
  const entry = accountFails.get(key);
  if (entry && entry.lockedUntil > now) {
    return { locked: true, retryAfterMs: entry.lockedUntil - now };
  }
  const count = entry && entry.lockedUntil === 0 ? entry.count : 0;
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

export function getRequestIp(req: { ip?: string; socket?: { remoteAddress?: string } }): string {
  // req.ip uses Express's trust-proxy setting, so its value comes from the
  // trusted proxy hop. Never read the first X-Forwarded-For value: the caller
  // can spoof that value.
  return req.ip || req.socket?.remoteAddress || '';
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
