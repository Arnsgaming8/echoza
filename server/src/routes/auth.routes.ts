import { Router, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import {
  registerUser,
  loginUser,
  verifyAccessToken,
  rotateRefreshToken,
  revokeRefreshToken,
  comparePassword,
  startForgotPassword,
  completeForgotPassword,
  setPasswordResetCode,
  resetPasswordWithCode,
  verifyResetCode,
} from '../auth.js';
import { fetchOne } from '../db.js';
import { sendPasswordResetCode } from '../email.js';
import { isUserConnected } from '../socket.js';
import { checkAccountLock, recordAccountFailure, clearAccountFailures, getRequestIp } from '../rate-limit.js';
import { env } from '../env.js';
import { isDeliverableEmail, isValidEmailFormat } from '../validateEmail.js';

const router = Router();




const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts. Try again later.' },
});


function getDeviceIdFromRequest(req: Request): string {
  const headerVal = req.headers['x-device-id'];
  const raw = Array.isArray(headerVal) ? headerVal[0] : headerVal;
  if (raw && typeof raw === 'string' && raw.length > 0 && raw.length <= 256) {
    return raw;
  }
  
  return '';
}

function getUserAgentFromRequest(req: Request): string {
  const headerVal = req.headers['user-agent'];
  const raw = Array.isArray(headerVal) ? headerVal[0] : headerVal;
  return typeof raw === 'string' ? raw.slice(0, 512) : '';
}


router.post('/register', authLimiter, async (req: Request, res: Response) => {
  const { username, password, email, recaptcha_token } = req.body || {};

  if (!username || !password) {
    res.status(400).json({ error: 'Username and password required' });
    return;
  }
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) {
    res.status(400).json({ error: 'Username must be 3-20 characters (letters, numbers, underscores only)' });
    return;
  }
  if (username.toLowerCase().includes('echoza')) {
    res.status(400).json({ error: 'That username is reserved' });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters' });
    return;
  }

  const cleanEmail = (email || '').trim();
  if (cleanEmail) {
    if (!isValidEmailFormat(cleanEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address' });
      return;
    }
    const emailCheck = await isDeliverableEmail(cleanEmail);
    if (!emailCheck.ok) {
      res.status(400).json({ error: `The domain "${emailCheck.domain || cleanEmail.split('@')[1]}" doesn't look like a real email domain. Check for typos and try again.` });
      return;
    }
  }

  if (env.RECAPTCHA_SECRET_KEY) {
    if (!recaptcha_token || typeof recaptcha_token !== 'string') {
      res.status(400).json({ error: 'CAPTCHA verification required' });
      return;
    }
    try {
      const verifyUrl = `https://www.google.com/recaptcha/api/siteverify?secret=${encodeURIComponent(env.RECAPTCHA_SECRET_KEY)}&response=${encodeURIComponent(recaptcha_token)}`;
      const vRes = await fetch(verifyUrl, { method: 'POST' });
      const vData = await vRes.json() as { success: boolean; 'error-codes'?: string[] };
      if (!vData.success) {
        console.warn('[reCAPTCHA] verify failed:', { success: vData.success, errors: vData['error-codes'] });
        res.status(400).json({ error: 'CAPTCHA verification failed. Please try again.' });
        return;
      }
    } catch {
      res.status(400).json({ error: 'CAPTCHA verification failed. Please try again.' });
      return;
    }
  }

  try {
    const result = await registerUser(
      username,
      password,
      email || '',
      getDeviceIdFromRequest(req),
      getUserAgentFromRequest(req),
    );
    res.status(201).json({
      token: result.access_token,
      refresh_token: result.refresh_token,
      user: result.user,
    });
  } catch (err: any) {
    console.error('[Auth] register error:', err);
    
    
    const msg = (err?.message || 'Registration failed').toString();
    if (err?.code === 'USERNAME_TAKEN' || msg.toLowerCase().includes('already taken')) {
      res.status(409).json({ error: 'Username already taken' });
    } else if (err?.code === 'PASSWORD_TAKEN') {
      res.status(409).json({ error: 'Password already in use. Please choose a different password.' });
    } else {
      res.status(500).json({ error: msg });
    }
  }
});


