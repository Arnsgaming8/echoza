import express, { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { createWriteStream } from 'fs';
import { mkdtemp, rm } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { Transform } from 'stream';
import { pipeline } from 'stream/promises';
import { verifyAccessToken } from '../auth.js';
import {
  isR2Configured,
  getR2Object,
  r2PublicUrl,
  putR2ObjectFromFileWithQuota,
  R2QuotaError,
} from '../r2.js';
import { isMimeAllowed, detectType } from '../attachments.js';
import { compressForR2File } from '../compress.js';
import { reserveUploadQuota } from '../upload-quota.js';
import {
  setUploadProgress,
  getUploadProgress,
  clearUploadProgress,
} from '../upload-progress.js';

// Streaming upload: no full file in memory. Reasonable ceiling only.
const MAX_RAW_UPLOAD_BYTES = 500 * 1024 * 1024;

const router = Router();

function safeFileName(raw: string): string {
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    // keep raw value when it is not valid percent-encoding
  }
  const base = decoded.split(/[\\/]/).pop() || 'file';
  const cleaned = base
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^\.+/, '')
    .slice(0, 80);
  return cleaned || 'file';
}

// Direct upload endpoint: the client sends the raw file body for files over 10 MB.
// The body is streamed to a temp file, compressed, then streamed to R2.
router.post('/upload', async (req: Request, res: Response) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  const decoded = await verifyAccessToken(authHeader.slice(7));
  if (!decoded) {
    res.status(401).json({ error: 'Invalid token' });
    return;
  }

  if (!isR2Configured()) {
    res.status(503).json({ error: 'r2_not_configured' });
    return;
  }

  const rawName =
    typeof req.headers['x-file-name'] === 'string' ? req.headers['x-file-name'] : 'file';
  const rawMime =
    typeof req.headers['x-file-type'] === 'string' && req.headers['x-file-type']
      ? req.headers['x-file-type']
      : 'application/octet-stream';
  let decodedName = rawName;
  try {
    decodedName = decodeURIComponent(rawName);
  } catch {
    // keep raw value
  }
  if (!isMimeAllowed(rawMime)) {
    res.status(415).json({ error: 'File type not allowed' });
    return;
  }

  const uploadIdRaw = req.headers['x-upload-id'];
  const uploadId =
    typeof uploadIdRaw === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(uploadIdRaw)
      ? uploadIdRaw
      : undefined;

  const tmpDir = await mkdtemp(join(tmpdir(), 'echoza-upload-'));
  const rawPath = join(tmpDir, 'input.bin');
  let size = 0;
  let tooLarge = false;
  setUploadProgress(uploadId, 'receiving', null);
  try {
    const limiter = new Transform({
      transform(chunk, _enc, cb) {
        size += chunk.length;
        if (size > MAX_RAW_UPLOAD_BYTES) {
          tooLarge = true;
          cb(new Error('file_too_large'));
          return;
        }
        cb(null, chunk);
      },
    });
    try {
      await pipeline(req, limiter, createWriteStream(rawPath));
    } catch (err) {
      if (tooLarge) {
        const mb = Math.round(MAX_RAW_UPLOAD_BYTES / (1024 * 1024));
        res.status(413).json({ error: `File too large — max ${mb} MB per file` });
        return;
      }
      throw err;
    }
    if (size === 0) {
      res.status(400).json({ error: 'empty_body' });
      return;
    }

    const quota = await reserveUploadQuota(decoded.userId, size, 1);
    if (!quota.ok) {
      res.status(429).json({
        error: quota.reason === 'bytes'
          ? 'Daily upload size limit reached (250 MB). Try again tomorrow.'
          : 'Upload limit reached for today (50 files). Try again tomorrow.',
      });
      return;
    }

    setUploadProgress(uploadId, 'compressing', 0);
    const compressible =
      /^(video|audio|image)\//.test(rawMime.toLowerCase()) && rawMime.toLowerCase() !== 'image/svg+xml';
    const compressed = await compressForR2File(
      rawPath,
      size,
      rawMime,
      decodedName || 'file',
      (pct) => setUploadProgress(uploadId, 'compressing', pct),
    );
    if (!compressible) {
      // Nothing to re-encode: skip straight to the save stage.
      setUploadProgress(uploadId, 'saving', 0);
    } else {
      setUploadProgress(uploadId, 'compressing', 99);
    }
    const key = `${uuidv4()}-${safeFileName(compressed.name)}`;
    try {
      if (compressible) setUploadProgress(uploadId, 'saving', 0);
      await putR2ObjectFromFileWithQuota(
        key,
        compressed.path,
        compressed.size,
        compressed.mime,
        (pct) => setUploadProgress(uploadId, 'saving', pct),
      );
      clearUploadProgress(uploadId);
      res.status(201).json({
        key,
        url: r2PublicUrl(key),
        size: compressed.size,
        mime: compressed.mime,
        name: compressed.name,
        type: detectType(compressed.mime),
      });
    } catch (err: any) {
      clearUploadProgress(uploadId);
      if (err instanceof R2QuotaError) {
        res.status(507).json({ error: 'r2_storage_limit_reached', message: err.message });
        return;
      }
      console.error('[files] upload error:', err);
      res.status(502).json({ error: 'upload_failed' });
    }
  } catch (err) {
    clearUploadProgress(uploadId);
    console.error('[files] upload error:', err);
    if (!res.headersSent) res.status(500).json({ error: 'upload_failed' });
  } finally {
    await rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
});

