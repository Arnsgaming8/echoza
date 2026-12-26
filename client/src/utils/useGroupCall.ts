import { useState, useEffect, useRef, useCallback } from 'react';
import { Socket } from 'socket.io-client';
import { isIOS } from './iosCapability';
import { getIceConfig, reportCallDiag } from './useCall';
import { playRingtoneFile, startIosWakeLock, stopIosWakeLock, requestScreenWakeLock, releaseScreenWakeLock, armWakeLockKeepalive, disarmWakeLockKeepalive } from './audioUnlock';
import { tuneOpusSdp, tuneSenderForBadNetwork, tuneReceiverForBadNetwork, tunePeerForBadNetwork, nudgeReceiversLowLatency } from './callAudioQuality';

const LOW_LATENCY_AUDIO: MediaTrackConstraints = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  channelCount: 1,
} as any;

export interface GroupMember {
  id: string;
  username: string;
  avatar: string;
}

interface UseGroupCallOptions {
  socket: Socket | null;
  group: { id: string; name: string };
  members: GroupMember[];
  user: { id: string; username: string } | null;
  direction: 'outgoing' | 'incoming';
  initialSdp?: string;
  initialCandidates?: RTCIceCandidateInit[];
  initiatorId?: string;
  type: 'audio' | 'video';
  onEnd: () => void;
}

