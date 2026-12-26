import { useState, useEffect, useRef, useCallback } from 'react';
import styled, { keyframes } from 'styled-components';
import { Socket } from 'socket.io-client';
import { FiMic, FiMicOff, FiCamera, FiCameraOff, FiX, FiUsers } from 'react-icons/fi';
import { useGroupCall, GroupMember } from '../../../utils/useGroupCall';
import { isIOS } from '../../../utils/iosCapability';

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

const TopBar = styled.div`
  position: relative;
  z-index: 10;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 52px 20px 14px;
  background: linear-gradient(180deg, rgba(0,0,0,0.5) 0%, transparent 100%);
`;

const GroupPill = styled.div`
  background: rgba(0,0,0,0.5);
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

const PillDot = styled.span<{ $connected: boolean }>`
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: ${({ $connected }) => $connected ? '#34c759' : '#ff9f0a'};
  display: inline-block;
`;

const PillTimer = styled.span`
  color: rgba(255,255,255,0.8);
  font-size: 14px;
  font-weight: 400;
  font-variant-numeric: tabular-nums;
`;

const Grid = styled.div`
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
  border: 1px solid rgba(255,255,255,0.08);
`;

const TileVideo = styled.video`
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  background: #1a1a1a;
`;

const TileAvatar = styled.div`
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

const TileName = styled.p`
  color: rgba(255,255,255,0.75);
  font-size: 12px;
  font-weight: 500;
  margin: 0;
  text-align: center;
  max-width: 120px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const TileState = styled.p`
  color: rgba(255,255,255,0.45);
  font-size: 11px;
  margin: 0;
`;

const ConnectedBadge = styled.div`
  position: absolute;
  top: 8px;
  right: 8px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: #34c759;
  border: 2px solid rgba(0,0,0,0.4);
  z-index: 3;
`;

const LocalTile = styled(Tile)`
  border: 2px solid rgba(79, 70, 229, 0.4);
`;

const LocalLabel = styled.span`
  position: absolute;
  bottom: 6px;
  left: 8px;
  color: rgba(255,255,255,0.7);
  font-size: 11px;
  font-weight: 500;
  z-index: 3;
  text-shadow: 0 1px 3px rgba(0,0,0,0.8);
`;

const BottomControls = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 20px;
  padding: 18px 20px 48px;
  background: linear-gradient(0deg, rgba(0,0,0,0.6) 0%, transparent 100%);
  z-index: 10;
`;

const CtrlBtn = styled.button<{ $active?: boolean; $bg?: string }>`
  width: 50px;
  height: 50px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 20px;
  transition: all 0.15s ease;
  background: ${({ $active, $bg }) =>
    $bg ? $bg :
    $active ? '#34c759' : 'rgba(255,255,255,0.15)'};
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

const CenterOverlay = styled.div`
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

const CenterText = styled.p`
  color: #fff;
  font-size: 20px;
  font-weight: 500;
  margin: 0;
`;

const CenterSub = styled.p`
  color: rgba(255,255,255,0.6);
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
  box-shadow: 0 4px 16px rgba(0,0,0,0.4);
  max-width: 80%;
  text-align: center;
`;

interface GroupCallUIProps {
  group: { id: string; name: string };
  members: GroupMember[];
  socket: Socket | null;
  user: { id: string; username: string } | null;
  direction: 'outgoing' | 'incoming';
  initialSdp?: string;
  initialCandidates?: RTCIceCandidateInit[];
  initiatorId?: string;
  type: 'audio' | 'video';
  onEnd: () => void;
}

