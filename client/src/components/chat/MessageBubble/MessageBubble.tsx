import React, { useState, useCallback } from 'react';
import styled from 'styled-components';
import { useAuth } from '../../../contexts/AuthContext';
import { apiUrl } from '../../../utils/api';
import { FiFile, FiImage, FiVideo, FiPhone, FiDownload, FiCheckCircle, FiCircle, FiClock, FiRotateCcw } from 'react-icons/fi';
import { VerifiedBadge } from '../../common';
import ImageGallery from './ImageGallery';

interface Attachment {
  name: string;
  type: 'image' | 'video' | 'audio' | 'file';
  mime: string;
  size: number;
  data?: string;
  url?: string;
}

interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  senderUsername?: string;
  content: string;
  attachments?: Attachment[];
  read: boolean;
  createdAt: string;
  isGroup?: boolean;
}

interface MessageBubbleProps {
  message: Message;
  showSenderName?: boolean;
  deleteMode?: boolean;
  isSelected?: boolean;
  onToggleSelect?: (messageId: string) => void;
}

function pigmentFor(seed?: string): string {
  if (!seed) return '#B3341C';
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) % 9973;
  const palette = ['#B3341C', '#2E6B5E', '#2F4A7A', '#8A5A1B', '#6B3F6E', '#2B6577', '#7A3B2E'];
  return palette[hash % palette.length];
}

const Wrapper = styled.div<{ $isSent: boolean }>`
  display: flex;
  justify-content: ${({ $isSent }) => ($isSent ? 'flex-end' : 'flex-start')};
  animation: fadeIn 0.24s ease;
  margin-bottom: 14px;
  align-items: flex-start;
  gap: 8px;
`;

const BubbleWrapper = styled.div<{ $isSent: boolean }>`
  max-width: 68%;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: ${({ $isSent }) => ($isSent ? 'flex-end' : 'flex-start')};

  @media (max-width: 768px) {
    max-width: 84%;
  }
`;

const SenderName = styled.span<{ $pigment: string }>`
  font-family: ${({ theme }) => theme.font.display};
  font-size: 14px;
  font-weight: 400;
  letter-spacing: 0.4px;
  color: ${({ $pigment }) => $pigment};
  margin-bottom: 3px;
  margin-left: 2px;
  display: inline-flex;
  align-items: center;
`;

const Bubble = styled.div<{ $isSent: boolean; $pigment: string }>`
  font-family: ${({ theme }) => theme.font.nunito};
  padding: 11px 15px;
  border: 1.5px solid ${({ theme }) => theme.colors.border};
  border-radius: ${({ theme }) => theme.radius.sm};
  background: ${({ theme }) => theme.colors.bg.card};
  color: ${({ theme }) => theme.colors.text.primary};
  border-left-width: ${({ $isSent }) => ($isSent ? '1.5px' : '4px')};
  border-right-width: ${({ $isSent }) => ($isSent ? '4px' : '1.5px')};
  border-left-color: ${({ $isSent, $pigment, theme }) => ($isSent ? theme.colors.border : $pigment)};
  border-right-color: ${({ $isSent, $pigment, theme }) => ($isSent ? $pigment : theme.colors.border)};
  box-shadow: ${({ theme }) => theme.shadow.sm};
  word-wrap: break-word;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
  font-size: 16px;
  line-height: 1.5;
  position: relative;
  min-width: 0;
  max-width: 100%;

  a {
    color: ${({ theme }) => theme.colors.primary.echoBlue};
    text-decoration: underline;
    text-underline-offset: 2px;
  }
`;

const AttachmentGrid = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 8px;
`;

const ImageAtt = styled.img`
  max-width: 100%;
  max-height: 200px;
  border-radius: ${({ theme }) => theme.radius.sm};
  border: 1px solid ${({ theme }) => theme.colors.border};
  cursor: pointer;
  object-fit: cover;
  display: block;
`;

const ImageWrap = styled.div`
  position: relative;
  display: inline-block;
  line-height: 0;
`;

const ImageCountBadge = styled.span`
  position: absolute;
  top: 8px;
  right: 8px;
  z-index: 2;
  background: ${({ theme }) => theme.colors.primary.echoBlue};
  color: ${({ theme }) => theme.colors.primary.softWhite};
  font-size: 11px;
  font-weight: 700;
  min-width: 22px;
  height: 20px;
  border-radius: ${({ theme }) => theme.radius.sm};
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 4px;
  pointer-events: none;
  border: 1px solid ${({ theme }) => theme.colors.border};
