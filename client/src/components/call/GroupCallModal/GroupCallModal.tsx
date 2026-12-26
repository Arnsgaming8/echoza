import { useEffect, useRef } from 'react';
import styled, { keyframes } from 'styled-components';
import { Socket } from 'socket.io-client';
import { FiMic, FiMicOff, FiVideo, FiVideoOff, FiUsers, FiX } from 'react-icons/fi';
import { useGroupCall, GroupCallMember } from '../../../utils/useGroupCall';
import { isIOS } from '../../../utils/iosCapability';

interface GroupCallModalProps {
  group: { id: string; name: string };
  members: GroupCallMember[];
  socket: Socket | null;
  user: { id: string; username: string; avatar?: string } | null;
  direction: 'outgoing' | 'incoming';
  initialSdp?: string;
  initialCandidates?: RTCIceCandidateInit[];
  initiatorId?: string;
  type: 'audio' | 'video';
  onEnd: () => void;
}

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

const Header = styled.div`
  position: relative;
  z-index: 10;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 52px 20px 14px;
  background: linear-gradient(180deg, rgba(0, 0, 0, 0.5) 0%, transparent 100%);
`;

const HeaderPill = styled.div`
  background: rgba(0, 0, 0, 0.5);
  backdrop-filter: blur(12px);
  border-radius: 24px;
  padding: 8px 20px;
  display: flex;
  align-items: center;
  gap: 10px;
  color: #fff;
  font-weight: 600;
  font-size: 16px;
`;

const GroupIcon = styled.span`
  display: inline-flex;
  color: #a5b4fc;
  font-size: 16px;
`;

const StatusDot = styled.span<{ $connected: boolean }>`
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: ${({ $connected }) => ($connected ? '#34c759' : '#ff9f0a')};
  display: inline-block;
`;

const Timer = styled.span`
  color: rgba(255, 255, 255, 0.8);
  font-size: 14px;
  font-weight: 400;
  font-variant-numeric: tabular-nums;
`;

const Stage = styled.div`
  flex: 1;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: 8px;
  padding: 8px 12px;
  align-content: start;
  overflow-y: auto;
`;

const Tile = styled.div`
  position: relative;
  aspect-ratio: 3 / 4;
  border-radius: 16px;
  overflow: hidden;
  background: #1a1a1a;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid rgba(255, 255, 255, 0.08);
`;

const Video = styled.video`
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  background: #1a1a1a;
`;

const AvatarWrap = styled.div`
  position: relative;
  z-index: 2;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
`;

const AvatarCircle = styled.div`
  width: 64px;
  height: 64px;
  border-radius: 50%;
  background: linear-gradient(135deg, #4f46e5, #7c3aed);
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  font-size: 24px;
  font-weight: 600;
  color: white;
`;

const AvatarImg = styled.img`
  width: 100%;
  height: 100%;
  object-fit: cover;
`;

const Name = styled.p`
  color: rgba(255, 255, 255, 0.75);
  font-size: 12px;
  font-weight: 500;
  margin: 0;
  text-align: center;
  max-width: 120px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const PeerStatus = styled.p`
  color: rgba(255, 255, 255, 0.45);
  font-size: 11px;
  margin: 0;
`;

const OnlineDot = styled.div`
  position: absolute;
  top: 8px;
  right: 8px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: #34c759;
  border: 2px solid rgba(0, 0, 0, 0.4);
  z-index: 3;
`;

const LocalTile = styled(Tile)`
  border: 2px solid rgba(79, 70, 229, 0.4);
`;

const LocalLabel = styled.span`
  position: absolute;
  bottom: 6px;
  left: 8px;
  color: rgba(255, 255, 255, 0.7);
  font-size: 11px;
  font-weight: 500;
  z-index: 3;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.8);
`;

const StatusOverlay = styled.div`
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.7);
  z-index: 8;
  gap: 12px;
`;

const OverlayTitle = styled.p`
  color: #fff;
  font-size: 20px;
  font-weight: 500;
  margin: 0;
`;

const OverlaySub = styled.p`
  color: rgba(255, 255, 255, 0.6);
  font-size: 15px;
  font-weight: 400;
  margin: 0;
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
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.4);
  max-width: 80%;
  text-align: center;
