import React, { useState, useEffect, useRef, useCallback } from 'react';
import styled, { keyframes } from 'styled-components';
import Sidebar from '../components/chat/Sidebar/Sidebar';
import TopBar from '../components/chat/TopBar/TopBar';
import MessageBubble from '../components/chat/MessageBubble/MessageBubble';
import ChatInput from '../components/chat/ChatInput/ChatInput';
import TypingIndicator from '../components/chat/TypingIndicator/TypingIndicator';
import AudioCallUI from '../components/call/AudioCallUI/AudioCallUI';
import VideoCallUI from '../components/call/VideoCallUI/VideoCallUI';
import GroupCallUI from '../components/call/GroupCallUI/GroupCallUI';
import IncomingCall from '../components/call/IncomingCall/IncomingCall';
import ConversationModal from '../components/chat/ConversationModal';
import SettingsModal from '../components/chat/SettingsModal';
import TotpReminderModal from '../components/TotpReminderModal';
import PwaGuide from '../components/onboarding/PwaGuide';
import InstallBanner from '../components/onboarding/InstallBanner';
import PermissionOnboarding from '../components/onboarding/PermissionOnboarding';
import { ChristmasGreeting, Snowfall } from '../components/ChristmasTheme/ChristmasTheme';
import { isChristmasSeason } from '../components/ChristmasTheme/christmasSeason';
import { setCallActive as setPresenceCallActive, useSocket } from '../contexts/SocketContext';
import { useAuth } from '../contexts/AuthContext';

import { FiMessageSquare, FiArrowDown, FiMenu } from 'react-icons/fi';
import { apiUrl } from '../utils/api';
import { formatMessagePreview } from '../utils/messageText';
import { decideIncomingOffer } from '../utils/callGuard';
import { addToOutbox, loadOutbox, removeFromOutbox } from '../utils/messageOutbox';
import { canMakeWebRTCCall, canIOSReceivePush, shouldSuggestIOSInstall } from '../utils/iosCapability';
import { getDeviceId } from '../utils/deviceId';





function newClientId(): string {
  return (typeof crypto !== 'undefined' && 'randomUUID' in crypto)
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

let callClaimSeq = 0;
// The service worker sends the same push message to every window of this
// account. Windows claim the answer in localStorage; only the last claim wins.
async function claimIncomingCallAnswer(callerId: string): Promise<boolean> {
  try {
    const key = `echoza-call-claim:${callerId}`;
    const owner = `${Date.now().toString(36)}-${++callClaimSeq}-${Math.random().toString(36).slice(2)}`;
    localStorage.setItem(key, owner);
    await new Promise((resolve) => setTimeout(resolve, 150));
    return localStorage.getItem(key) === owner;
  } catch {
    return true;
  }
}

interface Attachment {
  name: string;
  type: 'image' | 'video' | 'audio' | 'file';
  mime: string;
  size: number;
  data?: string;
  url?: string;
}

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
  members?: Contact[];
  lastMessage: string;
  lastTime: string;
  unread: number;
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

const spin = keyframes`
  to { transform: rotate(360deg); }
`;

const pulse = keyframes`
  0%, 100% { opacity: 0.4; }
  50% { opacity: 1; }
`;

const fill = keyframes`
  from { width: 0%; }
  to { width: 100%; }
`;

const Wrapper = styled.div`
  display: flex;
  height: 100dvh;
  overflow: hidden;
`;

const LoadingOverlay = styled.div`
  position: fixed;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 24px;
  background: ${({ theme }) => theme.colors.bg.main};
  z-index: 9999;
`;

const LoadingMark = styled.div`
  width: 44px;
  height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: ${({ theme }) => theme.colors.primary.echoBlue};
  border: 1.5px solid ${({ theme }) => theme.colors.border};
  border-radius: ${({ theme }) => theme.radius.sm};
  box-shadow: ${({ theme }) => theme.shadow.sm};
  color: ${({ theme }) => theme.colors.primary.softWhite};
  font-family: ${({ theme }) => theme.font.display};
  font-size: 26px;
  line-height: 1;
`;

const LoadingSpinner = styled.div`
  width: 32px;
  height: 32px;
  border: 2px solid ${({ theme }) => theme.colors.border}33;
  border-top-color: ${({ theme }) => theme.colors.primary.echoBlue};
  border-radius: 2px;
  animation: ${spin} 0.9s linear infinite;
`;

const LoadingText = styled.p`
  font-size: ${({ theme }) => theme.font.size.sm};
  color: ${({ theme }) => theme.colors.text.secondary};
  animation: ${pulse} 1.5s ease-in-out infinite;
`;

const Main = styled.div`
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
  @media (max-width: 768px) {
    width: 100%;
  }
`;

const ChatArea = styled.div`
  flex: 1;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  padding-bottom: 22px;
  position: relative;
`;

const MessagesContainer = styled.div`
  flex: 1;
  overflow-y: auto;
  padding: ${({ theme }) => theme.spacing.md};
  padding-bottom: 40px;
  display: flex;
  flex-direction: column;
  gap: 2px;
`;

const ScrollDownBtn = styled.button<{ $show: boolean }>`
  position: absolute;
  left: calc(50% - 20px);
  bottom: 82px;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  border: none;
  background: ${({ theme }) => theme.colors.primary.echoBlue};
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 18px;
  cursor: pointer;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.25);
  opacity: ${({ $show }) => ($show ? 1 : 0)};
  pointer-events: ${({ $show }) => ($show ? 'auto' : 'none')};
  transform: ${({ $show }) => ($show ? 'translateY(0)' : 'translateY(10px)')};
  transition: all 0.2s ease;
  z-index: 5;

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      background: ${({ theme }) => theme.colors.secondary.mintGlow};
      color: ${({ theme }) => theme.colors.text.primary};
      transform: ${({ $show }) => ($show ? 'translateY(0) scale(1.05)' : 'translateY(10px)')};
    }
  }

  &:active {
    transform: ${({ $show }) => ($show ? 'translateY(0) scale(0.95)' : 'translateY(10px)')};
  }
`;

const DateSeparator = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 12px 0;
  position: relative;

  &::before {
    content: '';
    position: absolute;
    left: 0;
    right: 0;
    top: 50%;
    height: 1px;
    background: ${({ theme }) => theme.colors.border};
  }
`;

const DateLabel = styled.span`
  background: ${({ theme }) => theme.colors.bg.main};
  padding: 0 12px;
  font-size: 12px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.text.secondary};
  position: relative;
  z-index: 1;
`;

const EmptyChat = styled.div`
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: ${({ theme }) => theme.colors.text.secondary};
  gap: ${({ theme }) => theme.spacing.md};
  animation: fadeIn 0.4s ease;
`;

const MessagesLoading = styled.div`
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 16px;
`;

const MessagesBarTrack = styled.div`
  width: 168px;
  height: 12px;
  padding: 2px;
  border: 2px solid ${({ theme }) => theme.colors.border};
  border-radius: ${({ theme }) => theme.radius.pill};
  background: ${({ theme }) => theme.colors.bg.input};
  box-shadow: ${({ theme }) => theme.shadow.sm};
  overflow: hidden;
`;

const MessagesBarFill = styled.div`
  height: 100%;
  width: 0%;
  border-radius: ${({ theme }) => theme.radius.pill};
  background: ${({ theme }) => theme.colors.primary.echoBlue};
  animation: ${fill} 0.9s cubic-bezier(0.22, 1, 0.36, 1) forwards;
`;

const MessagesEnd = styled.div`
  height: 8px;
`;

const Footer = styled.footer`
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  text-align: center;
  padding: 4px 8px;
  font-size: 10px;
  color: ${({ theme }) => theme.colors.secondary.warmGray};
  background: ${({ theme }) => theme.colors.bg.main};
  z-index: 5;
`;

const CallEndedToast = styled.div`
  position: fixed;
  bottom: 28px;
  left: 50%;
  transform: translateX(-50%);
  background: ${({ theme }) => theme.colors.bg.card};
  color: ${({ theme }) => theme.colors.text.primary};
  border: 1px solid ${({ theme }) => theme.colors.bg.hover};
  border-radius: ${({ theme }) => theme.radius.lg};
  box-shadow: ${({ theme }) => theme.shadow.lg};
  padding: 10px 18px;
  font-family: 'Chillax', sans-serif;
  font-size: 14px;
  font-weight: 500;
  z-index: 1200;
  animation: toastIn 0.25s ease;

  @keyframes toastIn {
    from {
      opacity: 0;
      transform: translateX(-50%) translateY(12px);
    }
    to {
      opacity: 1;
      transform: translateX(-50%) translateY(0);
    }
  }
`;

const InactivityBanner = styled.div`
  display: flex;
  align-items: flex-start;
  gap: 10px;
  background: ${({ theme }) => theme.colors.secondary.warmGray}22;
  border-bottom: 1px solid ${({ theme }) => theme.colors.secondary.warmGray}66;
  color: ${({ theme }) => theme.colors.text.primary};
  padding: 10px 14px;
  font-size: ${({ theme }) => theme.font.size.sm};
  line-height: 1.45;
  flex-shrink: 0;