router.post('/login', authLimiter, async (req: Request, res: Response) => {
  const { username, password, recaptcha_v3_token } = req.body || {};
  if (!username || !password) {
    res.status(400).json({ error: 'Username and password required' });
    return;
  }
  const ip = getRequestIp(req);
  const lock = checkAccountLock(username, ip);
  if (lock.locked) {
    res.status(429).json({ error: 'Too many failed attempts. Try again later.' });
    return;
  }

  if (env.RECAPTCHA_V3_SECRET_KEY) {
    if (!recaptcha_v3_token || typeof recaptcha_v3_token !== 'string') {
      console.warn('[reCAPTCHA v3] token missing from client (likely blocked script / slow PWA load); failing open');
    } else {
      try {
        const verifyUrl = `https://www.google.com/recaptcha/api/siteverify?secret=${encodeURIComponent(env.RECAPTCHA_V3_SECRET_KEY)}&response=${encodeURIComponent(recaptcha_v3_token)}`;
        const vRes = await fetch(verifyUrl, { method: 'POST' });
        const vData = await vRes.json() as { success: boolean; score?: number; action?: string; 'error-codes'?: string[] };
        if (!vData.success || (vData.score != null && vData.score < 0.5)) {
          console.warn('[reCAPTCHA v3] verify failed:', { success: vData.success, score: vData.score, errors: vData['error-codes'] });
          res.status(400).json({ error: 'CAPTCHA verification failed. Please try again.' });
          return;
        }
      } catch {
        res.status(400).json({ error: 'CAPTCHA verification failed. Please try again.' });
        return;
      }
    }
  }

  try {
    const result = await loginUser(
      username,
      password,
      getDeviceIdFromRequest(req),
      getUserAgentFromRequest(req),
    );
    clearAccountFailures(username, ip);
    res.json({
      token: result.access_token,
      refresh_token: result.refresh_token,
      user: result.user,
    });
  } catch (err: any) {
    
    
    const msg = (err?.message || 'Invalid credentials').toString();
    const lockState = recordAccountFailure(username, ip);
    if (lockState.locked) {
      res.status(429).json({ error: 'Too many failed attempts. Locked for 15 minutes.' });
      return;
    }
    res.status(401).json({ error: msg });
  }
});


router.get('/me', async (req: Request, res: Response) => {
  const authHeader = req.headers.authorization;
  if (!authHeader) {
    res.status(401).json({ error: 'No token provided' });
    return;
  }
  const token = authHeader.split(' ')[1];
  const decoded = await verifyAccessToken(token);
  if (!decoded) {
    res.status(401).json({ error: 'Invalid token' });
    return;
  }

  const profile = await fetchOne<{ id: string; username: string; avatar: string; email: string | null }>(
    `SELECT id, username, avatar, email FROM profiles WHERE id = $1`,
    [decoded.userId],
  );

  if (profile) {
    
    res.json({ ...profile, online: isUserConnected(profile.id) });
    return;
  }
  res.status(404).json({ error: 'User not found' });
});





router.post('/delete-account', async (req: Request, res: Response) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'No token provided' });
    return;
  }
  const token = authHeader.split(' ')[1];
  const decoded = await verifyAccessToken(token);
  if (!decoded) {
    res.status(401).json({ error: 'Invalid token' });
    return;
  }

  const { password } = req.body || {};
  if (!password) {
    res.status(400).json({ error: 'Password required' });
    return;
  }

  const profile = await fetchOne<{ id: string; username: string; password_hash: string | null }>(
    `SELECT id, username, password_hash FROM profiles WHERE id = $1`,
    [decoded.userId],
  );
  if (!profile) {
    res.status(404).json({ error: 'Profile not found' });
    return;
  }
  
  
  
  const cleanPassword = password.trim();
  if (!profile.password_hash || !comparePassword(cleanPassword, profile.password_hash)) {
    res.status(401).json({ error: 'Invalid password' });
    return;
  }

  try {
    
    
    
    
    await fetchOne(`DELETE FROM profiles WHERE id = $1`, [decoded.userId]);
    
    
    
    try {
      await revokeRefreshToken(token);
    } catch {
      
    }
    res.json({ success: true });
  } catch (err: any) {
    console.error('[Delete Account] error:', err);
    res.status(500).json({ error: err?.message || 'Failed to delete account' });
  }
});




router.post('/refresh', async (req: Request, res: Response) => {
  const { refresh_token } = req.body || {};
  if (!refresh_token) {
    res.status(400).json({ error: 'Refresh token required' });
    return;
  }

  try {
    const result = await rotateRefreshToken(refresh_token);
    if (!result.ok) {
      res.status(401).json({ error: 'Invalid refresh token' });
      return;
    }
    const profile = await fetchOne<{ id: string; username: string; avatar: string }>(
      `SELECT id, username, avatar FROM profiles WHERE id = $1`,
      [result.userId],
    );
    if (!profile) {
      res.status(401).json({ error: 'User no longer exists' });
      return;
    }
    
    res.json({
      token: result.access,
      refresh_token: result.refresh,
      user: { ...profile, online: isUserConnected(profile.id) },
    });
  } catch (err: any) {
    console.error('[Auth] refresh error:', err);
    res.status(500).json({ error: err?.message || 'Refresh failed' });
  }
});











