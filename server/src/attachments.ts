import { randomUUID } from 'crypto';
import { join, dirname, resolve } from 'path';
import { fileURLToPath } from 'url';
import { mkdir, writeFile, unlink } from 'fs/promises';
import {
  R2_UPLOAD_THRESHOLD_BYTES,
  isR2Configured,
  putR2ObjectWithQuota,
  deleteR2Object,
  r2PublicUrl,
  r2KeyFromUrl,
} from './r2.js';
import { compressForR2 } from './compress.js';

const __dirname = dirname(fileURLToPath(import.meta.url));








export type AttachmentType = 'image' | 'video' | 'audio' | 'file';

export interface StoredAttachment {
  name: string;
  type: AttachmentType;
  mime: string;
  size: number;
  url: string;
}

export function uploadsRoot(): string {
  return process.env.UPLOAD_DIR || join(__dirname, '..', '..', 'uploads');
}

export function detectType(mime: string): AttachmentType {
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  return 'file';
}

const EXT_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/bmp': 'bmp',
  'image/avif': 'avif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/ogg': 'ogv',
  'video/quicktime': 'mov',
  'video/x-msvideo': 'avi',
  'video/x-matroska': 'mkv',
  'video/3gpp': '3gp',
  'video/mp2t': 'ts',
  'audio/mpeg': 'mp3',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/ogg': 'ogg',
  'audio/aac': 'aac',
  'audio/x-m4a': 'm4a',
  'audio/mp4': 'm4a',
  'audio/flac': 'flac',
  'audio/webm': 'weba',
};

const ALLOWED_IMAGE = new Set([
  'image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/bmp',
  'image/avif',
]);
const ALLOWED_VIDEO = new Set([
  'video/mp4', 'video/webm', 'video/ogg', 'video/quicktime',
  'video/x-msvideo', 'video/x-matroska', 'video/3gpp', 'video/mp2t',
]);
const ALLOWED_AUDIO = new Set([
  'audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/ogg', 'audio/aac',
  'audio/x-m4a', 'audio/mp4', 'audio/flac', 'audio/webm',
]);

export function isMimeAllowed(mime: string): boolean {
  const lower = String(mime || '').toLowerCase().split(';')[0].trim();
  if (!lower) return false;
  const type = detectType(lower);
  if (type === 'image') return ALLOWED_IMAGE.has(lower);
  if (type === 'video') return ALLOWED_VIDEO.has(lower);
  if (type === 'audio') return ALLOWED_AUDIO.has(lower);
  // Files are served as downloads. Still reject active web content here so
  // it can never be stored or served inline by mistake.
  return !(
    lower.includes('html') ||
    lower === 'application/xml' ||
    lower === 'text/xml' ||
    lower.endsWith('+xml') ||
    lower.includes('svg') ||
    lower.includes('javascript') ||
    lower.includes('ecmascript')
  );
}

function cleanName(name: string, ext: string): string {
  const sanitized = (name || `file.${ext}`)
    .replace(/[\\/]/g, '_')
    .replace(/\0/g, '')
    .slice(0, 200);
  return sanitized || `file.${ext}`;
}


export async function saveAttachment(opts: {
  data: string;
  mime?: string;
  name?: string;
}): Promise<StoredAttachment> {
  let mime = (opts.mime || '').toLowerCase().split(';')[0].trim();
  let base64 = opts.data;
  if (/^data:/i.test(base64)) {
    const comma = base64.indexOf(',');
    if (comma > 0) {
      const meta = base64.slice(5, comma);
      const m = /^([^;]+)/.exec(meta);
      if (m && m[1] && !mime) mime = m[1].toLowerCase();
      base64 = base64.slice(comma + 1);
    }
  }
  if (!mime) mime = 'application/octet-stream';
  if (!isMimeAllowed(mime)) throw new Error('File type not allowed');

  const type = detectType(mime);
  const buffer = Buffer.from(base64, 'base64');
  if (buffer.length === 0) throw new Error('File is empty');
  // No per-type size limits: the 10 MB threshold alone picks the storage server.
  // Files over 10 MB go to Cloudflare R2; smaller files stay on local disk.
  const useR2 = isR2Configured() && buffer.length > R2_UPLOAD_THRESHOLD_BYTES;

  const ext = EXT_BY_MIME[mime] || 'bin';
  const clean = cleanName(opts.name || '', ext);
  if (useR2) {
    const compressed = await compressForR2(buffer, mime, clean);
    const safeKey = compressed.name
      .replace(/[^a-zA-Z0-9._-]+/g, '_')
      .replace(/^\.+/, '')
      .slice(0, 80) || 'file';
    const key = `${randomUUID()}-${safeKey}`;
    await putR2ObjectWithQuota(key, compressed.buffer, compressed.mime);
    return {
      name: compressed.name,
      type: detectType(compressed.mime),
      mime: compressed.mime,
      size: compressed.buffer.length,
      url: r2PublicUrl(key),
    };
  }

  const now = new Date();
  const rel = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${randomUUID()}.${ext}`;
  const abs = join(uploadsRoot(), rel);
  await mkdir(dirname(abs), { recursive: true });
  await writeFile(abs, buffer, { flag: 'wx' });

  return {
    name: clean,
    type,
    mime,
    size: buffer.length,
    url: `/uploads/${rel}`,
  };
}


export async function deleteAttachmentFiles(attachments: unknown): Promise<void> {
  if (!Array.isArray(attachments)) return;
  const root = resolve(uploadsRoot());
  for (const a of attachments) {
    const url = (a as any)?.url;
    if (typeof url !== 'string') continue;
    const r2Key = r2KeyFromUrl(url);
    if (r2Key) {
      await deleteR2Object(r2Key).catch(() => {});
      continue;
    }
    if (!url.startsWith('/uploads/')) continue;
    const rel = url.slice('/uploads/'.length);
    const abs = resolve(root, rel);
    if (abs !== root && abs.startsWith(root + '/')) {
      await unlink(abs).catch(() => {});
    }
  }
}


export function resolveUploadPath(url: string): string | null {
  if (!url.startsWith('/uploads/')) return null;
  const rel = url.slice('/uploads/'.length);
  if (!rel || rel.includes('..')) return null;
  const root = resolve(uploadsRoot());
  const abs = resolve(root, rel);
  if (abs !== root && !abs.startsWith(root + '/')) return null;
  return abs;
}
