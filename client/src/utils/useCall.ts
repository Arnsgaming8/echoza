import { useState, useEffect, useRef, useCallback } from 'react';
import { Socket } from 'socket.io-client';
import { isIOS } from './iosCapability';
import { apiUrl } from './api';
import { playRingtoneFile, startIosWakeLock, stopIosWakeLock, enableCallAudioSession, restoreCallAudioSession, kickIosCallAudio, requestScreenWakeLock, releaseScreenWakeLock, armWakeLockKeepalive, disarmWakeLockKeepalive } from './audioUnlock';
import { tuneOpusSdp, tuneSenderForBadNetwork, tuneReceiverForBadNetwork, tunePeerForBadNetwork, nudgeReceiversLowLatency } from './callAudioQuality';

const LOW_LATENCY_AUDIO: MediaTrackConstraints = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  channelCount: 1,
} as any;

let callDiagCount = 0;
export function reportCallDiag(stage: string, info?: Record<string, unknown>) {
  try {
    const token = localStorage.getItem('echoza-token');
    if (!token || callDiagCount > 80) return;
    callDiagCount++;
    fetch(apiUrl('/api/call/diag'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ stage, t: Date.now(), ...info }),
    }).catch(() => {});
  } catch {}
}

let cachedIceConfig: { config: RTCConfiguration; ts: number } | null = null;
const ICE_CACHE_TTL = 5 * 60 * 1000;

export async function getIceConfig(): Promise<RTCConfiguration> {
  if (cachedIceConfig && Date.now() - cachedIceConfig.ts < ICE_CACHE_TTL) {
    return cachedIceConfig.config;
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(apiUrl('/api/ice-config'), { signal: AbortSignal.timeout(5000) });
      const data = await res.json();
      if (data?.iceServers && Array.isArray(data.iceServers) && data.iceServers.length > 0) {
        const config: RTCConfiguration = {
          iceServers: data.iceServers,
          bundlePolicy: 'max-bundle',
          rtcpMuxPolicy: 'require',
          iceCandidatePoolSize: 2,
        };
        reportCallDiag('ice-config', { urls: JSON.stringify(data.iceServers.map((s: any) => (Array.isArray(s.urls) ? s.urls.join(',') : s.urls))) });
        cachedIceConfig = { config, ts: Date.now() };
        return config;
      }
    } catch {}
    await new Promise(r => setTimeout(r, 300));
  }
  return { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };
}

interface UseCallOptions {
  socket: Socket | null;
  contact: { id: string; username: string; avatar: string };
  user: { id: string; username: string } | null;
  direction: 'outgoing' | 'incoming';
  initialSdp?: string;
  initialCandidates?: RTCIceCandidateInit[];
  type: 'audio' | 'video';
  onEnd: () => void;
}

