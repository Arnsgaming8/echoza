import { promises as dnsPromises } from 'dns';

const EMAIL_REGEX = /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~.-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;
const DOMAIN_REGEX = /^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;
const KNOWN_PROVIDERS = new Set(['gmail.com', 'yahoo.com', 'outlook.com', 'hotmail.com', 'live.com', 'icloud.com', 'aol.com', 'proton.me', 'protonmail.com', 'zoho.com', 'gmx.com', 'yandex.com', 'mail.com', 'me.com', 'msn.com']);

export interface EmailCheckResult {
  ok: boolean;
  reason?: 'format' | 'domain' | 'no_mx';
  domain?: string;
}

export function isValidEmailFormat(email: string): boolean {
  if (!email || email.length > 254 || /\s/.test(email) || email.includes('..')) return false;
  const at = email.indexOf('@');
  if (at <= 0 || at === email.length - 1) return false;
  if (!EMAIL_REGEX.test(email)) return false;
  const [local, domain] = email.split('@');
  if (local.length > 64) return false;
  if (local.startsWith('.') || local.endsWith('.')) return false;
  return domain.split('.').every(part => part.length > 0);
}

export async function isDeliverableEmail(email: string): Promise<EmailCheckResult> {
  const emailTrimmed = (email || '').trim().toLowerCase();
  if (!isValidEmailFormat(emailTrimmed)) return { ok: false, reason: 'format' };
  const domain = emailTrimmed.split('@')[1];
  if (!DOMAIN_REGEX.test(domain) || domain.length > 253) return { ok: false, reason: 'domain', domain };

  const providersWithImplicitMX = ['gmail.com', 'yahoo.com', 'mail.google.com'];

  if (providersWithImplicitMX.includes(domain) || KNOWN_PROVIDERS.has(domain)) {
    return { ok: true, domain };
  }
  try {
    const mx = await dnsPromises.resolveMx(domain);
    if (mx && mx.length > 0 && mx.some(r => r.exchange && r.exchange !== '.')) {
      return { ok: true, domain };
    }
    const fallbackA = await dnsPromises.resolve4(domain);
    if (fallbackA && fallbackA.length > 0) {
      return { ok: true, domain };
    }
    return { ok: false, reason: 'no_mx', domain };
  } catch {
    return { ok: false, reason: 'no_mx', domain };
  }
}
