import { useCallback, useEffect, useRef, useState } from 'react';

export interface CallPipOptions {
  active: boolean;
  title: string;
  remoteStream: MediaStream | null;
  localStream: MediaStream | null;
  remoteCameraOff: boolean;
  isMuted: boolean;
  isCameraOn: boolean;
  seconds: number;
  onToggleMute: () => void;
  onToggleCamera: () => void;
  onEnd: () => void;
}

const svg = (inner: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;

const MIC_ON = svg('<path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/>');
const MIC_OFF = svg('<line x1="1" y1="1" x2="23" y2="23"/><path d="M9 9v3a3 3 0 0 0 5.12 2.12M15 9.34V4a3 3 0 0 0-5.94-.6"/><path d="M17 16.95A7 7 0 0 1 5 12v-2m14 0v2a7 7 0 0 1-.11 1.23"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/>');
const CAM_ON = svg('<polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/>');
const CAM_OFF = svg('<path d="M16 16v1a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2m5.66 0H14a2 2 0 0 1 2 2v3.34l1 1L23 7v10"/><line x1="1" y1="1" x2="23" y2="23"/>');
const END_ICON = svg('<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>');

const PIP_HTML = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box}
html,body{margin:0;height:100%;background:#000;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;overflow:hidden}
#stage{position:relative;width:100%;height:100%}
#remote{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:#1a1a1a}
#remote-off{position:absolute;inset:0;display:none;align-items:center;justify-content:center;color:rgba(255,255,255,.65);font-size:15px;background:#1a1a1a}
#local{position:absolute;right:10px;bottom:62px;height:30%;max-height:100px;aspect-ratio:3/4;border-radius:12px;object-fit:contain;background:#333;border:2px solid rgba(255,255,255,.18);box-shadow:0 4px 16px rgba(0,0,0,.5);display:none}
#top{position:absolute;top:8px;left:8px;display:flex;align-items:center;gap:8px;background:rgba(0,0,0,.5);backdrop-filter:blur(8px);border-radius:16px;padding:4px 10px;color:#fff;font-size:12px;font-weight:600;max-width:calc(100% - 16px);overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
#timer{color:rgba(255,255,255,.8);font-weight:400;font-variant-numeric:tabular-nums}
#bar{position:absolute;left:0;right:0;bottom:0;display:flex;align-items:center;justify-content:center;gap:10px;padding:8px;background:linear-gradient(0deg,rgba(0,0,0,.7),transparent)}
button{width:34px;height:34px;border-radius:50%;border:none;display:flex;align-items:center;justify-content:center;background:#3a3a3c;color:#fff;cursor:pointer;padding:0}
button:hover{filter:brightness(1.15)}
button svg{width:16px;height:16px}
#end{background:#ff3b30;width:40px;height:40px}
</style></head><body><div id="stage">
<video id="remote" autoplay playsinline></video>
<div id="remote-off">Camera off</div>
<video id="local" autoplay playsinline muted></video>
<div id="top"><span id="name"></span><span id="timer"></span></div>
<div id="bar">
<button id="mic" type="button" title="Mute"></button>
<button id="cam" type="button" title="Turn camera off"></button>
<button id="end" type="button" title="End call">${END_ICON}</button>
</div>
</div></body></html>`;

function fmtTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function useCallPip(opts: CallPipOptions) {
  const optsRef = useRef(opts);
  optsRef.current = opts;

  const pipRef = useRef<Window | null>(null);
  const elsRef = useRef<{
    remote: HTMLVideoElement;
    local: HTMLVideoElement;
    remoteOff: HTMLElement;
    name: HTMLElement;
    timer: HTMLElement;
    mic: HTMLButtonElement;
    cam: HTMLButtonElement;
    end: HTMLButtonElement;
  } | null>(null);
  const [floatOpen, setFloatOpen] = useState(false);

  const docPipSupported = typeof window !== 'undefined'
    && typeof (window as any).documentPictureInPicture?.requestWindow === 'function';
  const canPip = docPipSupported
    || (typeof document !== 'undefined' && Boolean((document as any).pictureInPictureEnabled))
    || (typeof HTMLVideoElement !== 'undefined' && 'webkitSetPresentationMode' in HTMLVideoElement.prototype);

  const sync = useCallback(() => {
    const els = elsRef.current;
    if (!els || !pipRef.current) return;
    const o = optsRef.current;

    if (els.remote.srcObject !== o.remoteStream) {
      els.remote.srcObject = o.remoteStream;
      if (o.remoteStream) els.remote.play().catch(() => {});
    }
    els.remoteOff.style.display = o.remoteCameraOff || !o.remoteStream ? 'flex' : 'none';

    const hasLocal = !!o.localStream && o.localStream.getVideoTracks().length > 0 && o.isCameraOn;
    if (hasLocal && els.local.srcObject !== o.localStream) {
      els.local.srcObject = o.localStream;
      els.local.play().catch(() => {});
    }
    els.local.style.display = hasLocal ? 'block' : 'none';

    els.name.textContent = o.title;
    els.timer.textContent = fmtTime(o.seconds);
    els.mic.innerHTML = o.isMuted ? MIC_OFF : MIC_ON;
    els.mic.title = o.isMuted ? 'Unmute' : 'Mute';
    els.mic.style.background = o.isMuted ? '#3a3a3c' : '#34c759';
    els.cam.innerHTML = o.isCameraOn ? CAM_ON : CAM_OFF;
    els.cam.title = o.isCameraOn ? 'Turn camera off' : 'Turn camera on';
    els.cam.style.background = o.isCameraOn ? '#34c759' : '#3a3a3c';
  }, []);

  useEffect(() => {
    sync();
  });

  const openFloat = useCallback(async (): Promise<boolean> => {
    if (!docPipSupported) return false;
    if (pipRef.current) {
      try { pipRef.current.focus(); } catch { /* ignore */ }
      return true;
    }
    try {
      const dp = (window as any).documentPictureInPicture;
      const screenW = typeof window !== 'undefined' ? (window.screen?.availWidth || 400) : 400;
      const targetW = Math.min(400, Math.max(240, Math.round(screenW * 0.62)));
      const targetH = Math.round(targetW * 9 / 16);
      const win: Window = await dp.requestWindow({ width: targetW, height: targetH });
      pipRef.current = win;
      // Some phones open the PiP window tall. Force a landscape 16:9 shape.
      const makeLandscape = () => {
        try {
          if (win.closed) return;
          const ow = win.outerWidth || 0;
          const oh = win.outerHeight || 0;
          if (ow && oh && ow > oh) return;
          try { win.resizeTo(targetW, targetH); } catch { /* ignore */ }
          if (ow && oh) {
            const nw = win.outerWidth || ow;
            const nh = win.outerHeight || oh;
            if (nh > nw) {
              try { win.resizeBy((targetW - nw), (targetH - nh)); } catch { /* ignore */ }
            }
          }
        } catch { /* ignore */ }
      };
      makeLandscape();
      setTimeout(makeLandscape, 120);
      setTimeout(makeLandscape, 500);
      const doc = win.document;
      doc.open();
      doc.write(PIP_HTML);
      doc.close();

      const q = <T extends HTMLElement>(id: string) => doc.getElementById(id) as T;
      const els = {
        remote: q<HTMLVideoElement>('remote'),
        local: q<HTMLVideoElement>('local'),
        remoteOff: q('remote-off'),
        name: q('name'),
        timer: q('timer'),
        mic: q<HTMLButtonElement>('mic'),
        cam: q<HTMLButtonElement>('cam'),
        end: q<HTMLButtonElement>('end'),
      };
      elsRef.current = els;
      els.mic.addEventListener('click', () => optsRef.current.onToggleMute());
      els.cam.addEventListener('click', () => optsRef.current.onToggleCamera());
      els.end.addEventListener('click', () => optsRef.current.onEnd());
      win.addEventListener('pagehide', () => {
        if (pipRef.current === win) {
          pipRef.current = null;
          elsRef.current = null;
          setFloatOpen(false);
        }
      });
      setFloatOpen(true);
      sync();
      return true;
    } catch {
      pipRef.current = null;
      elsRef.current = null;
      setFloatOpen(false);
      return false;
    }
  }, [docPipSupported, sync]);

  const closeFloat = useCallback(() => {
    if (pipRef.current) {
      try { pipRef.current.close(); } catch { /* ignore */ }
    }
  }, []);

  useEffect(() => {
    if (!opts.active) closeFloat();
  }, [opts.active, closeFloat]);

  useEffect(() => () => closeFloat(), [closeFloat]);

  return { openFloat, closeFloat, floatOpen, docPipSupported, canPip };
}