`;

const InactivityBannerBody = styled.div`
  flex: 1;
  min-width: 0;

  strong {
    font-weight: ${({ theme }) => theme.font.weight.bold};
  }
`;

const InactivityBannerDismiss = styled.button`
  background: transparent;
  border: 1px solid ${({ theme }) => theme.colors.border};
  color: ${({ theme }) => theme.colors.text.primary};
  padding: 4px 10px;
  font-size: 12px;
  border-radius: ${({ theme }) => theme.radius.sm};
  cursor: pointer;
  flex-shrink: 0;

  &:hover {
    background: ${({ theme }) => theme.colors.bg.card};
  }
`;


function dedupeConversations(list: any[]): Conversation[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const out: Conversation[] = [];
  for (const c of list) {
    if (!c || typeof c.id !== 'string') continue;
    const key = c.isGroup ? `g:${c.id}` : `d:${c.contact?.id ?? c.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(c as Conversation);
  }
  return out;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const output = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i++) {
    output[i] = rawData.charCodeAt(i);
  }
  return output;
}




async function verifySubscriptionAlive(sub: PushSubscription): Promise<boolean> {
  return new Promise((resolve) => {
    let returnedNonce: string | null = null;
    let receivedNonce: string | null = null;
    let finished = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const finish = (ok: boolean) => {
      if (finished) return;
      finished = true;
      if (timer) clearTimeout(timer);
      navigator.serviceWorker.removeEventListener('message', onMessage);
      resolve(ok);
    };

    const onMessage = (e: MessageEvent) => {
      const d = e.data;
      if (d && d.type === 'push-probe-ack' && typeof d.nonce === 'string') {
        receivedNonce = d.nonce;
        console.log('[Echoza-push] SW acked probe nonce=', d.nonce.slice(0, 8) + '...');
        if (returnedNonce && receivedNonce === returnedNonce) finish(true);
      }
    };

    timer = setTimeout(() => finish(true), 4000);
    navigator.serviceWorker.addEventListener('message', onMessage);

    fetch(apiUrl('/api/push/probe'), {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint: sub.endpoint }),
    })
      .then((r) => r.json().catch(() => null))
      .then((d) => {
        if (!d) { finish(true); return; }
        if (d.gone) { finish(false); return; }
        if (typeof d.nonce === 'string') {
          returnedNonce = d.nonce;
          if (receivedNonce === returnedNonce) finish(true);
        } else {
          finish(true);
        }
      })
      .catch(() => finish(true));
  });
}

