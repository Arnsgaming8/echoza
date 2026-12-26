import { useState, useRef, useEffect } from 'react';
import styled, { keyframes } from 'styled-components';
import { Avatar, Badge, StatusDot, MarqueeText, VerifiedBadge } from '../../common';
import { useAuth } from '../../../contexts/AuthContext';
import { useSocket } from '../../../contexts/SocketContext';
import { FiSearch, FiMessageSquare, FiPlus, FiUsers, FiX, FiPhone, FiVideo, FiSettings } from 'react-icons/fi';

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
  lastMessage: string;
  lastMessageSender?: string;
  lastTime: string;
  unread: number;
}

interface SidebarProps {
  conversations: Conversation[];
  activeChat: string | null;
  onSelectChat: (conversationId: string, conv: Conversation) => void;
  onDeleteChat: (conversationId: string) => void;
  onSearch: (query: string) => void;
  onAddChat: () => void;
  onEditProfile: () => void;
  onOpenSettings: () => void;
  showSidebar?: boolean;
  onToggleSidebar?: () => void;
}

const Backdrop = styled.div<{ $show: boolean }>`
  display: none;

  @media (max-width: 768px) {
    display: ${({ $show }) => ($show ? 'block' : 'none')};
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.5);
    z-index: 99;
  }
`;

const Wrapper = styled.aside<{ $show: boolean }>`
  width: 320px;
  min-width: 320px;
  height: 100dvh;
  background: ${({ theme }) => theme.colors.bg.sidebar};
  border-right: 1.5px solid ${({ theme }) => theme.colors.border};
  display: flex;
  flex-direction: column;
  animation: slideInLeft 0.3s ease;
  position: relative;
  z-index: 100;

  @media (max-width: 768px) {
    position: fixed;
    inset: 0;
    width: 100%;
    min-width: 0;
    transform: translateX(${({ $show }) => ($show ? '0' : '-100%')});
    transition: transform 0.3s ease;
    animation: none;
  }
`;

const CloseBtn = styled.button`
  display: none;

  @media (max-width: 768px) {
    display: flex;
    width: 34px;
    height: 34px;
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
  }
`;

const ProfileSection = styled.div`
  padding: ${({ theme }) => theme.spacing.lg};
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing.md};
  border-bottom: 1px solid ${({ theme }) => theme.colors.border}44;
`;

const UserInfo = styled.div`
  flex: 1;
  min-width: 0;
`;

