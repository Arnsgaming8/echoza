let unlockedCtx: AudioContext | null = null;

export function installAudioUnlock(): void {
  if (typeof window === 'undefined') return;
  const unlock = () => {
    try { getUnlockedAudioContext(); } catch {}
  };
  window.addEventListener('pointerdown', unlock, { capture: true, once: true });
  window.addEventListener('keydown', unlock, { capture: true, once: true });
  document.addEventListener('touchstart', unlock, { capture: true, once: true });
}

export function getUnlockedAudioContext(): AudioContext | null {
  try {
    if (!unlockedCtx) {
      const Ctor = window.AudioContext || (window as any).webkitAudioContext;
      if (!Ctor) return null;
      unlockedCtx = new Ctor();
    }
    if (unlockedCtx.state === 'suspended') {
      unlockedCtx.resume().catch(() => {});
    }
    return unlockedCtx;
  } catch {
    return null;
  }
}

export function playRingtoneFile(): { stop: () => void } {
  try {
    const audio = new Audio('/ringtone.m4a');
    audio.loop = true;
    audio.preload = 'auto';
    audio.currentTime = 0;
    const p = audio.play();
    if (p && typeof p.catch === 'function') p.catch(() => {});
    return {
      stop() {
        try {
          audio.pause();
          audio.currentTime = 0;
          audio.src = '';
          audio.load();
        } catch {}
      },
    };
  } catch {
    return { stop() {} };
  }
}

// Keeps the page audio session alive while the app is in the background on
// iOS. The audio must be a real, non-empty waveform; a zero-length file stops
// immediately and does not keep the session open.
function makeKeepAliveUrl(): string {
  const sampleRate = 8000;
  const samples = sampleRate / 2;
  const buffer = new ArrayBuffer(44 + samples * 2);
  const view = new DataView(buffer);
  const text = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };
  text(0, 'RIFF');
  view.setUint32(4, 36 + samples * 2, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, samples * 2, true);
  for (let i = 0; i < samples; i++) {
    const v = Math.round(Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 24);
    view.setInt16(44 + i * 2, v, true);
  }
  try {
    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      return URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }));
    }
  } catch {}
  let binary = '';
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return 'data:audio/wav;base64,' + btoa(binary);
}

let keepAliveUrlCache: string | null = null;
let iosSilentAudio: HTMLAudioElement | null = null;
let iosWakeLockActive = false;
let iosWakeLockRetryTimer: ReturnType<typeof setTimeout> | null = null;

function ensureKeepAlivePlaying(): void {
  if (!iosWakeLockActive || !iosSilentAudio) return;
  if (iosSilentAudio.paused) {
    iosSilentAudio.play().catch(() => {
      if (!iosWakeLockActive) return;
      if (iosWakeLockRetryTimer) clearTimeout(iosWakeLockRetryTimer);
      iosWakeLockRetryTimer = setTimeout(ensureKeepAlivePlaying, 800);
    });
  }
}

export function enableCallAudioSession(): void {
  try {
    const session = (navigator as any).audioSession;
    if (session) session.type = 'play-and-record';
  } catch {}
}

export function restoreCallAudioSession(): void {
  try {
    const session = (navigator as any).audioSession;
    if (session) session.type = 'auto';
  } catch {}
}

export function startIosWakeLock(): void {
  try {
    iosWakeLockActive = true;
    if (!iosSilentAudio) {
      if (!keepAliveUrlCache) keepAliveUrlCache = makeKeepAliveUrl();
      const el = new Audio(keepAliveUrlCache);
      el.loop = true;
      el.preload = 'auto';
      el.volume = 0.001;
      el.setAttribute('playsinline', '');
      el.setAttribute('webkit-playsinline', '');
      el.style.cssText = 'position:fixed;left:-10px;top:-10px;width:1px;height:1px;opacity:0;pointer-events:none';
      const restart = () => {
        if (!iosWakeLockActive) return;
        setTimeout(ensureKeepAlivePlaying, 120);
      };
      el.addEventListener('pause', restart);
      el.addEventListener('ended', restart);
      el.addEventListener('stalled', restart);
      iosSilentAudio = el;
    }
    if (iosSilentAudio && !iosSilentAudio.isConnected && document.body) {
      document.body.appendChild(iosSilentAudio);
    }
    enableCallAudioSession();
    ensureKeepAlivePlaying();
  } catch {}
}