router.post('/forgot-password/start', authLimiter, async (req: Request, res: Response) => {
  const { username } = req.body || {};
  const deviceId = getDeviceIdFromRequest(req);

  if (!username || !deviceId) {
    
    
    
    res.status(400).json({ error: 'username and device required' });
    return;
  }
  if (typeof username !== 'string' || !/^.{3,20}$/.test(username)) {
    res.status(400).json({ error: 'Username must be 3-20 characters' });
    return;
  }

  try {
    const result = await startForgotPassword(username, deviceId, getUserAgentFromRequest(req));
    if (!result.ok) {
      res.json({
        success: false,
        reason: result.reason,
        allowPasswordSet: result.allowPasswordSet ?? false,
      });
      return;
    }
    res.json({
      success: true,
      challenge: result.challenge,
      expiresInSeconds: result.expiresInSeconds,
    });
  } catch (err: any) {
    console.error('[Auth] forgot-password/start error:', err);
    res.status(500).json({ error: 'Forgot-password start failed' });
  }
});








router.post('/forgot-password/change', authLimiter, async (req: Request, res: Response) => {
  const { challenge, new_password } = req.body || {};
  const deviceId = getDeviceIdFromRequest(req);

  if (!challenge || !new_password || !deviceId) {
    res.status(400).json({ error: 'challenge, new_password, and device required' });
    return;
  }
  if (typeof challenge !== 'string' || typeof new_password !== 'string') {
    res.status(400).json({ error: 'Invalid input shape' });
    return;
  }

  try {
    const result = await completeForgotPassword(challenge, deviceId, new_password);
    if (!result.ok) {
      const status = result.reason === 'password_too_short' ? 400 : 401;
      res.status(status).json({ error: result.reason });
      return;
    }
    res.json({
      token: result.access_token,
      refresh_token: result.refresh_token,
      user: result.user,
    });
  } catch (err: any) {
    console.error('[Auth] forgot-password/change error:', err);
    res.status(500).json({ error: 'Forgot-password change failed' });
  }
});

router.post('/forgot-password/send-code', authLimiter, async (req: Request, res: Response) => {
  const { username } = req.body || {};
  if (!username || typeof username !== 'string') {
    res.status(400).json({ error: 'Username required' });
    return;
  }

  const maskEmail = (email: string) => {
    const at = email.indexOf('@');
    if (at <= 1) return email[0] + '***' + email.slice(at);
    const local = email.slice(0, at);
    const domain = email.slice(at + 1);
    const dotIdx = domain.lastIndexOf('.');
    const domainName = dotIdx > 0 ? domain.slice(0, dotIdx) : domain;
    const tld = dotIdx > 0 ? domain.slice(dotIdx) : '';
    return local[0] + '***' + '@' + domainName[0] + '***' + tld;
  };

  try {
    const profile = await fetchOne<{ id: string; username: string; email: string | null }>(
      `SELECT id, username, email FROM profiles WHERE LOWER(username) = LOWER($1)`,
      [username.trim()],
    );
    if (!profile) {
      res.json({ success: true, message: 'If that account exists with an email, a code was sent.' });
      return;
    }
    if (!profile.email) {
      res.json({ success: false, reason: 'no_email', message: 'No email is attached to this account. Contact the admin for help.' });
      return;
    }

    const { plainCode } = await setPasswordResetCode(profile.id);
    const sent = await sendPasswordResetCode(profile.email, profile.username, plainCode);
    if (!sent) {
      res.status(500).json({ error: 'Failed to send email. Please try again.' });
      return;
    }
    res.json({ success: true, emailMasked: profile.email, message: 'Code sent.' });
  } catch (err: any) {
    console.error('[Auth] forgot-password/send-code error:', err);
    res.status(500).json({ error: 'Failed to send reset code' });
  }
});

router.post('/forgot-password/verify-code', authLimiter, async (req: Request, reqRes: Response) => {
  const { username, code, new_password } = (req.body || {}) as { username?: string; code?: string; new_password?: string; verify_only?: boolean };
  const verifyOnly = req.body?.verify_only === true;
  const res = reqRes;
  if (!username) {
    res.status(400).json({ error: 'Username required' });
    return;
  }
  if (!verifyOnly) {
    if (!code || !new_password) {
      res.status(400).json({ error: 'Username, code, and new password required' });
      return;
    }
    if (typeof new_password !== 'string' || new_password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters' });
      return;
    }
  }

  try {
    const profile = await fetchOne<{ id: string }>(
      `SELECT id FROM profiles WHERE LOWER(username) = LOWER($1)`,
      [username.trim()],
    );
    if (!profile) {
      res.status(404).json({ error: 'Account not found' });
      return;
    }

    if (verifyOnly) {
      const ok = await verifyResetCode(profile.id, (code || '').trim());
      if (!ok) {
        res.status(400).json({ error: 'invalid_or_expired_code' });
        return;
      }
      res.json({ success: true });
      return;
    }

    const result = await resetPasswordWithCode(profile.id, code as string, new_password as string);
    if (!result.ok) {
      res.status(400).json({ error: result.reason === 'invalid_or_expired_code' ? 'Invalid or expired code' : 'Could not reset password' });
      return;
    }
    res.json({
      token: result.access,
      refresh_token: result.refresh,
      user: result.user,
    });
  } catch (err: any) {
    console.error('[Auth] forgot-password/verify-code error:', err);
    res.status(500).json({ error: 'Password reset failed' });
  }
});

export default router;