`;

const FileAtt = styled.a`
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: ${({ theme }) => theme.radius.sm};
  border: 1px solid ${({ theme }) => theme.colors.border};
  background: ${({ theme }) => theme.colors.bg.hover};
  color: inherit;
  text-decoration: none;
  transition: opacity 0.2s;

  &:hover {
    opacity: 0.8;
  }
`;

const FileIconWrap = styled.div`
  font-size: 20px;
  display: flex;
  color: ${({ theme }) => theme.colors.primary.echoBlue};
`;

const FileInfo = styled.div`
  min-width: 0;
`;

const FileName = styled.div`
  font-size: ${({ theme }) => theme.font.size.sm};
  font-weight: ${({ theme }) => theme.font.weight.medium};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

const FileSize = styled.div`
  font-size: 11px;
  opacity: 0.7;
`;

const BubbleText = styled.div``;

const MissedBubble = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 4px 0;
`;

const MissedIcon = styled.div`
  font-size: 24px;
  color: ${({ theme }) => theme.colors.primary.echoBlue};
`;

const MissedLabel = styled.div`
  font-family: ${({ theme }) => theme.font.display};
  font-size: 16px;
  letter-spacing: 0.4px;
  text-align: center;
  opacity: 0.85;
`;

const MetaRow = styled.div<{ $isSent: boolean }>`
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 5px;
  justify-content: ${({ $isSent }) => ($isSent ? 'flex-end' : 'flex-start')};
  padding: 0 2px;
`;

const Time = styled.span`
  font-size: 10px;
  letter-spacing: 0.7px;
  text-transform: uppercase;
  color: ${({ theme }) => theme.colors.secondary.warmGray};
`;

const ReadLabel = styled.span<{ $read: boolean }>`
  display: inline-flex;
  align-items: center;
  font-size: 10px;
  letter-spacing: 0.7px;
  text-transform: uppercase;
  font-weight: ${({ theme }) => theme.font.weight.semibold};
  color: ${({ $read, theme }) =>
    $read ? theme.colors.secondary.mintGlow : theme.colors.secondary.warmGray};
`;

const AudioPlayer = styled.audio`
  max-width: 100%;
  height: 40px;
  border-radius: ${({ theme }) => theme.radius.sm};
  background: ${({ theme }) => theme.colors.bg.card};
  color-scheme: ${({ theme }) => (theme.mode === 'dark' ? 'dark' : 'light')};

  &::-webkit-media-controls-enclosure {
    background: ${({ theme }) => theme.colors.bg.card};
  }

  &::-webkit-media-controls-panel {
    background: transparent;
  }

  &::-webkit-media-controls-current-time-display,
  &::-webkit-media-controls-time-remaining-display {
    font-family: ${({ theme }) => theme.font.nunito};
    font-weight: 600;
    color: ${({ theme }) => theme.colors.text.primary};
    text-shadow: none;
    opacity: 1;
  }
`;

const Checkbox = styled.button`
  width: 22px;
  height: 22px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: ${({ theme }) => theme.radius.sm};
  border: 1.5px solid ${({ theme }) => theme.colors.border};
  background: ${({ theme }) => theme.colors.bg.card};
  color: ${({ theme }) => theme.colors.primary.echoBlue};
  font-size: 15px;
  flex-shrink: 0;
  margin-top: 6px;
