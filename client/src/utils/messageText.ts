export type MissedCallKind = 'video' | 'audio';

const MISSED_VIDEO = '__MISSED_VIDEO__';
const MISSED_AUDIO = '__MISSED_AUDIO__';
const VIDEO_EMOJI = '\uD83D\uDCF9';
const AUDIO_EMOJI = '\uD83D\uDCDE';

export function getMissedCallKind(content: string | null | undefined): MissedCallKind | null {
  if (!content) return null;
  if (content.startsWith(MISSED_VIDEO)) return 'video';
  if (content.startsWith(MISSED_AUDIO)) return 'audio';
  if (content.startsWith(VIDEO_EMOJI)) return 'video';
  if (content.startsWith(AUDIO_EMOJI)) return 'audio';
  return null;
}

export function getMissedCallLabel(content: string | null | undefined): string {
  const kind = getMissedCallKind(content);
  if (!kind) return '';
  const fallback = kind === 'video' ? 'Missed video call' : 'Missed audio call';
  if (!content) return fallback;
  if (content.startsWith(MISSED_VIDEO) || content.startsWith(MISSED_AUDIO)) return fallback;
  const rest = content.replace(/^(?:\uD83D\uDCF9|\uD83D\uDCDE)\uFE0F?\s*/, '').trim();
  return rest || fallback;
}

export function formatMessagePreview(content: string | null | undefined): string {
  if (!content) return '';
  return getMissedCallLabel(content) || content;
}
