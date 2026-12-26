import { Router, Request, Response } from 'express';
import { createHmac, timingSafeEqual } from 'crypto';
import { readFileSync, existsSync } from 'fs';
import { join } from 'path';
import { sendDiscordNotification } from '../discord.js';

const router = Router();

let cachedSecret: string | null = null;
function getWebhookSecret(): string {
  if (cachedSecret !== null) return cachedSecret;
  const fromProcess = process.env.RESEND_WEBHOOK_SECRET || '';
  if (fromProcess) {
    cachedSecret = fromProcess;
    return cachedSecret;
  }
  try {
    const envPath = join(process.cwd(), '.env');
    if (existsSync(envPath)) {
      const m = readFileSync(envPath, 'utf8').match(/^RESEND_WEBHOOK_SECRET=(.*)$/m);
      if (m) {
        cachedSecret = m[1].trim();
        return cachedSecret;
      }
    }
  } catch {
  }
  cachedSecret = '';
  return cachedSecret;
}

const SEEN_CAP = 5000;
const seenIds = new Set<string>();
const seenOrder: string[] = [];

function markSeen(id: string): boolean {
  if (seenIds.has(id)) return false;
  seenIds.add(id);
  seenOrder.push(id);
  if (seenOrder.length > SEEN_CAP) {
    for (const old of seenOrder.splice(0, seenOrder.length - SEEN_CAP)) seenIds.delete(old);
  }
  return true;
}

function verifySvixSignature(rawBody: Buffer | undefined, headers: Record<string, unknown>): boolean {
  const webhookSecret = getWebhookSecret();
  // Fail closed: if the signing secret is missing, never trust the event.
  if (!webhookSecret) return false;
  const id = String(headers['svix-id'] || '');
  const timestamp = String(headers['svix-timestamp'] || '');
  const signature = String(headers['svix-signature'] || '');
  if (!id || !timestamp || !signature || !rawBody) return false;

  const ts = parseInt(timestamp, 10);
  if (!Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > 300) return false;

  const secretBytes = Buffer.from(webhookSecret.replace(/^whsec_/, ''), 'base64');
  const expected = createHmac('sha256', secretBytes)
    .update(`${id}.${timestamp}.${rawBody.toString('utf8')}`)
    .digest('base64');

  for (const part of signature.split(' ')) {
    const [version, sig] = part.split(',');
    if (version === 'v1' && sig) {
      const a = Buffer.from(sig);
      const b = Buffer.from(expected);
      if (a.length === b.length && timingSafeEqual(a, b)) return true;
    }
  }
  return false;
}

interface ResendEvent {
  type?: string;
  created_at?: string;
  data?: Record<string, unknown>;
}

function describeEmail(data: Record<string, unknown> | undefined): string {
  if (!data) return '(no details)';
  const to = Array.isArray(data.to) ? data.to.join(', ') : String(data.to ?? 'unknown');
  return `"${String(data.subject ?? '(no subject)')}" to ${to}`;
}

router.post('/', (req: Request, res: Response) => {
  res.status(200).json({ received: true });

  setImmediate(() => {
    try {
      const headers = req.headers as Record<string, unknown>;
      const svixId = String(headers['svix-id'] || 'unknown');
      if (!verifySvixSignature((req as Request & { rawBody?: Buffer }).rawBody, headers)) {
        console.warn('[resend-webhook] signature check failed — ignoring event', svixId);
        return;
      }
      if (!markSeen(svixId)) return;

      const event = req.body as ResendEvent;
      const type = event?.type || 'unknown';
      switch (type) {
        case 'email.bounced':
          console.warn(`[resend-webhook] BOUNCED: ${describeEmail(event.data)}`);
          void sendDiscordNotification(`Email BOUNCED: ${describeEmail(event.data)}`, 'Resend');
          break;
        case 'email.complained':
          console.warn(`[resend-webhook] SPAM COMPLAINT: ${describeEmail(event.data)}`);
          void sendDiscordNotification(`Spam complaint: ${describeEmail(event.data)}`, 'Resend');
          break;
        case 'email.delivery_delayed':
          console.warn(`[resend-webhook] DELAYED: ${describeEmail(event.data)}`);
          break;
        default:
          console.log(`[resend-webhook] ${type}: ${describeEmail(event.data)}`);
      }
    } catch (err: any) {
      console.error('[resend-webhook] handler error (response already 200):', err?.message || err);
    }
  });
});

export default router;