function ChatNameContent({ text }: { text: string | undefined }) {
  const viewportRef = useRef<HTMLSpanElement>(null);
  const measureRef = useRef<HTMLSpanElement>(null);
  const [overflows, setOverflows] = useState(false);

  useEffect(() => {
    const viewport = viewportRef.current;
    const measure = measureRef.current;
    if (!viewport || !measure) return;

    const update = () => setOverflows(measure.scrollWidth > viewport.clientWidth);
    update();

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [text]);

  if (!text) return <NameViewport>&nbsp;</NameViewport>;

  const speed = Math.max(8, text.length * 0.4);

  return (
    <NameViewport ref={viewportRef}>
      <NameMeasure ref={measureRef}>{text}</NameMeasure>
      {overflows ? (
        <TickerInner $speed={speed}>
          <span style={{ paddingRight: 24 }}>{text}</span>
          <span style={{ paddingRight: 24 }}>{text}</span>
        </TickerInner>
      ) : (
        text
      )}
    </NameViewport>
  );
}

const Username = styled.h3`
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  font-size: ${({ theme }) => theme.font.size.md};
  font-weight: ${({ theme }) => theme.font.weight.semibold};
  color: ${({ theme }) => theme.colors.text.primary};
  white-space: nowrap;
  overflow: visible;

  & > span:first-child {
    display: inline-flex;
    flex: 0 1 auto;
    min-width: 0;
    width: fit-content;
    max-width: calc(100% - 1.3em - 8px);
    overflow: hidden;
  }
`;

const StatusRow = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 2px;
`;

const StatusText = styled.span`
  font-size: ${({ theme }) => theme.font.size.xs};
  color: ${({ theme }) => theme.colors.text.secondary};
  white-space: nowrap;
`;

const ActionBtns = styled.div`
  display: flex;
  gap: 4px;
`;

const IconBtn = styled.button<{ $color?: string }>`
  width: 34px;
  height: 34px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: ${({ theme }) => theme.radius.sm};
  background: ${({ $color }) => $color || 'transparent'};
  color: ${({ $color, theme }) => $color ? 'white' : theme.colors.text.secondary};
  font-size: 16px;
  transition: all ${({ theme }) => theme.transition};

  &:hover {
    background: ${({ $color, theme }) => $color || theme.colors.bg.hover};
    opacity: 0.9;
  }
`;

const SearchBar = styled.div`
  padding: 14px ${({ theme }) => theme.spacing.md};
  border-bottom: 1px solid ${({ theme }) => theme.colors.border}44;
  display: flex;
  gap: 8px;
  align-items: center;

  @media (max-width: 768px) {
    padding: 6px 8px;
    gap: 6px;
  }
`;

const SearchInput = styled.input`
  flex: 1;
  min-width: 0;
  padding: 6px 8px 7px 24px;
  border-radius: 0;
  background: transparent;
  border-bottom: 1.5px solid ${({ theme }) => theme.colors.border};
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: ${({ theme }) => theme.font.size.sm};

  &::placeholder {
    color: ${({ theme }) => theme.colors.secondary.warmGray};
  }

  &:focus {
    outline: none;
    border-bottom-color: ${({ theme }) => theme.colors.primary.echoBlue};
  }

  @media (max-width: 768px) {
    padding: 8px 8px 8px 26px;
    font-size: 15px;
  }
`;

const SearchIcon = styled(FiSearch)`
  position: absolute;
  left: 2px;
  top: 50%;
  transform: translateY(-50%);
  color: ${({ theme }) => theme.colors.secondary.warmGray};
  font-size: 14px;
  pointer-events: none;
`;

const SearchWrapper = styled.div`
  position: relative;
  flex: 1;

  @media (max-width: 768px) {
    flex: 1;
    min-width: 0;
  }
`;

const ChatList = styled.div`
  flex: 1;
  overflow-y: auto;
  padding: ${({ theme }) => theme.spacing.sm};
`;

const ChatItem = styled.div<{ $active: boolean }>`
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 11px 12px;
  margin-bottom: 6px;
  border-radius: ${({ theme }) => theme.radius.sm};
  border: 1.5px solid ${({ $active, theme }) =>
    $active ? theme.colors.border : 'transparent'};
  cursor: pointer;
  touch-action: manipulation;
  transition: all ${({ theme }) => theme.transition};
  background: ${({ $active, theme }) =>
    $active ? theme.colors.bg.card : 'transparent'};
  box-shadow: ${({ $active, theme }) => ($active ? theme.shadow.sm : 'none')};
  border-left: 3px solid ${({ $active, theme }) =>
    $active ? theme.colors.primary.echoBlue : 'transparent'};

  @media (hover: hover) {
    &:hover {
      background: ${({ theme }) => theme.colors.bg.hover};
    }

    &:hover .delete-btn {
      opacity: 1;
    }
  }
`;

const DeleteBtn = styled.button`
  width: 34px;
  height: 34px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: ${({ theme }) => theme.radius.sm};
  background: transparent;
  border: none;
  padding: 0;
  cursor: pointer;
  color: ${({ theme }) => theme.colors.danger || '#FF3B5C'};
  font-size: 20px;
  flex-shrink: 0;
  transition: all ${({ theme }) => theme.transition};

  @media (hover: hover) {
    &:hover {
      background: ${({ theme }) => theme.colors.bg.hover};
    }
  }
`;

const ChatInfo = styled.div`
  flex: 1;
  min-width: 0;
`;

const ticker = keyframes`
  0% { transform: translateX(0); }
  100% { transform: translateX(-50%); }
`;

const ChatName = styled.h4`
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  font-size: ${({ theme }) => theme.font.size.sm};
  font-weight: ${({ theme }) => theme.font.weight.semibold};
  color: ${({ theme }) => theme.colors.text.primary};
  white-space: nowrap;
  overflow: visible;
`;

const NameViewport = styled.span`
  display: block;
  flex: 0 1 auto;
  min-width: 0;
  width: fit-content;
  max-width: calc(100% - 1.3em - 8px);
  overflow: hidden;
  white-space: nowrap;
`;

const NameMeasure = styled.span`
  position: absolute;
  visibility: hidden;
  white-space: nowrap;
  pointer-events: none;
`;

const TickerInner = styled.span<{ $speed: number }>`
  display: inline-flex;
  animation: ${ticker} ${({ $speed }) => $speed}s linear infinite;
`;

const GroupLabel = styled.span`
  font-size: 10px;
  color: ${({ theme }) => theme.colors.primary.echoBlue};
  font-weight: ${({ theme }) => theme.font.weight.medium};
  margin-left: 6px;
`;

const LastMessage = styled.div`
  font-size: ${({ theme }) => theme.font.size.xs};
  color: ${({ theme }) => theme.colors.text.secondary};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  margin-top: 2px;
  display: flex;
  align-items: center;
  gap: 4px;
`;

const MissedCallIcon = styled.span`
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  color: ${({ theme }) => theme.colors.secondary.warmGray};
`;

const MISSED_AUDIO_PATTERNS = ['__MISSED_AUDIO__', '📞', '📞 Missed audio call'];
const MISSED_VIDEO_PATTERNS = ['__MISSED_VIDEO__', '📹', '📹 Missed video call'];

function renderLastMessage(text: string) {
  if (!text) return 'No messages yet';
  if (MISSED_VIDEO_PATTERNS.some(p => text === p || text.startsWith(p))) {
    return (
      <>
        <MissedCallIcon><FiVideo size={13} /></MissedCallIcon>
        <span>Missed video call</span>
      </>
    );
  }
  if (MISSED_AUDIO_PATTERNS.some(p => text === p || text.startsWith(p))) {
    return (
      <>
        <MissedCallIcon><FiPhone size={13} /></MissedCallIcon>
        <span>Missed audio call</span>
      </>
    );
  }
  return text;
}

const TimeBadge = styled.div`
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
`;

const Time = styled.span`
  font-size: 11px;
  color: ${({ theme }) => theme.colors.secondary.warmGray};
  white-space: nowrap;
`;

const GroupIcon = styled.div`
  width: 40px;
  height: 40px;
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

const EmptyState = styled.div`
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: ${({ theme }) => theme.colors.text.secondary};
  gap: ${({ theme }) => theme.spacing.sm};
  padding: ${({ theme }) => theme.spacing.xl};
  text-align: center;
`;

export default function Sidebar({
  conversations,
  activeChat,
  onSelectChat,
  onDeleteChat,
  onSearch,
  onAddChat,
  onEditProfile,
  onOpenSettings,
  showSidebar,
  onToggleSidebar,
}: SidebarProps) {
  const { user } = useAuth();
  const { onlineUsers, inCallUsers, selfOnline } = useSocket();
  const [searchQuery, setSearchQuery] = useState('');

  
  
  
  
  
  const [, setVisibilityTick] = useState(0);
  useEffect(() => {
    const handleVisibility = () => {
      if (!document.hidden) {
        
        
        setVisibilityTick(t => t + 1);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  const isOnline = user ? selfOnline : false;

  const handleSearch = (val: string) => {
    setSearchQuery(val);
    onSearch(val);
  };

  const formatTime = (timeStr: string) => {
    if (!timeStr) return '';
    const date = new Date(timeStr);
    const now = new Date();
    const isToday = date.toDateString() === now.toDateString();
    if (isToday) {
      return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
  };

  return (
    <>
      <Backdrop $show={!!showSidebar} onClick={onToggleSidebar} />
      <Wrapper $show={!!showSidebar}>
        <ProfileSection>
          <Avatar
            username={user?.username}
            src={user?.avatar}
            size={44}
            online={isOnline}
          />
          <UserInfo>
            <Username>
              <MarqueeText text={user?.username || 'User'} />
              <VerifiedBadge username={user?.username} />
            </Username>
            <StatusRow>
              <StatusDot online={isOnline} />
              <StatusText>{isOnline ? 'Online' : 'Offline'}</StatusText>
            </StatusRow>
          </UserInfo>
          <ActionBtns>
            <IconBtn onClick={onEditProfile} title="Edit profile">
              <svg xmlns="http://www.w3.org/2000/svg" height="22px" viewBox="0 -960 960 960" width="22px" fill="currentColor"><path d="M480-240Zm-320 80v-112q0-34 17.5-62.5T224-378q62-31 126-46.5T480-440q37 0 73 4.5t72 14.5l-67 68q-20-3-39-5t-39-2q-56 0-111 13.5T260-306q-9 5-14.5 14t-5.5 20v32h240v80H160Zm400 40v-123l221-220q9-9 20-13t22-4q12 0 23 4.5t20 13.5l37 37q8 9 12.5 20t4.5 22q0 11-4 22.5T903-340L683-120H560Zm300-263-37-37 37 37ZM620-180h38l121-122-18-19-19-18-122 121v38Zm141-141-19-18 37 37-18-19ZM367-527q-47-47-47-113t47-113q47-47 113-47t113 47q47 47 47 113t-47 113q-47 47-113 47t-113-47Zm169.5-56.5Q560-607 560-640t-23.5-56.5Q513-720 480-720t-56.5 23.5Q400-673 400-640t23.5 56.5Q447-560 480-560t56.5-23.5ZM480-640Z"/></svg>
            </IconBtn>
            <IconBtn onClick={onOpenSettings} title="Settings">
              <FiSettings />
            </IconBtn>
            <CloseBtn onClick={onToggleSidebar}>
              <FiX />
            </CloseBtn>
          </ActionBtns>
        </ProfileSection>

        <SearchBar>
          <SearchWrapper>
            <SearchIcon />
            <SearchInput
              placeholder="Search chats..."
              value={searchQuery}
              onChange={e => handleSearch(e.target.value)}
            />
          </SearchWrapper>
          <IconBtn $color="#B3341C" onClick={onAddChat} title="New conversation">
            <svg xmlns="http://www.w3.org/2000/svg" height="20px" viewBox="0 -960 960 960" width="20px" fill="#e3e3e3"><path d="M720-400v-120H600v-80h120v-120h80v120h120v80H800v120h-80ZM247-527q-47-47-47-113t47-113q47-47 113-47t113 47q47 47 47 113t-47 113q-47 47-113 47t-113-47ZM40-160v-112q0-34 17.5-62.5T104-378q62-31 126-46.5T360-440q66 0 130 15.5T616-378q29 15 46.5 43.5T680-272v112H40Zm80-80h480v-32q0-11-5.5-20T580-306q-54-27-109-40.5T360-360q-56 0-111 13.5T140-306q-9 5-14.5 14t-5.5 20v32Zm296.5-343.5Q440-607 440-640t-23.5-56.5Q393-720 360-720t-56.5 23.5Q280-673 280-640t23.5 56.5Q327-560 360-560t56.5-23.5ZM360-640Zm0 400Z"/></svg>
          </IconBtn>
        </SearchBar>

        <ChatList>
          {conversations.length === 0 ? (
            <EmptyState>
              <FiMessageSquare size={40} />
              <p>No conversations yet</p>
              <p style={{ fontSize: '12px' }}>Click + to start chatting</p>
            </EmptyState>
          ) : (
            conversations.map(conv => (
              <ChatItem
                key={conv.id}
                $active={activeChat === conv.id}
                onClick={() => onSelectChat(conv.id, conv)}
              >
                {conv.isGroup ? (
                  <GroupIcon>
                    <FiUsers />
                  </GroupIcon>
                ) : (
                  <Avatar
                    username={conv.contact?.username}
                    src={conv.contact?.avatar}
                    size={40}
                    online={conv.contact ? onlineUsers.includes(conv.contact.id) : false}
                    inCall={conv.contact && !conv.isGroup ? inCallUsers.includes(conv.contact.id) : undefined}
                  />
                )}
                <ChatInfo>
                  <ChatName>
                    <ChatNameContent text={conv.isGroup ? conv.groupName : conv.contact?.username} />
                    {!conv.isGroup && <VerifiedBadge username={conv.contact?.username} />}
                  </ChatName>
                  <LastMessage>
                    {renderLastMessage(
                      conv.isGroup && conv.lastMessageSender && conv.lastMessage && !conv.lastMessage.startsWith('__MISSED_')
                        ? `${conv.lastMessageSender}: ${conv.lastMessage}`
                        : conv.lastMessage
                    )}
                  </LastMessage>
                </ChatInfo>
                <TimeBadge>
                  <Time>{formatTime(conv.lastTime)}</Time>
                  <Badge count={conv.unread} />
                </TimeBadge>
                <DeleteBtn className="delete-btn" onClick={e => { e.stopPropagation(); onDeleteChat(conv.id); }}>
                  <svg xmlns="http://www.w3.org/2000/svg" height="1em" viewBox="0 -960 960 960" width="1em" fill="currentColor"><path d="m376-300 104-104 104 104 56-56-104-104 104-104-56-56-104 104-104-104-56 56 104 104-104 104 56 56Zm-96 180q-33 0-56.5-23.5T200-200v-520h-40v-80h200v-40h240v40h200v80h-40v520q0 33-23.5 56.5T680-120H280Zm400-600H280v520h400v-520Zm-400 0v520-520Z"/></svg>
                </DeleteBtn>
              </ChatItem>
            ))
          )}
        </ChatList>
      </Wrapper>
    </>
  );
}
