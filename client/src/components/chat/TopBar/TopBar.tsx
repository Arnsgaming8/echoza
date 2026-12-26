import styled from 'styled-components';
import { Avatar, StatusDot, MarqueeText, VerifiedBadge, LogoMark } from '../../common';
import { FiPhone, FiVideo, FiUsers, FiMenu } from 'react-icons/fi';
import { useSocket } from '../../../contexts/SocketContext';
import { isChristmasSeason } from '../../ChristmasTheme/christmasSeason';

interface Contact {
  id: string;
  username: string;
  avatar: string;
  online?: boolean;
}

interface Conversation {
  id: string;
  isGroup?: boolean;
  contact?: Contact;
  groupName?: string;
  members?: { id: string; username: string; avatar: string; online?: boolean }[];
}

interface TopBarProps {
  conversation: Conversation | null;
  onAudioCall: () => void;
  onVideoCall: () => void;
  onToggleSidebar: () => void;
}

const Wrapper = styled.header<{ $christmas?: boolean }>`
  position: relative;
  height: 64px;
  min-height: 64px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 ${({ theme }) => theme.spacing.lg};
  border-bottom: 1.5px solid ${({ theme }) => theme.colors.border};
  background: ${({ theme }) => theme.colors.bg.sidebar};
  overflow: hidden;

  &::after {
    content: ${({ $christmas }) => ($christmas ? "''" : 'none')};
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 4px;
    pointer-events: none;
    background: repeating-linear-gradient(
      115deg,
      #b3341c 0 12px,
      #fbf6ea 12px 18px,
      #2e6b5e 18px 30px,
      #fbf6ea 30px 36px
    );
  }

  @media (max-width: 768px) {
    padding: 0 ${({ theme }) => theme.spacing.xs};
  }
`;

const Left = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing.sm};
  min-width: 0;
  flex: 1;
  overflow: hidden;

  @media (min-width: 769px) {
    gap: ${({ theme }) => theme.spacing.md};
  }
`;

const Hamburger = styled.button`
  display: none;
  width: 36px;
  height: 36px;
  align-items: center;
  justify-content: center;
  border-radius: ${({ theme }) => theme.radius.sm};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 20px;
  transition: all ${({ theme }) => theme.transition};
  flex-shrink: 0;

  &:hover {
    background: ${({ theme }) => theme.colors.bg.hover};
    color: ${({ theme }) => theme.colors.text.primary};
  }

  @media (max-width: 768px) {
    display: flex;
  }
`;

const LogoWrapper = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;

  @media (max-width: 768px) {
    display: none;
  }
`;

const LogoImg = styled.img`
  width: 28px;
  height: 28px;
  flex-shrink: 0;
`;

const Logo = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-family: ${({ theme }) => theme.font.display};
  font-size: 22px;
  font-weight: 400;
  color: ${({ theme }) => theme.colors.text.primary};
  letter-spacing: 0.8px;
`;

const ContactInfo = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing.sm};
  padding-left: ${({ theme }) => theme.spacing.md};
  border-left: 1.5px solid ${({ theme }) => theme.colors.border};
  min-width: 0;
  overflow: hidden;

  @media (max-width: 768px) {
    border-left: none;
    padding-left: 0;
    gap: 6px;
  }

  @media (min-width: 769px) {
    gap: ${({ theme }) => theme.spacing.md};
  }
`;

const GroupIconBig = styled.div`
  width: 36px;
  height: 36px;
  border-radius: 50%;
  border: 1.5px solid ${({ theme }) => theme.colors.border};
  background: ${({ theme }) => theme.colors.bg.card};
  display: flex;
  align-items: center;
  justify-content: center;
  color: ${({ theme }) => theme.colors.primary.echoBlue};
  font-size: 18px;
  flex-shrink: 0;
`;

const ContactName = styled.span`
  display: flex;
  align-items: center;
  font-size: ${({ theme }) => theme.font.size.md};
  font-weight: ${({ theme }) => theme.font.weight.semibold};
  color: ${({ theme }) => theme.colors.text.primary};
  white-space: nowrap;
  overflow: hidden;
  min-width: 0;
  max-width: 140px;

  & > span:first-child {
    flex: 1 1 auto;
    min-width: 0;
    width: auto;
  }

  @media (min-width: 769px) {
    max-width: 200px;
  }

  @media (min-width: 1024px) {
    max-width: 300px;
  }
`;