export default function GroupCallUI({
  group, members, socket, user, direction,
  initialSdp, initialCandidates, initiatorId, type, onEnd,
}: GroupCallUIProps) {
  const {
    localStream, remoteStreams, connectedPeers, isMuted, isCameraOn,
    callStatus, callError, seconds, toggleMute, toggleCamera, flipCamera, handleEnd, formatTime,
  } = useGroupCall({
    socket, group, members, user, direction,
    initialSdp, initialCandidates, initiatorId, type, onEnd,
  });

  const localVideoRef = useRef<HTMLVideoElement>(null);
  const videoRefs = useRef<Record<string, HTMLVideoElement | null>>({});

  useEffect(() => {
    if (localVideoRef.current && localStream) localVideoRef.current.srcObject = localStream;
  }, [localStream]);

  useEffect(() => {
    if (type !== 'video') return;
    const enterPip = () => {
      if ((document as any).pictureInPictureElement) return;
      for (const el of Object.values(videoRefs.current)) {
        const v = el as any;
        if (!v) continue;
        try {
          if (typeof v.requestPictureInPicture === 'function') {
            v.requestPictureInPicture().catch(() => {});
            return;
          }
          if (typeof v.webkitSetPresentationMode === 'function') {
            v.webkitSetPresentationMode('picture-in-picture');
            return;
          }
        } catch { /* ignore */ }
      }
    };
    const exitPip = () => {
      const doc = document as any;
      if (typeof doc.exitPictureInPicture === 'function' && doc.pictureInPictureElement) {
        doc.exitPictureInPicture().catch(() => {});
      }
      if (isIOS()) {
        for (const el of Object.values(videoRefs.current)) {
          const v = el as any;
          if (v && typeof v.webkitSetPresentationMode === 'function') {
            v.webkitSetPresentationMode('inline');
          }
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
  }, [type]);

  useEffect(() => {
    const ids = new Set<string>();
    for (const member of members) {
      if (member.id !== user?.id && remoteStreams[member.id]) ids.add(member.id);
    }
    for (const id of ids) {
      const el = videoRefs.current[id];
      if (el) {
        el.srcObject = remoteStreams[id];
        el.play().catch(() => {});
      }
    }
  }, [remoteStreams, members, user?.id]);

  const ended = callStatus === 'missed' || callStatus === 'declined' || callStatus === 'failed';
  const anyConnected = connectedPeers.size > 0;

  return (
    <Overlay>
      <TopBar>
        <GroupPill>
          <GroupIcon><FiUsers /></GroupIcon>
          <PillDot $connected={anyConnected} />
          <span>{group.name}</span>
          <PillTimer>{formatTime(seconds)}</PillTimer>
        </GroupPill>
      </TopBar>

      <Grid>
        {localStream && type === 'video' && (
          <LocalTile>
            <LocalVideo
              ref={localVideoRef}
              autoPlay playsInline muted
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain', background: '#1a1a1a' }}
            />
            <LocalLabel>You{isMuted ? ' · muted' : ''}{!isCameraOn ? ' · cam off' : ''}</LocalLabel>
          </LocalTile>
        )}
        {localStream && type === 'audio' && user && (
          <LocalTile>
            <TileAvatar>
              <AvatarCircle>{user.username[0]?.toUpperCase()}</AvatarCircle>
              <TileName>You{isMuted ? ' · muted' : ''}</TileName>
            </TileAvatar>
            <LocalLabel>You</LocalLabel>
          </LocalTile>
        )}
        {members.filter(m => m.id !== user?.id).map(member => {
          const stream = remoteStreams[member.id];
          const hasVideo = !!stream && stream.getVideoTracks().some(t => t.enabled && t.readyState === 'live');
          const connected = connectedPeers.has(member.id);
          return (
            <Tile key={member.id}>
              {stream && hasVideo ? (
                <TileVideo
                  ref={el => { videoRefs.current[member.id] = el; }}
                  autoPlay playsInline
                />
              ) : (
                <TileAvatar>
                  <AvatarCircle>
                    {member.avatar ? <AvatarImg src={member.avatar} alt={member.username} /> : member.username[0]?.toUpperCase()}
                  </AvatarCircle>
                  <TileName>{member.username}</TileName>
                  <TileState>{connected ? (hasVideo ? '' : 'Audio only') : (direction === 'outgoing' ? 'Ringing…' : 'Waiting…')}</TileState>
                </TileAvatar>
              )}
              {!stream && connected && (
                <TileName style={{ position: 'absolute', bottom: 6, left: 0, right: 0 }}>{member.username}</TileName>
              )}
              {connected && <ConnectedBadge />}
            </Tile>
          );
        })}
      </Grid>

      {callStatus === 'ringing' && direction === 'outgoing' && (
        <CenterOverlay>
          <CenterText>Calling {group.name}…</CenterText>
          <CenterSub>{members.filter(m => m.id !== user?.id).length} members</CenterSub>
        </CenterOverlay>
      )}
      {callStatus === 'missed' && (
        <CenterOverlay>
          <CenterText>No one answered</CenterText>
        </CenterOverlay>
      )}
      {callStatus === 'declined' && (
        <CenterOverlay>
          <CenterText>Call ended</CenterText>
        </CenterOverlay>
      )}
      {callStatus === 'failed' && (
        <CenterOverlay>
          <CenterText>{callError || 'Call failed'}</CenterText>
        </CenterOverlay>
      )}

      {callError && anyConnected && <ErrorPill>{callError}</ErrorPill>}

      {!ended && type === 'video' && (
        <BottomControls>
          <CtrlBtn $active={!isMuted} onClick={toggleMute}>
            {isMuted ? <FiMicOff /> : <FiMic />}
          </CtrlBtn>
          <CtrlBtn $active={isCameraOn} onClick={toggleCamera}>
            {isCameraOn ? <FiCamera /> : <FiCameraOff />}
          </CtrlBtn>
          <CtrlBtn $active onClick={flipCamera}>
            <svg xmlns="http://www.w3.org/2000/svg" height="25px" viewBox="0 -960 960 960" width="25px" fill="currentColor"><path d="M480-240q79 0 136-53.5T678-426l30 28 42-42-100-100-100 100 42 42 26-26q-6 53-45 88.5T480-300q-13 0-25.5-2.5T430-310l-44 44q22 12 45.5 19t48.5 7ZM310-340l100-100-42-42-26 26q6-53 45-88.5t93-35.5q13 0 25.5 2.5T530-570l44-44q-22-12-45.5-19t-48.5-7q-79 0-136 53.5T282-454l-30-28-42 42 100 100ZM160-120q-33 0-56.5-23.5T80-200v-480q0-33 23.5-56.5T160-760h126l74-80h240l74 80h126q33 0 56.5 23.5T880-680v480q0 33-23.5 56.5T800-120H160Zm0-80h640v-480H638l-73-80H395l-73 80H160v480Zm320-240Z"/></svg>
          </CtrlBtn>
          <EndCallBtn onClick={handleEnd}>
            <FiX />
          </EndCallBtn>
        </BottomControls>
      )}
      {!ended && type === 'audio' && (
        <BottomControls>
          <CtrlBtn $active={!isMuted} onClick={toggleMute}>
            {isMuted ? <FiMicOff /> : <FiMic />}
          </CtrlBtn>
          <EndCallBtn onClick={handleEnd}>
            <FiX />
          </EndCallBtn>
        </BottomControls>
      )}
      {ended && (
        <BottomControls>
          <EndCallBtn onClick={onEnd}>
            <FiX />
          </EndCallBtn>
        </BottomControls>
      )}
    </Overlay>
  );
}

const LocalVideo = styled.video``;