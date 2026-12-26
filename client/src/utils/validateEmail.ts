const EMAIL_RE = /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~.-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;

export function isValidEmail(value: string): boolean {
  const email = (value || '').trim();
  if (!email || email.length > 254 || /\s/.test(email) || email.includes('..')) return false;
  const at = email.indexOf('@');
  if (at <= 0 || at === email.length - 1 || !EMAIL_RE.test(email)) return false;
  const [local, domain] = email.split('@');
  if (local.length > 64 || local.startsWith('.') || local.endsWith('.')) return false;
  return domain.split('.').every((part) => part.length > 0);
}

export function getEmailError(value: string): string | null {
  if (!value.trim()) return null;
  const email = value.trim();
  if (!email.includes('@')) return 'Email needs an @, e.g. you@gmail.com';
  if (/\s/.test(email)) return "Email can't contain spaces";
  if (email.includes('..')) return 'Email can\'t have ".." in it';
  if (!(email.split('@')[1] || '').includes('.')) return 'Email domain needs a dot, e.g. gmail.com';
  return isValidEmail(email) ? null : "That doesn't look like a valid email address";
}
