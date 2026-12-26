import { useState, useEffect, useRef, useCallback } from 'react';
import { Socket } from 'socket.io-client';
import { isIOS } from './iosCapability';
import { getIceConfig } from './useCall';

export interface GroupCallMember {
  id: string;
  username: string;
  avatar?: string;
}

interface UseGroupCallOptions {
  socket: Socket | null;
  group: { id: string; name: string };
  members: GroupCallMember[];
  user: { id: string; username: string; avatar?: string } | null;
  direction: 'outgoing' | 'incoming';
  initialSdp?: string;
  initialCandidates?: RTCIceCandidateInit[];
  initiatorId?: string;
  type: 'audio' | 'video';
  onEnd: () => void;
}

type CallStatus = 'ringing' | 'connected' | 'missed' | 'declined' | 'failed';

const AUDIO_CONSTRAINTS: MediaTrackConstraints = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  channelCount: 1,
};

const VIDEO_CONSTRAINTS: MediaTrackConstraints = {
  width: { ideal: 854, max: 854 },
  height: { ideal: 480, max: 480 },
  frameRate: { ideal: 24, max: 30 },
};

function addIosExtmap(sdp: string): string {
  if (!sdp) return sdp;
  if (!isIOS()) return sdp;
  if (sdp.includes('a=extmap-allow-mixed')) return sdp;
  const lines = sdp.split(/\r\n|\n/);
  let insertIdx = lines.length;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].startsWith('m=')) {
      insertIdx = i;
      break;
    }
  }
  lines.splice(insertIdx, 0, 'a=extmap-allow-mixed');
  return lines.join('\r\n');
}

function tuneSender(sender: RTCRtpSender) {
  const kind = sender.track?.kind;
  if (!kind) return;
  try {
    const params = sender.getParameters();
    if (!params.encodings || params.encodings.length === 0) params.encodings = [{}];
    if (kind === 'audio') {
      params.encodings.forEach((enc) => {
        enc.maxBitrate = 48000;
        enc.networkPriority = 'high';
        enc.priority = 'high';
      });
    } else if (kind === 'video') {
      params.encodings.forEach((enc) => {
        enc.maxBitrate = 600000;
        enc.networkPriority = 'low';
        enc.priority = 'low';
      });
      params.degradationPreference = 'balanced';
    }
    sender.setParameters(params).catch(() => {});
  } catch {}
}

function startRingtoneLoop(): { stop: () => void } {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    gain.gain.value = 0;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    const now = ctx.currentTime;
    const step = 0.25;
    const vol = 0.08;
    for (let i = 0; i < 240; i++) {
      const p = i % 10;
      const t = now + i * step;
      if (p === 0) {
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(vol, t + 0.05);
        osc.frequency.setValueAtTime(523, t);
      } else if (p === 1) {
        gain.gain.linearRampToValueAtTime(0, t + 0.05);
      } else if (p === 4) {
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(vol, t + 0.05);
        osc.frequency.setValueAtTime(659, t);
      } else if (p === 5) {
        gain.gain.linearRampToValueAtTime(0, t + 0.05);
      }
    }
    return {
      stop: () => {
        try { osc.stop(); } catch {}
        try { gain.disconnect(); } catch {}
        try { ctx.close(); } catch {}
      },
    };
  } catch {
    return { stop: () => {} };
  }
}