export default function Dashboard() {
  const { socket, onlineUsers, connected } = useSocket();
  const { user, updateUser } = useAuth();
  const christmasSeason = isChristmasSeason();
  const updateUserRef = useRef(updateUser);
  updateUserRef.current = updateUser;

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const conversationsRef = useRef(conversations);
  conversationsRef.current = conversations;
  const [conversationsLoaded, setConversationsLoaded] = useState(true);
  const [activeChat, setActiveChat] = useState<string | null>(null);
  const [activeConv, setActiveConv] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const messagesLoadingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [typingUsers, setTypingUsers] = useState<Set<string>>(new Set());
  const [typingNames, setTypingNames] = useState<Map<string, string>>(new Map());
  const [callContact, setCallContact] = useState<Contact | null>(null);
  const [showAudioCall, setShowAudioCall] = useState(false);
  const [showVideoCall, setShowVideoCall] = useState(false);
  const [incomingCall, setIncomingCall] = useState<{
    caller: { id: string; username: string; avatar: string };
    type: 'audio' | 'video';
    sdp: string;
  } | null>(null);
  const incomingCallRef = useRef(incomingCall);
  incomingCallRef.current = incomingCall;
  const [incomingCandidates, setIncomingCandidates] = useState<RTCIceCandidateInit[]>([]);
  const [callEndedToast, setCallEndedToast] = useState(false);
  useEffect(() => {
    if (!callEndedToast) return;
    const t = setTimeout(() => setCallEndedToast(false), 3500);
    return () => clearTimeout(t);
  }, [callEndedToast]);
  const earlyIceCandidatesRef = useRef<Record<string, RTCIceCandidateInit[]>>({});
  const earlyIceCleanupTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const acceptedCallIdRef = useRef<string | null>(null);
  const [showGroupCall, setShowGroupCall] = useState(false);
  const [groupCallConfig, setGroupCallConfig] = useState<{
    groupId: string;
    groupName: string;
    members: { id: string; username: string; avatar: string }[];
    direction: 'outgoing' | 'incoming';
    initiatorId?: string;
    initialSdp?: string;
  } | null>(null);
  const [groupCallType, setGroupCallType] = useState<'audio' | 'video'>('video');
  const [groupInitialCandidates, setGroupInitialCandidates] = useState<RTCIceCandidateInit[]>([]);
  const [incomingGroupCall, setIncomingGroupCall] = useState<{
    groupId: string;
    groupName: string;
    initiator: { id: string; username: string; avatar: string };
    type: 'audio' | 'video';
    sdp: string;
  } | null>(null);
  const incomingGroupCallRef = useRef(incomingGroupCall);
  incomingGroupCallRef.current = incomingGroupCall;
  const inGroupCallRef = useRef(false);
  const [showNewChat, setShowNewChat] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [settingsFocusTotp, setSettingsFocusTotp] = useState(false);
  const [showSidebar, setShowSidebar] = useState(false);
  const [showInactivityBanner, setShowInactivityBanner] = useState(() => {
    try {
      const createdAtRaw = localStorage.getItem('echoza-accountCreatedAt');
      const dismissed = localStorage.getItem('echoza-inactivityBannerDismissed');
      if (!createdAtRaw || dismissed === '1') return false;
      const createdAt = new Date(createdAtRaw).getTime();
      if (!Number.isFinite(createdAt)) return false;
      const ageMs = Date.now() - createdAt;
      return ageMs >= 0 && ageMs < 14 * 24 * 60 * 60 * 1000;
    } catch {
      return false;
    }
  });
  const [deleteMode, setDeleteMode] = useState(false);
  const [selectedMessages, setSelectedMessages] = useState<Set<string>>(new Set());
  const [showScrollDown, setShowScrollDown] = useState(false);
  const appReadyDispatchedRef = useRef(false);

  const forceScrollNext = useRef(false);
  const userRef = useRef(user);
  userRef.current = user;
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const savedScrollTopRef = useRef<number | null>(null);
  const prevTypingCountRef = useRef(0);
  const activeConvRef = useRef(activeConv);
  activeConvRef.current = activeConv;
  const activeChatRef = useRef(activeChat);
  activeChatRef.current = activeChat;
  const directStartHandlerRef = useRef<((data: any) => void) | null>(null);
  const showAudioCallRef = useRef(showAudioCall);
  showAudioCallRef.current = showAudioCall;
  const showVideoCallRef = useRef(showVideoCall);
  showVideoCallRef.current = showVideoCall;
  const callContactRef = useRef(callContact);
  callContactRef.current = callContact;
  // Set when another window or device of this account answered a call. Stops
  // this window from auto-answering the same call from a push message.
  const answeredElsewhereRef = useRef<{ callerId: string; at: number } | null>(null);

  // Close the 1:1 call UI and clear every per-call value. Used when the remote
  // side ends the call and when the local call UI finishes.
  const resetCallState = useCallback(() => {
    setPresenceCallActive(false);
    acceptedCallIdRef.current = null;
    const peerId = callContactRef.current?.id;
    if (peerId) {
      earlyIceCandidatesRef.current[peerId] = [];
      if (earlyIceCleanupTimersRef.current[peerId]) {
        clearTimeout(earlyIceCleanupTimersRef.current[peerId]);
        delete earlyIceCleanupTimersRef.current[peerId];
      }
    }
    setIncomingCandidates([]);
    setShowAudioCall(false);
    setShowVideoCall(false);
    setCallContact(null);
    setIncomingSdp(undefined);
  }, []);

  const autoAcceptCall = useCallback((caller: { id: string; username: string; avatar: string }, type: 'audio' | 'video', sdp: string, candidates: RTCIceCandidateInit[]) => {
    if (showAudioCallRef.current || showVideoCallRef.current || inGroupCallRef.current) return false;
    const answeredElsewhere = answeredElsewhereRef.current;
    if (answeredElsewhere && answeredElsewhere.callerId === caller.id && Date.now() - answeredElsewhere.at < 15000) return false;
    if (incomingCallRef.current && incomingCallRef.current.caller.id !== caller.id) return false;
    acceptedCallIdRef.current = caller.id;
    setCallContact(caller);
    setIncomingSdp(sdp || undefined);
    earlyIceCandidatesRef.current[caller.id] = (candidates || []).filter(c => c && typeof c.candidate === 'string' && c.candidate);
    setIncomingCandidates(earlyIceCandidatesRef.current[caller.id]);
    incomingCallRef.current = null;
    setPresenceCallActive(true);
    if (type === 'video') {
      setShowVideoCall(true);
    } else {
      setShowAudioCall(true);
    }
    setIncomingCall(null);
    return true;
  }, []);

  const notify = useCallback((title: string, body: string, tag?: string, data?: any) => {
    const opts = { body, icon: '/icon-192.png', tag, data: data || {} };
    
    if (navigator.serviceWorker?.controller) {
      navigator.serviceWorker.controller.postMessage({ type: 'show-notification', title, ...opts });
      return;
    }
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.ready.then(reg => {
        if (navigator.serviceWorker.controller) {
          navigator.serviceWorker.controller.postMessage({ type: 'show-notification', title, ...opts });
        } else {
          reg.showNotification(title, opts);
        }
      });
      return;
    }
    if ('Notification' in window && Notification.permission === 'granted') {
      try { new Notification(title, opts); } catch {}
    }
  }, []);

  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  const [subscribeNonce, setSubscribeNonce] = useState(0);  useEffect(() => {
    if (!user?.id) return;
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
    if (!canIOSReceivePush()) return;

    if (typeof Notification !== 'undefined' && Notification.permission !== 'granted') {
      return;
    }

    const snapshotUserId = user.id;

    let cancelled = false;
    (async () => {
      try {
        const vapidRes = await fetch(apiUrl('/api/push/vapid-public-key'));
        if (!vapidRes.ok || cancelled) return;
        const { publicKey } = await vapidRes.json();
        if (!publicKey || cancelled) return;
        let readyTimer: ReturnType<typeof setTimeout> | null = null;
        const reg = await Promise.race([
          navigator.serviceWorker.ready,
          new Promise<never>((_, reject) => {
            readyTimer = setTimeout(() => reject(new Error('serviceWorker.ready timed out (no active SW)')), 20000);
          }),
        ]);
        if (readyTimer) clearTimeout(readyTimer);
        if (cancelled) return;

        let sub = await reg.pushManager.getSubscription().catch(() => null);
        console.log('[Echoza-push] getSubscription =>', sub ? sub.endpoint.slice(0, 60) + '...' : 'NONE');
        if (sub) {
          const currentKey = urlBase64ToUint8Array(publicKey);
          const subKey = sub.options?.applicationServerKey as ArrayBuffer | Uint8Array | undefined;
          const subKeyArr = subKey instanceof Uint8Array
            ? subKey
            : subKey instanceof ArrayBuffer
              ? new Uint8Array(subKey)
              : null;
          let needsNewSub = false;
          if (subKeyArr && subKeyArr.length === currentKey.length) {
            let keysMatch = true;
            for (let i = 0; i < currentKey.length; i++) {
              if (subKeyArr[i] !== currentKey[i]) { keysMatch = false; break; }
            }
            needsNewSub = !keysMatch;
          }
          if (!subKeyArr) {
            console.log('[Echoza-push] subscription key unreadable, keeping existing sub (will probe)');
          }
          if (needsNewSub) {
            await sub.unsubscribe().catch(() => {});
            sub = null;
          } else {
            console.log('[Echoza-push] probing existing subscription...');
            const alive = await verifySubscriptionAlive(sub);
            console.log('[Echoza-push] existing subscription liveness =>', alive ? 'ALIVE' : 'ZOMBIE');
            if (!alive) {
              await sub.unsubscribe().catch(() => {});
              sub = null;
              if (cancelled) return;
            }
          }
        }
        if (!sub) {
          console.log('[Echoza-push] fresh subscribe...');
          sub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(publicKey) as any,
          });
          console.log('[Echoza-push] fresh subscribe OK:', sub.endpoint.slice(0, 60) + '...');
          if (cancelled) {
            sub.unsubscribe().catch(() => {});
            return;
          }
        }

        
        
        
        
        const freshUserId = userRef.current?.id ?? null;
        if (freshUserId !== snapshotUserId) {
          sub.unsubscribe().catch(() => {});
          return;
        }

        const doSubscribe = async (): Promise<boolean> => {
          const r = await fetch(apiUrl('/api/push/subscribe'), {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ ...sub.toJSON(), deviceId: getDeviceId() }),
          });
          if (r.ok) {
            const data = await r.json().catch(() => null);
            console.log('[Echoza-push] POST /api/push/subscribe => true');
            return true;
          }
          const errBody = await r.text().catch(() => '');
          console.log('[Echoza-push] POST /api/push/subscribe => false,', r.status, errBody.slice(0, 120));
          return false;
        };

        let subscribed = await doSubscribe();
        if (!subscribed && !cancelled) {
          try {
            const refreshRes = await fetch(apiUrl('/api/auth/refresh'), {
              method: 'POST',
              credentials: 'same-origin',
              headers: { 'Content-Type': 'application/json' },
              body: '{}',
            });
            if (refreshRes.ok) {
              await refreshRes.json().catch(() => null);
              await doSubscribe();
            }
          } catch {}
        }
      } catch {
      }
    })();

    return () => { cancelled = true; };
  }, [user?.id, subscribeNonce]);

  useEffect(() => {
    
    
    
    
    const onAppInstalled = () => setSubscribeNonce(n => n + 1);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => window.removeEventListener('appinstalled', onAppInstalled);
  }, []);

  useEffect(() => {
    
    
    
    
    const onEnablePush = () => setSubscribeNonce(n => n + 1);
    window.addEventListener('echoza:enable-push', onEnablePush);
    return () => window.removeEventListener('echoza:enable-push', onEnablePush);
  }, []);

  useEffect(() => {
    
    
    
    const handleSwUpdate = () => setSubscribeNonce(n => n + 1);
    navigator.serviceWorker.addEventListener('controllerchange', handleSwUpdate);
    return () => navigator.serviceWorker.removeEventListener('controllerchange', handleSwUpdate);
  }, []);

  
  
  
  
  
  
  useEffect(() => {
    if (!user?.id) return;
    if (!canIOSReceivePush()) return;
    const handleVisibility = () => {
      if (!document.hidden) {
        setSubscribeNonce(n => n + 1);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    const refreshInterval = setInterval(() => {
      if (!document.hidden) {
        setSubscribeNonce(n => n + 1);
      }
    }, 30 * 60 * 1000);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      clearInterval(refreshInterval);
    };  }, [user?.id]);

  useEffect(() => {
    if (!user?.id) return;
    if (!('serviceWorker' in navigator)) return;
    let alive = true;
    const ping = () => {
      if (!alive) return;
      navigator.serviceWorker.ready.then(reg => {
        if (reg.active) reg.active.postMessage({ type: 'heartbeat' });
      }).catch(() => {});
    };
    const id = setInterval(ping, 5 * 60 * 1000);
    ping();
    return () => { alive = false; clearInterval(id); };
  }, [user?.id]);

  useEffect(() => {
    const handleSwMessage = (event: MessageEvent) => {
      if (!event.data) return;
      if (event.data.type === 'sw-push-received') {
        console.log('[Echoza-push] SW received push, hasData=', event.data.hasData, 'time=', event.data.time);
        return;
      }
      if (event.data.type === 'navigate-conversation') {
        const convId = event.data.conversationId;
        const conv = conversationsRef.current.find(c => c.id === convId);
        if (conv) handleSelectChatRef.current(convId, conv);
        return;
      }
      if (event.data.type === 'incoming-call') {
        const { callType, callerId, callerUsername } = event.data;
        if (!callerId) return;
        // This window already has the call with that caller open. Do not
        // answer the same call twice or show an ended toast for a live call.
        if ((showAudioCallRef.current || showVideoCallRef.current) && callContactRef.current?.id === callerId) {
          return;
        }
        const answeredElsewhere = answeredElsewhereRef.current;
        if (answeredElsewhere && answeredElsewhere.callerId === callerId && Date.now() - answeredElsewhere.at < 15000) {
          return;
        }
        void (async () => {
          // Every window of this account gets the same push message. Only one
          // window wins the claim and answers the call.
          const claimed = await claimIncomingCallAnswer(callerId);
          if (!claimed) return;
          // Another window may have answered while this one waited.
          if (showAudioCallRef.current || showVideoCallRef.current || inGroupCallRef.current) return;
          const answered = answeredElsewhereRef.current;
          if (answered && answered.callerId === callerId && Date.now() - answered.at < 15000) return;
          const live = incomingCallRef.current;
          if (live && live.caller.id === callerId && (callType === 'video' ? live.type === 'video' : true)) {
            handleAcceptCallRef.current();
            return;
          }
          try {
            const r = await fetch(apiUrl('/api/calls/pending'), { credentials: 'same-origin' });
            const p = r && r.ok ? await r.json() : null;
            if (!p || p.callerId !== callerId || !p.sdp) {
              if (!showAudioCallRef.current && !showVideoCallRef.current && !inGroupCallRef.current) {
                setCallEndedToast(true);
              }
              return;
            }
            autoAcceptCall(
              { id: p.callerId, username: p.callerUsername || callerUsername || 'Caller', avatar: p.callerAvatar || '' },
              (p.type === 'video' ? 'video' : 'audio') as 'audio' | 'video',
              p.sdp,
              p.candidates || [],
            );
          } catch {}
        })();
        return;
      }
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleSwMessage);
    };
  }, []);

  
  
  
  
  
  
  
  const deepLinkHandledRef = useRef(false);
  useEffect(() => {
    if (deepLinkHandledRef.current) return;
    const params = new URLSearchParams(window.location.search);
    const deepLinkConvId = params.get('conv');
    
    
    if (!deepLinkConvId) {
      deepLinkHandledRef.current = true;
      return;
    }
    
    
    if (conversations.length === 0) return;
    const conv = conversations.find(c => c.id === deepLinkConvId);
    if (!conv) {
      
      
      
      window.history.replaceState({}, '', '/dashboard');
      deepLinkHandledRef.current = true;
      return;
    }
    handleSelectChatRef.current(deepLinkConvId, conv);
    
    
    window.history.replaceState({}, '', '/dashboard');
    deepLinkHandledRef.current = true;
  }, [conversations]);

  const joinCallHandledRef = useRef(false);
  useEffect(() => {
    if (joinCallHandledRef.current) return;
    if (!user?.id) return;
    const params = new URLSearchParams(window.location.search);
    const joinCallerId = params.get('joinCall');
    if (!joinCallerId) {
      joinCallHandledRef.current = true;
      return;
    }
    joinCallHandledRef.current = true;
    window.history.replaceState({}, '', '/dashboard');
    const startedAt = Date.now();
    let settled = false;
    let attempts = 0;
    const finishDead = () => {
      if (settled) return;
      settled = true;
      if (!showAudioCallRef.current && !showVideoCallRef.current && !inGroupCallRef.current) {
        setCallEndedToast(true);
      }
    };
    const tryFetch = () => {
      if (settled) return;
      attempts++;
      fetch(apiUrl('/api/calls/pending'), { credentials: 'same-origin' })
        .then(r => (r && r.ok ? r.json() : null))
        .then(p => {
          if (settled) return;
          if (showAudioCallRef.current || showVideoCallRef.current || inGroupCallRef.current) {
            settled = true;
            return;
          }
          if (p && p.callerId === joinCallerId && p.sdp) {
            if (Date.now() - (p.ts || 0) > 60000) {
              finishDead();
              return;
            }
            settled = true;
            autoAcceptCall(
              { id: p.callerId, username: p.callerUsername || 'Caller', avatar: p.callerAvatar || '' },
              (p.type === 'video' ? 'video' : 'audio') as 'audio' | 'video',
              p.sdp,
              p.candidates || [],
            );
            return;
          }
          if (p && p.callerId !== joinCallerId) {
            finishDead();
            return;
          }
          if (p === null && (attempts >= 2 || Date.now() - startedAt > 4000)) {
            finishDead();
          }
        })
        .catch(() => {
          if (Date.now() - startedAt > 6000) finishDead();
        });
    };
    tryFetch();
    const retry = setInterval(() => {
      if (settled) {
        clearInterval(retry);
        return;
      }
      if (Date.now() - startedAt > 8000) {
        clearInterval(retry);
        finishDead();
        return;
      }
      tryFetch();
    }, 1200);
  }, [user?.id, autoAcceptCall]);







  const scrollToBottom = useCallback((force = false) => {
    setTimeout(() => {
      const el = messagesContainerRef.current;
      if (!el) {
        messagesEndRef.current?.scrollIntoView({ behavior: force ? 'auto' : 'smooth' });
        return;
      }
      if (force) {
        el.scrollTop = el.scrollHeight;
      } else {
        const { scrollTop, scrollHeight, clientHeight } = el;
        if (scrollHeight - scrollTop - clientHeight < 100) {
          messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
        }
      }
    }, 50);
  }, []);

  const scrollTickRef = useRef(false);

  const handleMessagesScroll = useCallback(() => {
    if (scrollTickRef.current) return;
    scrollTickRef.current = true;
    requestAnimationFrame(() => {
      scrollTickRef.current = false;
      const el = messagesContainerRef.current;
      if (!el) return;
      const { scrollTop, scrollHeight, clientHeight } = el;
      const nearBottom = scrollHeight - scrollTop - clientHeight < 100;
      setShowScrollDown(!nearBottom);
    });
  }, []);

  const scrollDownClick = useCallback(() => {
    const el = messagesContainerRef.current;
    if (el) {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    } else {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
    setShowScrollDown(false);
  }, []);

  
  
  
  
  
  

  
  
  
  
  
  
  
  const KEEPALIVE_INTERVAL = 16 * 60 * 1000;
  useEffect(() => {
    const ping = () => {
      fetch(apiUrl('/api/health')).catch(() => {});
    };
    ping();
    const id = setInterval(ping, KEEPALIVE_INTERVAL);
    return () => clearInterval(id);
  }, []);

  
  useEffect(() => {
    if (!socket) return;

    setConversationsLoaded(true);

    
    
    
    
    
    socket.emit('conversations:list');

    socket.on('conversations:list', (data: any) => {
      if (!Array.isArray(data)) {
        console.error('[Dashboard] conversations:list payload not array, ignoring', data);
        return;
      }
      const dataIds = new Set((data as any[]).map((c: any) => c.id));
      const missing = conversationsRef.current.filter(c => !dataIds.has(c.id));
      const merged = missing.length > 0 ? [...(data as any[]), ...missing] : data;
      
      
      
      const withActiveCleared = activeChatRef.current
        ? merged.map((c: any) => c.id === activeChatRef.current ? { ...c, unread: 0 } : c)
        : merged;
      setConversations(dedupeConversations(withActiveCleared));
      if (!appReadyDispatchedRef.current) {
        appReadyDispatchedRef.current = true;
        window.dispatchEvent(new CustomEvent('echoza:app-ready'));
      }
    });

    socket.on('conversation:update', ({ conversationId }: { conversationId: string }) => {
      socket.emit('conversations:list');
    });

    socket.on('conversation:deleted', ({ conversationId }: { conversationId: string }) => {
      setConversations(prev => prev.filter(c => c.id !== conversationId));
      if (activeChatRef.current === conversationId) {
        setActiveChat(null);
        setActiveConv(null);
        setMessages([]);
        setMessagesLoading(false);
      }
    });

    socket.on('messages:deleted', ({ messageIds, conversationId }: { messageIds: string[]; conversationId: string }) => {
      setMessages(prev => prev.filter(m => !messageIds.includes(m.id)));
      setConversations(prev => prev.map(c =>
        c.id === conversationId ? { ...c, unread: 0 } : c
      ));
      setDeleteMode(false);
      setSelectedMessages(new Set());
    });

    return () => {
      socket.off('server:diag');
      socket.off('conversations:list');
      socket.off('conversation:update');
      socket.off('conversation:deleted');
      socket.off('messages:deleted');
    };
  }, [socket]);

  useEffect(() => {
    if (!socket) return;

    const onReconnect = () => {
      socket.emit('conversations:list');
      if (activeChatRef.current) {
        socket.emit('messages:get', { conversationId: activeChatRef.current });
      }
    };
    socket.io.on('reconnect', onReconnect);

    
    
    
    
    
    socket.on('message:sent', (message: any) => {
      if (message.clientId) removeFromOutbox(message.clientId);
      if (message.conversationId === activeChatRef.current) {
        setMessages(prev => {
          const withoutOptimistic = message.clientId
            ? prev.filter((m) => m.id !== message.clientId)
            : prev;
          if (withoutOptimistic.some((m) => m.id === message.id)) return withoutOptimistic;
          return [...withoutOptimistic, { ...message, _sending: false }];
        });
      }
      socket.emit('conversations:list');
    });

    
    
    
    
    
    socket.on('connect', () => {
      if (activeChatRef.current) {
        socket.emit('conversation:viewing', { conversationId: activeChatRef.current });
      }
      try {
        const pending = loadOutbox();
        for (const entry of pending) {
          const { id, createdAt, ...rest } = entry;
          socket.emit('message:send', { ...rest, clientId: id });
        }
      } catch {}
    });

    
    
    
    const outboxFlushInterval = setInterval(() => {
      if (!socket.connected) return;
      try {
        const entries = loadOutbox();
        if (entries.length === 0) return;
        const now = Date.now();
        for (const entry of entries) {
          const age = now - new Date(entry.createdAt).getTime();
          if (age > 6000) {
            const { id, createdAt, ...rest } = entry;
            socket.emit('message:send', { ...rest, clientId: id });
          }
        }
      } catch {}
    }, 5000);

    socket.on('message:new', (message: any) => {
      
      
      
      if (message.senderId === userRef.current?.id ||
          (message.senderUsername && message.senderUsername === userRef.current?.username)) return;

      const isActive = message.conversationId === activeChatRef.current;
      const senderName = message.senderUsername || message.senderId.slice(0, 6);

      if (isActive) {
        setMessages(prev => {
          if (prev.some(m => m.id === message.id)) return prev;
          return [...prev, message];
        });
        setConversations(prev => prev.map(c =>
          c.id === message.conversationId ? { ...c, unread: 0 } : c
        ));
        
        
        
        socket.emit('message:read', { messageId: message.id, conversationId: message.conversationId });
      } else {
        notify('Echoza', senderName + ': ' + (formatMessagePreview(message.content) || 'Sent an attachment'), message.conversationId, { conversationId: message.conversationId, url: '/' });
      }

      socket.emit('conversations:list');
    });

    socket.on('typing:start', ({ userId: typingUserId, username: typingUsername, conversationId }: { userId: string; username?: string; conversationId: string }) => {
      if (conversationId === activeChatRef.current) {
        setTypingUsers(prev => new Set(prev).add(typingUserId));
        if (typingUsername) setTypingNames(prev => new Map(prev).set(typingUserId, typingUsername));
      }
    });

    socket.on('typing:stop', ({ userId: typingUserId, conversationId }: { userId: string; username?: string; conversationId: string }) => {
      if (conversationId === activeChatRef.current) {
        setTypingUsers(prev => {
          const next = new Set(prev);
          next.delete(typingUserId);
          return next;
        });
      }
    });

    socket.on('call:offer', ({ from, username: callerUsername, avatar: callerAvatar, type: callType, sdp, groupId }: { from: string; username: string; avatar: string; type: 'audio' | 'video'; sdp: string; groupId?: string }) => {
      if (groupId) return;
      const offerAction = decideIncomingOffer({
        inGroupCall: inGroupCallRef.current,
        callUiActive: showAudioCallRef.current || showVideoCallRef.current,
        currentCallerId: callContactRef.current?.id || null,
        acceptedCallerId: acceptedCallIdRef.current,
      }, from);
      if (offerAction === 'ignore') return;
      if (offerAction === 'decline') {
        if (socket) socket.emit('call:end', { receiverId: from });
        return;
      }
      const currentPendingCaller = incomingCallRef.current?.caller.id;
      if (currentPendingCaller && currentPendingCaller !== from) {
        earlyIceCandidatesRef.current[currentPendingCaller] = [];
        if (earlyIceCleanupTimersRef.current[currentPendingCaller]) {
          clearTimeout(earlyIceCleanupTimersRef.current[currentPendingCaller]);
          delete earlyIceCleanupTimersRef.current[currentPendingCaller];
        }
      }
      
      
      if (!earlyIceCandidatesRef.current[from]) {
        earlyIceCandidatesRef.current[from] = [];
      }
      const nextIncomingCall = {
        caller: { id: from, username: callerUsername, avatar: callerAvatar },
        type: callType || 'audio',
        sdp,
      } as const;
      incomingCallRef.current = nextIncomingCall;
      setIncomingCall(nextIncomingCall);
      setIncomingCandidates(earlyIceCandidatesRef.current[from] || []);
    });

    const onEarlyIceCandidate = ({ from, candidate }: { from: string; candidate: RTCIceCandidateInit }) => {
      
      
      if (!from || !candidate || typeof candidate.candidate !== 'string' || !candidate.candidate) return;
      const pendingCall = incomingCallRef.current;
      const allowedCallerId = pendingCall?.caller.id || acceptedCallIdRef.current;
      
      
      
      if (allowedCallerId && allowedCallerId !== from) return;
      const queued = earlyIceCandidatesRef.current[from] || (earlyIceCandidatesRef.current[from] = []);
      const duplicate = queued.some(existing =>
        existing.candidate === candidate.candidate &&
        existing.sdpMid === candidate.sdpMid &&
        existing.sdpMLineIndex === candidate.sdpMLineIndex
      );
      if (!duplicate && queued.length < 64) queued.push(candidate);
      if (!earlyIceCleanupTimersRef.current[from]) {
        earlyIceCleanupTimersRef.current[from] = setTimeout(() => {
          earlyIceCandidatesRef.current[from] = [];
          delete earlyIceCleanupTimersRef.current[from];
        }, 60000);
      }
    };
    socket.on('call:ice-candidate', onEarlyIceCandidate);

    socket.on('call:offer', ({ from, username: callerUsername, avatar: callerAvatar, type: callType, sdp, groupId }: { from: string; username: string; avatar: string; type: 'audio' | 'video'; sdp: string; groupId?: string }) => {
      if (!groupId) return;
      if (showAudioCallRef.current || showVideoCallRef.current || inGroupCallRef.current) return;
      if (incomingCallRef.current || incomingGroupCallRef.current) return;
      const conv = conversationsRef.current.find(c => c.id === groupId && c.isGroup);
      const groupName = (conv && conv.groupName) || callerUsername + "'s group";
      earlyIceCandidatesRef.current[from] = earlyIceCandidatesRef.current[from] || [];
      const nextGroupCall = {
        groupId, groupName,
        initiator: { id: from, username: callerUsername, avatar: callerAvatar },
        type: (callType || 'audio') as 'audio' | 'video',
        sdp,
      };
      incomingGroupCallRef.current = nextGroupCall;
      setIncomingGroupCall(nextGroupCall);
    });

    socket.on('call:group-left', ({ from, groupId: evGroupId }: { from: string; groupId?: string }) => {
      if (incomingGroupCallRef.current && incomingGroupCallRef.current.initiator.id === from
          && (!evGroupId || evGroupId === incomingGroupCallRef.current.groupId)) {
        incomingGroupCallRef.current = null;
        setIncomingGroupCall(null);
      }
    });

    // Another window or device of this account answered a call that is still
    // ringing here, or answered a call this window also answered by mistake.
    // Drop the ring without calling the peer back.
    socket.on('call:answered', ({ callerId, groupId, duplicate }: { callerId: string; groupId?: string; duplicate?: boolean }) => {
      if (groupId) {
        const groupRing = incomingGroupCallRef.current;
        if (groupRing && groupRing.groupId === groupId && groupRing.initiator.id === callerId) {
          incomingGroupCallRef.current = null;
          setIncomingGroupCall(null);
        }
        return;
      }
      answeredElsewhereRef.current = { callerId, at: Date.now() };
      if (incomingCallRef.current?.caller.id === callerId) {
        earlyIceCandidatesRef.current[callerId] = [];
        if (earlyIceCleanupTimersRef.current[callerId]) {
          clearTimeout(earlyIceCleanupTimersRef.current[callerId]);
          delete earlyIceCleanupTimersRef.current[callerId];
        }
        incomingCallRef.current = null;
        setIncomingCall(null);
        setIncomingCandidates([]);
      }
      // Two windows auto-answered the same call. The other window owns the
      // live call, so close this copy without sending call:end to the caller.
      if (duplicate && (showAudioCallRef.current || showVideoCallRef.current) && callContactRef.current?.id === callerId) {
        resetCallState();
      }
    });

    socket.on('call:end', ({ from, groupId }: { from: string; groupId?: string }) => {
      if (incomingGroupCallRef.current
          && incomingGroupCallRef.current.initiator.id === from
          && (!groupId || groupId === incomingGroupCallRef.current.groupId)) {
        incomingGroupCallRef.current = null;
        setIncomingGroupCall(null);
      }
      if (inGroupCallRef.current) return;
      // Group call signalling must not touch the 1:1 call state.
      if (groupId) return;
      earlyIceCandidatesRef.current[from] = [];
      if (earlyIceCleanupTimersRef.current[from]) {
        clearTimeout(earlyIceCleanupTimersRef.current[from]);
        delete earlyIceCleanupTimersRef.current[from];
      }
      if (acceptedCallIdRef.current === from) acceptedCallIdRef.current = null;
      if (incomingCallRef.current?.caller.id === from) {
        incomingCallRef.current = null;
        setIncomingCall(null);
        setIncomingCandidates([]);
      }
      const activePeerId = callContactRef.current?.id ?? activeConvRef.current?.contact?.id;
      if ((showAudioCallRef.current || showVideoCallRef.current) && activePeerId === from) {
        resetCallState();
      }
    });

    socket.on('profile:updateResult', (result: { success?: boolean; username?: string; avatar?: string }) => {
      if (result.success && result.username) {
        updateUserRef.current({ username: result.username, avatar: result.avatar || '' });
      }
    });

    return () => {
      clearInterval(outboxFlushInterval);
      socket.io.off('reconnect', onReconnect);
      for (const timer of Object.values(earlyIceCleanupTimersRef.current)) clearTimeout(timer);
      earlyIceCleanupTimersRef.current = {};
      earlyIceCandidatesRef.current = {};
      acceptedCallIdRef.current = null;
      if (directStartHandlerRef.current) {
        socket.off('direct:started', directStartHandlerRef.current);
        directStartHandlerRef.current = null;
      }
      incomingCallRef.current = null;
      socket.off('message:sent');
      socket.off('message:new');
      socket.off('typing:start');
      socket.off('typing:stop');
      socket.off('call:offer');
      socket.off('call:group-left');
      socket.off('call:ice-candidate', onEarlyIceCandidate);
      socket.off('call:answered');
      socket.off('call:end');
      socket.off('profile:updateResult');
    };
  }, [socket]);

  useEffect(() => {
    scrollToBottom();
  }, [messages, scrollToBottom]);

  useEffect(() => {
    if (!messagesContainerRef.current || !activeChat) return;

    const currentCount = typingUsers.size;
    const prevCount = prevTypingCountRef.current;
    prevTypingCountRef.current = currentCount;

    if (currentCount > 0 && prevCount === 0) {
      const el = messagesContainerRef.current;
      savedScrollTopRef.current = el.scrollTop;
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    } else if (currentCount === 0 && prevCount > 0 && savedScrollTopRef.current !== null) {
      const el = messagesContainerRef.current;
      const saved = savedScrollTopRef.current;
      savedScrollTopRef.current = null;
      el.scrollTo({ top: saved, behavior: 'smooth' });
    }
  }, [typingUsers, activeChat]);

  const TYPING_TIMEOUT_MS = 8000;
  useEffect(() => {
    if (typingUsers.size === 0) return;
    const t = setTimeout(() => {
      setTypingUsers(new Set());
      setTypingNames(new Map());
    }, TYPING_TIMEOUT_MS);
    return () => clearTimeout(t);
  }, [typingUsers]);

  const handleSelectChat = (conversationId: string, conv: Conversation) => {
    setActiveChat(conversationId);
    setActiveConv(conv);
    setMessages([]);
    if (messagesLoadingTimerRef.current) clearTimeout(messagesLoadingTimerRef.current);
    setMessagesLoading(true);
    messagesLoadingTimerRef.current = setTimeout(() => setMessagesLoading(false), 10000);
    setTypingUsers(new Set());
    setTypingNames(new Map());
    setShowSidebar(false);
    setDeleteMode(false);
    setSelectedMessages(new Set());
    savedScrollTopRef.current = null;
    prevTypingCountRef.current = 0;
    forceScrollNext.current = true;

    if (socket) {
      socket.emit('conversation:viewing', { conversationId });
      socket.emit('messages:get', { conversationId });
    }
  };
  const handleSelectChatRef = useRef(handleSelectChat);
  handleSelectChatRef.current = handleSelectChat;

  const handleDeleteChat = (conversationId: string) => {
    if (socket) {
      socket.emit('conversation:delete', { conversationId });
    }
  };

  const toggleDeleteMode = () => {
    setDeleteMode(prev => !prev);
    setSelectedMessages(new Set());
  };

  const toggleSelectMessage = (messageId: string) => {
    setSelectedMessages(prev => {
      const next = new Set(prev);
      if (next.has(messageId)) next.delete(messageId); else next.add(messageId);
      return next;
    });
  };

  const handleDeleteSelected = () => {
    if (!socket || !activeChat || selectedMessages.size === 0) return;
    const ids = Array.from(selectedMessages);
    setMessages(prev => prev.filter(m => !ids.includes(m.id)));
    setDeleteMode(false);
    setSelectedMessages(new Set());
    socket.emit('messages:delete', {
      messageIds: ids,
      conversationId: activeChat,
    });
  };

  
  
  
  useEffect(() => {
    if (!socket) return;

    socket.on('messages:list', (pkt: any) => {
      const { conversationId, messages: msgs } = pkt || {};
      if (!Array.isArray(msgs) || typeof conversationId !== 'string') {
        console.error('[Dashboard] messages:list payload missing/invalid, ignoring', pkt);
        return;
      }
      if (conversationId !== activeChatRef.current) return;
      if (messagesLoadingTimerRef.current) clearTimeout(messagesLoadingTimerRef.current);
      setMessagesLoading(false);
      const valid = msgs.filter((m: any) =>
        m && typeof m.id === 'string' && typeof m.conversationId === 'string'
      );
      setMessages(valid);
      scrollToBottom(forceScrollNext.current);
      forceScrollNext.current = false;

      setConversations(prev => prev.map(c =>
        c.id === conversationId ? { ...c, unread: 0 } : c
      ));

      msgs.forEach(m => {
        if (m.senderId !== userRef.current?.id && !m.read) {
          socket.emit('message:read', { messageId: m.id, conversationId });
        }
      });
    });

    return () => { socket.off('messages:list'); };
  }, [socket]);

  
  
  useEffect(() => {
    if (!socket) return;

    const handler = ({ messageId }: { messageId: string }) => {
      setMessages(prev =>
        prev.map(m => (m.id === messageId ? { ...m, read: true } : m))
      );
    };

    socket.on('message:read-status', handler);
    return () => { socket.off('message:read-status', handler); };
  }, [socket]);

  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  useEffect(() => {
    if (!socket) return;

    socket.on('participant:change', ({ groupId, userId: changedUserId, op }: { groupId: string; userId: string; op: 'INSERT' | 'DELETE' }) => {
      const isAboutSelf = changedUserId === userRef.current?.id;
      const isActive = groupId === activeChatRef.current;

      
      
      if (op === 'DELETE' && isAboutSelf) {
        setConversations(prev => prev.filter(c => c.id !== groupId));
        if (isActive) {
          setActiveChat(null);
          setActiveConv(null);
          setMessages([]);
          setMessagesLoading(false);
          setTypingUsers(new Set());
        }
        return;
      }

      
      
      
      if (isAboutSelf || conversationsRef.current.some(c => c.id === groupId)) {
        fetch(apiUrl('/api/conversations'), { credentials: 'same-origin' })
          .then(r => r.json())
          .then(data => setConversations(dedupeConversations(data)))
          .catch(() => {});
      }
    });

    return () => {
      socket.off('participant:change');
    };
  }, [socket]);

  const handleSend = (content: string, attachments?: { file: File; preview?: string; type: string }[]) => {
    if (!socket || !activeConv) return;

    const toDataUrl = (file: File): Promise<string> => new Promise((resolve, reject) => {
      if (file.type.startsWith('image/')) {
        const img = new Image();
        const blobUrl = URL.createObjectURL(file);
        img.onload = () => {
          URL.revokeObjectURL(blobUrl);
          let w = img.naturalWidth;
          let h = img.naturalHeight;
          const max = 1200;
          if (w > max || h > max) {
            if (w > h) { h = h * max / w; w = max; }
            else { w = w * max / h; h = max; }
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          canvas.getContext('2d')!.drawImage(img, 0, 0, w, h);
          canvas.toBlob(blob => {
            if (!blob) { reject(new Error('Could not process image')); return; }
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result as string);
            reader.onerror = reject;
            reader.readAsDataURL(blob);
          }, 'image/jpeg', 0.8);
        };
        img.onerror = () => { URL.revokeObjectURL(blobUrl); reject(); };
        img.src = blobUrl;
      } else {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      }
    });

    const processAttachments = async () => {
      if (!attachments || attachments.length === 0) return undefined;

      const processed: Attachment[] = [];
      for (const att of attachments) {
        const base: Attachment = {
          name: att.file.name,
          type: att.type as any,
          mime: att.file.type,
          size: att.file.size,
        };
        try {
          base.data = await toDataUrl(att.file);
        } catch {
          continue;
        }
        processed.push(base);
      }
      return processed.length > 0 ? processed : undefined;
    };

    const uploadAttachment = async (att: Attachment): Promise<{ url: string; size: number }> => {
      const dataMime = /^data:([^;,]+)/.exec(att.data || '')?.[1] || att.mime;
      const r = await fetch(apiUrl('/api/uploads'), {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: att.name, mime: dataMime, data: att.data }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d?.url) throw new Error(d?.error || 'Upload failed. Please try again.');
      return { url: d.url, size: Number(d.size) || att.size };
    };

    processAttachments().then(async processedAttachments => {
      
      
      let payloadAttachments: Attachment[] | undefined;
      if (processedAttachments && processedAttachments.length > 0) {
        try {
          payloadAttachments = [];
          for (const a of processedAttachments) {
            const up = await uploadAttachment(a);
            payloadAttachments.push({
              name: a.name, type: a.type, mime: a.mime,
              size: up.size, url: up.url,
            });
          }
        } catch (err: any) {
          alert(err?.message || 'Upload failed. Please try again.');
          return;
        }
      }

      
      
      
      
      
      
      const clientId = newClientId();
      const payload: any = { content, clientId };
      if (payloadAttachments && payloadAttachments.length > 0) {
        payload.attachments = payloadAttachments;
      }

      if (activeConv.isGroup) {
        payload.groupId = activeConv.id;
      } else if (activeConv.contact) {
        payload.receiverId = activeConv.contact.id;
      }

      if (!payloadAttachments) {
        addToOutbox({
          id: clientId,
          content,
          receiverId: payload.receiverId,
          groupId: payload.groupId,
          createdAt: new Date().toISOString(),
        });
      }

      
      
      
      
      setMessages(prev => [
        ...prev,
        {
          id: clientId,
          conversationId: activeChat!,
          senderId: user?.id || '',
          senderUsername: user?.username,
          content,
          attachments: processedAttachments,
          read: false,
          createdAt: new Date().toISOString(),
          isGroup: !!activeConv.isGroup,
          _sending: true,
        } as any,
      ]);
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          const el = messagesContainerRef.current;
          if (el) {
            el.scrollTop = el.scrollHeight;
          } else {
            messagesEndRef.current?.scrollIntoView({ behavior: 'auto' });
          }
        });
      });

      socket.emit('message:send', payload);
    });

    const preview = content.trim()
      ? content
      : attachments?.length === 1
        ? (attachments[0].type === 'video' ? 'Video'
          : attachments[0].type === 'image' ? 'Image'
          : attachments[0].type === 'audio' ? 'Audio'
          : 'File')
        : attachments?.length
          ? 'Attachments'
          : '';

    setConversations(prev => prev.map(c =>
      c.id === activeChat
        ? { ...c, lastMessage: preview, lastTime: new Date().toISOString() }
        : c
    ));
  };

  const handleTypingStart = () => {
    if (!socket || !activeConv || !activeChat) return;
    if (activeConv.isGroup) {
      socket.emit('typing:start', { groupId: activeConv.id });
    } else if (activeConv.contact) {
      socket.emit('typing:start', { receiverId: activeConv.contact.id, conversationId: activeChat });
    }
  };

  const handleTypingStop = () => {
    if (!socket || !activeConv || !activeChat) return;
    if (activeConv.isGroup) {
      socket.emit('typing:stop', { groupId: activeConv.id });
    } else if (activeConv.contact) {
      socket.emit('typing:stop', { receiverId: activeConv.contact.id, conversationId: activeChat });
    }
  };

  const handleSearch = (query: string) => {
    if (!socket) return;
    if (!query.trim()) {
      socket.emit('conversations:list');
      return;
    }
    socket.emit('conversations:list');
    setConversations(prev =>
      prev.filter(c => {
        const name = c.isGroup ? c.groupName : c.contact?.username;
        return name?.toLowerCase().includes(query.toLowerCase());
      })
    );
  };

  const handleStartDirect = (receiverId: string) => {
    if (!socket) return;
    if (directStartHandlerRef.current) {
      socket.off('direct:started', directStartHandlerRef.current);
      directStartHandlerRef.current = null;
    }
    const onStarted = ({
      conversationId,
      receiverUsername,
      receiverAvatar,
    }: {
      conversationId: string | null;
      receiverUsername?: string;
      receiverAvatar?: string;
      error?: string;
    }) => {
      directStartHandlerRef.current = null;
      if (!conversationId) return;
      const existing = conversationsRef.current.find(c => c.id === conversationId)
        || conversationsRef.current.find(c => !c.isGroup && c.contact?.id === receiverId);
      const sameConversation = existing?.id === conversationId;
      const conv: Conversation = {
        id: conversationId,
        isGroup: false,
        contact: {
          id: receiverId,
          username: receiverUsername || existing?.contact?.username || '',
          avatar: receiverAvatar || existing?.contact?.avatar || '',
        },
        lastMessage: sameConversation ? existing?.lastMessage || '' : '',
        lastTime: sameConversation ? existing?.lastTime || '' : '',
        unread: 0,
      };
      setConversations(prev => {
        const rest = prev.filter(c =>
          c.id !== conversationId && (c.isGroup || c.contact?.id !== receiverId)
        );
        return [conv, ...rest];
      });
      handleSelectChat(conversationId, conv);
      socket.emit('conversations:list');
    };
    directStartHandlerRef.current = onStarted;
    socket.once('direct:started', onStarted);
    socket.emit('direct:start', { receiverId });
  };

  const handleGroupCreated = (conversationId: string) => {
    socket?.emit('conversations:list');
  };

  const maybeNudgeIOSInstall = (): boolean => {
    if (!shouldSuggestIOSInstall()) return true;
    try {
      if (localStorage.getItem('echoza-ios-call-nudge') === '1') return true;
      localStorage.setItem('echoza-ios-call-nudge', '1');
    } catch {}
    return window.confirm(
      'Installing Echoza makes calls and notifications more reliable. Tap OK to keep calling in Safari, or Cancel to add Echoza to your Home Screen first (Share → Add to Home Screen).',
    );
  };

  const startGroupCall = (type: 'audio' | 'video') => {
    if (!activeConv || !activeConv.isGroup) return;
    const members = (activeConv.members || []).map(m => ({ id: m.id, username: m.username, avatar: m.avatar }));
    setGroupCallType(type);
    setGroupInitialCandidates([]);
    setGroupCallConfig({
      groupId: activeConv.id,
      groupName: activeConv.groupName || 'Group call',
      members,
      direction: 'outgoing',
    });
    inGroupCallRef.current = true;
    setPresenceCallActive(true);
    setShowGroupCall(true);
  };

  const handleAudioCall = () => {
    if (!activeConv) return;
    if (activeConv.isGroup) { startGroupCall('audio'); return; }
    if (!canMakeWebRTCCall()) {
      alert('Calls are not supported in this browser. Open Echoza in a recent version of Safari, Chrome, or Firefox.');
      return;
    }
    if (!maybeNudgeIOSInstall()) return;
    setCallContact(activeConv.contact || null);
    setPresenceCallActive(true);
    setShowAudioCall(true);
  };

  const handleVideoCall = () => {
    if (!activeConv) return;
    if (activeConv.isGroup) { startGroupCall('video'); return; }
    if (!canMakeWebRTCCall()) {
      alert('Calls are not supported in this browser. Open Echoza in a recent version of Safari, Chrome, or Firefox.');
      return;
    }
    if (!maybeNudgeIOSInstall()) return;
    setCallContact(activeConv.contact || null);
    setPresenceCallActive(true);
    setShowVideoCall(true);
  };

  const handleAcceptGroupCall = () => {
    if (!incomingGroupCall || !user) return;
    const initiator = incomingGroupCall.initiator;
    const conv = conversations.find(c => c.id === incomingGroupCall.groupId && c.isGroup);
    let members = (conv && conv.members) || [];
    if (members.length === 0 && initiator.id !== user.id) {
      members = [{ ...initiator, online: false }];
    }
    const cleanMembers = members.map(m => ({ id: m.id, username: m.username, avatar: m.avatar }));
    if (!cleanMembers.some(m => m.id === user.id)) {
      cleanMembers.push({ id: user.id, username: user.username, avatar: '' });
    }
    inGroupCallRef.current = true;
    setGroupCallType(incomingGroupCall.type);
    setGroupInitialCandidates(earlyIceCandidatesRef.current[initiator.id] || []);
    earlyIceCandidatesRef.current[initiator.id] = [];
    setGroupCallConfig({
      groupId: incomingGroupCall.groupId,
      groupName: incomingGroupCall.groupName,
      members: cleanMembers,
      direction: 'incoming',
      initiatorId: initiator.id,
      initialSdp: incomingGroupCall.sdp,
    });
    setPresenceCallActive(true);
    setShowGroupCall(true);
    incomingGroupCallRef.current = null;
    setIncomingGroupCall(null);
  };

  const handleDeclineGroupCall = () => {
    if (!incomingGroupCall) return;
    if (socket) socket.emit('call:end', { receiverId: incomingGroupCall.initiator.id, groupId: incomingGroupCall.groupId });
    earlyIceCandidatesRef.current[incomingGroupCall.initiator.id] = [];
    incomingGroupCallRef.current = null;
    setIncomingGroupCall(null);
  };

  const [incomingSdp, setIncomingSdp] = useState<string | undefined>();
  const incomingTimerRef = useRef<ReturnType<typeof setTimeout>>(null);

  useEffect(() => {
    if (!incomingGroupCall) return;
    const t = setTimeout(() => handleDeclineGroupCall(), 60000);
    return () => clearTimeout(t);
  }, [incomingGroupCall]);

  useEffect(() => {
    if (incomingCall) {
      incomingTimerRef.current = setTimeout(() => {
        handleDeclineCall();
      }, 60000);
    }
    return () => {
      if (incomingTimerRef.current) clearTimeout(incomingTimerRef.current);
    };
  }, [incomingCall]);

  const autoAnsweredCallsRef = useRef<Set<string>>(new Set());
  const handleAcceptCall = () => {
    if (!incomingCall) return;
    const queuedCandidates = earlyIceCandidatesRef.current[incomingCall.caller.id] || (earlyIceCandidatesRef.current[incomingCall.caller.id] = []);
    acceptedCallIdRef.current = incomingCall.caller.id;
    setCallContact(incomingCall.caller);
    setIncomingSdp(incomingCall.sdp);
    
    
    
    setIncomingCandidates(queuedCandidates);
    incomingCallRef.current = null;

    setPresenceCallActive(true);
    if (incomingCall.type === 'audio') {
      setShowAudioCall(true);
    } else {
      setShowVideoCall(true);
    }
    setIncomingCall(null);
  };

  const handleAcceptCallRef = useRef(handleAcceptCall);
  handleAcceptCallRef.current = handleAcceptCall;

  const handleDeclineCall = () => {
    if (!socket || !incomingCall) return;
    socket.emit('call:end', { receiverId: incomingCall.caller.id });
    acceptedCallIdRef.current = null;
    earlyIceCandidatesRef.current[incomingCall.caller.id] = [];
    if (earlyIceCleanupTimersRef.current[incomingCall.caller.id]) {
      clearTimeout(earlyIceCleanupTimersRef.current[incomingCall.caller.id]);
      delete earlyIceCleanupTimersRef.current[incomingCall.caller.id];
    }
    incomingCallRef.current = null;
    setIncomingCandidates([]);
    setIncomingCall(null);
  };

  const typingUsername = activeConv?.isGroup
    ? 'Someone'
    : activeConv?.contact?.username || '';
  const typingNameFor = (uid: string): string => {
    if (activeConv?.isGroup) {
      return (
        typingNames.get(uid)
        || activeConv.members?.find(m => m.id === uid)?.username
        || messages.find(m => m.senderId === uid)?.senderUsername
        || 'Someone'
      );
    }
    return activeConv?.contact?.username || '';
  };

  const showTyping = Array.from(typingUsers).filter(id => {
    if (activeConv?.isGroup) return id !== user?.id;
    return true;
  });

  return (
    <Wrapper>
      {christmasSeason && <Snowfall />}
      {!conversationsLoaded && (
        <LoadingOverlay>
          <LoadingMark>e</LoadingMark>
          <LoadingSpinner />
          <LoadingText>getting your conversations...</LoadingText>
        </LoadingOverlay>
      )}
      <Sidebar
        conversations={conversations}
        activeChat={activeChat}
        onSelectChat={handleSelectChat}
        onDeleteChat={handleDeleteChat}
        onSearch={handleSearch}
        onAddChat={() => setShowNewChat(true)}
        onOpenSettings={() => { setSettingsFocusTotp(false); setShowSettings(true); }}
        showSidebar={showSidebar}
        onToggleSidebar={() => setShowSidebar(false)}
      />
      <Main>
        {showInactivityBanner && (
          <InactivityBanner role="status">
            <InactivityBannerBody>
              <strong>New here?</strong>{' '}
              Echoza accounts auto-delete after 2 weeks of inactivity. Every conversation, message, and contact goes with it. Sign in regularly to keep your account.
            </InactivityBannerBody>
            <InactivityBannerDismiss
              onClick={() => {
                try { localStorage.setItem('echoza-inactivityBannerDismissed', '1'); } catch {}
                setShowInactivityBanner(false);
              }}
            >
              Got it
            </InactivityBannerDismiss>
          </InactivityBanner>
        )}
        <TopBar
          conversation={activeConv}
          onAudioCall={handleAudioCall}
          onVideoCall={handleVideoCall}
          onToggleSidebar={() => setShowSidebar(s => !s)}
        />
        <ChatArea>
          {activeChat && activeConv ? (
            <>
              <MessagesContainer ref={messagesContainerRef} onScroll={handleMessagesScroll}>
                {messagesLoading && (
                  <MessagesLoading>
                    <MessagesBarTrack>
                      <MessagesBarFill />
                    </MessagesBarTrack>
                    <LoadingText>loading messages...</LoadingText>
                  </MessagesLoading>
                )}
                {!messagesLoading && messages.length === 0 && (
                  <EmptyChat>
                    <FiMessageSquare size={40} />
                    <p>
                      {christmasSeason
                        ? 'No messages yet. Say hello and share some holiday cheer!'
                        : 'No messages yet. Say hello!'}
                    </p>
                  </EmptyChat>
                )}
                {messages.map((msg, i) => {
                  const msgDate = new Date(msg.createdAt).toLocaleDateString();
                  const prevDate = i > 0 ? new Date(messages[i-1].createdAt).toLocaleDateString() : null;
                  const showDate = !prevDate || msgDate !== prevDate;
                  return (
                    <React.Fragment key={msg.id}>
                      {showDate && (
                        <DateSeparator>
                          <DateLabel>{new Date(msg.createdAt).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}</DateLabel>
                        </DateSeparator>
                      )}
                      <MessageBubble
                        message={msg}
                        showSenderName={!!activeConv.isGroup}
                        deleteMode={deleteMode}
                        isSelected={selectedMessages.has(msg.id)}
                        onToggleSelect={toggleSelectMessage}
                      />
                    </React.Fragment>
                  );
                })}
                {showTyping.map(uid => (
                  <TypingIndicator key={uid} username={typingNameFor(uid)} />
                ))}
                <MessagesEnd ref={messagesEndRef} />
              </MessagesContainer>
              <ScrollDownBtn $show={showScrollDown} onClick={scrollDownClick} aria-label="Scroll to latest message">
                <FiArrowDown />
              </ScrollDownBtn>
              <ChatInput
                key={activeChat}
                onSend={handleSend}
                onTypingStart={handleTypingStart}
                onTypingStop={handleTypingStop}
                deleteMode={deleteMode}
                selectedCount={selectedMessages.size}
                onToggleDeleteMode={toggleDeleteMode}
                onDeleteSelected={handleDeleteSelected}
              />
            </>
          ) : (
            <EmptyChat>
              {christmasSeason ? (
                <>
                  <ChristmasGreeting />
                  <p>
                    Tap the <FiMenu size={18} style={{ verticalAlign: 'middle' }} /> to start chatting
                  </p>
                </>
              ) : (
                <>
                  <FiMessageSquare size={60} />
                  <h3>Welcome to Echoza</h3>
                  <p>Select a conversation or click + to start</p>
                </>
              )}
            </EmptyChat>
          )}
        </ChatArea>
      </Main>

      {showAudioCall && (activeConv?.contact || callContact) && (
        <AudioCallUI
          contact={callContact || activeConv!.contact!}
          onEnd={resetCallState}
          socket={socket}
          user={user}
          direction={incomingSdp ? 'incoming' : 'outgoing'}
          initialSdp={incomingSdp}
          initialCandidates={incomingCandidates}
        />
      )}

      {showVideoCall && (activeConv?.contact || callContact) && (
        <VideoCallUI
          contact={callContact || activeConv!.contact!}
          onEnd={resetCallState}
          socket={socket}
          user={user}
          direction={incomingSdp ? 'incoming' : 'outgoing'}
          initialSdp={incomingSdp}
          initialCandidates={incomingCandidates}
        />
      )}

      {incomingCall && (
        <IncomingCall
          caller={incomingCall.caller}
          type={incomingCall.type}
          onAccept={handleAcceptCall}
          onDecline={handleDeclineCall}
        />
      )}

      {incomingGroupCall && (
        <IncomingCall
          caller={incomingGroupCall.initiator}
          type={incomingGroupCall.type}
          groupName={incomingGroupCall.groupName}
          onAccept={handleAcceptGroupCall}
          onDecline={handleDeclineGroupCall}
        />
      )}

      {showGroupCall && groupCallConfig && (
        <GroupCallUI
          group={{ id: groupCallConfig.groupId, name: groupCallConfig.groupName }}
          members={groupCallConfig.members}
          socket={socket}
          user={user}
          direction={groupCallConfig.direction}
          initialSdp={groupCallConfig.initialSdp}
          initialCandidates={groupInitialCandidates}
          initiatorId={groupCallConfig.initiatorId}
          type={groupCallType}
          onEnd={() => {
            inGroupCallRef.current = false;
            setPresenceCallActive(false);
            setShowGroupCall(false);
            setGroupCallConfig(null);
            setGroupInitialCandidates([]);
          }}
        />
      )}

      {showNewChat && socket && (
        <ConversationModal
          socket={socket}
          onClose={() => setShowNewChat(false)}
          onStartDirect={handleStartDirect}
          onGroupCreated={handleGroupCreated}
        />
      )}

      {showSettings && (
        <SettingsModal
          socket={socket}
          focusAuthenticator={settingsFocusTotp}
          onClose={() => { setShowSettings(false); setSettingsFocusTotp(false); }}
        />
      )}

      {user?.id && (
        <TotpReminderModal
          userId={user.id}
          onSetUp={() => { setSettingsFocusTotp(true); setShowSettings(true); }}
        />
      )}

      <PermissionOnboarding />
      <PwaGuide />
      <InstallBanner />
      {callEndedToast && <CallEndedToast>Call already ended</CallEndedToast>}
      {!showAudioCall && !showVideoCall && !showGroupCall && !incomingCall && !incomingGroupCall && (
        <Footer>© 2026 Arnav Jugessur · All Rights Reserved Echoza</Footer>
      )}
    </Wrapper>
  );
}