export function useGroupCall({
  socket, group, members, user, direction,
  initialSdp, initialCandidates, initiatorId, type, onEnd,
}: UseGroupCallOptions) {
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [connectedPeers, setConnectedPeers] = useState<Set<string>>(new Set());
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOn, setIsCameraOn] = useState(true);
  const [callStatus, setCallStatus] = useState<'ringing' | 'missed' | 'declined' | 'connected' | 'failed'>('ringing');
  const [seconds, setSeconds] = useState(0);
  const [callError, setCallError] = useState<string | null>(null);

  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidate[]>>(new Map());
  const localStreamRef = useRef<MediaStream | null>(null);
  const cameraOnRef = useRef(true);
  cameraOnRef.current = isCameraOn;
  const typeRef = useRef(type);
  typeRef.current = type;
  const timerRef = useRef<ReturnType<typeof setInterval>>(undefined);
  const cleanupRef = useRef<(() => void) | null>(null);
  const missedRef = useRef(false);
  const callStatusRef = useRef(callStatus);
  callStatusRef.current = callStatus;
  const ringtoneRef = useRef<{ stop: () => void } | null>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const endTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const membersRef = useRef<GroupMember[]>(members);
  membersRef.current = members;
  const userIdRef = useRef(user?.id);
  userIdRef.current = user?.id;
  const initiatorIdRef = useRef(initiatorId);
  initiatorIdRef.current = initiatorId;

  const onEndRef = useRef(onEnd);
  onEndRef.current = onEnd;

  const isSelf = (id: string) => id === userIdRef.current;

  const sendToPeer = useCallback((peerId: string, event: string, extra: any) => {
    if (socket) socket.emit(event, { receiverId: peerId, groupId: group.id, ...extra });
  }, [socket, group.id]);

  const requestWakeLock = useCallback(() => {
    requestScreenWakeLock(wakeLockRef, () => callStatusRef.current === 'ringing' || callStatusRef.current === 'connected');
  }, []);

  const releaseWakeLock = useCallback(() => {
    releaseScreenWakeLock(wakeLockRef);
  }, []);

  const resumeLocalMedia = useCallback(async (opts?: { force?: boolean }) => {
    const stream = localStreamRef.current;
    if (!stream || missedRef.current) return;
    const force = !!opts?.force;
    const wantVideo = typeRef.current === 'video' && cameraOnRef.current;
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
            track.stop();
            stream.removeTrack(track);
            if (newTrack) {
              stream.addTrack(newTrack);
              for (const pc of peersRef.current.values()) {
                const sender = pc.getSenders().find(s => s.track?.kind === 'video');
                try { await sender?.replaceTrack(newTrack); } catch {}
              }
              setIsCameraOn(true);
              setLocalStream(new MediaStream(stream.getTracks()));
              reportCallDiag('group-media-resume', { reacquired: true });
            } else {
              newStream.getTracks().forEach(t => t.stop());
            }
          } catch {}
        } else if (track.kind === 'audio' && !audioReacquired) {
          audioReacquired = true;
          try {
            const newStream = await navigator.mediaDevices.getUserMedia({ audio: { ...LOW_LATENCY_AUDIO }, video: false });
            const newTrack = newStream.getAudioTracks()[0];
            track.stop();
            stream.removeTrack(track);
            if (newTrack) {
              stream.addTrack(newTrack);
              for (const pc of peersRef.current.values()) {
                const sender = pc.getSenders().find(s => s.track?.kind === 'audio');
                try { await sender?.replaceTrack(newTrack); } catch {}
              }
              setLocalStream(new MediaStream(stream.getTracks()));
              reportCallDiag('group-media-resume', { reacquired: true, kind: 'audio' });
            } else {
              newStream.getTracks().forEach(t => t.stop());
            }
          } catch {}
        }
      } else if (track.muted || !track.enabled) {
        try { track.enabled = true; } catch {}
      }
    }
  }, []);

  const closePeer = useCallback((peerId: string, {
    sendEnd, notifyLeave,
  }: { sendEnd?: boolean; notifyLeave?: boolean } = {}) => {
    if (sendEnd && socket) {
      socket.emit('call:end', { receiverId: peerId, groupId: group.id });
    }
    const pc = peersRef.current.get(peerId);
    if (pc) {
      try { pc.close(); } catch {}
      peersRef.current.delete(peerId);
    }
    pendingIceRef.current.delete(peerId);
    setRemoteStreams(prev => {
      if (!(peerId in prev)) return prev;
      const next = { ...prev };
      delete next[peerId];
      return next;
    });
    setConnectedPeers(prev => {
      if (!prev.has(peerId)) return prev;
      const next = new Set(prev);
      next.delete(peerId);
      return next;
    });
    if (notifyLeave && socket) {
      socket.emit('call:group-left', { groupId: group.id });
    }
  }, [socket, group.id]);

  const handleEnd = useCallback(() => {
    releaseWakeLock();
    if (endTimerRef.current) { clearTimeout(endTimerRef.current); endTimerRef.current = null; }
    if (socket) {
      socket.emit('call:group-left', { groupId: group.id });
    }
    for (const peerId of [...peersRef.current.keys()]) {
      closePeer(peerId, { sendEnd: true });
    }
    localStreamRef.current?.getTracks().forEach(t => t.stop());
    localStreamRef.current = null;
    cleanupRef.current?.();
    onEndRef.current();
  }, [socket, closePeer, releaseWakeLock]);

  const delayedEnd = useCallback((status: 'missed' | 'declined' | 'failed') => {
    if (missedRef.current) return;
    missedRef.current = true;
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
      reason = type === 'video' ? 'No microphone or camera available' : 'No microphone available';
    } else if (name === 'NotReadableError') {
      reason = 'Mic or camera is in use by another app';
    } else {
      reason = 'Unable to start the call';
    }
    setCallStatus('failed');
    setCallError(reason);
    console.warn('[useGroupCall] setup failed:', err);
    reportCallDiag('group-fail', { reason, message: String(err?.message || '').slice(0, 120) });
    if (endTimerRef.current) clearTimeout(endTimerRef.current);
    endTimerRef.current = setTimeout(() => handleEnd(), 2500);
  }, [type, handleEnd]);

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

  useEffect(() => {
    timerRef.current = setInterval(() => setSeconds(s => s + 1), 1000);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, []);

  useEffect(() => {
    if (callStatus === 'ringing' && direction === 'outgoing') startRingtone();
    else stopRingtone();
    return () => stopRingtone();
  }, [callStatus, direction, startRingtone, stopRingtone]);

  useEffect(() => {
    if (callStatus === 'ringing' || callStatus === 'connected') {
      requestWakeLock();
      armWakeLockKeepalive(wakeLockRef, () => callStatusRef.current === 'ringing' || callStatusRef.current === 'connected');
    } else {
      disarmWakeLockKeepalive(wakeLockRef);
      releaseWakeLock();
    }
    const onVis = () => {
      if (document.visibilityState === 'visible') requestWakeLock();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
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

      const setupLocalMedia = async (attempt = 0): Promise<MediaStream> => {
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
          if (cancelled) { stream.getTracks().forEach(t => t.stop()); throw new DOMException('Group call closed during setup'); }
          setLocalStream(stream);
          reportCallDiag('group-local-media', { kinds: stream.getTracks().map(t => t.kind).join(',') });
          localStreamRef.current = stream;
          const localVidTrack = stream.getVideoTracks()[0];
          localVidTrack?.addEventListener('ended', () => resumeLocalMedia());
          localVidTrack?.addEventListener('mute', () => resumeLocalMedia());
          const localAudTrack = stream.getAudioTracks()[0];
          localAudTrack?.addEventListener('ended', () => resumeLocalMedia());
          return stream;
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

      const videoSenderFor = (pc: RTCPeerConnection) =>
        pc.getSenders().find(s => s.track?.kind === 'video');

      const attachSenderConfig = (pc: RTCPeerConnection) => {
        for (const sender of pc.getSenders()) tuneSenderForBadNetwork(sender);
      };

      const attachTracks = (pc: RTCPeerConnection) => {
        const stream = localStreamRef.current;
        if (!stream) return;
        stream.getTracks().forEach(track => pc.addTrack(track, stream));
        attachSenderConfig(pc);
      };

      const setRemoteDescriptionFor = (peerId: string, sdp: string, sdpType: 'offer' | 'answer') => {
        const pc = peersRef.current.get(peerId);
        if (!pc || cancelled) return Promise.reject(new Error('Peer closed'));
        if (sdpType === 'answer' && pc.signalingState !== 'have-local-offer') return Promise.resolve();
        if (sdpType === 'offer' && pc.signalingState !== 'stable') return Promise.resolve();
        return pc.setRemoteDescription(new RTCSessionDescription({ type: sdpType, sdp }));
      };

      const answerOffer = (peerId: string, sdp: string) => {
        const pc = peersRef.current.get(peerId);
        if (!pc || cancelled) return;
        if (pc.signalingState !== 'stable') return;
        pc.setRemoteDescription(new RTCSessionDescription({ type: 'offer', sdp }))
          .then(() => flushPending(peerId))
          .then(() => pc.createAnswer())
          .then(answer => pc.setLocalDescription({ type: answer.type, sdp: tuneOpusSdp(answer.sdp || '') }))
          .then(() => {
            flushPending(peerId);
            sendToPeer(peerId, 'call:answer', { sdp: pc.localDescription?.sdp || '' });
          })
          .catch((err: any) => reportCallDiag('group-answer-error', { peer: peerId, msg: String(err?.message || err).slice(0, 120) }));
      };

      const flushPending = (peerId: string) => {
        const pc = peersRef.current.get(peerId);
        if (!pc) return;
        const queued = pendingIceRef.current.get(peerId) || [];
        pendingIceRef.current.delete(peerId);
        for (const cand of queued) {
          pc.addIceCandidate(cand).catch((err: any) => {
            reportCallDiag('group-ice-add-error', { msg: String(err?.message || err).slice(0, 120) });
          });
        }
      };

      const createOfferFor = (peerId: string, member: GroupMember) => {
        if (peersRef.current.has(peerId)) return;
        const pc = new RTCPeerConnection(iceConfig);
        peersRef.current.set(peerId, pc);
        pendingIceRef.current.set(peerId, []);
        attachTracks(pc);
        wirePeer(pc, peerId, member);
        pc.createOffer()
          .then(offer => {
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
            return pc.setLocalDescription({ type: offer.type, sdp });
          })
          .then(() => {
            sendToPeer(peerId, 'call:offer', { type, sdp: pc.localDescription?.sdp || '' });
          })
          .catch((err: any) => reportCallDiag('group-offer-error', { peer: peerId, msg: String(err?.message || err).slice(0, 120) }));
      };

      const wirePeer = (pc: RTCPeerConnection, peerId: string, member: GroupMember) => {
        let iceRestartCount = 0;
        const MAX_ICE_RESTARTS = 3;
        let disconnectedTimer: ReturnType<typeof setTimeout> | null = null;

        const attemptIceRestart = () => {
          if (missedRef.current || cancelled) return;
          const pcNow = peersRef.current.get(peerId);
          if (!pcNow || !pcNow.remoteDescription) return;
          if (iceRestartCount >= MAX_ICE_RESTARTS) {
            // Keep the call alive and try again after a short pause.
            iceRestartCount = 0;
            setTimeout(() => {
              const cur = peersRef.current.get(peerId);
              if (cur && (cur.iceConnectionState === 'disconnected' || cur.iceConnectionState === 'failed')) {
                attemptIceRestart();
              }
            }, 4000);
            return;
          }
          iceRestartCount++;
          try {
            if (typeof pcNow.restartIce !== 'function') return;
            pcNow.restartIce();
            pcNow.createOffer().then(offer => pcNow.setLocalDescription({ type: offer.type, sdp: tuneOpusSdp(offer.sdp || '') })).then(() => {
              sendToPeer(peerId, 'call:renegotiate', { sdp: peersRef.current.get(peerId)?.localDescription?.sdp || '' });
            }).catch(() => {});
          } catch {}
        };

        pc.onicecandidate = (e: RTCPeerConnectionIceEvent) => {
          if (e.candidate && e.candidate.candidate && socket) {
            sendToPeer(peerId, 'call:ice-candidate', {
              candidate: { candidate: e.candidate.candidate, sdpMid: e.candidate.sdpMid, sdpMLineIndex: e.candidate.sdpMLineIndex },
            });
          }
        };
        pc.onicecandidateerror = (e: any) => {
          if (e && e.errorCode) {
            console.warn('[useGroupCall] ICE error: code=' + e.errorCode + ' text=' + (e.errorText || '') + ' url=' + (e.url || 'none'));
          }
        };
        pc.ontrack = (e: RTCTrackEvent) => {
          try { tuneReceiverForBadNetwork(e.receiver); } catch {}
          setRemoteStreams(prev => {
            const existing = prev[peerId];
            if (!existing) {
              const s = new MediaStream();
              s.addTrack(e.track);
              return { ...prev, [peerId]: s };
            }
            if (existing.getTracks().some(t => t.id === e.track.id)) return prev;
            const fresh = new MediaStream(existing.getTracks());
            fresh.addTrack(e.track);
            return { ...prev, [peerId]: fresh };
          });
        };
        pc.oniceconnectionstatechange = () => {
          const state = pc.iceConnectionState;
          reportCallDiag('group-ice-state', { peer: peerId, state });
          if (state === 'connected' || state === 'completed') {
            stopRingtone();
            iceRestartCount = 0;
            tunePeerForBadNetwork(pc);
            setCallStatus('connected');
            setConnectedPeers(prev => prev.has(peerId) ? prev : new Set(prev).add(peerId));
            if (disconnectedTimer) { clearTimeout(disconnectedTimer); disconnectedTimer = null; }
            return;
          }
          if (state === 'disconnected') {
            if (!disconnectedTimer) {
              disconnectedTimer = setTimeout(() => {
                disconnectedTimer = null;
                const cur = peersRef.current.get(peerId);
                if (cur && (cur.iceConnectionState === 'disconnected' || cur.iceConnectionState === 'failed')) {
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
        void member;
      };

      const onVisibilityChange = () => {
        requestWakeLock();
        if (document.visibilityState !== 'visible') return;
        const s = localStreamRef.current;
        const needForce = isIOS() || (!!s && s.getTracks().some(t => t.readyState === 'ended' || t.muted || !t.enabled));
        resumeLocalMedia({ force: needForce });
        peersRef.current.forEach(pc => nudgeReceiversLowLatency(pc));
      };
      const onPageHide = () => {
        startIosWakeLock();
      };
      const onPageShow = () => {
        stopIosWakeLock();
        requestWakeLock();
        const s = localStreamRef.current;
        const needForce = isIOS() || (!!s && s.getTracks().some(t => t.readyState === 'ended' || t.muted || !t.enabled));
        resumeLocalMedia({ force: needForce });
        peersRef.current.forEach(pc => nudgeReceiversLowLatency(pc));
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

      const onAnswer = ({ from, sdp }: { from: string; sdp: string }) => {
        const pc = peersRef.current.get(from);
        if (!pc) return;
        if (missedRef.current || cancelled) return;
        setRemoteDescriptionFor(from, sdp, 'answer')
          .then(() => flushPending(from))
          .catch((err: any) => reportCallDiag('group-remote-error', { peer: from, msg: String(err?.message || err).slice(0, 120) }));
      };

      const onOffer = ({ from, sdp }: { from: string; sdp: string }) => {
        if (missedRef.current || cancelled) return;
        if (isSelf(from)) return;
        const existing = peersRef.current.get(from);
        if (existing) {
          if (existing.signalingState === 'stable') {
            answerOffer(from, sdp);
            return;
          }
          if (existing.signalingState === 'have-local-offer') {
            const selfId = userIdRef.current;
            if (selfId && selfId < from) {
              return;
            }
            try {
              existing.setLocalDescription({ type: 'rollback' } as any);
              answerOffer(from, sdp);
            } catch {
              closePeer(from);
              createAnswerPeer(from, sdp);
            }
          }
          return;
        }
        createAnswerPeer(from, sdp);
      };

      const createAnswerPeer = (peerId: string, sdp: string) => {
        if (cancelled || missedRef.current) return;
        const member = membersRef.current.find(m => m.id === peerId);
        const pc = new RTCPeerConnection(iceConfig);
        peersRef.current.set(peerId, pc);
        pendingIceRef.current.set(peerId, []);
        attachTracks(pc);
        wirePeer(pc, peerId, member || { id: peerId, username: peerId.slice(0, 8), avatar: '' });
        answerOffer(peerId, sdp);
      };

      const onIce = ({ from, candidate, groupId: evGroupId }: { from: string; candidate: any; groupId?: string }) => {
        if (evGroupId && evGroupId !== group.id) return;
        if (!candidate || typeof candidate.candidate !== 'string' || !candidate.candidate) return;
        const pc = peersRef.current.get(from);
        if (!pc) return;
        let c: RTCIceCandidate;
        try {
          c = new RTCIceCandidate(candidate);
        } catch {
          return;
        }
        if (!pc.remoteDescription && !pc.currentRemoteDescription) {
          const queued = pendingIceRef.current.get(from) || (pendingIceRef.current.set(from, []), pendingIceRef.current.get(from)!);
          if (queued.length < 128) queued.push(c);
          return;
        }
        pc.addIceCandidate(c).catch((err: any) => {
          reportCallDiag('group-ice-add-error', { msg: String(err?.message || err).slice(0, 120) });
        });
      };

      const onRenegotiate = ({ from, sdp }: { from: string; sdp: string }) => {
        if (missedRef.current || cancelled || isSelf(from)) return;
        const pc = peersRef.current.get(from);
        if (!pc) return;
        pc.setRemoteDescription(new RTCSessionDescription({ type: 'offer', sdp }))
          .then(() => flushPending(from))
          .then(() => pc.createAnswer())
          .then(answer => pc.setLocalDescription({ type: answer.type, sdp: tuneOpusSdp(answer.sdp || '') }))
          .then(() => {
            flushPending(from);
            sendToPeer(from, 'call:answer', { sdp: pc.localDescription?.sdp || '' });
          })
          .catch(() => {});
      };

      const onGroupJoined = ({ from }: { from: string }) => {
        if (missedRef.current || cancelled || isSelf(from)) return;
        if (peersRef.current.has(from)) return;
        const member = membersRef.current.find(m => m.id === from);
        if (!member) return;
        createOfferFor(from, member);
      };

      const onGroupLeft = ({ from }: { from: string }) => {
        if (cancelled || isSelf(from)) return;
        if (from === initiatorIdRef.current && direction === 'incoming') {
          missedRef.current = true;
          handleEnd();
          return;
        }
        closePeer(from);
      };

      const onPeerEnd = ({ from }: { from: string }) => {
        if (cancelled || isSelf(from)) return;
        if (from === initiatorIdRef.current && direction === 'incoming') {
          missedRef.current = true;
          handleEnd();
          return;
        }
        closePeer(from);
      };

      socket.on('call:answer', onAnswer);
      socket.on('call:offer', onOffer);
      socket.on('call:ice-candidate', onIce);
      socket.on('call:renegotiate', onRenegotiate);
      socket.on('call:group-joined', onGroupJoined);
      socket.on('call:group-left', onGroupLeft);
      socket.on('call:end', onPeerEnd);

      cleanupRef.current = () => {
        socket.off('call:answer', onAnswer);
        socket.off('call:offer', onOffer);
        socket.off('call:ice-candidate', onIce);
        socket.off('call:renegotiate', onRenegotiate);
        socket.off('call:group-joined', onGroupJoined);
        socket.off('call:group-left', onGroupLeft);
        socket.off('call:end', onPeerEnd);
        document.removeEventListener('visibilitychange', onVisibilityChange);
        document.removeEventListener('pagehide', onPageHide);
        document.removeEventListener('pageshow', onPageShow);
        clearInterval(trackHealthCheck);
      };

      try {
        await setupLocalMedia();
        if (cancelled) return;

        if (direction === 'outgoing') {
          socket.emit('call:group-joined', { groupId: group.id });
          for (const member of membersRef.current) {
            if (isSelf(member.id)) continue;
            createOfferFor(member.id, member);
          }
          setTimeout(() => {
            if (!missedRef.current && peersRef.current.size > 0 && callStatusRef.current === 'ringing') {
              const anyConnected = [...peersRef.current.values()].some(pc =>
                pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed');
              if (!anyConnected) {
                delayedEnd('missed');
              }
            }
          }, 60000);
        } else if (initialSdp && initiatorId) {
          const member = membersRef.current.find(m => m.id === initiatorId)
            || { id: initiatorId, username: (membersRef.current.find(m => m.id === initiatorId)?.username) || 'Unknown', avatar: '' };
          const pc = new RTCPeerConnection(iceConfig);
          peersRef.current.set(initiatorId, pc);
          pendingIceRef.current.set(initiatorId, []);
          attachTracks(pc);
          wirePeer(pc, initiatorId, member);
          for (const candidate of initialCandidates || []) {
            try {
              const queued = pendingIceRef.current.get(initiatorId) || [];
              queued.push(new RTCIceCandidate(candidate));
            } catch {}
          }
          await pc.setRemoteDescription(new RTCSessionDescription({ type: 'offer', sdp: initialSdp }));
          flushPending(initiatorId);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription({ type: answer.type, sdp: tuneOpusSdp(answer.sdp || '') });
          flushPending(initiatorId);
          sendToPeer(initiatorId, 'call:answer', { sdp: pc.localDescription?.sdp || '' });
          socket.emit('call:group-joined', { groupId: group.id });
          setTimeout(() => {
            if (!missedRef.current && callStatusRef.current === 'ringing') {
              const anyConnected = [...peersRef.current.values()].some(pc =>
                pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed');
              if (!anyConnected) delayedEnd('missed');
            }
          }, 45000);
        }
      } catch (err: any) {
        if (!cancelled) failCall(err);
      }
    };

    run();

    return () => {
      cancelled = true;
      releaseWakeLock();
      stopIosWakeLock();
      cleanupRef.current?.();
      if (endTimerRef.current) { clearTimeout(endTimerRef.current); endTimerRef.current = null; }
      for (const pc of peersRef.current.values()) {
        try { pc.close(); } catch {}
      }
      peersRef.current.clear();
      pendingIceRef.current.clear();
      localStreamRef.current?.getTracks().forEach(t => t.stop());
      localStreamRef.current = null;
    };
  }, [user, socket, direction, initialSdp, type, group.id, sendToPeer, failCall, delayedEnd, closePeer, handleEnd, requestWakeLock, releaseWakeLock, resumeLocalMedia]);

  const toggleMute = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    for (const track of stream.getAudioTracks()) {
      track.enabled = isMuted;
    }
    setIsMuted(!isMuted);
  }, [isMuted]);

  const toggleCamera = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    for (const track of stream.getVideoTracks()) {
      track.enabled = !isCameraOn;
    }
    setIsCameraOn(!isCameraOn);
  }, [isCameraOn]);

  const flipCamera = useCallback(async () => {
    const stream = localStreamRef.current;
    if (!stream) return;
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
      const swaps: Promise<void>[] = [];
      for (const pc of peersRef.current.values()) {
        const sender = pc.getSenders().find(s => s.track?.kind === 'video');
        if (sender) swaps.push(sender.replaceTrack(newTrack).catch(() => {}));
      }
      await Promise.all(swaps);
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
    } catch {
      try {
        await swapTo(facingMode);
      } catch {
        setCallError('Unable to flip camera');
        setTimeout(() => setCallError(null), 2500);
      }
    }
  }, []);

  const formatTime = (s: number) => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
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