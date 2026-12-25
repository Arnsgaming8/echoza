import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand, ListObjectsV2Command } from '@aws-sdk/client-s3';
import type { Readable } from 'stream';
import { Transform } from 'stream';
import { createReadStream } from 'fs';
import { env } from './env.js';

// Files larger than this are stored in Cloudflare R2. Smaller files stay on local disk.
export const R2_UPLOAD_THRESHOLD_BYTES = 10 * 1024 * 1024;
// Hard cap for the whole R2 bucket: 10 GB.
export const R2_STORAGE_LIMIT_BYTES = 10 * 1024 * 1024 * 1024;

export class R2QuotaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'R2QuotaError';
  }
}

// Serializes quota check + upload so two uploads cannot both pass the check and exceed the cap.
let r2Lock: Promise<unknown> = Promise.resolve();
export function withR2Lock<T>(fn: () => Promise<T>): Promise<T> {
  const run = r2Lock.then(fn, fn);
  r2Lock = run.then(() => undefined, () => undefined);
  return run;
}

let client: S3Client | null = null;

export function isR2Configured(): boolean {
  return !!(
    env.R2_ACCOUNT_ID &&
    env.R2_ACCESS_KEY_ID &&
    env.R2_SECRET_ACCESS_KEY &&
    env.R2_BUCKET_NAME
  );
}

function getClient(): S3Client {
  if (!client) {
    client = new S3Client({
      region: 'auto',
      endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: env.R2_ACCESS_KEY_ID!,
        secretAccessKey: env.R2_SECRET_ACCESS_KEY!,
      },
    });
  }
  return client;
}

export async function putR2Object(key: string, body: Buffer, contentType: string): Promise<void> {
  await getClient().send(
    new PutObjectCommand({
      Bucket: env.R2_BUCKET_NAME!,
      Key: key,
      Body: body,
      ContentType: contentType,
    }),
  );
}

export async function getR2Object(
  key: string,
  range?: string,
): Promise<{
  body: Readable;
  contentType: string;
  contentLength?: number;
  contentRange?: string;
  acceptRanges?: string;
} | null> {
  try {
    const out = await getClient().send(
      new GetObjectCommand({
        Bucket: env.R2_BUCKET_NAME!,
        Key: key,
        Range: range,
      }),
    );
    if (!out.Body) return null;
    return {
      body: out.Body as Readable,
      contentType: out.ContentType || 'application/octet-stream',
      contentLength: out.ContentLength,
      contentRange: out.ContentRange,
      acceptRanges: out.AcceptRanges,
    };
  } catch (err: any) {
    if (err?.name === 'NoSuchKey' || err?.$metadata?.httpStatusCode === 404) return null;
    if (err?.name === 'InvalidRange' || err?.$metadata?.httpStatusCode === 416) return null;
    throw err;
  }
}

export function checkR2Quota(usedBytes: number, incomingBytes: number): void {
  if (usedBytes + incomingBytes > R2_STORAGE_LIMIT_BYTES) {
    const usedMb = Math.round((usedBytes / (1024 * 1024)) * 10) / 10;
    throw new R2QuotaError(
      `Cloudflare R2 storage limit reached (10 GB). Current use: ${usedMb} MB. ` +
      'Delete old messages with large files to free space.',
    );
  }
}

export async function getR2UsageBytes(): Promise<number> {
  let total = 0;
  let token: string | undefined;
  do {
    const out = await getClient().send(
      new ListObjectsV2Command({
        Bucket: env.R2_BUCKET_NAME!,
        ContinuationToken: token,
      }),
    );
    for (const obj of out.Contents || []) {
      total += obj.Size || 0;
    }
    token = out.IsTruncated ? out.NextContinuationToken : undefined;
  } while (token);
  return total;
}

// Checks the 10 GB cap, then uploads. Use this for every new R2 object.
export async function putR2ObjectWithQuota(
  key: string,
  body: Buffer,
  contentType: string,
): Promise<void> {
  await withR2Lock(async () => {
    const used = await getR2UsageBytes();
    checkR2Quota(used, body.length);
    await putR2Object(key, body, contentType);
  });
}

// Streams a file from disk to R2, still enforcing the 10 GB cap.
export async function putR2ObjectFromFileWithQuota(
  key: string,
  filePath: string,
  size: number,
  contentType: string,
  onProgress?: (percent: number) => void,
): Promise<void> {
  await withR2Lock(async () => {
    const used = await getR2UsageBytes();
    checkR2Quota(used, size);
    let sent = 0;
    let lastPercent = -1;
    let lastAt = 0;
    const source = createReadStream(filePath, { highWaterMark: 256 * 1024 });
    const body = onProgress
      ? source.pipe(
          new Transform({
            transform(chunk: Buffer, _enc, cb) {
              sent += chunk.length;
              const now = Date.now();
              const pct = size > 0 ? Math.min(100, Math.floor((sent / size) * 100)) : 100;
              if (pct !== lastPercent && now - lastAt > 150) {
                lastPercent = pct;
                lastAt = now;
                try {
                  onProgress(pct);
                } catch {
                  // progress reporting must never break the upload
                }
              }
              cb(null, chunk);
            },
          }),
        )
      : source;
    try {
      await getClient().send(
        new PutObjectCommand({
          Bucket: env.R2_BUCKET_NAME!,
          Key: key,
          Body: body,
          ContentLength: size,
          ContentType: contentType,
        }),
      );
      if (onProgress) {
        try {
          onProgress(100);
        } catch {
          // ignore
        }
      }
    } catch (err) {
      source.destroy();
      throw err;
    }
  });
}

export async function deleteR2Object(key: string): Promise<void> {
  if (!isR2Configured()) return;
  await getClient().send(
    new DeleteObjectCommand({ Bucket: env.R2_BUCKET_NAME!, Key: key }),
  );
}

export function r2PublicUrl(key: string): string {
  const base = env.R2_PUBLIC_URL?.replace(/\/+$/, '');
  return base ? `${base}/${key}` : `/api/files/${key}`;
}

// Returns the R2 object key when the URL points at our own R2 storage.
export function r2KeyFromUrl(url: string): string | null {
  if (typeof url !== 'string') return null;
  const base = env.R2_PUBLIC_URL?.replace(/\/+$/, '');
  let key: string | null = null;
  if (url.startsWith('/api/files/')) {
    key = url.slice('/api/files/'.length);
  } else if (base && url.startsWith(base + '/')) {
    key = url.slice(base.length + 1);
  }
  if (!key) return null;
  try {
    key = decodeURIComponent(key);
  } catch {
    // keep raw value
  }
  if (!key || key.includes('/') || key.includes('..')) return null;
  return key;
}