const StatusLabel = styled.span<{ $inCall?: boolean }>`
  font-size: ${({ theme }) => theme.font.size.xs};
  color: ${({ $inCall, theme }) =>
    $inCall ? '#FF9F0A' : theme.colors.text.secondary};
  white-space: nowrap;
`;

const MemberCount = styled.span`
  font-size: ${({ theme }) => theme.font.size.xs};
  color: ${({ theme }) => theme.colors.text.secondary};
  white-space: nowrap;
`;

const Right = styled.div`
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;

  @media (min-width: 769px) {
    gap: ${({ theme }) => theme.spacing.sm};
  }
`;

const IconBtn = styled.button<{ $active?: boolean; $hideOnMobile?: boolean }>`
  width: 36px;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: ${({ theme }) => theme.radius.sm};
  border: 1.5px solid transparent;
  background: ${({ $active, theme }) =>
    $active ? theme.colors.primary.echoBlue : 'transparent'};
  color: ${({ $active, theme }) =>
    $active ? theme.colors.primary.softWhite : theme.colors.text.secondary};
  font-size: 18px;
  transition: all ${({ theme }) => theme.transition};
  flex-shrink: 0;

  &:hover {
    border-color: ${({ theme }) => theme.colors.border};
    background: ${({ $active, theme }) =>
      $active ? theme.colors.primary.echoBlue : theme.colors.bg.hover};
    color: ${({ $active, theme }) =>
      $active ? theme.colors.primary.softWhite : theme.colors.text.primary};
  }

  @media (max-width: 768px) {
    width: 42px;
    height: 42px;
    font-size: 24px;
    display: ${({ $hideOnMobile }) => ($hideOnMobile ? 'none' : 'flex')};
  }
`;

export default function TopBar({ conversation, onAudioCall, onVideoCall, onToggleSidebar }: TopBarProps) {
  const { onlineUsers, inCallUsers } = useSocket();
  const contactOnline = conversation?.contact ? onlineUsers.includes(conversation.contact.id) : false;
  const contactInCall = conversation?.contact ? inCallUsers.includes(conversation.contact.id) : false;

  const showCallButtons = !!conversation;
  const christmasSeason = isChristmasSeason();

  return (
    <Wrapper $christmas={christmasSeason}>
      <Left>
        <Hamburger onClick={onToggleSidebar} title="Toggle sidebar">
          <FiMenu />
        </Hamburger>
        <LogoWrapper>
          <LogoMark size={28} />
          <Logo>Echoza</Logo>
        </LogoWrapper>
        {conversation && (
          <ContactInfo>
            {conversation.isGroup ? (
              <GroupIconBig>
                <FiUsers />
              </GroupIconBig>
            ) : (
              <Avatar
                username={conversation.contact?.username}
                src={conversation.contact?.avatar}
                size={36}
                online={contactOnline}
                inCall={contactInCall}
              />
            )}
            <div style={{ minWidth: 0, overflow: 'hidden' }}>
              <ContactName>
                <MarqueeText text={conversation.isGroup ? conversation.groupName : conversation.contact?.username} />
                {!conversation.isGroup && <VerifiedBadge username={conversation.contact?.username} />}
              </ContactName>
              {conversation.isGroup ? (
                <MemberCount>{conversation.members?.length || 0} members</MemberCount>
              ) : (
                <StatusLabel $inCall={contactInCall}>
                  <StatusDot online={contactOnline} inCall={contactInCall} />
                  {' '}{contactInCall ? 'In Call' : contactOnline ? 'Online' : 'Offline'}
                </StatusLabel>
              )}
            </div>
          </ContactInfo>
        )}
      </Left>
      <Right>
        {showCallButtons && (
          <>
            <IconBtn onClick={onAudioCall} title="Audio call">
              <FiPhone />
            </IconBtn>
            <IconBtn onClick={onVideoCall} title="Video call">
              <FiVideo />
            </IconBtn>
          </>
        )}
      </Right>
    </Wrapper>
  );
}
