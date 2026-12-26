import { useState, useRef, useCallback, useEffect } from 'react';
import styled, { keyframes, css } from 'styled-components';
import { Socket } from 'socket.io-client';
import { FiMic, FiMicOff, FiCamera, FiCameraOff, FiX, FiSettings, FiMonitor } from 'react-icons/fi';
import { useCall } from '../../../utils/useCall';
import { isIOS } from '../../../utils/iosCapability';
import { enableCallAudioSession, startIosWakeLock } from '../../../utils/audioUnlock';
import useCallPip from '../../../utils/useCallPip';

const fadeIn = keyframes`
  from { opacity: 0; }
  to { opacity: 1; }
`;

const Overlay = styled.div`
  position: fixed;
  inset: 0;
  background: #000;
  z-index: 1000;
  display: flex;
  flex-direction: column;
  animation: ${fadeIn} 0.3s ease;
  touch-action: none;
`;

const RemoteVideo = styled.video`
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: contain;
  background: #1a1a1a;
`;

// Separate audio element for iOS. A plain audio element keeps playing when
// the app is out of view, while a muted video element does not need to.
const RemoteAudio = styled.audio`
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
`;

const LocalVideo = styled.video<{ $x: number; $y: number }>`
  position: absolute;
  width: 160px;
  height: 220px;
  border-radius: 20px;
  object-fit: contain;
  transition: width 0.2s ease, height 0.2s ease;
  background: #333;
  box-shadow: 0 4px 24px rgba(0,0,0,0.6);
  cursor: grab;
  left: ${({ $x }) => $x}px;
  top: ${({ $y }) => $y}px;
  z-index: 5;
  border: 2px solid rgba(255,255,255,0.15);
  transition: left 0.2s ease, top 0.2s ease;

  &:active { cursor: grabbing; transition: none; }
`;

const TopStatusBar = styled.div<{ $visible: boolean }>`
  position: absolute;
  top: 0; left: 0; right: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 52px 20px 20px;
  background: linear-gradient(180deg, rgba(0,0,0,0.5) 0%, transparent 100%);
  z-index: 10;
  opacity: ${({ $visible }) => $visible ? 1 : 0};
  transition: opacity 0.3s ease;
  pointer-events: ${({ $visible }) => $visible ? 'auto' : 'none'};
`;

const StatusPill = styled.div`
  background: rgba(0,0,0,0.5);
  backdrop-filter: blur(12px);
  border-radius: 24px;
  padding: 8px 20px;
  display: flex;
  align-items: center;
  gap: 12px;
`;

const StatusName = styled.span`
  color: #fff;
  font-size: 16px;
  font-weight: 600;
`;

const StatusTimer = styled.span`
  color: rgba(255,255,255,0.8);
  font-size: 15px;
  font-weight: 400;
  font-variant-numeric: tabular-nums;
`;

const StatusDot = styled.span<{ $connected: boolean }>`
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: ${({ $connected }) => $connected ? '#34c759' : '#ff9f0a'};
  display: inline-block;
`;

const BottomControlsBar = styled.div<{ $visible: boolean }>`
  position: absolute;
  bottom: 0; left: 0; right: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 20px;
  padding: 20px 20px 48px;
  background: linear-gradient(0deg, rgba(0,0,0,0.6) 0%, transparent 100%);
  z-index: 10;
  opacity: ${({ $visible }) => $visible ? 1 : 0};
  transition: opacity 0.3s ease;
  pointer-events: ${({ $visible }) => $visible ? 'auto' : 'none'};
`;

const CtrlBtn = styled.button<{ $danger?: boolean; $active?: boolean; $bg?: string }>`
  width: 50px;
  height: 50px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 20px;
  transition: all 0.15s ease;
  background: ${({ $danger, $active, $bg }) =>
    $bg ? $bg :
    $danger ? '#ff3b30' :
    $active ? '#34c759' :
    'rgba(255,255,255,0.15)'};
  color: white;
  &:hover { transform: scale(1.08); }
  &:active { transform: scale(0.92); }
`;

const EndCallBtn = styled.button`
  width: 56px;
  height: 56px;
  border-radius: 50%;
  background: #ff3b30;
  color: white;
  font-size: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: transform 0.15s ease;
  box-shadow: 0 4px 20px rgba(255, 59, 48, 0.4);
  &:hover { transform: scale(1.08); background: #d62d20; }
  &:active { transform: scale(0.92); }
`;