export function stopIosWakeLock(): void {
  iosWakeLockActive = false;
  if (iosWakeLockRetryTimer) { clearTimeout(iosWakeLockRetryTimer); iosWakeLockRetryTimer = null; }
  try {
    if (!iosSilentAudio) return;
    iosSilentAudio.pause();
    iosSilentAudio.removeAttribute('src');
    iosSilentAudio.load();
    iosSilentAudio.remove();
    iosSilentAudio = null;
  } catch {}
}

// Runs from a user tap, page hide/show or timer to keep the iOS audio session
// open and to let the call UI replay its remote audio element.
export function kickIosCallAudio(): void {
  try {
    enableCallAudioSession();
    if (iosWakeLockActive) ensureKeepAlivePlaying();
    window.dispatchEvent(new Event('echoza-call-audio-kick'));
  } catch {}
}

export type WakeLockRef = { current: { release: () => Promise<void> } | null };

export function requestScreenWakeLock(wakeLockRef: WakeLockRef, isCallActive: () => boolean): void {
  try {
    const nav = navigator as any;
    if (!nav.wakeLock || typeof nav.wakeLock.request !== 'function') return;
    if (wakeLockRef.current) return;
    if (document.visibilityState !== 'visible') return;
    const attempt = (retriesLeft: number) => {
      if (wakeLockRef.current) return;
      nav.wakeLock.request('screen').then((lock: any) => {
        if (!isCallActive()) {
          try { lock.release(); } catch {}
          return;
        }
        wakeLockRef.current = lock;
        lock.addEventListener?.('release', () => {
          if (wakeLockRef.current !== lock) return;
          wakeLockRef.current = null;
          if (isCallActive() && document.visibilityState === 'visible') {
            setTimeout(() => requestScreenWakeLock(wakeLockRef, isCallActive), 600);
          }
        });
      }).catch(() => {
        if (retriesLeft > 0 && isCallActive()) {
          setTimeout(() => attempt(retriesLeft - 1), 1200);
        }
      });
    };
    attempt(2);
  } catch {}
}

export function releaseScreenWakeLock(wakeLockRef: WakeLockRef): void {
  try { wakeLockRef.current?.release(); } catch {}
  wakeLockRef.current = null;
}

const wakeLockKeepaliveRefs = new Set<() => void>();
let wakeLockKeepaliveTimer: ReturnType<typeof setInterval> | null = null;

function ensureWakeLockKeepaliveTimer(): void {
  if (wakeLockKeepaliveTimer) return;
  wakeLockKeepaliveTimer = setInterval(() => {
    for (const tick of wakeLockKeepaliveRefs) {
      try { tick(); } catch {}
    }
  }, 20_000);
}

function maybeStopWakeLockKeepaliveTimer(): void {
  if (!wakeLockKeepaliveTimer || wakeLockKeepaliveRefs.size > 0) return;
  clearInterval(wakeLockKeepaliveTimer);
  wakeLockKeepaliveTimer = null;
}

let wakeLockFocusInstalled = false;

export function armWakeLockKeepalive(wakeLockRef: WakeLockRef, isCallActive: () => boolean): void {
  const tick = () => {
    if (isCallActive() && document.visibilityState === 'visible' && !wakeLockRef.current) {
      requestScreenWakeLock(wakeLockRef, isCallActive);
    }
  };
  (tick as any).__wakeLockRef = wakeLockRef;
  for (const existing of Array.from(wakeLockKeepaliveRefs)) {
    if ((existing as any).__wakeLockRef === wakeLockRef) wakeLockKeepaliveRefs.delete(existing);
  }
  wakeLockKeepaliveRefs.add(tick);
  ensureWakeLockKeepaliveTimer();
  tick();
  if (wakeLockFocusInstalled) return;
  wakeLockFocusInstalled = true;
  window.addEventListener('focus', () => {
    for (const t of wakeLockKeepaliveRefs) {
      try { t(); } catch {}
    }
  });
}

export function disarmWakeLockKeepalive(wakeLockRef: WakeLockRef): void {
  for (const tick of Array.from(wakeLockKeepaliveRefs)) {
    if ((tick as any).__wakeLockRef === wakeLockRef) wakeLockKeepaliveRefs.delete(tick);
  }
  maybeStopWakeLockKeepaliveTimer();
}