export function useGroupCall({
  socket,
  group,
  members,
  user,
  direction,
  initialSdp,
  initialCandidates,
  initiatorId,
  type,
  onEnd,
}: UseGroupCallOptions) {
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [connectedPeers, setConnectedPeers] = useState<Set<string>>(new Set());
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOn, setIsCameraOn] = useState(true);
  const [callStatus, setCallStatus] = useState<CallStatus>('ringing');
  const [seconds, setSeconds] = useState(0);
  const [callError, setCallError] = useState<string | null>(null);

  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingCandidatesRef = useRef<Map<string, RTCIceCandidate[]>>(new Map());
  const localStreamRef = useRef<MediaStream | null>(null);
  const isMutedRef = useRef(false);
  isMutedRef.current = isMuted;
  const isCameraOnRef = useRef(true);
  isCameraOnRef.current = isCameraOn;
  const typeRef = useRef(type);
  typeRef.current = type;
  const statusRef = useRef(callStatus);
  statusRef.current = callStatus;
  const timerRef = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const ringtoneRef = useRef<{ stop: () => void } | null>(null);
  const endedRef = useRef(false);
  const endTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cleanupListenersRef = useRef<(() => void) | null>(null);
  const wakeLockRef = useRef<any>(null);
  const membersRef = useRef(members);
  membersRef.current = members;
  const userIdRef = useRef(user?.id);
  userIdRef.current = user?.id;
  const initiatorRef = useRef(initiatorId);
  initiatorRef.current = initiatorId;
  const initialCandidatesRef = useRef(initialCandidates);
  initialCandidatesRef.current = initialCandidates;
  const onEndRef = useRef(onEnd);
  onEndRef.current = onEnd;

  const emitToPeer = useCallback((target: string, event: string, data: Record<string, unknown> = {}) => {
    if (!socket) return;
    socket.emit(event, { receiverId: target, groupId: group.id, ...data });
  }, [socket, group.id]);

  const acquireWakeLock = useCallback(async () => {
    try {
      const wl = (navigator as any).wakeLock;
      if (document.visibilityState === 'visible' && wl?.request) {
        wakeLockRef.current = await wl.request('screen');
      }
    } catch {}
  }, []);

  const releaseWakeLock = useCallback(() => {
    try { wakeLockRef.current?.release?.(); } catch {}
    wakeLockRef.current = null;
  }, []);

  const stopRingtone = useCallback(() => {
    try { ringtoneRef.current?.stop(); } catch {}
    ringtoneRef.current = null;
  }, []);

  const startRingtone = useCallback(() => {
    try { ringtoneRef.current?.stop(); } catch {}
    ringtoneRef.current = startRingtoneLoop();
  }, []);

  const removePeer = useCallback((peerId: string, opts: { sendEnd?: boolean; notifyLeave?: boolean } = {}) => {
    if (opts.sendEnd && socket) socket.emit('call:end', { receiverId: peerId, groupId: group.id });
    const pc = pcsRef.current.get(peerId);
    if (pc) {
      try { pc.close(); } catch {}
      pcsRef.current.delete(peerId);
    }
    pendingCandidatesRef.current.delete(peerId);
    setRemoteStreams((prev) => {
      if (!(peerId in prev)) return prev;
      const next = { ...prev };
      delete next[peerId];
      return next;
    });
    setConnectedPeers((prev) => {
      if (!prev.has(peerId)) return prev;
      const next = new Set(prev);
      next.delete(peerId);
      return next;
    });
    if (opts.notifyLeave && socket) socket.emit('call:group-left', { groupId: group.id });
  }, [socket, group.id]);

  const handleEnd = useCallback(() => {
    endedRef.current = true;
    stopRingtone();
    releaseWakeLock();
    if (endTimerRef.current) {
      clearTimeout(endTimerRef.current);
      endTimerRef.current = null;
    }
    cleanupListenersRef.current?.();
    cleanupListenersRef.current = null;
    if (socket) socket.emit('call:group-left', { groupId: group.id });
    for (const peerId of [...pcsRef.current.keys()]) {
      removePeer(peerId, { sendEnd: true });
    }
    localStreamRef.current?.getTracks().forEach((track) => track.stop());
    localStreamRef.current = null;
    setLocalStream(null);
    onEndRef.current();
  }, [socket, group.id, removePeer, stopRingtone, releaseWakeLock]);

  const finishWithStatus = useCallback((status: CallStatus) => {
    if (endedRef.current) return;
    endedRef.current = true;
    stopRingtone();
    releaseWakeLock();
    setCallStatus(status);
    if (endTimerRef.current) clearTimeout(endTimerRef.current);
    endTimerRef.current = setTimeout(() => {
      endTimerRef.current = null;
      handleEnd();
    }, 2000);
  }, [handleEnd, stopRingtone, releaseWakeLock]);

  const failCall = useCallback((err: any) => {
    if (endedRef.current) return;
    endedRef.current = true;
    stopRingtone();
    releaseWakeLock();
    const name = err?.name as string | undefined;
    let reason: string;
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      reason = 'Microphone/camera permission denied';
    } else if (name === 'NotFoundError') {
      reason = type === 'video' ? 'No microphone or camera available' : 'No microphone available';
    } else if (name === 'NotReadableError') {
      reason = 'Mic or camera is in use by another app';
    } else {
      reason = 'Unable to start the call';
    }
    setCallStatus('failed');
    setCallError(reason);
    if (endTimerRef.current) clearTimeout(endTimerRef.current);
    endTimerRef.current = setTimeout(() => {
      endTimerRef.current = null;
      handleEnd();
    }, 2500);
  }, [type, handleEnd, stopRingtone, releaseWakeLock]);

  const recoverMedia = useCallback(async (opts?: { force?: boolean }) => {
    const stream = localStreamRef.current;
    if (!stream || endedRef.current) return;
    const force = !!opts?.force;
    const wantVideo = typeRef.current === 'video' && isCameraOnRef.current;
    let reacquiredVideo = false;
    let reacquiredAudio = false;

    const replaceSenderTrack = async (track: MediaStreamTrack) => {
      for (const pc of pcsRef.current.values()) {
        const sender = pc.getSenders().find((s) => s.track?.kind === track.kind);
        if (sender) {
          try { await sender.replaceTrack(track); } catch {}
        }
      }
    };

    for (const track of [...stream.getTracks()]) {
      const shouldReplace = track.readyState === 'ended'
        || (force && track.kind === 'audio')
        || (force && track.kind === 'video' && wantVideo);
      if (!shouldReplace) continue;
      if (track.kind === 'video' && !reacquiredVideo) {
        reacquiredVideo = true;
        try {
          const newStream = await navigator.mediaDevices.getUserMedia({ audio: false, video: VIDEO_CONSTRAINTS });
          const newTrack = newStream.getVideoTracks()[0];
          try { track.stop(); } catch {}
          stream.removeTrack(track);
          if (newTrack) {
            newTrack.enabled = isCameraOnRef.current;
            stream.addTrack(newTrack);
            await replaceSenderTrack(newTrack);
            newTrack.addEventListener('ended', () => { void recoverMedia(); });
            setLocalStream(new MediaStream(stream.getTracks()));
          } else {
            newStream.getTracks().forEach((t) => t.stop());
          }
        } catch {}
      } else if (track.kind === 'audio' && !reacquiredAudio) {
        reacquiredAudio = true;
        try {
          const newStream = await navigator.mediaDevices.getUserMedia({ audio: AUDIO_CONSTRAINTS, video: false });
          const newTrack = newStream.getAudioTracks()[0];
          try { track.stop(); } catch {}
          stream.removeTrack(track);
          if (newTrack) {
            newTrack.enabled = !isMutedRef.current;
            stream.addTrack(newTrack);
            await replaceSenderTrack(newTrack);
            newTrack.addEventListener('ended', () => { void recoverMedia(); });
            setLocalStream(new MediaStream(stream.getTracks()));
          } else {
            newStream.getTracks().forEach((t) => t.stop());
          }
        } catch {}
      }
    }
  }, []);

  useEffect(() => {
    timerRef.current = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  useEffect(() => {
    if (callStatus === 'ringing' && direction === 'outgoing') startRingtone();
    else stopRingtone();
    return () => stopRingtone();
  }, [callStatus, direction, startRingtone, stopRingtone]);

  useEffect(() => {
    if (callStatus === 'ringing' || callStatus === 'connected') {
      void acquireWakeLock();
    } else {
      releaseWakeLock();
    }
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void acquireWakeLock();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      releaseWakeLock();
    };
  }, [callStatus, acquireWakeLock, releaseWakeLock]);

  useEffect(() => {
    if (!user || !socket) return;
    const selfId = user.id;
    let cancelled = false;

    const flushPending = (peerId: string) => {
      const pc = pcsRef.current.get(peerId);
      if (!pc) return;
      const queued = pendingCandidatesRef.current.get(peerId) || [];
      pendingCandidatesRef.current.delete(peerId);
      for (const candidate of queued) {
        pc.addIceCandidate(candidate).catch(() => {});
      }
    };

    const addLocalTracks = (pc: RTCPeerConnection) => {
      const stream = localStreamRef.current;
      if (!stream) return;
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));
      pc.getSenders().forEach(tuneSender);
    };

    const setupPeer = (pc: RTCPeerConnection, peerId: string) => {
      let restartCount = 0;
      const MAX_RESTARTS = 3;
      let disconnectTimer: ReturnType<typeof setTimeout> | null = null;

      const attemptRestart = () => {
        if (endedRef.current || cancelled) return;
        const current = pcsRef.current.get(peerId);
        if (!current || !current.remoteDescription) return;
        if (restartCount >= MAX_RESTARTS) {
          restartCount = 0;
          setTimeout(() => {
            const later = pcsRef.current.get(peerId);
            if (later && (later.iceConnectionState === 'disconnected' || later.iceConnectionState === 'failed')) {
              attemptRestart();
            }
          }, 4000);
          return;
        }
        restartCount++;
        try {
          if (typeof current.restartIce !== 'function') return;
          current.restartIce();
          current.createOffer()
            .then((offer) => current.setLocalDescription({ type: offer.type, sdp: addIosExtmap(offer.sdp || '') }))
            .then(() => {
              const live = pcsRef.current.get(peerId);
              if (live) emitToPeer(peerId, 'call:renegotiate', { sdp: live.localDescription?.sdp || '' });
            })
            .catch(() => {});
        } catch {}
      };

      pc.onicecandidate = (event) => {
        const c = event.candidate;
        if (c && c.candidate) {
          emitToPeer(peerId, 'call:ice-candidate', {
            candidate: { candidate: c.candidate, sdpMid: c.sdpMid, sdpMLineIndex: c.sdpMLineIndex },
          });
        }
      };
      pc.ontrack = (event) => {
        setRemoteStreams((prev) => {
          const existing = prev[peerId];
          if (!existing) {
            const stream = new MediaStream();
            stream.addTrack(event.track);
            return { ...prev, [peerId]: stream };
          }
          if (existing.getTracks().some((t) => t.id === event.track.id)) return prev;
          const nextStream = new MediaStream(existing.getTracks());
          nextStream.addTrack(event.track);
          return { ...prev, [peerId]: nextStream };
        });
      };
      pc.oniceconnectionstatechange = () => {
        const state = pc.iceConnectionState;
        if (state === 'connected' || state === 'completed') {
          stopRingtone();
          restartCount = 0;
          setCallStatus('connected');
          setConnectedPeers((prev) => (prev.has(peerId) ? prev : new Set(prev).add(peerId)));
          if (disconnectTimer) {
            clearTimeout(disconnectTimer);
            disconnectTimer = null;
          }
          return;
        }
        if (state === 'disconnected') {
          if (!disconnectTimer) {
            disconnectTimer = setTimeout(() => {
              disconnectTimer = null;
              const current = pcsRef.current.get(peerId);
              if (current && (current.iceConnectionState === 'disconnected' || current.iceConnectionState === 'failed')) {
                attemptRestart();
              }
            }, 2000);
          }
          return;
        }
        if (state === 'failed') {
          if (disconnectTimer) {
            clearTimeout(disconnectTimer);
            disconnectTimer = null;
          }
          attemptRestart();
        }
      };
    };

    const handleRemoteOffer = (peerId: string, sdp: string) => {
      const pc = pcsRef.current.get(peerId);
      if (!pc || cancelled || endedRef.current || pc.signalingState !== 'stable') return;
      pc.setRemoteDescription(new RTCSessionDescription({ type: 'offer', sdp }))
        .then(() => flushPending(peerId))
        .then(() => pc.createAnswer())
        .then((answer) => pc.setLocalDescription({ type: answer.type, sdp: addIosExtmap(answer.sdp || '') }))
        .then(() => {
          flushPending(peerId);
          emitToPeer(peerId, 'call:answer', { sdp: pc.localDescription?.sdp || '' });
        })
        .catch(() => {});
    };

    const handleNewPeerOffer = (peerId: string, sdp: string) => {
      if (endedRef.current || cancelled) return;
      const pc = new RTCPeerConnection(iceConfig);
      pcsRef.current.set(peerId, pc);
      pendingCandidatesRef.current.set(peerId, []);
      addLocalTracks(pc);
      setupPeer(pc, peerId);
      void handleRemoteOffer(peerId, sdp);
    };

    const createPeerOffer = (peerId: string) => {
      if (pcsRef.current.has(peerId)) return;
      const pc = new RTCPeerConnection(iceConfig);
      pcsRef.current.set(peerId, pc);
      pendingCandidatesRef.current.set(peerId, []);
      addLocalTracks(pc);
      setupPeer(pc, peerId);
      pc.createOffer()
        .then((offer) => {
          const sdp = addIosExtmap(offer.sdp || '');
          return pc.setLocalDescription({ type: offer.type, sdp });
        })
        .then(() => {
          emitToPeer(peerId, 'call:offer', { type: typeRef.current, sdp: pc.localDescription?.sdp || '' });
        })
        .catch(() => {});
    };

    let iceConfig: RTCConfiguration = { iceServers: [] };
    let cleanupDocListeners: (() => void) | null = null;

    const setupLocalMedia = async (attempt = 0): Promise<void> => {
      const wantVideo = typeRef.current === 'video' && attempt < 2;
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: AUDIO_CONSTRAINTS,
          video: wantVideo ? VIDEO_CONSTRAINTS : false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          throw new DOMException('Group call closed during setup');
        }
        localStreamRef.current = stream;
        setLocalStream(stream);
        for (const track of stream.getTracks()) {
          track.addEventListener('ended', () => { void recoverMedia(); });
          track.addEventListener('mute', () => { void recoverMedia(); });
        }
      } catch (err: any) {
        if (err?.name === 'NotFoundError') {
          if (attempt === 0) {
            await new Promise((r) => setTimeout(r, 400));
            return setupLocalMedia(1);
          }
          if (attempt === 1 && typeRef.current === 'video') {
            return setupLocalMedia(2);
          }
        }
        throw err;
      }
    };

    (async () => {
      if (cancelled) return;
      iceConfig = await getIceConfig();
      if (cancelled) return;

      const setupLocalMediaRef = setupLocalMedia;
      const onAnswer = ({ from, sdp }: { from: string; sdp: string }) => {
        const pc = pcsRef.current.get(from);
        if (!pc || cancelled || endedRef.current) return;
        if (pc.signalingState !== 'have-local-offer') return;
        pc.setRemoteDescription(new RTCSessionDescription({ type: 'answer', sdp }))
          .then(() => flushPending(from))
          .catch(() => {});
      };

      const onOffer = ({ from, sdp }: { from: string; sdp: string }) => {
        if (cancelled || endedRef.current || from === selfId) return;
        const pc = pcsRef.current.get(from);
        if (pc) {
          if (pc.signalingState === 'stable') {
            void handleRemoteOffer(from, sdp);
            return;
          }
          if (pc.signalingState === 'have-local-offer') {
            const ownId = userIdRef.current;
            if (ownId && ownId < from) return;
            try {
              void pc.setLocalDescription({ type: 'rollback' })
                .then(() => handleRemoteOffer(from, sdp))
                .catch(() => {
                  removePeer(from);
                  handleNewPeerOffer(from, sdp);
                });
            } catch {
              removePeer(from);
              handleNewPeerOffer(from, sdp);
            }
          }
          return;
        }
        handleNewPeerOffer(from, sdp);
      };

      const onIceCandidate = ({ from, candidate, groupId }: { from: string; candidate: any; groupId?: string }) => {
        if ((groupId && groupId !== group.id) || !candidate || typeof candidate.candidate !== 'string' || !candidate.candidate) return;
        const pc = pcsRef.current.get(from);
        if (!pc) return;
        let ice: RTCIceCandidate;
        try {
          ice = new RTCIceCandidate(candidate);
        } catch {
          return;
        }
        if (!pc.remoteDescription && !pc.currentRemoteDescription) {
          let queued = pendingCandidatesRef.current.get(from);
          if (!queued) {
            queued = [];
            pendingCandidatesRef.current.set(from, queued);
          }
          if (queued.length < 128) queued.push(ice);
          return;
        }
        pc.addIceCandidate(ice).catch(() => {});
      };

      const onRenegotiate = ({ from, sdp }: { from: string; sdp: string }) => {
        if (endedRef.current || cancelled || from === selfId) return;
        const pc = pcsRef.current.get(from);
        if (!pc) return;
        pc.setRemoteDescription(new RTCSessionDescription({ type: 'offer', sdp }))
          .then(() => flushPending(from))
          .then(() => pc.createAnswer())
          .then((answer) => pc.setLocalDescription({ type: answer.type, sdp: addIosExtmap(answer.sdp || '') }))
          .then(() => {
            flushPending(from);
            emitToPeer(from, 'call:answer', { sdp: pc.localDescription?.sdp || '' });
          })
          .catch(() => {});
      };

      const onGroupJoined = ({ from }: { from: string }) => {
        if (endedRef.current || cancelled || from === selfId) return;
        if (pcsRef.current.has(from)) return;
        if (!membersRef.current.find((m) => m.id === from)) return;
        createPeerOffer(from);
      };

      const onPeerGone = ({ from }: { from: string }) => {
        if (endedRef.current || cancelled || from === selfId) return;
        if (from === initiatorRef.current && direction === 'incoming') {
          endedRef.current = true;
          handleEnd();
          return;
        }
        removePeer(from);
      };

      socket.on('call:answer', onAnswer);
      socket.on('call:offer', onOffer);
      socket.on('call:ice-candidate', onIceCandidate);
      socket.on('call:renegotiate', onRenegotiate);
      socket.on('call:group-joined', onGroupJoined);
      socket.on('call:group-left', onPeerGone);
      socket.on('call:end', onPeerGone);

      const onVisibilityChange = () => {
        if (cancelled || endedRef.current) return;
        if (document.visibilityState !== 'visible') return;
        const stream = localStreamRef.current;
        const force = isIOS() || (!!stream && stream.getTracks().some((t) => t.readyState === 'ended' || t.muted));
        void recoverMedia({ force });
        pcsRef.current.forEach((pc) => {
          if (pc.iceConnectionState === 'disconnected' || pc.iceConnectionState === 'failed') {
            try { pc.restartIce?.(); } catch {}
          }
        });
      };
      const onPageHide = () => releaseWakeLock();
      const onPageShow = () => {
        void acquireWakeLock();
        if (cancelled || endedRef.current) return;
        const stream = localStreamRef.current;
        const force = isIOS() || (!!stream && stream.getTracks().some((t) => t.readyState === 'ended' || t.muted));
        void recoverMedia({ force });
      };
      document.addEventListener('visibilitychange', onVisibilityChange);
      document.addEventListener('pagehide', onPageHide);
      document.addEventListener('pageshow', onPageShow);
      const mediaCheckInterval = setInterval(() => {
        if (endedRef.current || cancelled) return;
        const stream = localStreamRef.current;
        if (stream && stream.getTracks().some((t) => t.readyState === 'ended')) {
          void recoverMedia();
        }
      }, 3000);

      cleanupDocListeners = () => {
        document.removeEventListener('visibilitychange', onVisibilityChange);
        document.removeEventListener('pagehide', onPageHide);
        document.removeEventListener('pageshow', onPageShow);
        clearInterval(mediaCheckInterval);
      };

      cleanupListenersRef.current = () => {
        socket.off('call:answer', onAnswer);
        socket.off('call:offer', onOffer);
        socket.off('call:ice-candidate', onIceCandidate);
        socket.off('call:renegotiate', onRenegotiate);
        socket.off('call:group-joined', onGroupJoined);
        socket.off('call:group-left', onPeerGone);
        socket.off('call:end', onPeerGone);
        cleanupDocListeners?.();
      };

      try {
        await setupLocalMediaRef();
        if (cancelled) return;
        if (direction === 'outgoing') {
          socket.emit('call:group-joined', { groupId: group.id });
          for (const member of membersRef.current) {
            if (member.id !== selfId) createPeerOffer(member.id);
          }
          setTimeout(() => {
            if (endedRef.current || cancelled) return;
            if (pcsRef.current.size > 0 && statusRef.current === 'ringing') {
              const anyConnected = [...pcsRef.current.values()].some((pc) =>
                pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed'
              );
              if (!anyConnected) finishWithStatus('missed');
            }
          }, 60000);
        } else if (initialSdp && initiatorRef.current) {
          const initId = initiatorRef.current;
          const known = membersRef.current.find((m) => m.id === initId);
          const initiator = known || { id: initId, username: initId.slice(0, 8), avatar: '' };
          const pc = new RTCPeerConnection(iceConfig);
          pcsRef.current.set(initId, pc);
          pendingCandidatesRef.current.set(initId, []);
          setupPeer(pc, initId);
          addLocalTracks(pc);
          for (const candidate of initialCandidatesRef.current || []) {
            try {
              (pendingCandidatesRef.current.get(initId) || []).push(new RTCIceCandidate(candidate));
            } catch {}
          }
          await pc.setRemoteDescription(new RTCSessionDescription({ type: 'offer', sdp: initialSdp }));
          flushPending(initId);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription({ type: answer.type, sdp: addIosExtmap(answer.sdp || '') });
          flushPending(initId);
          emitToPeer(initId, 'call:answer', { sdp: pc.localDescription?.sdp || '' });
          socket.emit('call:group-joined', { groupId: group.id });
          setTimeout(() => {
            if (endedRef.current || cancelled) return;
            if (statusRef.current === 'ringing') {
              const anyConnected = [...pcsRef.current.values()].some((p) =>
                p.iceConnectionState === 'connected' || p.iceConnectionState === 'completed'
              );
              if (!anyConnected) finishWithStatus('missed');
            }
          }, 45000);
        }
      } catch (err) {
        if (!cancelled) failCall(err);
      }
    })();

    return () => {
      cancelled = true;
      releaseWakeLock();
      stopRingtone();
      cleanupListenersRef.current?.();
      cleanupListenersRef.current = null;
      if (endTimerRef.current) {
        clearTimeout(endTimerRef.current);
        endTimerRef.current = null;
      }
      for (const pc of pcsRef.current.values()) {
        try { pc.close(); } catch {}
      }
      pcsRef.current.clear();
      pendingCandidatesRef.current.clear();
      localStreamRef.current?.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
    };
  }, [user?.id, socket, direction, initialSdp, type, group.id, emitToPeer, failCall, finishWithStatus, removePeer, handleEnd, acquireWakeLock, releaseWakeLock, stopRingtone, recoverMedia]);

  const toggleMute = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const next = !isMuted;
    stream.getAudioTracks().forEach((track) => { track.enabled = next; });
    setIsMuted(next);
  }, [isMuted]);

  const toggleCamera = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const next = !isCameraOn;
    stream.getVideoTracks().forEach((track) => { track.enabled = next; });
    setIsCameraOn(next);
  }, [isCameraOn]);

  const flipCamera = useCallback(async () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const oldTrack = stream.getVideoTracks()[0];
    if (!oldTrack) return;
    const { facingMode = 'user' } = oldTrack.getSettings();
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';

    const switchToFacing = async (facing: string) => {
      const newStream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: facing, ...VIDEO_CONSTRAINTS },
      });
      const newTrack = newStream.getVideoTracks()[0];
      if (!newTrack) {
        newStream.getTracks().forEach((t) => t.stop());
        throw new Error('No video track from new facing mode');
      }
      const replacements: Promise<void>[] = [];
      for (const pc of pcsRef.current.values()) {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) replacements.push(sender.replaceTrack(newTrack).catch(() => {}));
      }
      await Promise.all(replacements);
      newTrack.enabled = true;
      stream.removeTrack(oldTrack);
      stream.addTrack(newTrack);
      newTrack.addEventListener('ended', () => { void recoverMedia(); });
      setLocalStream(new MediaStream(stream.getTracks()));
      setIsCameraOn(true);
    };

    try {
      oldTrack.stop();
      stream.removeTrack(oldTrack);
      await new Promise((r) => setTimeout(r, 400));
      await switchToFacing(nextFacing);
    } catch {
      try {
        await switchToFacing(facingMode);
      } catch {
        setCallError('Unable to flip camera');
        setTimeout(() => setCallError(null), 2500);
      }
    }
  }, [recoverMedia]);

  const formatTime = (value: number) => {
    const mins = Math.floor(value / 60);
    const secs = value % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  return {
    localStream,
    remoteStreams,
    connectedPeers,
    isMuted,
    isCameraOn,
    callStatus,
    callError,
    seconds,
    toggleMute,
    toggleCamera,
    flipCamera,
    handleEnd,
    formatTime,
  };
}
