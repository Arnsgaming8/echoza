






import express from 'express';
import { createHmac } from 'crypto';
import { setDefaultResultOrder } from 'dns';
import { createServer } from 'http';
import { Server as SocketServer } from 'socket.io';
import cors from 'cors';
import helmet from 'helmet';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { existsSync } from 'fs';
import { getRequestAuth } from './http-auth.js';
import { env, logEnvSanity } from './env.js';
import { pingDb, fetchAll } from './db.js';
import { decryptMessage } from './message-crypto.js';
import { saveAttachment, resolveUploadPath } from './attachments.js';
import { setupSocket, startPresenceSweeper, emitToUserViaRegistry, setIoRef, touchPresence, emitToUserByUserId, getPendingCallForUser } from './socket.js';
import { startPairSessionSweeper } from './socket.pair.js';
import { startAccountDeletionSweeper, startExpiryWarningSweeper, setNotifyDeletedAccount } from './account-deletion.js';
import { startInactivityNotifySweeper } from './inactivity-notify.js';
import { bootstrapSchema } from './bootstrap.js';
import { initVapid } from './vapid.js';
import { globalApiLimiter } from './rate-limit.js';
import { initEmail } from './email.js';
import webhookRoutes from './routes/webhook.routes.js';
import { startDbMonitor } from './db-monitor.js';
import authRoutes from './routes/auth.routes.js';
import userRoutes from './routes/user.routes.js';
import pushRoutes from './routes/push.routes.js';
import adminRoutes from './routes/admin.routes.js';
import filesRoutes from './routes/files.routes.js';
import { reserveUploadQuota, estimateBase64Bytes } from './upload-quota.js';




const ALLOWED_ORIGINS = new Set(['https://echozachat.com', 'http://localhost:5173']);

// When R2_PUBLIC_URL is set, allow that origin in the Content-Security-Policy.
let R2_ORIGIN: string | null = null;
try {
  R2_ORIGIN = env.R2_PUBLIC_URL ? new URL(env.R2_PUBLIC_URL).origin : null;
} catch {
  console.warn('[env] R2_PUBLIC_URL is not a valid URL.');
}
const R2_SRC = R2_ORIGIN ? [R2_ORIGIN] : [];

const __dirname = dirname(fileURLToPath(import.meta.url));




setDefaultResultOrder('ipv4first');








process.on('unhandledRejection', (reason) => {
  console.error(
    '[process] unhandledRejection:',
    reason instanceof Error ? (reason.stack || reason.message) : reason,
  );
});
process.on('uncaughtException', (err) => {
  console.error('[process] uncaughtException:', err?.stack || err);
});










const FILTER_UA_RE =
  /SecurlyBot|Securly[Cc]rawler|LightspeedSystemsCrawler|GoGuardian|k12crawler|ciscoumbrella|smoothwall|fortiguard|websense|netsweeper|contentkeeper|sophos.*crawler|barracuda.*crawler/i;



const SECURLY_RANGES: [string, number][] = [
  ['204.110.220.0', 22],
  ['67.226.220.0', 22],
  ['52.209.63.176', 28],
];
const SECURLY_EXACT = new Set([
  '204.110.220.11',
  '67.226.220.10',
  '52.209.63.185',
  '99.80.88.225',
  '15.222.216.148',
  '15.222.199.159',
  '35.182.7.190',
]);

function ipInRanges(ip: string, ranges: [string, number][]): boolean {
  const oct = ip.split('.').map(Number);
  if (oct.length !== 4 || oct.some(n => Number.isNaN(n))) return false;
  const ipNum = ((oct[0] << 24) | (oct[1] << 16) | (oct[2] << 8) | oct[3]) >>> 0;
  for (const [base, prefix] of ranges) {
    const b = base.split('.').map(Number);
    const baseNum = ((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]) >>> 0;
    const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
    if ((ipNum & mask) === (baseNum & mask)) return true;
  }
  return false;
}

function isFilterCrawlerRequest(req: { headers: Record<string, unknown> }): boolean {
  const ua = String(req.headers['user-agent'] || '');
  if (FILTER_UA_RE.test(ua)) return true;
  
  const fwd = req.headers['x-forwarded-for'];
  const ip = String(req.headers['x-real-ip'] || (Array.isArray(fwd) ? fwd[0] : fwd) || '').split(',')[0].trim();
  if (!ip) return false;
  if (SECURLY_EXACT.has(ip)) return true;
  return ipInRanges(ip, SECURLY_RANGES);
}