const CallingOverlay = styled.div`
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background: rgba(0,0,0,0.7);
  z-index: 8;
  gap: 12px;
`;

const CallingText = styled.p`
  color: #fff;
  font-size: 22px;
  font-weight: 500;
`;

const CallingTimer = styled.p`
  color: rgba(255,255,255,0.6);
  font-size: 18px;
  font-weight: 300;
`;

const BottomContent = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  animation: ${fadeIn} 0.3s ease;
`;

const AvatarBottom = styled.div`
  width: 72px;
  height: 72px;
  border-radius: 50%;
  background: #2d2d44;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  font-size: 28px;
  font-weight: 600;
  color: white;
  box-shadow: 0 2px 16px rgba(0,0,0,0.3);
`;

const AvatarImgBottom = styled.img`
  width: 100%;
  height: 100%;
  object-fit: cover;
`;

const MissedText = styled.p`
  color: rgba(255,255,255,0.7);
  font-size: 16px;
  font-weight: 400;
  margin: 0;
  text-align: center;
`;

const SettingsPanel = styled.div`
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  width: 300px;
  background: rgba(30,30,40,0.95);
  backdrop-filter: blur(20px);
  border-radius: 16px;
  padding: 20px;
  z-index: 20;
  box-shadow: 0 8px 40px rgba(0,0,0,0.5);
`;

const SettingsTitle = styled.h3`
  color: white;
  font-size: 16px;
  font-weight: 600;
  margin-bottom: 16px;
`;

const SettingRow = styled.div`
  margin-bottom: 14px;
`;

const SettingLabel = styled.label`
  display: block;
  color: rgba(255,255,255,0.6);
  font-size: 12px;
  font-weight: 500;
  margin-bottom: 6px;
  text-transform: uppercase;
  letter-spacing: 0.5px;
