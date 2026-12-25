export type UploadStage = 'receiving' | 'compressing' | 'saving';

interface ProgressEntry {
  stage: UploadStage;
  percent: number | null;
  updatedAt: number;
}

const entries = new Map<string, ProgressEntry>();
const MAX_ENTRIES = 2000;
const STALE_MS = 30 * 60 * 1000;

export function setUploadProgress(id: string | undefined, stage: UploadStage, percent: number | null): void {
  if (!id) return;
  if (entries.size > MAX_ENTRIES) {
    const now = Date.now();
    for (const [k, v] of entries) {
      if (now - v.updatedAt > STALE_MS) entries.delete(k);
    }
    if (entries.size > MAX_ENTRIES) entries.clear();
  }
  entries.set(id, {
    stage,
    percent: percent === null ? null : Math.max(0, Math.min(100, percent)),
    updatedAt: Date.now(),
  });
}

export function getUploadProgress(id: string): { stage: UploadStage; percent: number | null } | null {
  const e = entries.get(id);
  if (!e) return null;
  if (Date.now() - e.updatedAt > STALE_MS) {
    entries.delete(id);
    return null;
  }
  return { stage: e.stage, percent: e.percent };
}

export function clearUploadProgress(id: string | undefined): void {
  if (id) entries.delete(id);
}