`;

const Controls = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 20px;
  padding: 18px 20px 48px;
  background: linear-gradient(0deg, rgba(0, 0, 0, 0.6) 0%, transparent 100%);
  z-index: 10;
`;

const CtrlBtn = styled.button<{ $active?: boolean }>`
  width: 50px;
  height: 50px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 20px;
  transition: all 0.15s ease;
  background: ${({ $active }) => ($active ? '#34c759' : 'rgba(255, 255, 255, 0.15)')};
  color: white;
  &:hover { transform: scale(1.08); }
  &:active { transform: scale(0.92); }
`;

const EndBtn = styled.button`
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

export default function GroupCallModal({
  group,
  members,
  socket,
  user,
  direction,
  initialSdp,
  initialCandidates,
  initiatorId,
  type,
  onEnd,
}: GroupCallModalProps) {
  const {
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
  } = useGroupCall({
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
  });

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRefs = useRef<Record<string, HTMLVideoElement | null>>({});

  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream]);

  useEffect(() => {
    if (type !== 'video') return;
    const enterPip = () => {
      if (document.pictureInPictureElement) return;
      for (const video of Object.values(remoteVideoRefs.current)) {
        if (!video) continue;
        try {
          if (typeof video.requestPictureInPicture === 'function') {
            video.requestPictureInPicture().catch(() => {});
            return;
          }
          if (typeof (video as any).webkitSetPresentationMode === 'function') {
            (video as any).webkitSetPresentationMode('picture-in-picture');
            return;
          }
        } catch {}
      }
    };
    const exitPip = () => {
      try {
        if (typeof document.exitPictureInPicture === 'function' && document.pictureInPictureElement) {
          document.exitPictureInPicture().catch(() => {});
        }
      } catch {}
      if (isIOS()) {
        for (const video of Object.values(remoteVideoRefs.current)) {
          if (video && typeof (video as any).webkitSetPresentationMode === 'function') {
            (video as any).webkitSetPresentationMode('inline');
          }
        }
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') enterPip();
      else exitPip();
    };
    window.addEventListener('pagehide', enterPip);
    window.addEventListener('blur', enterPip);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pageshow', exitPip);
    return () => {
      window.removeEventListener('pagehide', enterPip);
      window.removeEventListener('blur', enterPip);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pageshow', exitPip);
      exitPip();
    };
  }, [type]);

  useEffect(() => {
    const remoteMembers = new Set<string>();
    for (const member of members) {
      if (member.id !== user?.id && remoteStreams[member.id]) remoteMembers.add(member.id);
    }
    for (const peerId of remoteMembers) {
      const video = remoteVideoRefs.current[peerId];
      if (video) {
        video.srcObject = remoteStreams[peerId];
        video.play().catch(() => {});
      }
    }
  }, [remoteStreams, members, user?.id]);

  const isEnded = callStatus === 'missed' || callStatus === 'declined' || callStatus === 'failed';
  const hasConnected = connectedPeers.size > 0;

  return (
    <Overlay>
      <Header>
        <HeaderPill>
          <GroupIcon><FiUsers /></GroupIcon>
          <StatusDot $connected={hasConnected} />
          <span>{group.name}</span>
          <Timer>{formatTime(seconds)}</Timer>
        </HeaderPill>
      </Header>

      <Stage>
        {localStream && type === 'video' && (
          <LocalTile>
            <Video
              ref={localVideoRef}
              autoPlay
              playsInline
              muted
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain', background: '#1a1a1a' }}
            />
            <LocalLabel>
              You{isMuted ? ' · muted' : ''}{isCameraOn ? '' : ' · cam off'}
            </LocalLabel>
          </LocalTile>
        )}
        {localStream && type === 'audio' && user && (
          <LocalTile>
            <AvatarWrap>
              <AvatarCircle>{user.username[0]?.toUpperCase()}</AvatarCircle>
              <Name>You{isMuted ? ' · muted' : ''}</Name>
            </AvatarWrap>
            <LocalLabel>You</LocalLabel>
          </LocalTile>
        )}
        {members.filter((member) => member.id !== user?.id).map((member) => {
          const stream = remoteStreams[member.id];
          const hasLiveVideo = !!stream && stream.getVideoTracks().some((track) => track.enabled && track.readyState === 'live');
          const connected = connectedPeers.has(member.id);
          return (
            <Tile key={member.id}>
              {stream && (
                <Video
                  ref={(el) => { remoteVideoRefs.current[member.id] = el; }}
                  autoPlay
                  playsInline
                  style={hasLiveVideo ? undefined : { opacity: 0 }}
                />
              )}
              {!hasLiveVideo && (
                <AvatarWrap>
                  <AvatarCircle>
                    {member.avatar ? <AvatarImg src={member.avatar} alt={member.username} /> : member.username[0]?.toUpperCase()}
                  </AvatarCircle>
                  <Name>{member.username}</Name>
                  <PeerStatus>
                    {connected ? (hasLiveVideo ? '' : 'Audio only') : direction === 'outgoing' ? 'Ringing…' : 'Waiting…'}
                  </PeerStatus>
                </AvatarWrap>
              )}
              {!stream && connected && (
                <Name style={{ position: 'absolute', bottom: 6, left: 0, right: 0 }}>{member.username}</Name>
              )}
              {connected && <OnlineDot />}
            </Tile>
          );
        })}
      </Stage>

      {callStatus === 'ringing' && direction === 'outgoing' && (
        <StatusOverlay>
          <OverlayTitle>Calling {group.name}…</OverlayTitle>
          <OverlaySub>{members.filter((member) => member.id !== user?.id).length} members</OverlaySub>
        </StatusOverlay>
      )}
      {callStatus === 'missed' && (
        <StatusOverlay>
          <OverlayTitle>No one answered</OverlayTitle>
        </StatusOverlay>
      )}
      {callStatus === 'declined' && (
        <StatusOverlay>
          <OverlayTitle>Call ended</OverlayTitle>
        </StatusOverlay>
      )}
      {callStatus === 'failed' && (
        <StatusOverlay>
          <OverlayTitle>{callError || 'Call failed'}</OverlayTitle>
        </StatusOverlay>
      )}
      {callError && hasConnected && <ErrorPill>{callError}</ErrorPill>}

      {!isEnded && type === 'video' && (
        <Controls>
          <CtrlBtn $active={!isMuted} onClick={toggleMute}>
            {isMuted ? <FiMicOff /> : <FiMic />}
          </CtrlBtn>
          <CtrlBtn $active={isCameraOn} onClick={toggleCamera}>
            {isCameraOn ? <FiVideo /> : <FiVideoOff />}
          </CtrlBtn>
          <CtrlBtn $active onClick={flipCamera}>
            <svg xmlns="http://www.w3.org/2000/svg" height="25px" viewBox="0 -960 960 960" width="25px" fill="currentColor">
              <path d="M480-240q79 0 136-53.5T678-426l30 28 42-42-100-100-100 100 42 42 26-26q-6 53-45 88.5T480-300q-13 0-25.5-2.5T430-310l-44 44q22 12 45.5 19t48.5 7ZM310-340l100-100-42-42-26 26q6-53 45-88.5t93-35.5q13 0 25.5 2.5T530-570l44-44q-22-12-45.5-19t-48.5-7q-79 0-136 53.5T282-454l-30-28-42 42 100 100ZM160-120q-33 0-56.5-23.5T80-200v-480q0-33 23.5-56.5T160-760h126l74-80h240l74 80h126q33 0 56.5 23.5T880-680v480q0 33-23.5 56.5T800-120H160Zm0-80h640v-480H638l-73-80H395l-73 80H160v480Zm320-240Z" />
            </svg>
          </CtrlBtn>
          <EndBtn onClick={handleEnd}><FiX /></EndBtn>
        </Controls>
      )}
      {!isEnded && type === 'audio' && (
        <Controls>
          <CtrlBtn $active={!isMuted} onClick={toggleMute}>
            {isMuted ? <FiMicOff /> : <FiMic />}
          </CtrlBtn>
          <EndBtn onClick={handleEnd}><FiX /></EndBtn>
        </Controls>
      )}
      {isEnded && (
        <Controls>
          <EndBtn onClick={onEnd}><FiX /></EndBtn>
        </Controls>
      )}
    </Overlay>
  );
}
