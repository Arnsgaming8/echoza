import { Resend } from 'resend';
import { env } from './env.js';

let resend: Resend | null = null;

function escapeHtml(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function initEmail(): void {
  if (!env.RESEND_API_KEY) {
    console.warn('[email] RESEND_API_KEY not set — email alerts disabled.');
    return;
  }
  resend = new Resend(env.RESEND_API_KEY);
  console.log('[email] Resend client ready.');
}

export async function sendDbFullAlert(dbSizeBytes: number, dbSizeHuman: string): Promise<boolean> {
  if (!resend) {
    console.warn('[email] Cannot send alert — Resend not initialized.');
    return false;
  }
  const limitHuman = '0.5 GB';
  console.log(`[email] Sending DB full alert (${dbSizeHuman})...`);
  try {
    const { error } = await resend.emails.send({
      from: 'Echoza <alerts@echozachat.com>',
      to: ['arnavjug@gmail.com'],
      subject: 'Echoza: Database is nearly full',
      html: `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;padding:20px">
<h2>Dear Arnav,</h2>

<p>Echoza's database is <strong>${dbSizeHuman}</strong> out of ${limitHuman} on Neon's free tier.</p>

<p>Here's a plan:</p>

<ol>
<li><strong>Make a new DB:</strong> Go to <a href="https://neon.tech">Neon</a> and create a new project</li>
<li><strong>Connect the DB:</strong> Open the Echoza folder in VS Code and enter <code>freebuff</code> in the terminal</li>
<li><strong>Check Oracle server:</strong> Ask the AI if the Oracle server is full. The SSH key is in the project</li>
</ol>

<p>I hope you figure this out.</p>
<p>Best Regards,<br/>Past Arnav</p>
<p style="color:#888;font-size:12px;margin-top:24px">echozachat.com</p>
</div>`,
    });
    if (error) {
      console.error('[email] Send failed:', error);
      return false;
    }
    console.log('[email] DB full alert sent successfully.');
    return true;
  } catch (err: any) {
    console.error('[email] Send error:', err?.message || err);
    return false;
  }
}

export async function sendPasswordResetCode(email: string, username: string, code: string): Promise<boolean> {
  if (!resend) {
    console.warn('[email] Cannot send reset code — Resend not initialized.');
    return false;
  }
  console.log(`[email] Sending reset code to ${email} for ${username}...`);
  try {
    const { error } = await resend.emails.send({
      from: 'Echoza <alerts@echozachat.com>',
      to: [email],
      subject: 'Your Echoza password reset code',
      html: `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;padding:20px">
<h2>Reset your password</h2>
<p>Hi <strong>${escapeHtml(username)}</strong>,</p>
<p>Someone requested a password reset for your Echoza account. Use the code below:</p>
<div style="background:#f4f4f4;border-radius:8px;padding:16px;text-align:center;margin:20px 0">
  <span style="font-size:32px;font-weight:bold;letter-spacing:6px;color:#3A7BFF">${code}</span>
</div>
<p>This code expires in <strong>10 minutes</strong>.</p>
<p>If you didn't request this, you can safely ignore this email.</p>
<p style="color:#888;font-size:12px;margin-top:24px">echozachat.com</p>
</div>`,
    });
    if (error) {
      console.error('[email] Reset code send failed:', error);
      return false;
    }
    console.log('[email] Reset code sent successfully.');
    return true;
  } catch (err: any) {
    console.error('[email] Reset code send error:', err?.message || err);
    return false;
  }
}