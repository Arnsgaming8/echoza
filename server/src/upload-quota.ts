import { fetchOne } from './db.js';

// Per-user daily upload quota, stored in Postgres so a restart does not reset it.
export const UPLOAD_FILES_PER_DAY = 50;
export const UPLOAD_BYTES_PER_DAY = 250 * 1024 * 1024; // 250 MB

export function estimateBase64Bytes(data: string): number {
  let base64 = typeof data === 'string' ? data : '';
  const comma = base64.indexOf(',');
  if (/^data:/i.test(base64) && comma > 0) base64 = base64.slice(comma + 1);
  const len = base64.length;
  if (len === 0) return 0;
  let padding = 0;
  if (base64.endsWith('==')) padding = 2;
  else if (base64.endsWith('=')) padding = 1;
  return Math.max(0, Math.floor((len * 3) / 4) - padding);
}

export async function reserveUploadQuota(
  userId: string,
  bytes: number,
  fileCount = 1,
): Promise<{ ok: boolean; reason?: 'files' | 'bytes' }> {
  if (!Number.isFinite(bytes) || bytes < 0 || fileCount < 1) {
    return { ok: false, reason: 'bytes' };
  }
  if (bytes > UPLOAD_BYTES_PER_DAY) return { ok: false, reason: 'bytes' };
  try {
    const row = await fetchOne<{ file_count: number }>(
      `INSERT INTO upload_quota (user_id, quota_day, file_count, bytes)
         VALUES ($1, CURRENT_DATE, $2, $3)
       ON CONFLICT (user_id, quota_day) DO UPDATE
         SET file_count = upload_quota.file_count + EXCLUDED.file_count,
             bytes = upload_quota.bytes + EXCLUDED.bytes
         WHERE upload_quota.file_count + EXCLUDED.file_count <= $4
           AND upload_quota.bytes + EXCLUDED.bytes <= $5
       RETURNING file_count`,
      [userId, fileCount, bytes, UPLOAD_FILES_PER_DAY, UPLOAD_BYTES_PER_DAY],
    );
    if (row) return { ok: true };
    const existing = await fetchOne<{ file_count: number; bytes: string }>(
      `SELECT file_count, bytes
         FROM upload_quota
        WHERE user_id = $1 AND quota_day = CURRENT_DATE`,
      [userId],
    );
    if (existing && Number(existing.bytes) + bytes > UPLOAD_BYTES_PER_DAY) {
      return { ok: false, reason: 'bytes' };
    }
    return { ok: false, reason: 'files' };
  } catch (err: any) {
    console.warn('[upload-quota] check failed:', err?.message || err);
    return { ok: false, reason: 'files' };
  }
}