// Realtime progress for an upload in flight (compress + save stages).
router.get('/progress/:id', (req: Request, res: Response) => {
  const rawId = req.params.id;
  const id = Array.isArray(rawId) ? rawId[0] : rawId;
  res.setHeader('Cache-Control', 'no-store');
  if (!id || !/^[A-Za-z0-9-]{8,64}$/.test(id)) {
    res.status(400).json({ error: 'invalid_id' });
    return;
  }
  const progress = getUploadProgress(id);
  if (!progress) {
    res.status(404).json({ error: 'not_found' });
    return;
  }
  res.json(progress);
});

// Serves R2 objects when R2_PUBLIC_URL is not set. Supports Range requests so videos can seek.
router.get('/:key', async (req: Request, res: Response) => {
  const rawKey = req.params.key;
  const key = Array.isArray(rawKey) ? rawKey[0] : rawKey;
  if (!key || key.includes('/') || key.includes('..')) {
    res.status(400).json({ error: 'invalid_key' });
    return;
  }
  if (!isR2Configured()) {
    res.status(503).json({ error: 'r2_not_configured' });
    return;
  }
  const range = typeof req.headers.range === 'string' ? req.headers.range : undefined;
  try {
    const obj = await getR2Object(key, range);
    if (!obj) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    const rawType = String(obj.contentType || 'application/octet-stream').split(';')[0].trim().toLowerCase();
    const safeInlineMedia = /^(?:image\/(?:jpeg|png|gif|webp|bmp|avif)|video\/|audio\/)/.test(rawType);
    // Only safe images, audio and video are shown inline. Everything else
    // (including old SVG files) is a forced download with a sandbox policy.
    res.setHeader('Content-Type', safeInlineMedia ? rawType : 'application/octet-stream');
    res.setHeader('Accept-Ranges', obj.acceptRanges || 'bytes');
    if (obj.contentRange) {
      res.status(206);
      res.setHeader('Content-Range', obj.contentRange);
    }
    if (obj.contentLength != null) res.setHeader('Content-Length', String(obj.contentLength));
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    if (!safeInlineMedia) res.setHeader('Content-Disposition', 'attachment');
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    obj.body.pipe(res);
  } catch (err) {
    console.error('[files] fetch error:', err);
    if (!res.headersSent) res.status(502).json({ error: 'fetch_failed' });
    else res.end();
  }
});

export default router;