`;

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function attIcon(type: string) {
  switch (type) {
    case 'image': return <FiImage />;
    case 'video': return <FiVideo />;
    default: return <FiFile />;
  }
}

function attSrc(att: Attachment): string {
  return att.url ? apiUrl(att.url) : att.data || '';
}

function linkify(text: string) {
  const urlRegex = /(https?:\/\/[^\s<]+|[a-z0-9][a-z0-9.-]*\.[a-z]{2,}(?:\/[^\s<]*)?)/gi;
  const parts: (string | React.ReactNode)[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = urlRegex.exec(text)) !== null) {
    if (match.index > lastIndex) parts.push(text.slice(lastIndex, match.index));
    let url = match[0];
    if (!/^https?:\/\//i.test(url)) url = 'http://' + url;
    parts.push(<a key={match.index} href={url} target="_blank" rel="noopener noreferrer">{match[0]}</a>);
    lastIndex = urlRegex.lastIndex;
  }
  if (lastIndex < text.length) parts.push(text.slice(lastIndex));
  return parts.length ? parts : text;
}

export default function MessageBubble({ message, showSenderName, deleteMode, isSelected, onToggleSelect }: MessageBubbleProps) {
  const { user } = useAuth();
  const isSent = message.senderId === user?.id;
  const pigment = pigmentFor(message.senderUsername || message.senderId);
  const [galleryIdx, setGalleryIdx] = useState<number | null>(null);

  const imageUrls = (message.attachments || [])
    .filter(a => a.type === 'image' && (a.data || a.url))
    .map(a => attSrc(a));
  const openGallery = useCallback((url: string) => {
    const i = imageUrls.indexOf(url);
    setGalleryIdx(i >= 0 ? i : 0);
  }, [imageUrls]);

  let firstImageShown = false;
  const displayAttachments = (message.attachments || []).filter(att => {
    if (att.type === 'image' && (att.data || att.url)) {
      if (firstImageShown) return false;
      firstImageShown = true;
    }
    return true;
  });

  const formatTime = (timeStr: string) => {
    const date = new Date(timeStr);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  return (
    <Wrapper $isSent={isSent}>
      {deleteMode && isSent && (
        <Checkbox onClick={() => onToggleSelect?.(message.id)}>
          {isSelected ? <FiCheckCircle /> : <FiCircle />}
        </Checkbox>
      )}
      <BubbleWrapper $isSent={isSent}>
        {showSenderName && !isSent && message.senderUsername && (
          <SenderName $pigment={pigment}>
            {message.senderUsername}
            <VerifiedBadge username={message.senderUsername} />
          </SenderName>
        )}
        <Bubble $isSent={isSent} $pigment={pigment}>
          {displayAttachments.length > 0 && (
            <AttachmentGrid>
              {displayAttachments.map((att, i) => (
                att.type === 'image' && (att.data || att.url) ? (
                  <ImageWrap key={i} onClick={() => openGallery(attSrc(att))}>
                    <ImageAtt src={attSrc(att)} alt={att.name} />
                  </ImageWrap>
                ) : att.type === 'video' && (att.data || att.url) ? (
                  <video controls style={{ maxWidth: '100%', maxHeight: 200, borderRadius: '2px', border: '1px solid #241F18' }}>
                    <source src={attSrc(att)} type={att.mime} />
                  </video>
                ) : att.type === 'audio' && (att.data || att.url) ? (
                  <AudioPlayer controls src={attSrc(att)}>
                    <source src={attSrc(att)} type={att.mime} />
                  </AudioPlayer>
                ) : (
                  <FileAtt key={i} href={attSrc(att) || '#'} download={att.name}>
                    <FileIconWrap>{attIcon(att.type)}</FileIconWrap>
                    <FileInfo>
                      <FileName>{att.name}</FileName>
                      <FileSize>{formatFileSize(att.size)}</FileSize>
                    </FileInfo>
                    <FiDownload style={{ marginLeft: 'auto', opacity: 0.6 }} />
                  </FileAtt>
                )
              ))}
            </AttachmentGrid>
          )}
          {message.content && (() => {
            const normalizedContent = String(message.content || '').trim();
            const isMissedVideo = normalizedContent === '__MISSED_VIDEO__' || normalizedContent === '📹' || normalizedContent.startsWith('📹 Missed video call');
            const isMissedAudio = normalizedContent === '__MISSED_AUDIO__' || normalizedContent === '📞' || normalizedContent.startsWith('📞 Missed audio call');
            if (isMissedVideo || isMissedAudio) {
              return (
                <MissedBubble>
                  <MissedIcon>{isMissedVideo ? <FiVideo /> : <FiPhone />}</MissedIcon>
                  <MissedLabel>{isMissedVideo ? 'Missed video call' : 'Missed audio call'}</MissedLabel>
                </MissedBubble>
              );
            }
            return <BubbleText>{linkify(normalizedContent)}</BubbleText>;
          })()}
          {imageUrls.length > 1 && (
            <ImageCountBadge>{imageUrls.length}</ImageCountBadge>
          )}
        </Bubble>
        <MetaRow $isSent={isSent}>
          <Time>{formatTime(message.createdAt)}</Time>
          {isSent && (
            <>
              {(message as any)._sending ? (
                <ReadLabel $read={false} title="Sending...">
                  <FiClock />
                </ReadLabel>
              ) : (message as any)._failed ? (
                <ReadLabel $read={false} title="Failed. Tap to retry.">
                  <FiRotateCcw />
                </ReadLabel>
              ) : (
                <ReadLabel $read={message.read}>
                  {message.read ? 'read' : 'sent'}
                </ReadLabel>
              )}
            </>
          )}
        </MetaRow>
      </BubbleWrapper>
      {galleryIdx !== null && imageUrls.length > 0 && (
        <ImageGallery
          images={imageUrls}
          initialIndex={galleryIdx}
          onClose={() => setGalleryIdx(null)}
        />
      )}
    </Wrapper>
  );
}
