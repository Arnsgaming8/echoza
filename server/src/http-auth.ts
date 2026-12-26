import { Request, Response } from 'express';
import { verifyAccessToken } from './auth.js';
import { env } from './env.js';

export const ACCESS_COOKIE = 'echoza_at';
export const REFRESH_COOKIE = 'echoza_rt';

export interface AccessIdentity {
  userId: string;
  username: string;
  lastSignInAt: string | null;
}

function parseCookies(header: string | string[] | undefined): Record<string, string> {
  const raw = Array.isArray(header) ? header.join('; ') : header;
  const out: Record<string, string> = {};
  if (!raw) return out;
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    if (!key) continue;
    let value = part.slice(idx + 1).trim();
    if (value.startsWith('"') && value.endsWith('"') && value.length >= 2) {
      value = value.slice(1, -1);
    }
    try {
      value = decodeURIComponent(value);
    } catch {
      // keep the raw value if it is not valid percent-encoding
    }
    out[key] = value;
  }
  return out;
}

export function getCookie(req: Request, name: string): string | null {
  return parseCookies(req.headers.cookie)[name] ?? null;
}

export function getAccessTokenFromCookieHeader(header: string | string[] | undefined): string | null {
  return parseCookies(header)[ACCESS_COOKIE] ?? null;
}

export function getRefreshTokenFromCookieHeader(header: string | string[] | undefined): string | null {
  return parseCookies(header)[REFRESH_COOKIE] ?? null;
}

function isSecureRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  if (proto === 'https') return true;
  const host = String(req.headers.host || '').split(':')[0].trim().toLowerCase();
  return !!host && host !== 'localhost' && host !== '127.0.0.1' && host !== '[::1]';
}

function cookieBase(req: Request) {
  return {
    httpOnly: true,
    secure: isSecureRequest(req),
    sameSite: 'lax' as const,
    path: '/',
  };
}

export function setSessionCookies(
  req: Request,
  res: Response,
  session: { access_token: string; refresh_token: string },
): void {
  const base = cookieBase(req);
  res.cookie(ACCESS_COOKIE, session.access_token, {
    ...base,
    maxAge: env.ACCESS_TOKEN_TTL_MS,
  });
  res.cookie(REFRESH_COOKIE, session.refresh_token, {
    ...base,
    maxAge: env.REFRESH_TOKEN_TTL_MS,
  });
  res.setHeader('Cache-Control', 'no-store');
}

export function clearSessionCookies(req: Request, res: Response): void {
  const base = cookieBase(req);
  res.clearCookie(ACCESS_COOKIE, base);
  res.clearCookie(REFRESH_COOKIE, base);
  res.setHeader('Cache-Control', 'no-store');
}

export async function getRequestAuth(req: Request): Promise<AccessIdentity | null> {
  const token = getCookie(req, ACCESS_COOKIE);
  if (!token) return null;
  const decoded = await verifyAccessToken(token);
  if (!decoded) return null;
  return {
    userId: decoded.userId,
    username: decoded.username,
    lastSignInAt: decoded.lastSignInAt,
  };
}