`;

const Select = styled.select`
  width: 100%;
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid rgba(255,255,255,0.15);
  background: rgba(255,255,255,0.08);
  color: white;
  font-size: 13px;
  outline: none;
  cursor: pointer;
  &:focus { border-color: ${({ theme }) => theme.colors.primary.echoBlue}; }
  option { background: #222; color: white; }
`;

const VolumeSlider = styled.input`
  width: 100%;
  height: 4px;
  -webkit-appearance: none;
  appearance: none;
  border-radius: 2px;
  background: rgba(255,255,255,0.2);
  outline: none;
  &::-webkit-slider-thumb {
    -webkit-appearance: none;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: ${({ theme }) => theme.colors.primary.echoBlue};
    cursor: pointer;
  }
`;

const CloseBtn = styled.button`
  position: absolute;
  top: 12px;
  right: 12px;
  width: 28px;
  height: 28px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  color: rgba(255,255,255,0.5);
  font-size: 16px;
  &:hover { background: rgba(255,255,255,0.1); color: white; }
`;

const ErrorPill = styled.div`
  position: absolute;
  top: 90px;
  left: 50%;
  transform: translateX(-50%);
  background: rgba(255, 59, 48, 0.9);
  color: white;
  font-size: 13px;
  font-weight: 500;
  padding: 8px 16px;
  border-radius: 20px;
  z-index: 15;
  box-shadow: 0 4px 16px rgba(0,0,0,0.4);
  max-width: 80%;
  text-align: center;
`;

const TapHint = styled.div`
  position: absolute;
  bottom: 120px;
  left: 50%;
  transform: translateX(-50%);
  color: rgba(255,255,255,0.3);
  font-size: 13px;
  z-index: 9;
  pointer-events: none;
`;

const RemoteAvatarOverlay = styled.div`
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background: #1a1a1a;
  z-index: 2;
  gap: 16px;
`;

const CameraOffAvatar = styled.div`
  position: relative;
  width: 160px;
  height: 160px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  font-size: 56px;
  font-weight: 600;
  color: white;
`;

const CameraOffImg = styled.img`
  width: 100%;
  height: 100%;
  object-fit: cover;
`;

const CameraOffInitial = styled.div`
  width: 100%;
  height: 100%;
  border-radius: 50%;
  background: linear-gradient(135deg, #4f46e5, #7c3aed);
  display: flex;
  align-items: center;
  justify-content: center;
`;

const ringExpandVideo = keyframes`
  from { transform: scale(1); opacity: 0.6; }
  to { transform: scale(1.8); opacity: 0; }
`;

const CameraOffRing = styled.div<{ $index: number; $active: boolean; $level: number }>`
  position: absolute;
  inset: -${({ $index }) => $index * 6}px;
  border-radius: 50%;
  border: 2px solid rgba(79, 70, 229, 0.5);
  animation: ${({ $active, $level }) => $active && $level > 0.05
    ? css`${ringExpandVideo} ${Math.max(0.4, 1 - $level * 0.6)}s ease-out infinite`
    : 'none'};
  animation-delay: ${({ $index }) => $index * 0.15}s;
  pointer-events: none;
`;

const CameraOffLabel = styled.p`
  color: rgba(255,255,255,0.5);
  font-size: 14px;
  font-weight: 400;
  margin: 0;
`;

type SnapCorner = 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';
const CORNER_PADDING = 20;

function getCornerPos(corner: SnapCorner, w = 160, h = 220): { x: number; y: number } {
  const ww = window.innerWidth;
  const wh = window.innerHeight;
  const right = Math.max(CORNER_PADDING, ww - w - CORNER_PADDING);
  const bottom = Math.max(80, wh - h - 40);
  switch (corner) {
    case 'bottom-right': return { x: right, y: bottom };
    case 'bottom-left': return { x: CORNER_PADDING, y: bottom };
    case 'top-right': return { x: right, y: 80 };
    case 'top-left': return { x: CORNER_PADDING, y: 80 };
  }
}

function nearestCorner(x: number, y: number, w = 160, h = 220): SnapCorner {
  const ww = window.innerWidth;
  const wh = window.innerHeight;
  const right = Math.max(CORNER_PADDING, ww - w - CORNER_PADDING);
  const bottom = Math.max(80, wh - h - 40);
  const corners: { key: SnapCorner; x: number; y: number }[] = [
    { key: 'bottom-right', x: right, y: bottom },
    { key: 'bottom-left', x: CORNER_PADDING, y: bottom },
    { key: 'top-right', x: right, y: 80 },
    { key: 'top-left', x: CORNER_PADDING, y: 80 },
  ];
  let best = corners[0];
  let bestDist = Infinity;
  for (const c of corners) {
    const d = Math.hypot(x - c.x, y - c.y);
    if (d < bestDist) { bestDist = d; best = c; }
  }
  return best.key;
}

interface VideoCallUIProps {
  contact: { id: string; username: string; avatar: string };
  onEnd: () => void;
  socket: Socket | null;
  user: { id: string; username: string } | null;
  direction: 'outgoing' | 'incoming';
  initialSdp?: string;
  initialCandidates?: RTCIceCandidateInit[];
}

export default function VideoCallUI({ contact, onEnd, socket, user, direction, initialSdp, initialCandidates }: VideoCallUIProps) {
  const {
    localStream, remoteStream, isMuted, isCameraOn, audioLevel, connected, callStatus, callError, seconds,
    cameraToggleKey,
    receiverReachable,
    toggleMute, toggleCamera, flipCamera, switchAudioDevice, resumePlayback, setPlaybackVolume, handleEnd, formatTime,
    isScreenSharing, toggleScreenShare,
  } = useCall({ socket, contact, user, direction, initialSdp, initialCandidates, type: 'video', onEnd });

  const [controlsVisible, setControlsVisible] = useState(true);
  const [localPos, setLocalPos] = useState(() => getCornerPos('bottom-right'));
  const [localFrame, setLocalFrame] = useState({ w: 160, h: 220 });
  const [showSettings, setShowSettings] = useState(false);
  const [audioInputs, setAudioInputs] = useState<MediaDeviceInfo[]>([]);
  const [audioOutputs, setAudioOutputs] = useState<MediaDeviceInfo[]>([]);
  const [selectedMic, setSelectedMic] = useState('');
  const [selectedSpeaker, setSelectedSpeaker] = useState('');
  const [volume, setVolume] = useState(1);
  const [remoteCameraOff, setRemoteCameraOff] = useState(false);

  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const remoteAudioRef = useRef<HTMLAudioElement>(null);
  const controlsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragStartRef = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const snapCornerRef = useRef<SnapCorner>('bottom-right');
  const tapHintRef = useRef<HTMLDivElement>(null);

  const ended = callStatus === 'missed' || callStatus === 'declined' || callStatus === 'failed';

  const pip = useCallPip({
    active: !ended && connected,
    title: contact.username,
    remoteStream,
    localStream,
    remoteCameraOff,
    isMuted,
    isCameraOn,
    seconds,
    onToggleMute: toggleMute,
    onToggleCamera: toggleCamera,
    onEnd: handleEnd,
  });

  const handleMiniWindow = useCallback(async () => {
    const v = remoteVideoRef.current as any;
    if ((document as any).pictureInPictureElement) {
      try { await (document as any).exitPictureInPicture?.(); } catch { /* ignore */ }
      return;
    }
    // Safari needs the video PiP call inside the tap, before any await.
    if (!pip.docPipSupported && v && typeof v.webkitSetPresentationMode === 'function') {
      try {
        if (typeof v.webkitSupportsPresentationMode !== 'function' || v.webkitSupportsPresentationMode('picture-in-picture')) {
          if (v.webkitPresentationMode !== 'picture-in-picture') {
            v.webkitSetPresentationMode('picture-in-picture');
          }
          // iPhone may ignore PiP from an inline video. If it did not switch,
          // enter fullscreen first and then switch to PiP.
          setTimeout(() => {
            if (v.webkitPresentationMode === 'picture-in-picture') return;
            const startPip = () => {
              try { v.webkitSetPresentationMode('picture-in-picture'); } catch { /* ignore */ }
            };
            v.addEventListener('webkitbeginfullscreen', startPip, { once: true });
            try {
              if (typeof v.webkitEnterFullscreen === 'function') v.webkitEnterFullscreen();
              else startPip();
            } catch { startPip(); }
          }, 350);
          return;
        }
      } catch { /* fall through */ }
    }
    const opened = await pip.openFloat();
    if (opened) return;
    if (!v) return;
    try {
      if (typeof v.requestPictureInPicture === 'function') {
        await v.requestPictureInPicture();
      } else if (typeof v.webkitSetPresentationMode === 'function') {
        v.webkitSetPresentationMode('picture-in-picture');
      }
    } catch { /* ignore */ }
  }, [pip.openFloat, pip.docPipSupported]);

  useEffect(() => {
    resumePlayback();
  }, [resumePlayback]);

  const hideControlsTimeout = useCallback(() => {
    if (controlsTimerRef.current) clearTimeout(controlsTimerRef.current);
    if (connected) {
      controlsTimerRef.current = setTimeout(() => setControlsVisible(false), 4000);
    }
  }, [connected]);

  useEffect(() => { hideControlsTimeout(); return () => { if (controlsTimerRef.current) clearTimeout(controlsTimerRef.current); }; }, [connected, hideControlsTimeout]);

  useEffect(() => {
    if (connected && tapHintRef.current) {
      tapHintRef.current.style.opacity = '1';
      setTimeout(() => { if (tapHintRef.current) tapHintRef.current.style.opacity = '0'; }, 3000);
    }
  }, [connected]);

  
  useEffect(() => {
    const v = localVideoRef.current;
    if (!v || !localStream) return;
    v.srcObject = localStream;
    const updateFrame = () => {
      const vw = v.videoWidth;
      const vh = v.videoHeight;
      if (!vw || !vh) return;
      const dims = vh > vw
        ? { w: Math.max(110, Math.round(220 * vw / vh)), h: 220 }
        : { w: 220, h: Math.max(100, Math.round(220 * vh / vw)) };
      setLocalFrame(prev => (prev.w === dims.w && prev.h === dims.h ? prev : dims));
    };
    v.onloadedmetadata = updateFrame;
    v.onresize = updateFrame;
    updateFrame();
  }, [localStream, isCameraOn]);

  useEffect(() => {
    setLocalPos(getCornerPos(snapCornerRef.current, localFrame.w, localFrame.h));
  }, [localFrame.w, localFrame.h]);
  useEffect(() => {
    const v = remoteVideoRef.current;
    if (v && remoteStream) {
      v.srcObject = remoteStream;
      v.muted = isIOS();
      v.play().catch(() => {});
    }
    const a = remoteAudioRef.current;
    if (a && remoteStream && isIOS()) {
      a.srcObject = new MediaStream(remoteStream.getAudioTracks());
      a.volume = volume;
      a.play().catch(() => {});
    }
  }, [remoteStream]);

  useEffect(() => {
    if (!connected) return;
    const enterPip = () => {
      // Keep auto PiP on during screen share too. The PiP window keeps the
      // remote video and audio alive when the app goes out of view.
      if (pip.floatOpen) return;
      if ((document as any).pictureInPictureElement) return;
      const v = remoteVideoRef.current as any;
      const openNative = async () => {
        if (!v) return false;
        try {
          if (v.paused) { try { await v.play(); } catch { /* ignore */ } }
          if (typeof v.requestPictureInPicture === 'function') {
            await v.requestPictureInPicture();
            return true;
          }
          if (typeof v.webkitSetPresentationMode === 'function') {
            if (typeof v.webkitSupportsPresentationMode !== 'function' || v.webkitSupportsPresentationMode('picture-in-picture')) {
              v.webkitSetPresentationMode('picture-in-picture');
              return true;
            }
          }
        } catch { /* ignore */ }
        return false;
      };
      void openNative().then(ok => {
        if (ok || pip.floatOpen) return;
        // Fallback to the floating window when native PiP is not available.
        if (pip.docPipSupported) void pip.openFloat();
      });
    };
    const exitPip = () => {
      const doc = document as any;
      if (typeof doc.exitPictureInPicture === 'function' && doc.pictureInPictureElement) {
        doc.exitPictureInPicture().catch(() => {});
      }
      if (isIOS()) {
        const v = remoteVideoRef.current as any;
        if (v && typeof v.webkitSetPresentationMode === 'function') {
          v.webkitSetPresentationMode('inline');
        }
      }
    };
    const onVis = () => {
      if (document.visibilityState === 'hidden') enterPip();
      else exitPip();
    };
    window.addEventListener('pagehide', enterPip);
    window.addEventListener('blur', enterPip);
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pageshow', exitPip);
    return () => {
      window.removeEventListener('pagehide', enterPip);
      window.removeEventListener('blur', enterPip);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pageshow', exitPip);
      exitPip();
    };
  }, [connected, pip.floatOpen, pip.docPipSupported, pip.openFloat]);

  // After screen sharing starts, resume call audio so the iOS audio session
  // refresh does not leave the call silent.
  useEffect(() => {
    if (!isScreenSharing || !connected) return;
    resumePlayback();
    const v = remoteVideoRef.current;
    if (v) v.play().catch(() => {});
    const a = remoteAudioRef.current;
    if (a) {
      if (remoteStream) a.srcObject = new MediaStream(remoteStream.getAudioTracks());
      a.volume = volume;
      a.play().catch(() => {});
    }
  }, [isScreenSharing, connected, resumePlayback]);

  // Mute the main video while the floating window plays the same stream so
  // audio does not double up or echo.
  useEffect(() => {
    const v = remoteVideoRef.current;
    if (v) v.muted = isIOS() || pip.floatOpen;
  }, [pip.floatOpen, remoteStream]);

  useEffect(() => {
    const a = remoteAudioRef.current;
    if (a) a.volume = volume;
  }, [volume]);

  // When the app comes back, resume audio and flush stale buffered media so
  // sound does not stay delayed.
  useEffect(() => {
    const resync = () => {
      if (document.visibilityState !== 'visible') return;
      resumePlayback();
      if (pip.floatOpen) return;
      const v = remoteVideoRef.current;
      if (v && remoteStream) {
        try {
          v.srcObject = null;
          v.srcObject = remoteStream;
          v.play().catch(() => {});
        } catch { /* ignore */ }
      }
      const a = remoteAudioRef.current;
      if (a && remoteStream && isIOS()) {
        try {
          a.srcObject = new MediaStream(remoteStream.getAudioTracks());
          a.play().catch(() => {});
        } catch { /* ignore */ }
      }
    };
    document.addEventListener('visibilitychange', resync);
    window.addEventListener('pageshow', resync);
    return () => {
      document.removeEventListener('visibilitychange', resync);
      window.removeEventListener('pageshow', resync);
    };
  }, [remoteStream, pip.floatOpen, resumePlayback]);

  // Keep the remote audio element playing when the app goes out of view on
  // iOS, both in normal calls and during screen share.
  useEffect(() => {
    if (!isIOS()) return;
    const keepAudioPlaying = () => {
      const a = remoteAudioRef.current;
      if (!a) return;
      enableCallAudioSession();
      startIosWakeLock();
      if (remoteStream) {
        const tracks = remoteStream.getAudioTracks();
        const cur = a.srcObject as MediaStream | null;
        if (tracks.length > 0 && (!cur || cur.getAudioTracks()[0] !== tracks[0])) {
          a.srcObject = new MediaStream(tracks);
        }
      }
      a.volume = volume;
      if (a.paused) a.play().catch(() => {});
    };
    const onVis = () => {
      if (document.visibilityState === 'hidden') keepAudioPlaying();
    };
    const onPause = () => { setTimeout(keepAudioPlaying, 150); };
    const a = remoteAudioRef.current;
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', keepAudioPlaying);
    window.addEventListener('echoza-call-audio-kick', keepAudioPlaying as EventListener);
    a?.addEventListener('pause', onPause);
    a?.addEventListener('ended', onPause);
    keepAudioPlaying();
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', keepAudioPlaying);
      window.removeEventListener('echoza-call-audio-kick', keepAudioPlaying as EventListener);
      a?.removeEventListener('pause', onPause);
      a?.removeEventListener('ended', onPause);
    };
  }, [connected, remoteStream, volume]);

  
  useEffect(() => {
    if (!remoteStream) return;
    const videoTracks = remoteStream.getVideoTracks();
    if (videoTracks.length === 0) {
      setRemoteCameraOff(true);
      return;
    }
    const track = videoTracks[0];
    setRemoteCameraOff(!track.enabled);
    const handleMute = () => setRemoteCameraOff(true);
    const handleUnmute = () => setRemoteCameraOff(false);
    const handleEnd = () => setRemoteCameraOff(true);
    track.addEventListener('mute', handleMute);
    track.addEventListener('unmute', handleUnmute);
    track.addEventListener('ended', handleEnd);
    return () => {
      track.removeEventListener('mute', handleMute);
      track.removeEventListener('unmute', handleUnmute);
      track.removeEventListener('ended', handleEnd);
    };
  }, [remoteStream]);

  
  useEffect(() => {
    navigator.mediaDevices.enumerateDevices().then(devices => {
      setAudioInputs(devices.filter(d => d.kind === 'audioinput'));
      setAudioOutputs(devices.filter(d => d.kind === 'audiooutput'));
      const savedMic = localStorage.getItem('echoza-mic');
      const savedSpeaker = localStorage.getItem('echoza-speaker');
      if (savedMic && devices.some(d => d.deviceId === savedMic)) setSelectedMic(savedMic);
      if (savedSpeaker && devices.some(d => d.deviceId === savedSpeaker)) setSelectedSpeaker(savedSpeaker);
    });
  }, []);

  const handleMicChange = useCallback((deviceId: string) => {
    setSelectedMic(deviceId);
    localStorage.setItem('echoza-mic', deviceId);
    switchAudioDevice(deviceId);
  }, [switchAudioDevice]);

  const handleSpeakerChange = useCallback((deviceId: string) => {
    setSelectedSpeaker(deviceId);
    localStorage.setItem('echoza-speaker', deviceId);
    if (remoteVideoRef.current && 'setSinkId' in remoteVideoRef.current) {
      (remoteVideoRef.current as any).setSinkId(deviceId).catch(() => {});
    }
    if (remoteAudioRef.current && 'setSinkId' in remoteAudioRef.current) {
      (remoteAudioRef.current as any).setSinkId(deviceId).catch(() => {});
    }
  }, []);

  const handleVolumeChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const v = parseFloat(e.target.value);
    setVolume(v);
    if (remoteVideoRef.current) remoteVideoRef.current.volume = v;
    if (remoteAudioRef.current) remoteAudioRef.current.volume = v;
    setPlaybackVolume(v);
  }, [setPlaybackVolume]);

  const handlePointerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    dragStartRef.current = { x: e.clientX, y: e.clientY, left: localPos.x, top: localPos.y };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragStartRef.current) return;
    setLocalPos({
      x: dragStartRef.current.left + e.clientX - dragStartRef.current.x,
      y: dragStartRef.current.top + e.clientY - dragStartRef.current.y,
    });
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (!dragStartRef.current) return;
    (e.target as HTMLElement).releasePointerCapture(e.pointerId);
    const corner = nearestCorner(localPos.x, localPos.y, localFrame.w, localFrame.h);
    snapCornerRef.current = corner;
    setLocalPos(getCornerPos(corner, localFrame.w, localFrame.h));
    dragStartRef.current = null;
  };

  const canScreenShare = typeof navigator !== 'undefined'
    && !!navigator.mediaDevices
    && typeof navigator.mediaDevices.getDisplayMedia === 'function';

  return (
    <Overlay onClick={() => { setControlsVisible(true); hideControlsTimeout(); resumePlayback(); }} onTouchStart={() => resumePlayback()}>
      {callStatus === 'ringing' && (
        <CallingOverlay>
          <CameraOffAvatar style={{ marginBottom: 8 }}>
            {[0, 1, 2].map(i => (
              <CameraOffRing key={i} $index={i} $active $level={0.5} />
            ))}
            {contact.avatar ? (
              <CameraOffImg src={contact.avatar} alt={contact.username} />
            ) : (
              <CameraOffInitial>{contact.username[0].toUpperCase()}</CameraOffInitial>
            )}
          </CameraOffAvatar>
          <CallingText>
            {receiverReachable === true
              ? `Ringing ${contact.username}…`
              : receiverReachable === false
                ? `Notifying ${contact.username}…`
                : `Calling ${contact.username}…`}
          </CallingText>
          <CallingTimer>{formatTime(seconds)}</CallingTimer>
        </CallingOverlay>
      )}
      {callStatus === 'missed' && (
        <CallingOverlay>
          <BottomContent>
            <AvatarBottom>
              {contact.avatar ? (
                <AvatarImgBottom src={contact.avatar} alt={contact.username} />
              ) : (
                contact.username[0].toUpperCase()
              )}
            </AvatarBottom>
            <MissedText>{contact.username} is not available</MissedText>
          </BottomContent>
        </CallingOverlay>
      )}
      {callStatus === 'declined' && (
        <CallingOverlay>
          <BottomContent>
            <AvatarBottom>
              {contact.avatar ? (
                <AvatarImgBottom src={contact.avatar} alt={contact.username} />
              ) : (
                contact.username[0].toUpperCase()
              )}
            </AvatarBottom>
            <MissedText>{contact.username} declined</MissedText>
          </BottomContent>
        </CallingOverlay>
      )}
      {callStatus === 'failed' && (
        <CallingOverlay>
          <BottomContent>
            <AvatarBottom>
              {contact.avatar ? (
                <AvatarImgBottom src={contact.avatar} alt={contact.username} />
              ) : (
                contact.username[0].toUpperCase()
              )}
            </AvatarBottom>
            <MissedText>{callError || 'Call failed'}</MissedText>
          </BottomContent>
        </CallingOverlay>
      )}

      {!ended && (
        <>
          <RemoteVideo ref={remoteVideoRef} autoPlay playsInline muted={isIOS()} />
          {isIOS() && <RemoteAudio ref={remoteAudioRef} autoPlay playsInline />}
          {remoteCameraOff && connected && (
            <RemoteAvatarOverlay>
              <CameraOffAvatar>
                {[0, 1, 2].map(i => (
                  <CameraOffRing key={i} $index={i} $active={connected} $level={audioLevel} />
                ))}
                {contact.avatar ? (
                  <CameraOffImg src={contact.avatar} alt={contact.username} />
                ) : (
                  <CameraOffInitial>{contact.username[0].toUpperCase()}</CameraOffInitial>
                )}
              </CameraOffAvatar>
              <CameraOffLabel>Camera off</CameraOffLabel>
            </RemoteAvatarOverlay>
          )}
        </>
      )}

      {!ended && isCameraOn && localStream && localStream.getVideoTracks().length > 0 && (
        <    LocalVideo
          key={`local-vid-${cameraToggleKey}`}
          ref={localVideoRef}
          autoPlay playsInline muted
          $x={localPos.x} $y={localPos.y}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          style={{ touchAction: 'none', width: localFrame.w, height: localFrame.h }}
        />
      )}

      {!ended && (
        <TopStatusBar $visible={controlsVisible && connected}>
          <StatusPill>
            <StatusDot $connected={connected} />
            <StatusName>{contact.username}</StatusName>
            <StatusTimer>{formatTime(seconds)}</StatusTimer>
          </StatusPill>
        </TopStatusBar>
      )}

      {callError && connected && (
        <ErrorPill>{callError}</ErrorPill>
      )}

      {!ended && <div ref={tapHintRef}><TapHint>Tap anywhere for controls</TapHint></div>}

      {!ended && (
        <BottomControlsBar $visible={controlsVisible}>
          <CtrlBtn $active={!isMuted} onClick={e => { e.stopPropagation(); toggleMute(); }}>
            {isMuted ? <FiMicOff /> : <FiMic />}
          </CtrlBtn>
          <CtrlBtn $active={isCameraOn} style={{ opacity: isScreenSharing ? 0.4 : 1 }} onClick={e => { e.stopPropagation(); if (!isScreenSharing) toggleCamera(); }}>
            {isCameraOn ? <FiCamera /> : <FiCameraOff />}
          </CtrlBtn>
          {connected && canScreenShare && localStream && localStream.getVideoTracks().length > 0 && (
            <CtrlBtn $active={isScreenSharing} onClick={e => { e.stopPropagation(); toggleScreenShare(); }}>
              <FiMonitor />
            </CtrlBtn>
          )}
          <CtrlBtn $active style={{ opacity: isScreenSharing ? 0.4 : 1 }} onClick={e => { e.stopPropagation(); if (!isScreenSharing) flipCamera(); }}>
            <svg xmlns="http://www.w3.org/2000/svg" height="25px" viewBox="0 -960 960 960" width="25px" fill="currentColor"><path d="M480-240q79 0 136-53.5T678-426l30 28 42-42-100-100-100 100 42 42 26-26q-6 53-45 88.5T480-300q-13 0-25.5-2.5T430-310l-44 44q22 12 45.5 19t48.5 7ZM310-340l100-100-42-42-26 26q6-53 45-88.5t93-35.5q13 0 25.5 2.5T530-570l44-44q-22-12-45.5-19t-48.5-7q-79 0-136 53.5T282-454l-30-28-42 42 100 100ZM160-120q-33 0-56.5-23.5T80-200v-480q0-33 23.5-56.5T160-760h126l74-80h240l74 80h126q33 0 56.5 23.5T880-680v480q0 33-23.5 56.5T800-120H160Zm0-80h640v-480H638l-73-80H395l-73 80H160v480Zm320-240Z"/></svg>
          </CtrlBtn>
          {pip.canPip && connected && (
            <CtrlBtn $bg="rgba(255,255,255,0.15)" title="Floating call window" onClick={e => { e.stopPropagation(); handleMiniWindow(); }}>
              <svg xmlns="http://www.w3.org/2000/svg" height="22px" viewBox="0 0 24 24" width="22px" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="4" width="20" height="16" rx="2" /><rect x="12" y="11" width="7" height="6" rx="1" fill="currentColor" stroke="none" /></svg>
            </CtrlBtn>
          )}
          <CtrlBtn $bg="rgba(255,255,255,0.15)" onClick={e => { e.stopPropagation(); setShowSettings(true); }}>
            <FiSettings />
          </CtrlBtn>
          <EndCallBtn onClick={e => { e.stopPropagation(); handleEnd(); }}>
            <FiX />
          </EndCallBtn>
        </BottomControlsBar>
      )}

      {showSettings && (
        <SettingsPanel onClick={e => e.stopPropagation()}>
          <CloseBtn onClick={() => setShowSettings(false)}><FiX /></CloseBtn>
          <SettingsTitle>Audio Settings</SettingsTitle>
          <SettingRow>
            <SettingLabel>Microphone</SettingLabel>
            <Select value={selectedMic} onChange={e => handleMicChange(e.target.value)}>
              {audioInputs.map(d => (
                <option key={d.deviceId} value={d.deviceId}>{d.label || `Mic ${d.deviceId.slice(0, 8)}`}</option>
              ))}
            </Select>
          </SettingRow>
          <SettingRow>
            <SettingLabel>Speaker</SettingLabel>
            <Select value={selectedSpeaker} onChange={e => handleSpeakerChange(e.target.value)}>
              {audioOutputs.map(d => (
                <option key={d.deviceId} value={d.deviceId}>{d.label || `Speaker ${d.deviceId.slice(0, 8)}`}</option>
              ))}
            </Select>
          </SettingRow>
          <SettingRow>
            <SettingLabel>Volume</SettingLabel>
            <VolumeSlider type="range" min="0" max="1" step="0.05" value={volume} onChange={handleVolumeChange} />
          </SettingRow>
        </SettingsPanel>
      )}
    </Overlay>
  );
}
