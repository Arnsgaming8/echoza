



















import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';

const PREFIX = 'enc:v1:';

let cachedKey: Buffer | null | undefined;

function getKey(): Buffer | null {
  if (cachedKey === undefined) {
    const raw = process.env.MESSAGE_ENC_KEY;
    if (!raw || raw.trim().length === 0) {
      cachedKey = null;
    } else {
      const buf = Buffer.from(raw.trim(), 'base64');
      if (buf.length !== 32) {
        throw new Error(
          'MESSAGE_ENC_KEY must be a base64-encoded 32-byte key (run: openssl rand -base64 32)',
        );
      }
      cachedKey = buf;
    }
  }
  return cachedKey;
}

export function isMessageEncryptionEnabled(): boolean {
  return getKey() !== null;
}


export function assertMessageEncryptionKeyValid(): void {
  getKey(); 
}


export function encryptMessage(plaintext: string): string {
  const key = getKey();
  if (!key) return plaintext;
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString('base64')}:${tag.toString('base64')}:${enc.toString('base64')}`;
}


export function decryptMessage(stored: string): string {
  const key = getKey();
  if (!key) return stored;
  if (!stored.startsWith(PREFIX)) return stored;
  const parts = stored.slice(PREFIX.length).split(':');
  if (parts.length !== 3) return stored;
  try {
    const iv = Buffer.from(parts[0], 'base64');
    const tag = Buffer.from(parts[1], 'base64');
    const data = Buffer.from(parts[2], 'base64');
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    
    
    warnDecryptFailure(stored);
    return stored;
  }
}

let lastDecryptWarnAt = 0;
function warnDecryptFailure(stored: string): void {
  const now = Date.now();
  if (now - lastDecryptWarnAt < 60_000) return; 
  lastDecryptWarnAt = now;
  console.warn(
    `[message-crypto] could not decrypt a stored message (wrong key, key rotation, or corrupt row). ` +
      `Value starts with: ${stored.slice(0, 24)}`,
  );
}