export function useCall({ socket, contact, user, direction, initialSdp, initialCandidates, type, onEnd }: UseCallOptions) {
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOn, setIsCameraOn] = useState(true);
  const [connected, setConnected] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [callStatus, setCallStatus] = useState<'ringing' | 'missed' | 'declined' | 'connected' | 'failed'>('ringing');
  const [audioLevel, setAudioLevel] = useState(0);
  const [callError, setCallError] = useState<string | null>(null);
  
  
  
  const [receiverReachable, setReceiverReachable] = useState<boolean | null>(null);
  const [isScreenSharing, setIsScreenSharing] = useState(false);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval>>(undefined);
  const ringingRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const endTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cleanupRef = useRef<(() => void) | null>(null);
  const missedRef = useRef(false);
  const callStatusRef = useRef(callStatus);
  callStatusRef.current = callStatus;
  const screenStreamRef = useRef<MediaStream | null>(null);
  const screenFrameAtRef = useRef(0);
  const screenMonitorRef = useRef<{ video: HTMLVideoElement } | null>(null);
  const screenRestorePendingRef = useRef(false);
  const screenRestoreBusyRef = useRef(false);
  const screenRestoreRef = useRef<(() => Promise<void>) | null>(null);
  const screenMaybeRestoreRef = useRef<(() => void) | null>(null);
  const screenArmRetryRef = useRef<(() => void) | null>(null);
  const screenArmCleanupRef = useRef<(() => void) | null>(null);
  const finishScreenShareRef = useRef<(() => Promise<void>) | null>(null);
  const cameraOnRef = useRef(true);
  cameraOnRef.current = isCameraOn;
  const screenSharingRef = useRef(false);
  screenSharingRef.current = isScreenSharing;
  const typeRef = useRef(type);
  typeRef.current = type;
  
  
  
  
  
  const pendingIceCandidatesRef = useRef<RTCIceCandidate[]>([]);
  const flushPendingIceCandidatesRef = useRef<(() => void) | null>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const playbackCtxRef = useRef<AudioContext | null>(null);
  const playbackGainRef = useRef<GainNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number>(0);
  const ringtoneRef = useRef<{ stop: () => void } | null>(null);
  const CALL_TIMEOUT = 60000;

  const onEndRef = useRef(onEnd);
  onEndRef.current = onEnd;

  
  
  
  
  
  
  
  const toggleMute = useCallback(() => {
    const pc = pcRef.current;
    if (!pc) return;
    const senders = pc.getSenders();
    for (const sender of senders) {
      if (sender.track?.kind === 'audio') {
        sender.track.enabled = isMuted;
      }
    }
    setIsMuted(!isMuted);
  }, [isMuted]);

  const toggleCamera = useCallback(() => {
    const pc = pcRef.current;
    if (!pc) return;
    if (isScreenSharing) return;
    const senders = pc.getSenders();
    for (const sender of senders) {
      if (sender.track?.kind === 'video') {
        sender.track.enabled = !isCameraOn;
      }
    }
    setIsCameraOn(!isCameraOn);
  }, [isCameraOn, isScreenSharing]);

  
  
  const flipCamera = useCallback(async () => {
    if (isScreenSharing) return;
    const stream = localStreamRef.current;
    const pc = pcRef.current;
    if (!stream || !pc) return;
    const videoTrack = stream.getVideoTracks()[0];
    if (!videoTrack) return;
    const { facingMode = 'user' } = videoTrack.getSettings();
    const newFacing = facingMode === 'user' ? 'environment' : 'user';

    const swapTo = async (facing: string) => {
      const newStream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: facing,
          width: { ideal: 854, max: 854 },
          height: { ideal: 480, max: 480 },
          frameRate: { ideal: 24, max: 30 },
        },
      });
      const newTrack = newStream.getVideoTracks()[0];
      if (!newTrack) {
        newStream.getTracks().forEach(t => t.stop());
        throw new Error('No video track from new facing mode');
      }
      const sender = pc.getSenders().find(s => s.track?.kind === 'video');
      if (sender) await sender.replaceTrack(newTrack);
      stream.removeTrack(videoTrack);
      stream.addTrack(newTrack);
      setLocalStream(new MediaStream(stream.getTracks()));
      setIsCameraOn(true);
    };

    try {
      videoTrack.stop();
      stream.removeTrack(videoTrack);
      await new Promise(r => setTimeout(r, 400));
      await swapTo(newFacing);
    } catch (err) {
      try {
        await swapTo(facingMode);
      } catch {
        console.warn('[useCall] flipCamera failed:', err);
        setCallError('Unable to flip camera. Device may have only one camera.');
        setCallStatus('failed');
        setTimeout(() => {
          setCallError(null);
          setCallStatus(prev => prev === 'failed' ? 'connected' : prev);
        }, 2500);
      }
    }
  }, [isScreenSharing]);

  const setVideoBitrate = useCallback((kbps: number) => {
    const pc = pcRef.current;
    if (!pc) return;
    const sender = pc.getSenders().find(s => s.track?.kind === 'video');
    if (!sender) return;
    try {
      const p = sender.getParameters();
      if (!p.encodings || p.encodings.length === 0) p.encodings = [{}];
      p.encodings.forEach(enc => { enc.maxBitrate = kbps * 1000; });
      p.degradationPreference = 'maintain-resolution';
      sender.setParameters(p).catch(() => {});
    } catch {}
  }, []);

  const stopScreenFrameMonitor = useCallback(() => {
    const mon = screenMonitorRef.current;
    screenMonitorRef.current = null;
    if (!mon) return;
    try { mon.video.pause(); } catch {}
    try { mon.video.srcObject = null; } catch {}
    try { mon.video.remove(); } catch {}
    screenFrameAtRef.current = 0;
  }, []);

  // iOS keeps the screen capture track "live" when the app goes out of view,
  // but stops sending frames. Watch the real frame rate so the restore code
  // knows the difference between a running share and a frozen one.
  const startScreenFrameMonitor = useCallback((stream: MediaStream) => {
    stopScreenFrameMonitor();
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.style.cssText = 'position:fixed;left:-10px;top:-10px;width:1px;height:1px;opacity:0;pointer-events:none';
    video.srcObject = stream;
    const mon = { video };
    screenMonitorRef.current = mon;
    screenFrameAtRef.current = Date.now();
    const tick = () => {
      if (screenMonitorRef.current !== mon) return;
      screenFrameAtRef.current = Date.now();
      const anyV = video as any;
      if (typeof anyV.requestVideoFrameCallback === 'function') anyV.requestVideoFrameCallback(tick);
      else requestAnimationFrame(tick);
    };
    const anyV = video as any;
    if (typeof anyV.requestVideoFrameCallback === 'function') anyV.requestVideoFrameCallback(tick);
    else requestAnimationFrame(tick);
    try { document.body?.appendChild(video); } catch {}
    video.play().catch(() => {});
  }, [stopScreenFrameMonitor]);

  const finishScreenShare = useCallback(async () => {
    const pc = pcRef.current;
    const oldScreen = screenStreamRef.current;
    stopScreenFrameMonitor();
    screenStreamRef.current = null;
    screenRestorePendingRef.current = false;
    screenSharingRef.current = false;
    screenArmCleanupRef.current?.();
    screenArmCleanupRef.current = null;
    setIsScreenSharing(false);
    setVideoBitrate(800);
    oldScreen?.getTracks().forEach(t => t.stop());

    const stream = localStreamRef.current;
    const sender = pc?.getSenders().find(s => s.track?.kind === 'video');
    if (!sender || !stream) return;
    let camTrack = stream.getVideoTracks()[0] || null;
    if (!camTrack || camTrack.readyState !== 'live') {
      try {
        const fresh = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            width: { ideal: 854, max: 854 },
            height: { ideal: 480, max: 480 },
            frameRate: { ideal: 24, max: 30 },
          },
        });
        const nt = fresh.getVideoTracks()[0] || null;
        if (!nt) return;
        if (camTrack) {
          try { camTrack.stop(); } catch {}
          stream.removeTrack(camTrack);
        }
        stream.addTrack(nt);
        camTrack = nt;
        setLocalStream(new MediaStream(stream.getTracks()));
        setIsCameraOn(true);
      } catch {
        return;
      }
    }
    try { await sender.replaceTrack(camTrack); } catch {}
  }, [setVideoBitrate, stopScreenFrameMonitor]);
  finishScreenShareRef.current = finishScreenShare;

  const armScreenRestoreRetry = useCallback(() => {
    if (screenArmRetryRef.current) return;
    const retry = () => {
      screenArmCleanupRef.current?.();
      screenArmCleanupRef.current = null;
      screenArmRetryRef.current = null;
      void screenRestoreRef.current?.();
    };
    const cleanup = () => {
      document.removeEventListener('pointerdown', retry, true);
      document.removeEventListener('touchend', retry, true);
      document.removeEventListener('click', retry, true);
    };
    screenArmRetryRef.current = cleanup;
    screenArmCleanupRef.current = cleanup;
    document.addEventListener('pointerdown', retry, true);
    document.addEventListener('touchend', retry, true);
    document.addEventListener('click', retry, true);
  }, []);

  const handleScreenTrackEnded = useCallback(() => {
    if (!screenStreamRef.current) return;
    // Leaving the app stops the capture track on iOS. Keep screen share on
    // and restore it when the app comes back.
    if (document.visibilityState === 'hidden' || isIOS()) {
      screenRestorePendingRef.current = true;
      armScreenRestoreRetry();
      return;
    }
    void finishScreenShareRef.current?.();
  }, [armScreenRestoreRetry]);

  const restoreScreenShare = useCallback(async () => {
    const pc = pcRef.current;
    if (!pc || !screenSharingRef.current || document.visibilityState !== 'visible') return;
    if (screenRestoreBusyRef.current) return;
    screenRestoreBusyRef.current = true;
    try {
      const existing = screenStreamRef.current?.getVideoTracks()[0] || null;
      if (existing && existing.readyState === 'live') {
        try { existing.enabled = true; } catch {}
        if (!existing.muted && Date.now() - screenFrameAtRef.current < 1500) {
          screenRestorePendingRef.current = false;
          return;
        }
        // Wait a moment for frames to start again after returning.
        const waitStart = Date.now();
        while (Date.now() - waitStart < 1200) {
          await new Promise(r => setTimeout(r, 200));
          if (screenStreamRef.current?.getVideoTracks()[0] !== existing) return;
          if (!existing.muted && Date.now() - screenFrameAtRef.current < 1200) {
            screenRestorePendingRef.current = false;
            return;
          }
        }
      }
      if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') return;
      const screenStream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 24, max: 30 } },
        audio: false,
      });
      const screenTrack = screenStream.getVideoTracks()[0];
      if (!screenTrack) {
        screenStream.getTracks().forEach(t => t.stop());
        return;
      }
      if (!screenSharingRef.current || pcRef.current !== pc) {
        screenStream.getTracks().forEach(t => t.stop());
        return;
      }
      const sender = pc.getSenders().find(s => s.track?.kind === 'video');
      if (sender) await sender.replaceTrack(screenTrack);
      else pc.addTrack(screenTrack, screenStream);
      screenStreamRef.current?.getTracks().forEach(t => t.stop());
      screenStreamRef.current = screenStream;
      startScreenFrameMonitor(screenStream);
      screenTrack.onended = handleScreenTrackEnded;
      screenTrack.onunmute = () => { screenRestorePendingRef.current = false; };
      try { screenTrack.enabled = true; } catch {}
      screenRestorePendingRef.current = false;
      screenArmCleanupRef.current?.();
      screenArmCleanupRef.current = null;
      screenArmRetryRef.current = null;
      setVideoBitrate(2500);
      reportCallDiag('screen-share', { restored: true });
    } catch {
      // iOS needs a tap to start capture again. Retry on the next tap.
      armScreenRestoreRetry();
    } finally {
      screenRestoreBusyRef.current = false;
    }
  }, [armScreenRestoreRetry, handleScreenTrackEnded, setVideoBitrate, startScreenFrameMonitor]);
  screenRestoreRef.current = restoreScreenShare;

  const maybeRestoreScreenShare = useCallback(() => {
    if (!screenSharingRef.current || document.visibilityState !== 'visible') return;
    const t = screenStreamRef.current?.getVideoTracks()[0];
    if (t && t.readyState === 'live' && !t.muted && Date.now() - screenFrameAtRef.current < 1500) {
      screenRestorePendingRef.current = false;
      try { t.enabled = true; } catch {}
      return;
    }
    void restoreScreenShare();
  }, [restoreScreenShare]);
  screenMaybeRestoreRef.current = maybeRestoreScreenShare;

  const toggleScreenShare = useCallback(async () => {
    const pc = pcRef.current;
    if (!pc) return;

    if (screenSharingRef.current) {
      await finishScreenShare();
      return;
    }

    try {
      if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
        throw new DOMException('Screen sharing is not supported on this device', 'NotSupportedError');
      }
      const screenStream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 24, max: 30 } },
        audio: false,
      });
      const screenTrack = screenStream.getVideoTracks()[0];
      if (!screenTrack) {
        screenStream.getTracks().forEach(t => t.stop());
        throw new DOMException('No video track in screen capture', 'NotSupportedError');
      }
      if (pcRef.current !== pc) {
        screenStream.getTracks().forEach(t => t.stop());
        return;
      }
      const sender = pc.getSenders().find(s => s.track?.kind === 'video');
      if (sender) {
        await sender.replaceTrack(screenTrack);
      } else {
        pc.addTrack(screenTrack, screenStream);
      }
      screenStreamRef.current = screenStream;
      startScreenFrameMonitor(screenStream);
      screenSharingRef.current = true;
      screenRestorePendingRef.current = false;
      setIsScreenSharing(true);
      setVideoBitrate(2500);
      screenTrack.onended = handleScreenTrackEnded;
      screenTrack.onunmute = () => { screenRestorePendingRef.current = false; };
      reportCallDiag('screen-share', { started: true });
      if (isIOS()) {
        // Screen capture resets the iOS audio session. Get a fresh mic track
        // so both sides keep sound while sharing.
        try {
          const fresh = await navigator.mediaDevices.getUserMedia({ audio: { ...LOW_LATENCY_AUDIO }, video: false });
          const newAudio = fresh.getAudioTracks()[0];
          const audioSender = pcRef.current === pc
            ? (pc.getSenders().find(s => s.track?.kind === 'audio')
              || pc.getTransceivers().find(t => t.receiver.track?.kind === 'audio')?.sender
              || null)
            : null;
          const stream = localStreamRef.current;
          const oldAudio = stream?.getAudioTracks()[0];
          if (newAudio && audioSender) {
            await audioSender.replaceTrack(newAudio);
            if (stream && oldAudio) { try { oldAudio.stop(); } catch {} try { stream.removeTrack(oldAudio); } catch {} }
            if (stream) {
              stream.addTrack(newAudio);
              setLocalStream(new MediaStream(stream.getTracks()));
            }
          } else if (newAudio) {
            newAudio.stop();
          }
        } catch { /* keep the old mic if this fails */ }
      }
    } catch (err: any) {
      const name = err?.name || '';
      const msg = name === 'NotAllowedError'
        ? 'Screen share permission denied'
        : name === 'NotSupportedError'
          ? 'Screen sharing is not supported on this device'
          : 'Unable to start screen share';
      setCallError(msg);
      setTimeout(() => setCallError(null), 3000);
      console.warn('[useCall] screen share failed:', err);
    }
  }, [finishScreenShare, handleScreenTrackEnded, setVideoBitrate, startScreenFrameMonitor]);

  const startRingtone = useCallback(() => {
    try {
      ringtoneRef.current?.stop();
      ringtoneRef.current = playRingtoneFile();
    } catch {}
  }, []);

  const stopRingtone = useCallback(() => {
    try { ringtoneRef.current?.stop(); } catch {}
    ringtoneRef.current = null;
  }, []);

  const requestWakeLock = useCallback(() => {
    requestScreenWakeLock(wakeLockRef, () => callStatusRef.current === 'ringing' || callStatusRef.current === 'connected');
  }, []);

  const releaseWakeLock = useCallback(() => {
    releaseScreenWakeLock(wakeLockRef);
  }, []);

  const resumeLocalMedia = useCallback(async (opts?: { force?: boolean }) => {
    const stream = localStreamRef.current;
    const pc = pcRef.current;
    if (!stream || !pc || missedRef.current) return;
    const force = !!opts?.force;
    const wantVideo = typeRef.current === 'video' && cameraOnRef.current && !screenSharingRef.current;
    let videoReacquired = false;
    let audioReacquired = false;
    for (const track of stream.getTracks()) {
      const reacquire = track.readyState === 'ended'
        || (force && track.kind === 'audio')
        || (force && track.kind === 'video' && wantVideo);
      if (reacquire) {
        if (track.kind === 'video' && !videoReacquired) {
          videoReacquired = true;
          try {
            const newStream = await navigator.mediaDevices.getUserMedia({
              audio: false,
              video: {
                width: { ideal: 854, max: 854 },
                height: { ideal: 480, max: 480 },
                frameRate: { ideal: 24, max: 30 },
              },
            });
            const newTrack = newStream.getVideoTracks()[0];
            const sender = pcRef.current?.getSenders().find(s => s.track?.kind === 'video');
            if (sender && newTrack) {
              await sender.replaceTrack(newTrack);
              track.stop();
              stream.removeTrack(track);
              stream.addTrack(newTrack);
              setIsCameraOn(true);
              setLocalStream(new MediaStream(stream.getTracks()));
              reportCallDiag('media-resume', { reacquired: true });
            } else if (newTrack) {
              newTrack.stop();
            }
          } catch {}
        } else if (track.kind === 'audio' && !audioReacquired) {
          audioReacquired = true;
          try {
            const newStream = await navigator.mediaDevices.getUserMedia({ audio: { ...LOW_LATENCY_AUDIO }, video: false });
            const newTrack = newStream.getAudioTracks()[0];
            const sender = pcRef.current?.getSenders().find(s => s.track?.kind === 'audio');
            if (sender && newTrack) {
              await sender.replaceTrack(newTrack);
              track.stop();
              stream.removeTrack(track);
              stream.addTrack(newTrack);
              setLocalStream(new MediaStream(stream.getTracks()));
              reportCallDiag('media-resume', { reacquired: true, kind: 'audio' });
            } else if (newTrack) {
              newTrack.stop();
            }
          } catch {}
        }
      } else if (track.muted || !track.enabled) {
        try { track.enabled = true; } catch {}
      }
    }
  }, []);

  const handleEnd = useCallback(() => {
    stopRingtone();
    releaseWakeLock();
    if (endTimerRef.current) { clearTimeout(endTimerRef.current); endTimerRef.current = null; }
    const pc = pcRef.current;
    if (pc) { pc.close(); pcRef.current = null; }
    localStreamRef.current?.getTracks().forEach(t => t.stop());
    stopScreenFrameMonitor();
    screenStreamRef.current?.getTracks().forEach(t => t.stop());
    screenStreamRef.current = null;
    screenSharingRef.current = false;
    screenRestorePendingRef.current = false;
    screenArmCleanupRef.current?.();
    screenArmCleanupRef.current = null;
    screenArmRetryRef.current = null;
    if (socket && contact) {
      socket.emit('call:end', { receiverId: contact.id });
    }
    onEndRef.current();
  }, [socket, contact, stopRingtone]);

  const delayedEnd = useCallback((status: 'missed' | 'declined' | 'failed') => {
    setCallStatus(status);
    endTimerRef.current = setTimeout(() => handleEnd(), 2000);
  }, [handleEnd]);

  
  
  
  
  
  const failCall = useCallback((err: any) => {
    if (missedRef.current) return;
    missedRef.current = true;

    const name = err?.name as string | undefined;
    let reason: string;
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      reason = 'Microphone/camera permission denied';
    } else if (name === 'NotFoundError') {
      reason = type === 'video'
        ? 'No microphone or camera available'
        : 'No microphone available';
    } else if (name === 'NotReadableError') {
      reason = 'Mic or camera is in use by another app';
    } else if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
      reason = 'No device matches the required settings';
    } else {
      reason = 'Unable to start the call';
    }

    setCallStatus('failed');
    setCallError(reason);
    console.warn('[useCall] setup failed:', err);
    reportCallDiag('fail', { reason, name: err?.name || '', message: String(err?.message || '').slice(0, 120) });

    if (socket && contact) {
      socket.emit('call:end', { receiverId: contact.id });
    }

    if (endTimerRef.current) clearTimeout(endTimerRef.current);
    endTimerRef.current = setTimeout(() => handleEnd(), 2500);
  }, [socket, contact, type, handleEnd]);

  
  useEffect(() => {
    timerRef.current = setInterval(() => setSeconds(s => s + 1), 1000);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, []);

  
  useEffect(() => {
    if (callStatus !== 'ringing') return;
    ringingRef.current = setTimeout(() => {
      if (!connected && !missedRef.current) {
        missedRef.current = true;
        if (socket && contact) {
          socket.emit('call:missed', { receiverId: contact.id, type });
        }
        delayedEnd('missed');
      }
    }, CALL_TIMEOUT);
    return () => { if (ringingRef.current) clearTimeout(ringingRef.current); };
  }, [connected, callStatus, socket, contact, type, delayedEnd]);

  
  useEffect(() => {
    if (callStatus === 'ringing' && direction === 'outgoing') startRingtone();
    else stopRingtone();
    return () => stopRingtone();
  }, [callStatus, direction, startRingtone, stopRingtone]);

  useEffect(() => {
    const active = callStatus === 'ringing' || callStatus === 'connected';
    if (active) {
      if (isIOS()) {
        // Keep the iOS audio session in play-and-record mode and keep a real
        // audio element playing so call audio can continue out of the app.
        enableCallAudioSession();
        startIosWakeLock();
      }
      requestWakeLock();
      armWakeLockKeepalive(wakeLockRef, () => callStatusRef.current === 'ringing' || callStatusRef.current === 'connected');
    } else {
      disarmWakeLockKeepalive(wakeLockRef);
      releaseWakeLock();
      if (isIOS()) {
        stopIosWakeLock();
        restoreCallAudioSession();
      }
    }
    // Any tap during the call is a user gesture: use it to unlock and replay
    // call audio on iOS.
    const onKickTap = () => { if (isIOS() && active) kickIosCallAudio(); };
    let iosKeepAliveTimer: ReturnType<typeof setInterval> | null = null;
    if (active && isIOS()) {
      document.addEventListener('pointerdown', onKickTap, true);
      document.addEventListener('touchstart', onKickTap, true);
      document.addEventListener('click', onKickTap, true);
      iosKeepAliveTimer = setInterval(() => {
        if (callStatusRef.current !== 'ringing' && callStatusRef.current !== 'connected') return;
        enableCallAudioSession();
        startIosWakeLock();
      }, 1500);
    }
    const onVis = () => {
      if (document.visibilityState === 'visible') requestWakeLock();
      else if (isIOS() && active) kickIosCallAudio();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      document.removeEventListener('pointerdown', onKickTap, true);
      document.removeEventListener('touchstart', onKickTap, true);
      document.removeEventListener('click', onKickTap, true);
      if (iosKeepAliveTimer) clearInterval(iosKeepAliveTimer);
      disarmWakeLockKeepalive(wakeLockRef);
      releaseWakeLock();
    };
  }, [callStatus, requestWakeLock, releaseWakeLock]);

  
  useEffect(() => {
    if (!user || !socket) return;

    let cancelled = false;

    const run = async () => {
      if (cancelled) return;

      const iceConfig = await getIceConfig();
      const pc = new RTCPeerConnection(iceConfig);
      pcRef.current = pc;
      pendingIceCandidatesRef.current = [];
      for (const candidate of initialCandidates || []) {
        try {
          pendingIceCandidatesRef.current.push(new RTCIceCandidate(candidate));
        } catch (err: any) {
          reportCallDiag('ice-initial-candidate-error', { msg: String(err?.message || err).slice(0, 120) });
        }
      }
      let cleanupStream: MediaStream | null = null;

      function isPcAlive(): boolean {
        return pcRef.current === pc && pcRef.current !== null;
      }

      
      
      
      
      
      
      
      const setupLocalMedia = async (attempt = 0): Promise<void> => {
        if (!isPcAlive()) throw new DOMException('Peer connection closed during setup');
        const wantVideo = type === 'video' && attempt < 2;
        try {
          
          
          
          const videoConstraints = wantVideo
            ? {
                width: { ideal: 854, max: 854 },
                height: { ideal: 480, max: 480 },
                frameRate: { ideal: 24, max: 30 },
              }
            : false;
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
              channelCount: 1,
            },
            video: videoConstraints,
          });
          if (!isPcAlive()) { stream.getTracks().forEach(t => t.stop()); throw new DOMException('Peer connection closed during setup'); }
          setLocalStream(stream);
          reportCallDiag('local-media', { kinds: stream.getTracks().map(t => t.kind).join(',') });
          localStreamRef.current = stream;
          cleanupStream = stream;
          stream.getTracks().forEach(track => {
            const live = pcRef.current;
            if (live) {
              live.addTrack(track, stream);
              
              
              
              const sender = live.getSenders().find(s => s.track === track);
              if (sender) tuneSenderForBadNetwork(sender);
            }
          });
          const localVidTrack = stream.getVideoTracks()[0];
          localVidTrack?.addEventListener('ended', () => resumeLocalMedia());
          localVidTrack?.addEventListener('mute', () => resumeLocalMedia());
          const localAudTrack = stream.getAudioTracks()[0];
          localAudTrack?.addEventListener('ended', () => resumeLocalMedia());
          if (!wantVideo && type === 'video') {
            
            
            console.warn('[useCall] camera unavailable, proceeding audio-only');
          }
          return;
        } catch (err: any) {
          if (err?.name === 'NotFoundError') {
            if (attempt === 0) {
              
              
              await new Promise(r => setTimeout(r, 400));
              return setupLocalMedia(1);
            }
            if (attempt === 1 && type === 'video') {
              
              
              return setupLocalMedia(2);
            }
          }
          throw err;
        }
      };

      const candidateCounts: Record<string, number> = {};
      const handleIceCandidate = (e: RTCPeerConnectionIceEvent) => {
        
        
        
        
        if (e.candidate && e.candidate.candidate && socket) {
          const c = e.candidate;
          const candType = c.candidate.split(' ')[7] || 'unknown';
          candidateCounts[candType] = (candidateCounts[candType] || 0) + 1;
          socket.emit('call:ice-candidate', {
            receiverId: contact.id,
            candidate: { candidate: c.candidate, sdpMid: c.sdpMid, sdpMLineIndex: c.sdpMLineIndex },
          });
        }
      };

      pc.onicecandidateerror = (e: any) => {
        if (e && e.errorCode) {
          console.warn('[useCall] ICE candidate error: code=' + e.errorCode + ' text=' + (e.errorText || '') + ' url=' + (e.url || 'none'));
          reportCallDiag('ice-error', { code: e.errorCode, text: e.errorText || '', url: e.url || 'none' });
        }
      };

      const handleTrack = (e: RTCTrackEvent) => {
        try { tuneReceiverForBadNetwork(e.receiver); } catch {}
        if (!remoteStreamRef.current) remoteStreamRef.current = new MediaStream();
        remoteStreamRef.current.addTrack(e.track);
        reportCallDiag('track', { kind: e.track.kind, count: remoteStreamRef.current.getTracks().length });
        setRemoteStream(new MediaStream(remoteStreamRef.current.getTracks()));
        if (playbackCtxRef.current && e.track.kind === 'audio') {
          try {
            const src = playbackCtxRef.current.createMediaStreamSource(new MediaStream([e.track]));
            if (analyserRef.current) src.connect(analyserRef.current);
          } catch {}
        }
        setConnected(true);
        setCallStatus('connected');
      };

      let iceRestartCount = 0;
      
      
      const MAX_ICE_RESTARTS = 4;
      let disconnectedTimer: ReturnType<typeof setTimeout> | null = null;

      const attemptIceRestart = () => {
        if (missedRef.current || cancelled) return;
        // Only the caller starts ICE restarts, so both sides never collide.
        if (direction !== 'outgoing') return;
        const pcNow = pcRef.current;
        if (!pcNow || !pcNow.remoteDescription) return;
        if (typeof pcNow.restartIce !== 'function') return;
        if (iceRestartCount >= MAX_ICE_RESTARTS) {
          // Network is still down. Keep the call alive and try again later.
          iceRestartCount = 0;
          setTimeout(() => {
            const cur = pcRef.current;
            if (cur && (cur.iceConnectionState === 'disconnected' || cur.iceConnectionState === 'failed')) {
              attemptIceRestart();
            }
          }, 4000);
          return;
        }
        iceRestartCount++;
        try {
          pcNow.restartIce();
          pcNow.createOffer().then(offer => {
            const tuned = tuneOpusSdp(offer.sdp || '');
            return pcNow.setLocalDescription({ type: offer.type, sdp: tuned });
          }).then(() => {
            const live = pcRef.current;
            if (!live?.localDescription?.sdp) return;
            socket.emit('call:renegotiate', {
              receiverId: contact.id,
              sdp: live.localDescription.sdp,
            });
          }).catch(() => {});
        } catch {}
      };

      pc.onicecandidate = handleIceCandidate;
      pc.onicegatheringstatechange = () => {
        if (pc.iceGatheringState === 'complete') reportCallDiag('ice-gather', { counts: candidateCounts });
      };
      pc.ontrack = handleTrack;      pc.oniceconnectionstatechange = () => {
        const state = pc.iceConnectionState;
        reportCallDiag('ice-state', { state });
        if (state === 'connected' || state === 'completed') {
          stopRingtone();
          iceRestartCount = 0;
          tunePeerForBadNetwork(pc);
          if (disconnectedTimer) { clearTimeout(disconnectedTimer); disconnectedTimer = null; }
          return;
        }
        if (state === 'disconnected') {
          if (!disconnectedTimer) {
            disconnectedTimer = setTimeout(() => {
              disconnectedTimer = null;
              if (pcRef.current?.iceConnectionState === 'disconnected' || pcRef.current?.iceConnectionState === 'failed') {
                attemptIceRestart();
              }
            }, 2000);
          }
          return;
        }
        if (state === 'failed') {
          if (disconnectedTimer) { clearTimeout(disconnectedTimer); disconnectedTimer = null; }
          attemptIceRestart();
        }
      };

      
      
      
      const onVisibilityChange = () => {
        requestWakeLock();
        if (document.visibilityState !== 'visible') {
          if (isIOS()) kickIosCallAudio();
          return;
        }
        if (isIOS()) kickIosCallAudio();
        const s = localStreamRef.current;
        const needForce = isIOS() || (!!s && s.getTracks().some(t => t.readyState === 'ended' || t.muted || !t.enabled));
        resumeLocalMedia({ force: needForce });
        screenMaybeRestoreRef.current?.();
        const pcNow = pcRef.current;
        if (!pcNow) return;
        nudgeReceiversLowLatency(pcNow);
        try { playbackCtxRef.current?.resume(); } catch {}
        if (!pcNow.remoteDescription) return;
        const st = pcNow.iceConnectionState;
        if (st === 'disconnected' || st === 'failed') {
          if (disconnectedTimer) { clearTimeout(disconnectedTimer); disconnectedTimer = null; }
          setTimeout(() => attemptIceRestart(), 300);
        }
      };
      const onPageHide = () => {
        if (isIOS()) kickIosCallAudio();
      };
      const onPageShow = () => {
        if (isIOS()) kickIosCallAudio();
        requestWakeLock();
        const s = localStreamRef.current;
        const needForce = isIOS() || (!!s && s.getTracks().some(t => t.readyState === 'ended' || t.muted || !t.enabled));
        resumeLocalMedia({ force: needForce });
        screenMaybeRestoreRef.current?.();
        const pcNow = pcRef.current;
        if (pcNow) nudgeReceiversLowLatency(pcNow);
        try { playbackCtxRef.current?.resume(); } catch {}
      };
      document.addEventListener('visibilitychange', onVisibilityChange);
      document.addEventListener('pagehide', onPageHide);
      document.addEventListener('pageshow', onPageShow);

      const trackHealthCheck = setInterval(() => {
        if (missedRef.current || cancelled) return;
        const s = localStreamRef.current;
        if (!s) return;
        if (s.getTracks().some(t => t.readyState === 'ended')) resumeLocalMedia();
      }, 3000);
      const flushPendingIceCandidates = () => {
        const pcNow = pcRef.current;
        if (!pcNow) return;
        const queued = pendingIceCandidatesRef.current;
        if (queued.length === 0) return;
        pendingIceCandidatesRef.current = [];
        for (const candidate of queued) {
          pcNow.addIceCandidate(candidate).catch((err: any) => {
            reportCallDiag('ice-add-error', { msg: String(err?.message || err).slice(0, 120) });
          });
        }
      };
      flushPendingIceCandidatesRef.current = flushPendingIceCandidates;

      if (direction === 'outgoing') {
        
        
        
        
        
        
        setupLocalMedia().then(() => {
          if (!isPcAlive()) return;
          return pcRef.current!.createOffer();
        }).then(offer => {
          if (!offer || !isPcAlive()) return;
          let sdp = tuneOpusSdp(offer.sdp || '');
          if (isIOS() && sdp && !sdp.includes('a=extmap-allow-mixed')) {
            const lines = sdp.split(/\r\n|\n/);
            let insertIdx = lines.length;
            for (let i = 0; i < lines.length; i++) {
              if (lines[i].startsWith('m=')) { insertIdx = i; break; }
            }
            lines.splice(insertIdx, 0, 'a=extmap-allow-mixed');
            sdp = lines.join('\r\n');
          }
          return pcRef.current!.setLocalDescription({ type: offer.type, sdp });
        }).then(() => {
          if (!isPcAlive()) return;
          reportCallDiag('offer', { hasAudio: (pcRef.current?.localDescription?.sdp || '').includes('m=audio'), hasVideo: (pcRef.current?.localDescription?.sdp || '').includes('m=video') });
          socket.emit('call:offer', {
            receiverId: contact.id,
            type,
            sdp: pcRef.current!.localDescription?.sdp || '',
          });
        }).catch(err => {
          if (!isPcAlive()) return;
          console.warn('Outgoing call setup failed:', err);
          if (!missedRef.current) failCall(err);
        });

        
        
        
        
        const onSocketReconnect = () => {
          const live = pcRef.current;
          if (!live?.localDescription?.sdp) return;
          // Only re-send the offer while the call still waits for an answer.
          // Re-sending after the call connected would ring the other side
          // again and start a new 60s missed-call timer for a live call.
          if (live.remoteDescription || live.signalingState !== 'have-local-offer') return;
          socket.emit('call:offer', {
            receiverId: contact.id,
            type,
            sdp: live.localDescription.sdp,
          });
        };
        socket.io.on('reconnect', onSocketReconnect);

        
        
        const onRingingAck = ({ offline }: { offline: boolean }) => {
          setReceiverReachable(!offline);
        };
        socket.on('call:ringing', onRingingAck);

        const onAnswer = ({ from, sdp }: { from: string; sdp: string }) => {
          if (from !== contact.id) return;
          // Ignore duplicate or late answers when no local offer is waiting.
          if (pc.signalingState !== 'have-local-offer') return;
          pc.setRemoteDescription(new RTCSessionDescription({ type: 'answer', sdp }))
            .then(() => {
              flushPendingIceCandidatesRef.current?.();
            })
            .catch((err: any) => {
              console.warn('[useCall] setRemoteDescription error:', err?.message || err);
              reportCallDiag('set-remote-error', { msg: String(err?.message || err).slice(0, 120) });
            });
        };
        socket.on('call:answer', onAnswer);

        const onIce = ({ from, candidate }: { from: string; candidate: any }) => {
        if (from !== contact.id) return;
        if (!candidate || typeof candidate.candidate !== 'string' || !candidate.candidate) return;
        const pcNow = pcRef.current;
        if (!pcNow) return;
        let c: RTCIceCandidate;
        try {
          c = new RTCIceCandidate(candidate);
        } catch (err: any) {
          reportCallDiag('ice-candidate-error', { msg: String(err?.message || err).slice(0, 120) });
          return;
        }
        if (!pcNow.remoteDescription && !pcNow.currentRemoteDescription) {
          pendingIceCandidatesRef.current.push(c);
          return;
        }
        pcNow.addIceCandidate(c).catch((err: any) => {
          reportCallDiag('ice-add-error', { msg: String(err?.message || err).slice(0, 120) });
        });
      };
        socket.on('call:ice-candidate', onIce);

        const onEnd = ({ from }: { from: string }) => {
          if (from !== contact.id) return;
          if (endTimerRef.current) return;
          if (!missedRef.current && !remoteStreamRef.current) {
            missedRef.current = true;
            socket.emit('call:missed', { receiverId: contact.id, type });
            delayedEnd('declined');
          } else {
            handleEnd();
          }
        };
        socket.on('call:end', onEnd);

        cleanupRef.current = () => {
          socket.off('call:answer', onAnswer);
          socket.off('call:ice-candidate', onIce);
          socket.off('call:end', onEnd);
          socket.off('call:ringing', onRingingAck);
          socket.io.off('reconnect', onSocketReconnect);
          document.removeEventListener('visibilitychange', onVisibilityChange);
          document.removeEventListener('pagehide', onPageHide);
          document.removeEventListener('pageshow', onPageShow);
          clearInterval(trackHealthCheck);
        };
        return;
      }

      if (!initialSdp) return;

      const offer = new RTCSessionDescription({ type: 'offer', sdp: initialSdp });
      pcRef.current!.setRemoteDescription(offer).then(() => {
        if (!isPcAlive()) return;
        flushPendingIceCandidatesRef.current?.();
        return setupLocalMedia();
      }).then(() => {
        if (!isPcAlive()) return;
        return pcRef.current!.createAnswer();
      }).then(answer => {
        if (!answer || !isPcAlive()) return;
        const tuned = tuneOpusSdp(answer.sdp || '');
        return pcRef.current!.setLocalDescription({ type: answer.type, sdp: tuned });
      }).then(() => {
        if (!isPcAlive()) return;
        flushPendingIceCandidatesRef.current?.();
        reportCallDiag('answer', { hasAudio: (pcRef.current?.localDescription?.sdp || '').includes('m=audio'), hasVideo: (pcRef.current?.localDescription?.sdp || '').includes('m=video') });
        socket.emit('call:answer', {
          receiverId: contact.id,
          sdp: pcRef.current!.localDescription?.sdp || '',
        });
      }).catch(err => {
        if (!isPcAlive()) return;
        failCall(err);
      });

      const onIce = ({ from, candidate }: { from: string; candidate: any }) => {
        if (from !== contact.id) return;
        const pcNow = pcRef.current;
        if (!pcNow) return;
        let c: RTCIceCandidate;
        try {
          c = new RTCIceCandidate(candidate);
        } catch (err: any) {
          reportCallDiag('ice-candidate-error', { msg: String(err?.message || err).slice(0, 120) });
          return;
        }
        if (!pcNow.remoteDescription && !pcNow.currentRemoteDescription) {
          pendingIceCandidatesRef.current.push(c);
          return;
        }
        pcNow.addIceCandidate(c).catch((err: any) => {
          reportCallDiag('ice-add-error', { msg: String(err?.message || err).slice(0, 120) });
        });
      };
      socket.on('call:ice-candidate', onIce);

      const onRenegotiate = ({ from, sdp }: { from: string; sdp: string }) => {
        if (from !== contact.id) return;
        const pcNow = pcRef.current;
        if (!pcNow) return;
        // Ignore a repeated offer while another negotiation is in progress.
        if (pcNow.signalingState !== 'stable') return;
        pcNow.setRemoteDescription(new RTCSessionDescription({ type: 'offer', sdp }))
          .then(() => {
            flushPendingIceCandidatesRef.current?.();
            return pcNow.createAnswer();
          })
          .then(answer => pcNow.setLocalDescription({ type: answer.type, sdp: tuneOpusSdp(answer.sdp || '') }))
          .then(() => {
            flushPendingIceCandidatesRef.current?.();
            socket.emit('call:answer', { receiverId: contact.id, sdp: pcRef.current?.localDescription?.sdp || '' });
          })
          .catch(() => {});
      };
      socket.on('call:renegotiate', onRenegotiate);

      cleanupRef.current = () => {
        socket.off('call:ice-candidate', onIce);
        socket.off('call:renegotiate', onRenegotiate);
        document.removeEventListener('visibilitychange', onVisibilityChange);
        document.removeEventListener('pagehide', onPageHide);
        document.removeEventListener('pageshow', onPageShow);
        clearInterval(trackHealthCheck);
      };
    };

    run();

    return () => {
      cancelled = true;
      cleanupRef.current?.();
      if (endTimerRef.current) { clearTimeout(endTimerRef.current); endTimerRef.current = null; }
      const pc = pcRef.current;
      if (pc) { pc.close(); pcRef.current = null; }
      const cleanup = localStreamRef.current;
      if (cleanup) cleanup.getTracks().forEach(t => t.stop());
      stopScreenFrameMonitor();
      screenStreamRef.current?.getTracks().forEach(t => t.stop());
      screenStreamRef.current = null;
      screenArmCleanupRef.current?.();
      screenArmCleanupRef.current = null;
      screenArmRetryRef.current = null;
      playbackCtxRef.current?.close();
      playbackCtxRef.current = null;
      playbackGainRef.current = null;
      analyserRef.current = null;
      releaseWakeLock();
      stopIosWakeLock();
      restoreCallAudioSession();
      cancelAnimationFrame(rafRef.current);
      pendingIceCandidatesRef.current = [];
      flushPendingIceCandidatesRef.current = null;
    };
  }, []);

  const switchAudioDevice = useCallback(async (deviceId: string) => {
    const pc = pcRef.current;
    if (!pc) return;
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({ audio: { ...LOW_LATENCY_AUDIO, deviceId: { exact: deviceId } } });
      const newTrack = newStream.getAudioTracks()[0];
      const sender = pc.getSenders().find(s => s.track?.kind === 'audio');
      if (sender) {
        await sender.replaceTrack(newTrack);
      }
      const old = localStreamRef.current;
      if (old) old.getAudioTracks().forEach(t => { t.stop(); old.removeTrack(t); });
      if (old) old.addTrack(newTrack);
      setLocalStream(null);
      setLocalStream(old);
    } catch {}
  }, []);

  const resumePlayback = useCallback(() => {
    // Web Audio breaks WebRTC sound on iOS and is muted in the background.
    // iOS calls use plain audio elements instead (see the call UI).
    if (isIOS()) return;
    try {
      if (playbackCtxRef.current?.state === 'suspended') {
        playbackCtxRef.current.resume();
      }
      if (!playbackCtxRef.current) {
        const Ctor = (window as any).AudioContext || (window as any).webkitAudioContext;
        const ctx = Ctor ? new Ctor({ sampleRate: 16000, latencyHint: 'interactive' }) : new AudioContext();
        const gain = ctx.createGain();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 64;
        gain.connect(ctx.destination);
        playbackCtxRef.current = ctx;
        playbackGainRef.current = gain;
        analyserRef.current = analyser;
        if (ctx.audioWorklet && typeof ctx.audioWorklet.addModule === 'function') {
          playbackGainRef.current = gain;
        }
        const data = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          analyser.getByteFrequencyData(data);
          const avg = data.reduce((a, b) => a + b, 0) / data.length / 255;
          setAudioLevel(avg);
          rafRef.current = requestAnimationFrame(tick);
        };
        tick();
      }
    } catch {}
  }, []);

  const setPlaybackVolume = useCallback((v: number) => {
    if (playbackGainRef.current) playbackGainRef.current.gain.value = v;
  }, []);

  const formatTime = (s: number) => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  };

  return {
    localStream,
    remoteStream,
    isMuted,
    isCameraOn,
    audioLevel,
    cameraToggleKey: isCameraOn ? 1 : 0,
    connected,
    callStatus,
    callError,
    seconds,
    receiverReachable,
    toggleMute,
    toggleCamera,
    flipCamera,
    isScreenSharing,
    toggleScreenShare,
    switchAudioDevice,
    resumePlayback,
    setPlaybackVolume,
    handleEnd,
    formatTime,
  };
}