const DECOY_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Coming Soon</title>
<style>
  *{margin:0;padding:0;box-sizing:border-box}
  body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;
    background:linear-gradient(135deg,#101820 0%,#1b2a3a 100%);
    min-height:100vh;display:flex;align-items:center;justify-content:center;color:#fff;padding:20px}
  .card{background:rgba(255,255,255,0.05);backdrop-filter:blur(14px);
    border:1px solid rgba(255,255,255,0.1);border-radius:18px;
    padding:44px 36px;max-width:420px;width:100%;text-align:center}
  h1{font-size:22px;font-weight:700;margin-bottom:10px}
  p{color:rgba(255,255,255,0.6);line-height:1.6;font-size:15px}
</style>
</head>
<body>
<div class="card">
  <h1>Coming Soon</h1>
  <p>This site is under construction. Please check back later.</p>
</div>
</body>
</html>`;

async function main() {
  logEnvSanity();
  
  
  
  await pingDb();
  console.log('[db] ping OK — Neon connection pool ready.');

  await bootstrapSchema();

  await initVapid();
  initEmail();
  startDbMonitor();

  const app = express();
  const httpServer = createServer(app);
  const io = new SocketServer(httpServer, {
    cors: { origin: [...ALLOWED_ORIGINS], methods: ['GET', 'POST'], credentials: true },
    maxHttpBufferSize: 20 * 1024 * 1024,
    pingTimeout: 8000,
    pingInterval: 4000,
    connectTimeout: 8000,
  });

  
  
  
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        // Cloudflare injects a dynamic inline challenge script into index.html,
        // and the SEO JSON-LD block is inline. Keep unsafe-inline for scripts.
        scriptSrc: ["'self'", "'unsafe-inline'", 'https://www.google.com', 'https://www.gstatic.com'],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://api.fontshare.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'https://cdn.fontshare.com', 'data:'],
        imgSrc: ["'self'", 'data:', 'blob:', ...R2_SRC],
        mediaSrc: ["'self'", 'blob:', ...R2_SRC],
        workerSrc: ["'self'", 'blob:'],
        connectSrc: ["'self'", 'wss://echozachat.com', 'https://www.google.com', ...R2_SRC],
        frameSrc: ["'self'", 'https://www.google.com'],
        objectSrc: ["'none'"],
        frameAncestors: ["'self'"],
        upgradeInsecureRequests: [],
      },
    },
  }));
  
  
  app.set('trust proxy', 1);
  app.use(cors({ origin: [...ALLOWED_ORIGINS], credentials: true }));

  app.use((req, res, next) => {
    if (isFilterCrawlerRequest(req)) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(DECOY_HTML);
      return;
    }
    next();
  });

  // Rate-limit before parsing JSON bodies so large request bodies are cheap.
  app.use('/api', globalApiLimiter);

  // Webhook needs the raw body for signature verification. Keep it small.
  app.use('/api/webhooks/resend', express.json({
    limit: '1mb',
    verify: (req: any, _res, buf) => {
      (req as any).rawBody = buf;
    },
  }), webhookRoutes);

  // Uploads can be larger. Require a signed-in session before reading the body;
  // the upload route checks the session again.
  app.use('/api/uploads', async (req, res, next) => {
    const decoded = await getRequestAuth(req);
    if (!decoded) {
      res.status(401).json({ error: 'Not signed in' });
      return;
    }
    (req as any).authUserId = decoded.userId;
    next();
  }, express.json({ limit: '50mb' }));

  // All other API JSON bodies stay small.
  app.use('/api', express.json({ limit: '1mb' }));

  app.use('/api/auth', authRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/push', pushRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/files', filesRoutes);

  app.post('/api/uploads', async (req, res) => {
    const decoded = await getRequestAuth(req);
    if (!decoded) {
      res.status(401).json({ error: 'Not signed in' });
      return;
    }
    const { data, mime, name } = req.body || {};
    if (typeof data !== 'string' || !data) {
      res.status(400).json({ error: 'Missing file data' });
      return;
    }
    const quota = await reserveUploadQuota(decoded.userId, estimateBase64Bytes(data), 1);
    if (!quota.ok) {
      res.status(429).json({
        error: quota.reason === 'bytes'
          ? 'Daily upload size limit reached (250 MB). Try again tomorrow.'
          : 'Upload limit reached for today (50 files). Try again tomorrow.',
      });
      return;
    }
    try {
      const stored = await saveAttachment({
        data,
        mime: typeof mime === 'string' ? mime : undefined,
        name: typeof name === 'string' ? name : undefined,
      });
      res.json(stored);
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Upload failed' });
    }
  });

  
  app.get('/uploads/*splat', (req, res) => {
    const { splat } = req.params as unknown as { splat?: string[] };
    const rel = Array.isArray(splat) ? splat.join('/') : '';
    if (!rel) {
      res.status(404).end();
      return;
    }
    const abs = resolveUploadPath('/uploads/' + rel);
    if (!abs) {
      res.status(404).end();
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    const lowerRel = rel.toLowerCase();
    const safeInline = /\.(jpe?g|png|gif|webp|bmp|avif|mp4|webm|ogv|mov|avi|mkv|3gp|ts|mp3|wav|ogg|aac|m4a|flac|weba)$/.test(lowerRel);
    if (!safeInline) {
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Content-Disposition', 'attachment');
    }
    res.sendFile(abs, (err) => {
      if (err && !res.headersSent) res.status(404).end();
    });
  });

  
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  
  
  app.get('/api/db-status', async (_req, res) => {
    try {
      await pingDb();
      res.json({ status: 'ok' });
    } catch (e: any) {
      const msg = (e?.message || '').toString().toLowerCase();
      if (msg.includes('paused') || msg.includes('terminating')) {
        res.json({
          status: 'paused',
          message: 'Database is paused. Please contact the Developer: 319-359-5613. Thank you for your understanding.',
        });
        return;
      }
      console.error('[db-status] ping failed:', e?.message || e);
      res.status(503).json({ status: 'unreachable', message: 'Database is unreachable. Please try again later.' });
    }
  });

  app.post('/api/heartbeat', async (req, res) => {
    const decoded = await getRequestAuth(req);
    if (!decoded) {
      res.status(401).json({ error: 'Not signed in' });
      return;
    }
    
    
    
    
    touchPresence(decoded.userId);
    res.json({ ok: true });
  });

  
  
  
  app.get('/api/calls/pending', async (req, res) => {
    const decoded = await getRequestAuth(req);
    if (!decoded) {
      res.status(401).json({ error: 'Not signed in' });
      return;
    }
    const entry = getPendingCallForUser(decoded.userId);
    if (!entry) {
      res.json(null);
      return;
    }
    res.json({
      callerId: entry.callerId,
      callerUsername: entry.callerUsername,
      callerAvatar: entry.callerAvatar || '',
      type: entry.type || 'audio',
      ts: entry.ts,
      sdp: entry.sdp || '',
      candidates: Array.isArray(entry.candidates) ? entry.candidates : [],
    });
  });

  app.get('/api/conversations', async (req, res) => {
    const decoded = await getRequestAuth(req);
    if (!decoded) {
      res.status(401).json({ error: 'Not signed in' });
      return;
    }
    const userId = decoded.userId;

    try {
      
      const participantRows = await fetchAll<{
        conversation_id: string;
        last_read_at: string | null;
      }>(
        `SELECT conversation_id, last_read_at FROM participants WHERE user_id = $1`,
        [userId],
      );
      const convIds = participantRows.map(p => p.conversation_id);
      if (convIds.length === 0) {
        res.json([]);
        return;
      }
      const lastReadMap = new Map(
        participantRows.map(p => [p.conversation_id, p.last_read_at]),
      );

      
      const convRows = await fetchAll<{
        id: string;
        is_group: boolean;
        group_name: string | null;
        group_avatar: string | null;
        last_message: string | null;
        last_message_sender_id: string | null;
        last_message_at: string | null;
        created_at: string;
      }>(
        `SELECT id, is_group, group_name, group_avatar,
                last_message, last_message_sender_id, last_message_at, created_at
           FROM conversations
          WHERE id = ANY($1::uuid[]) AND deleted_at IS NULL
          ORDER BY last_message_at DESC NULLS LAST`,
        [convIds],
      );
      if (convRows.length === 0) {
        res.json([]);
        return;
      }

      
      const allParticipants = await fetchAll<{
        conversation_id: string;
        user_id: string;
      }>(
        `SELECT conversation_id, user_id FROM participants WHERE conversation_id = ANY($1::uuid[])`,
        [convIds],
      );

      
      const allUserIds = [...new Set(allParticipants.map(p => p.user_id))];
      const allProfiles = allUserIds.length
        ? await fetchAll<{ id: string; username: string; avatar: string }>(
            `SELECT id, username, avatar FROM profiles WHERE id = ANY($1::uuid[])`,
            [allUserIds],
          )
        : [];
      const profileMap = new Map(allProfiles.map(p => [p.id, p]));

      
      const participantMap = new Map<string, { id: string; username: string; avatar: string }[]>();
      for (const p of allParticipants) {
        if (!participantMap.has(p.conversation_id)) {
          participantMap.set(p.conversation_id, []);
        }
        const prof = profileMap.get(p.user_id);
        participantMap.get(p.conversation_id)!.push({
          id: p.user_id,
          username: prof?.username || '',
          avatar: prof?.avatar || '',
        });
      }

      
      const unreadRows = await fetchAll<{ conversation_id: string; unread: string }>(
        `SELECT m.conversation_id,
                COUNT(*) FILTER (
                  WHERE m.sender_id <> $1
                    AND (p.last_read_at IS NULL OR m.created_at > p.last_read_at)
                )::text AS unread
           FROM messages m
           JOIN participants p
             ON p.conversation_id = m.conversation_id AND p.user_id = $1
          WHERE m.conversation_id = ANY($2::uuid[])
          GROUP BY m.conversation_id`,
        [userId, convIds],
      );
      const unreadMap = new Map<string, number>();
      for (const row of unreadRows) {
        unreadMap.set(row.conversation_id, parseInt(row.unread || '0', 10));
      }

      
      const conversations = convRows.map(row => {
        const members = participantMap.get(row.id) || [];
        const otherParticipants = members.filter(m => m.id !== userId);
        if (row.is_group) {
          const senderName = row.last_message_sender_id
            ? members.find(m => m.id === row.last_message_sender_id)?.username
            : undefined;
          return {
            id: row.id,
            isGroup: true,
            groupName: row.group_name || 'Unnamed Group',
            groupAvatar: row.group_avatar || '',
            members,
            lastMessage: decryptMessage(row.last_message || ''),
            lastMessageSender: senderName,
            lastTime: row.last_message_at || '',
            unread: unreadMap.get(row.id) || 0,
          };
        }
        const contact = otherParticipants[0] || { id: '', username: '', avatar: '' };
        return {
          id: row.id,
          isGroup: false,
          contact,
          lastMessage: decryptMessage(row.last_message || ''),
          lastTime: row.last_message_at || '',
          unread: unreadMap.get(row.id) || 0,
        };
      });

      res.json(conversations);
    } catch (err: any) {
      console.error('[API] /api/conversations error:', err);
      res.status(500).json({ error: err?.message || 'Unknown error' });
    }
  });

  app.get('/api/ice-config', async (req, res) => {
    const decoded = await getRequestAuth(req);
    if (!decoded) {
      res.status(401).json({ error: 'Not signed in' });
      return;
    }
    const turnUrl = env.TURN_URL;
    
    
    
    
    const iceServers: RTCIceServer[] = [];

    const firstTurn = (turnUrl || '').split(',')[0]?.trim() || '';
    let turnHost = firstTurn;
    const schemeEnd = turnHost.indexOf(':');
    if (schemeEnd > 0 && /^turns?$/i.test(turnHost.slice(0, schemeEnd))) {
      turnHost = turnHost.slice(schemeEnd + 1);
    }
    if (turnHost.startsWith('//')) turnHost = turnHost.slice(2);
    turnHost = turnHost.split('?')[0];
    if (turnHost) {
      const [host, port] = turnHost.split(':');
      iceServers.unshift({ urls: `stun:${host}:${port || '3478'}` });
    }

    res.setHeader('Cache-Control', 'no-store');

    let turnUsername = env.TURN_USERNAME;
    let turnCredential = env.TURN_CREDENTIAL;

    if (env.TURN_SECRET) {
      const ttlSeconds = 12 * 60 * 60;
      const expiry = Math.floor(Date.now() / 1000) + ttlSeconds;
      turnUsername = String(expiry);
      turnCredential = createHmac('sha1', env.TURN_SECRET)
        .update(turnUsername)
        .digest('base64');
    }

    if (turnUrl && turnUsername && turnCredential) {
      const urls: string[] = [];
      for (const url of turnUrl.split(',').map(s => s.trim()).filter(Boolean)) {
        urls.push(url);
        if (!url.includes('transport=')) {
          urls.push(`${url}?transport=tcp`);
        }
      }
      const turnTlsUrl = env.TURN_TLS_URL;
      if (turnTlsUrl) urls.push(turnTlsUrl);
      iceServers.push({ urls, username: turnUsername, credential: turnCredential });
    }

    res.json({ iceServers });
  });

  
  const clientDist = join(__dirname, '..', '..', 'client', 'dist');
  if (existsSync(clientDist)) {
    
    
    app.get('/robots.txt', (_req, res) => {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.sendFile(join(clientDist, 'robots.txt'));
    });
    app.get('/sw.js', (_req, res) => {
      
      
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Service-Worker-Allowed', '/');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.sendFile(join(clientDist, 'sw.js'));
    });
    app.use(express.static(clientDist, { maxAge: '1y', immutable: true, index: false }));
    app.get('/{*splat}', (req, res) => {
      
      
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      const host = req.headers.host || '';
      if (host.includes('onrender.com')) {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.send(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Echoza — Moved</title>
<style>
  *{margin:0;padding:0;box-sizing:border-box}
  body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;
    background:linear-gradient(135deg,#0F1A2F 0%,#1a2a4a 100%);
    min-height:100vh;display:flex;align-items:center;justify-content:center;color:#fff;padding:20px}
  .card{background:rgba(255,255,255,0.06);backdrop-filter:blur(16px);
    border:1px solid rgba(255,255,255,0.1);border-radius:20px;
    padding:48px 40px;max-width:480px;width:100%;text-align:center}
  .logo{width:80px;height:80px;margin:0 auto 24px;display:block}
  h1{font-size:24px;font-weight:700;margin-bottom:12px}
  p{color:rgba(255,255,255,0.65);line-height:1.6;margin-bottom:28px;font-size:15px}
  .btn{display:inline-flex;align-items:center;gap:8px;
    background:#3A7BFF;color:#fff;text-decoration:none;
    padding:14px 32px;border-radius:12px;font-size:16px;font-weight:600;
    transition:all .2s ease;border:none;cursor:pointer}
  .btn:hover{background:#2a5fd8;transform:translateY(-2px);box-shadow:0 8px 24px rgba(58,123,255,0.3)}
  .btn:active{transform:translateY(0)}
  .note{margin-top:20px;font-size:13px;color:rgba(255,255,255,0.4)}
</style>
</head>
<body>
<div class="card">
  <img class="logo" src="/vite.svg" alt="Echoza" />
  <h1>Echoza has moved</h1>
  <p>Echoza is an independent site and has been migrated to a new home. All accounts and conversations are safe.</p>
  <a class="btn" href="https://echozachat.com">
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
      <polyline points="15 3 21 3 21 9"/>
      <line x1="10" y1="14" x2="21" y2="3"/>
    </svg>
    Visit echozachat.com
  </a>
  <p class="note">This page will redirect automatically in 10 seconds.</p>
</div>
<meta http-equiv="refresh" content="10; url=https://echozachat.com">
</body>
</html>`);
        return;
      }
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.sendFile(join(clientDist, 'index.html'));
    });
    console.log('Serving client from:', clientDist);
  }

  setupSocket(io);
  startPresenceSweeper(io);
  startPairSessionSweeper();
  setIoRef(io);
  setNotifyDeletedAccount(emitToUserByUserId);
  startAccountDeletionSweeper();
  startExpiryWarningSweeper();
  startInactivityNotifySweeper();

  httpServer.listen(env.PORT, () => {
    console.log(`Echoza server running on port ${env.PORT}`);
    const baseUrl = env.RENDER_EXTERNAL_URL || `http://localhost:${env.PORT}`;

    setInterval(async () => {
      try {
        const r = await fetch(`${baseUrl}/api/health`);
        if (!r.ok) console.warn('Keep-alive ping failed:', r.status);
        else console.log('Keep-alive ping OK');
      } catch (err) {
        console.warn('Keep-alive ping error:', err);
      }
    }, 14 * 60 * 1000);
  });

  process.on('SIGTERM', async () => {
    console.log('SIGTERM received, shutting down...');
    httpServer.close();
    process.exit(0);
  });
}

main().catch(err => {
  console.error('[boot] fatal:', err);
  process.exit(1);
});
