import { fetchOne } from './db.js';
import { sendDbFullAlert } from './email.js';

const NEON_FREE_LIMIT_BYTES = 500 * 1024 * 1024;

const WARN_PCT = 80;
const CRITICAL_PCT = 90;
const FULL_PCT = 95;

const COOLDOWN_MS = 24 * 60 * 60 * 1000;

let lastAlertPct = 0;
let lastAlertAt = 0;

function bytesHuman(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export async function checkDbSize(): Promise<void> {
  try {
    const row = await fetchOne<{ size_bytes: string }>(
      `SELECT pg_database_size(current_database()) AS size_bytes`,
    );
    if (!row) {
      console.warn('[db-monitor] Could not query database size.');
      return;
    }

    const sizeBytes = parseInt(row.size_bytes, 10);
    if (!Number.isFinite(sizeBytes)) {
      console.warn('[db-monitor] Invalid size returned:', row.size_bytes);
      return;
    }

    const pctUsed = Math.round((sizeBytes / NEON_FREE_LIMIT_BYTES) * 100);
    const human = bytesHuman(sizeBytes);
    const limitHuman = bytesHuman(NEON_FREE_LIMIT_BYTES);

    console.log(`[db-monitor] DB size: ${human} / ${limitHuman} (${pctUsed}%)`);

    if (pctUsed < WARN_PCT) {
      if (lastAlertPct > 0) {
        console.log('[db-monitor] DB usage dropped below warn threshold, resetting alert state.');
        lastAlertPct = 0;
        lastAlertAt = 0;
      }
      return;
    }

    if (pctUsed >= lastAlertPct && lastAlertAt > 0 && (Date.now() - lastAlertAt) < COOLDOWN_MS) {
      return;
    }

    await sendDbFullAlert(sizeBytes, human);
    lastAlertPct = Math.max(lastAlertPct, pctUsed);
    lastAlertAt = Date.now();
  } catch (err: any) {
    console.error('[db-monitor] Check failed:', err?.message || err);
  }
}

let monitorInterval: NodeJS.Timeout | null = null;

export function startDbMonitor(): void {
  if (monitorInterval) return;
  setTimeout(() => {
    void checkDbSize();
  }, 30_000);
  monitorInterval = setInterval(() => {
    void checkDbSize();
  }, 60 * 60 * 1000);
  console.log('[db-monitor] Started — checking every 60 minutes.');
}