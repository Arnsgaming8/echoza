import React, { useState, useEffect, useRef, useCallback } from 'react';
import styled, { keyframes } from 'styled-components';
import Sidebar from '../components/chat/Sidebar/Sidebar';
import TopBar from '../components/chat/TopBar/TopBar';
import MessageBubble from '../components/chat/MessageBubble/MessageBubble';
import ChatInput from '../components/chat/ChatInput/ChatInput';
import TypingIndicator from '../components/chat/TypingIndicator/TypingIndicator';
import AudioCallUI from '../components/call/AudioCallUI/AudioCallUI';
import VideoCallUI from '../components/call/VideoCallUI/VideoCallUI';
import IncomingCall from '../components/call/IncomingCall/IncomingCall';
import GroupCallModal from '../components/call/GroupCallModal/GroupCallModal';
import ConversationModal from '../components/chat/ConversationModal';
import SettingsModal from '../components/chat/SettingsModal';
import PwaGuide from '../components/onboarding/PwaGuide';
import InstallBanner from '../components/onboarding/InstallBanner';
import PermissionOnboarding from '../components/onboarding/PermissionOnboarding';
import { useSocket, setCallActive } from '../contexts/SocketContext';
import { useAuth } from '../contexts/AuthContext';

import { FiMessageSquare, FiChevronDown } from 'react-icons/fi';
import { apiUrl } from '../utils/api';
import { formatMessagePreview } from '../utils/messageText';
import { addToOutbox, loadOutbox, removeFromOutbox } from '../utils/messageOutbox';
import { canIOSReceivePush, isIOS } from '../utils/iosCapability';
import { getDeviceId } from '../utils/deviceId';
import type { GroupCallMember } from '../utils/useGroupCall';





function newClientId(): string {
  return (typeof crypto !== 'undefined' && 'randomUUID' in crypto)
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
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

const LoadingLogo = styled.img`
  width: 48px;
  height: 48px;
  animation: ${spin} 1s linear infinite;
`;

const LoadingSpinner = styled.div`
  width: 40px;
  height: 40px;
  border: 3px solid ${({ theme }) => theme.colors.border};
  border-top-color: ${({ theme }) => theme.colors.primary.echoBlue};
  border-radius: 50%;
  animation: ${spin} 0.8s linear infinite;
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
  position: relative;
  flex: 1;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  padding-bottom: 22px;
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

const MessagesEnd = styled.div`
  height: 8px;
`;

const ScrollToBottomButton = styled.button`
  position: absolute;
  right: 22px;
  bottom: 96px;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  border: 1px solid ${({ theme }) => theme.colors.border};
  background: ${({ theme }) => theme.colors.bg.card};
  color: ${({ theme }) => theme.colors.text.primary};
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.18);
  z-index: 15;
  transition: transform 0.15s ease;
  &:hover { transform: translateY(-1px); }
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


const CallEndedToast = styled.div`
  position: fixed;
  bottom: 84px;
  left: 50%;
  transform: translateX(-50%);
  background: rgba(30, 30, 30, 0.92);
  color: #fff;
  padding: 10px 18px;
  border-radius: 999px;
  font-size: 13px;
  z-index: 1200;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.3);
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

async function probePushSubscription(subscription: PushSubscription): Promise<boolean> {
  return new Promise((resolve) => {
    let nonce: string | null = null;
    let acked: string | null = null;
    let settled = false;
    const finish = (alive: boolean) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      navigator.serviceWorker.removeEventListener('message', onMessage);
      resolve(alive);
    };
    const onMessage = (event: MessageEvent) => {
      const data = event.data;
      if (data && data.type === 'push-probe-ack' && typeof data.nonce === 'string') {
        acked = data.nonce;
        if (nonce && acked === nonce) finish(true);
      }
    };
    const timer = setTimeout(() => finish(true), 4000);
    navigator.serviceWorker.addEventListener('message', onMessage);
    fetch(apiUrl('/api/push/probe'), {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint: subscription.endpoint }),
    })
      .then((res) => res.json().catch(() => null))
      .then((data) => {
        if (settled) return;
        if (!data) { finish(true); return; }
        if (data.gone) { finish(false); return; }
        if (typeof data.nonce === 'string') {
          nonce = data.nonce;
          if (acked === nonce) finish(true);
        } else {
          finish(true);
        }
      })
      .catch(() => finish(true));
  });
}

function decideIncomingCall(
  state: { inGroupCall: boolean; callUiActive: boolean; currentCallerId: string | null; acceptedCallerId: string | null },
  from: string,
): 'show' | 'ignore' | 'decline' {
  if (state.inGroupCall) return 'ignore';
  if (state.callUiActive) return state.currentCallerId === from ? 'ignore' : 'decline';
  if (state.acceptedCallerId && state.acceptedCallerId !== from) return 'ignore';
  return 'show';
}

function browserSupportsCalls(): boolean {
  return typeof window !== 'undefined' && typeof RTCPeerConnection !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
}

function confirmIosCall(): boolean {
  if (!isIOS()) return true;
  try {
    if (localStorage.getItem('echoza-ios-call-nudge') === '1') return true;
    localStorage.setItem('echoza-ios-call-nudge', '1');
  } catch {}
  return window.confirm('Installing Echoza makes calls and notifications more reliable. Tap OK to keep calling in Safari, or Cancel to add Echoza to your Home Screen first (Share → Add to Home Screen).');
}

export default function Dashboard() {
  const { socket, onlineUsers, connected } = useSocket();
  const { user } = useAuth();

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const conversationsRef = useRef(conversations);
  conversationsRef.current = conversations;
  const [conversationsLoaded, setConversationsLoaded] = useState(true);
  const [activeChat, setActiveChat] = useState<string | null>(null);
  const [activeConv, setActiveConv] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [typingUsers, setTypingUsers] = useState<Set<string>>(new Set());
  const [typingNames, setTypingNames] = useState<Record<string, string>>({});
  const [showScrollToBottom, setShowScrollToBottom] = useState(false);
  const [callContact, setCallContact] = useState<Contact | null>(null);
  const [showAudioCall, setShowAudioCall] = useState(false);
  const [showVideoCall, setShowVideoCall] = useState(false);
  const [incomingCall, setIncomingCall] = useState<{
    caller: { id: string; username: string; avatar: string };
    type: 'audio' | 'video';
    sdp: string;
  } | null>(null);
  const [incomingCandidates, setIncomingCandidates] = useState<RTCIceCandidateInit[]>([]);
  const [incomingGroupCall, setIncomingGroupCall] = useState<{
    groupId: string;
    groupName: string;
    initiator: { id: string; username: string; avatar: string };
    type: 'audio' | 'video';
    sdp: string;
  } | null>(null);
  const [groupCall, setGroupCall] = useState<{
    groupId: string;
    groupName: string;
    members: GroupCallMember[];
    direction: 'outgoing' | 'incoming';
    initiatorId?: string;
    initialSdp?: string;
  } | null>(null);
  const [groupCallType, setGroupCallType] = useState<'audio' | 'video'>('video');
  const [groupCallCandidates, setGroupCallCandidates] = useState<RTCIceCandidateInit[]>([]);
  const [callEndedNotice, setCallEndedNotice] = useState(false);
  const [showNewChat, setShowNewChat] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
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
  const showAudioCallRef = useRef(showAudioCall);
  showAudioCallRef.current = showAudioCall;
  const showVideoCallRef = useRef(showVideoCall);
  showVideoCallRef.current = showVideoCall;
  const callContactRef = useRef(callContact);
  callContactRef.current = callContact;
  const incomingCallRef = useRef(incomingCall);
  incomingCallRef.current = incomingCall;
  const incomingGroupCallRef = useRef(incomingGroupCall);
  incomingGroupCallRef.current = incomingGroupCall;
  const acceptedCallerIdRef = useRef<string | null>(null);
  const groupCallActiveRef = useRef(false);
  const pendingCandidatesRef = useRef<Record<string, RTCIceCandidateInit[]>>({});
  const pendingCandidateTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const acceptIncomingCallRef = useRef<() => void>(() => {});

  const notify = useCallback((title: string, body: string, tag?: string, data?: any) => {
    const opts = { body, icon: '/icon-192-v2.png', tag, data: data || {} };
    
    if (navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({ type: 'show-notification', title, ...opts });
    } else if ('serviceWorker' in navigator) {
      navigator.serviceWorker.ready.then(reg => {
        if (navigator.serviceWorker.controller) {
          navigator.serviceWorker.controller.postMessage({ type: 'show-notification', title, ...opts });
        } else {
          reg.showNotification(title, opts);
        }
      });
    }
    
    if ('Notification' in window && Notification.permission === 'granted') {
      try { new Notification(title, opts); } catch {}
    }
  }, []);

  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  const [subscribeNonce, setSubscribeNonce] = useState(0);

  useEffect(() => {
    if (!user?.id) return;
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
    if (!canIOSReceivePush()) return;
    
    
    
    
    if (typeof Notification !== 'undefined' && Notification.permission !== 'granted') return;

    
    
    
    
    
    
    
    
    const snapshotUserId = user.id;

    let cancelled = false;
    (async () => {
      try {
        
        
        
        
        
        const vapidRes = await fetch(apiUrl('/api/push/vapid-public-key'));
        if (!vapidRes.ok || cancelled) return;
        const { publicKey } = await vapidRes.json();
        if (!publicKey || cancelled) return;

        let readyTimer: ReturnType<typeof setTimeout> | undefined;
        let reg: ServiceWorkerRegistration;
        try {
          reg = await Promise.race([
            navigator.serviceWorker.ready,
            new Promise<never>((_, reject) => {
              readyTimer = setTimeout(() => reject(new Error('serviceWorker.ready timed out')), 20000);
            }),
          ]);
        } finally {
          if (readyTimer) clearTimeout(readyTimer);
        }
        if (cancelled) return;

        let sub = await reg.pushManager.getSubscription().catch(() => null);
        if (sub) {
          const currentKey = urlBase64ToUint8Array(publicKey);
          const subKey = sub.options?.applicationServerKey as ArrayBuffer | Uint8Array | undefined;
          const subKeyArr = subKey instanceof Uint8Array
            ? subKey
            : subKey instanceof ArrayBuffer
              ? new Uint8Array(subKey)
              : null;
          let needsNewSub = false;
          if (subKeyArr) {
            if (subKeyArr.length !== currentKey.length) {
              needsNewSub = true;
            } else {
              for (let i = 0; i < currentKey.length; i++) {
                if (subKeyArr[i] !== currentKey[i]) { needsNewSub = true; break; }
              }
            }
          }
          if (needsNewSub) {
            await sub.unsubscribe().catch(() => {});
            sub = null;
          } else {
            const alive = await probePushSubscription(sub);
            if (!alive) {
              await sub.unsubscribe().catch(() => {});
              sub = null;
            }
          }
          if (cancelled) return;
        }
        if (!sub) {
          sub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(publicKey) as any,
          });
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
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...sub.toJSON(), deviceId: getDeviceId() }),
          });
          if (r.ok) {
            await r.json().catch(() => null);
            return true;
          }
          await r.text().catch(() => '');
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
            if (refreshRes.ok && !cancelled) {
              await doSubscribe();
            }
          } catch {}
        }
      } catch {}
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
    if (!user?.id || !canIOSReceivePush()) return;
    const refresh = () => {
      if (!document.hidden) setSubscribeNonce(n => n + 1);
    };
    document.addEventListener('visibilitychange', refresh);
    const id = setInterval(refresh, 1800 * 1000);
    return () => {
      document.removeEventListener('visibilitychange', refresh);
      clearInterval(id);
    };
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id || !('serviceWorker' in navigator)) return;
    let active = true;
    const heartbeat = () => {
      if (!active) return;
      navigator.serviceWorker.ready.then(reg => {
        if (active && reg.active) reg.active.postMessage({ type: 'heartbeat' });
      }).catch(() => {});
    };
    heartbeat();
    const id = setInterval(heartbeat, 300 * 1000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [user?.id]);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const handleSwMessage = (event: MessageEvent) => {
      const data = event.data;
      if (!data) return;
      if (data.type === 'sw-push-received') return;
      if (data.type === 'navigate-conversation') {
        const convId = data.conversationId;
        const conv = conversationsRef.current.find(c => c.id === convId);
        if (conv) handleSelectChatRef.current(convId, conv);
        return;
      }
      if (data.type === 'incoming-call') {
        const { callType, callerId, callerUsername } = data;
        if (!callerId) return;
        const ringing = incomingCallRef.current;
        if (ringing && ringing.caller.id === callerId && (callType !== 'video' || ringing.type === 'video')) {
          acceptIncomingCallRef.current();
          return;
        }
        fetch(apiUrl('/api/calls/pending'), { credentials: 'same-origin' })
          .then(res => (res && res.ok ? res.json() : null))
          .then(pending => {
            if (!pending || pending.callerId !== callerId || !pending.sdp) {
              setCallEndedNotice(true);
              return;
            }
            if (showAudioCallRef.current || showVideoCallRef.current || groupCallActiveRef.current || incomingGroupCallRef.current) {
              setCallEndedNotice(true);
              return;
            }
            const incoming = {
              caller: {
                id: pending.callerId,
                username: pending.callerUsername || callerUsername || 'Caller',
                avatar: pending.callerAvatar || '',
              },
              type: pending.type === 'video' ? 'video' as const : 'audio' as const,
              sdp: pending.sdp,
            };
            pendingCandidatesRef.current[pending.callerId] = Array.isArray(pending.candidates) ? pending.candidates : [];
            incomingCallRef.current = incoming;
            setIncomingCall(incoming);
            setIncomingCandidates(pendingCandidatesRef.current[pending.callerId]);
          })
          .catch(() => {});
      }
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => navigator.serviceWorker.removeEventListener('message', handleSwMessage);
  }, []);

  useEffect(() => {
    if (!callEndedNotice) return;
    const timer = setTimeout(() => setCallEndedNotice(false), 3500);
    return () => clearTimeout(timer);
  }, [callEndedNotice]);

  
  
  
  
  
  
  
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
    if (joinCallHandledRef.current || !user?.id) return;
    const joinCallerId = new URLSearchParams(window.location.search).get('joinCall');
    if (!joinCallerId) {
      joinCallHandledRef.current = true;
      return;
    }
    joinCallHandledRef.current = true;
    window.history.replaceState({}, '', '/dashboard');
    const startedAt = Date.now();
    let stopped = false;
    let attempts = 0;
    const finishWithNotice = () => {
      if (stopped) return;
      stopped = true;
      if (!showAudioCallRef.current && !showVideoCallRef.current && !groupCallActiveRef.current && !incomingGroupCallRef.current) {
        setCallEndedNotice(true);
      }
    };
    const check = () => {
      if (stopped) return;
      if (showAudioCallRef.current || showVideoCallRef.current || groupCallActiveRef.current || incomingGroupCallRef.current) {
        stopped = true;
        return;
      }
      attempts++;
      fetch(apiUrl('/api/calls/pending'), { credentials: 'same-origin' })
        .then(res => (res && res.ok ? res.json() : null))
        .then(pending => {
          if (stopped) return;
          if (showAudioCallRef.current || showVideoCallRef.current || groupCallActiveRef.current || incomingGroupCallRef.current) {
            stopped = true;
            return;
          }
          if (pending && pending.callerId === joinCallerId && pending.sdp) {
            if (pending.ts && Date.now() - pending.ts > 60000) {
              finishWithNotice();
              return;
            }
            stopped = true;
            const incoming = {
              caller: {
                id: pending.callerId,
                username: pending.callerUsername || 'Caller',
                avatar: pending.callerAvatar || '',
              },
              type: pending.type === 'video' ? 'video' as const : 'audio' as const,
              sdp: pending.sdp,
            };
            pendingCandidatesRef.current[pending.callerId] = Array.isArray(pending.candidates) ? pending.candidates : [];
            incomingCallRef.current = incoming;
            setIncomingCall(incoming);
            setIncomingCandidates(pendingCandidatesRef.current[pending.callerId]);
            return;
          }
          if (pending && pending.callerId !== joinCallerId) {
            finishWithNotice();
            return;
          }
          if (pending === null && (attempts >= 2 || Date.now() - startedAt > 4000)) {
            finishWithNotice();
          }
        })
        .catch(() => {
          if (Date.now() - startedAt > 6000) finishWithNotice();
        });
    };
    check();
    const id = setInterval(() => {
      if (stopped) {
        clearInterval(id);
        return;
      }
      if (Date.now() - startedAt > 8000) {
        clearInterval(id);
        finishWithNotice();
        return;
      }
      check();
    }, 1200);
    return () => {
      stopped = true;
      clearInterval(id);
    };
  }, [user?.id]);







  const handleMessagesScroll = useCallback(() => {
    const el = messagesContainerRef.current;
    if (!el) return;
    setShowScrollToBottom(el.scrollHeight - el.scrollTop - el.clientHeight > 160);
  }, []);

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
      if (!Array.isArray(data)) return;
      const dataIds = new Set((data as any[]).map((c: any) => c.id));
      const missing = conversationsRef.current.filter(c => !dataIds.has(c.id));
      const merged = missing.length > 0 ? [...(data as any[]), ...missing] : data;
      setConversations(dedupeConversations(merged));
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
      if (activeChat === conversationId) {
        setActiveChat(null);
        setActiveConv(null);
        setMessages([]);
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
        setTimeout(() => {
          socket.emit('message:read', { messageId: message.id, conversationId: message.conversationId });
        }, 500);
      } else {
        notify('Echoza', senderName + ': ' + (formatMessagePreview(message.content) || 'Sent an attachment'), message.conversationId, { conversationId: message.conversationId, url: '/' });
      }

      socket.emit('conversations:list');
    });

    socket.on('typing:start', ({ userId: typingUserId, username: typingUsername, conversationId }: { userId: string; username?: string; conversationId: string }) => {
      if (conversationId === activeChatRef.current) {
        setTypingUsers(prev => new Set(prev).add(typingUserId));
        if (typingUsername) setTypingNames(prev => ({ ...prev, [typingUserId]: typingUsername }));
      }
    });

    socket.on('typing:stop', ({ userId: typingUserId, conversationId }: { userId: string; conversationId: string }) => {
      if (conversationId === activeChatRef.current) {
        setTypingUsers(prev => {
          const next = new Set(prev);
          next.delete(typingUserId);
          return next;
        });
        setTypingNames(prev => {
          if (!(typingUserId in prev)) return prev;
          const next = { ...prev };
          delete next[typingUserId];
          return next;
        });
      }
    });

    socket.on('call:offer', ({ from, username: callerUsername, avatar: callerAvatar, type: callType, sdp, groupId }: { from: string; username: string; avatar: string; type: 'audio' | 'video'; sdp: string; groupId?: string }) => {
      if (groupId) {
        if (showAudioCallRef.current || showVideoCallRef.current || groupCallActiveRef.current || incomingCallRef.current || incomingGroupCallRef.current) return;
        const group = conversationsRef.current.find(c => c.id === groupId && c.isGroup);
        const groupName = group?.groupName || `${callerUsername || 'Someone'}'s group`;
        pendingCandidatesRef.current[from] = pendingCandidatesRef.current[from] || [];
        const ring = {
          groupId,
          groupName,
          initiator: { id: from, username: callerUsername, avatar: callerAvatar },
          type: callType || 'audio',
          sdp,
        };
        incomingGroupCallRef.current = ring;
        setIncomingGroupCall(ring);
        return;
      }
      if (incomingGroupCallRef.current) return;
      const decision = decideIncomingCall({
        inGroupCall: groupCallActiveRef.current,
        callUiActive: showAudioCallRef.current || showVideoCallRef.current,
        currentCallerId: callContactRef.current?.id || null,
        acceptedCallerId: acceptedCallerIdRef.current,
      }, from);
      if (decision === 'ignore') return;
      if (decision === 'decline') {
        socket.emit('call:end', { receiverId: from });
        return;
      }
      const previousCallerId = incomingCallRef.current?.caller.id;
      if (previousCallerId && previousCallerId !== from) {
        pendingCandidatesRef.current[previousCallerId] = [];
        const previousTimer = pendingCandidateTimersRef.current[previousCallerId];
        if (previousTimer) {
          clearTimeout(previousTimer);
          delete pendingCandidateTimersRef.current[previousCallerId];
        }
      }
      pendingCandidatesRef.current[from] = pendingCandidatesRef.current[from] || [];
      const ring = {
        caller: { id: from, username: callerUsername, avatar: callerAvatar },
        type: callType || 'audio',
        sdp,
      };
      incomingCallRef.current = ring;
      setIncomingCall(ring);
      setIncomingCandidates(pendingCandidatesRef.current[from] || []);
    });

    socket.on('call:ice-candidate', ({ from, candidate }: { from: string; candidate: any }) => {
      if (!from || !candidate || typeof candidate.candidate !== 'string' || !candidate.candidate) return;
      const targetCallerId = incomingCallRef.current?.caller.id || incomingGroupCallRef.current?.initiator.id || acceptedCallerIdRef.current;
      if (targetCallerId && targetCallerId !== from) return;
      const list = pendingCandidatesRef.current[from] || (pendingCandidatesRef.current[from] = []);
      const exists = list.some(c => c.candidate === candidate.candidate && c.sdpMid === candidate.sdpMid && c.sdpMLineIndex === candidate.sdpMLineIndex);
      if (!exists && list.length < 64) list.push(candidate);
      if (!pendingCandidateTimersRef.current[from]) {
        pendingCandidateTimersRef.current[from] = setTimeout(() => {
          pendingCandidatesRef.current[from] = [];
          delete pendingCandidateTimersRef.current[from];
        }, 65000);
      }
    });

    socket.on('call:group-left', ({ from, groupId }: { from: string; groupId?: string }) => {
      const ring = incomingGroupCallRef.current;
      if (ring && ring.initiator.id === from && (!groupId || groupId === ring.groupId)) {
        incomingGroupCallRef.current = null;
        setIncomingGroupCall(null);
      }
    });

    socket.on('call:end', ({ from }: { from: string }) => {
      if (groupCallActiveRef.current) return;
      const groupRing = incomingGroupCallRef.current;
      if (groupRing && groupRing.initiator.id === from) {
        incomingGroupCallRef.current = null;
        setIncomingGroupCall(null);
      }
      pendingCandidatesRef.current[from] = [];
      const timer = pendingCandidateTimersRef.current[from];
      if (timer) {
        clearTimeout(timer);
        delete pendingCandidateTimersRef.current[from];
      }
      if (acceptedCallerIdRef.current === from) acceptedCallerIdRef.current = null;
      if (incomingCallRef.current?.caller.id === from) {
        incomingCallRef.current = null;
        setIncomingCall(null);
        setIncomingCandidates([]);
      }
    });

    return () => {
      socket.io.off('reconnect', onReconnect);
      socket.off('message:sent');
      socket.off('message:new');
      socket.off('typing:start');
      socket.off('typing:stop');
      socket.off('call:offer');
      socket.off('call:ice-candidate');
      socket.off('call:group-left');
      socket.off('call:end');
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

  const handleSelectChat = (conversationId: string, conv: Conversation) => {
    setActiveChat(conversationId);
    setActiveConv(conv);
    setMessages([]);
    setTypingUsers(new Set());
    setTypingNames({});
    setShowScrollToBottom(false);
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
        return;
      }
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
          setTypingUsers(new Set());
          setTypingNames({});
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
          resolve(canvas.toDataURL('image/jpeg', 0.8));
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

    processAttachments().then(processedAttachments => {
      
      
      
      
      
      
      const clientId = newClientId();
      const payload: any = { content, clientId };
      if (processedAttachments) payload.attachments = processedAttachments;

      if (activeConv.isGroup) {
        payload.groupId = activeConv.id;
      } else if (activeConv.contact) {
        payload.receiverId = activeConv.contact.id;
      }

      if (!processedAttachments) {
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
    socket.emit('direct:start', { receiverId });

    socket.once('direct:started', ({
      conversationId, receiverUsername, receiverAvatar,
    }: { conversationId: string; receiverUsername?: string; receiverAvatar?: string }) => {
      if (conversationId) {
        const conv: Conversation = {
          id: conversationId,
          isGroup: false,
          contact: { id: receiverId, username: receiverUsername || '', avatar: receiverAvatar || '' },
          lastMessage: '',
          lastTime: '',
          unread: 0,
        };
        setConversations(prev => {
          if (prev.some(c => c.id === conversationId)) return prev;
          return [conv, ...prev];
        });
        handleSelectChat(conversationId, conv);
        socket.emit('conversations:list');
      }
    });
  };

  const handleGroupCreated = (conversationId: string) => {
    socket?.emit('conversations:list');
  };

  const startGroupCall = (type: 'audio' | 'video') => {
    if (!activeConv?.isGroup) return;
    const members: GroupCallMember[] = (activeConv.members || []).map(m => ({ id: m.id, username: m.username, avatar: m.avatar }));
    if (user && !members.some(m => m.id === user.id)) {
      members.push({ id: user.id, username: user.username, avatar: user.avatar || '' });
    }
    setGroupCallType(type);
    setGroupCallCandidates([]);
    groupCallActiveRef.current = true;
    setGroupCall({
      groupId: activeConv.id,
      groupName: activeConv.groupName || 'Group call',
      members,
      direction: 'outgoing',
    });
  };

  const handleAudioCall = () => {
    if (!activeConv) return;
    if (activeConv.isGroup) {
      startGroupCall('audio');
      return;
    }
    
    
    
    if (!browserSupportsCalls()) {
      alert('Calls are not supported in this browser. Open Echoza in a recent version of Safari, Chrome, or Firefox.');
      return;
    }
    if (!confirmIosCall()) return;
    setIncomingSdp(undefined);
    setIncomingCandidates([]);
    setCallContact(activeConv.contact || null);
    setShowAudioCall(true);
  };

  const handleVideoCall = () => {
    if (!activeConv) return;
    if (activeConv.isGroup) {
      startGroupCall('video');
      return;
    }
    if (!browserSupportsCalls()) {
      alert('Calls are not supported in this browser. Open Echoza in a recent version of Safari, Chrome, or Firefox.');
      return;
    }
    if (!confirmIosCall()) return;
    setIncomingSdp(undefined);
    setIncomingCandidates([]);
    setCallContact(activeConv.contact || null);
    setShowVideoCall(true);
  };

  const [incomingSdp, setIncomingSdp] = useState<string | undefined>();
  const incomingTimerRef = useRef<ReturnType<typeof setTimeout>>(null);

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

  const handleAcceptCall = () => {
    if (!incomingCall) return;
    acceptedCallerIdRef.current = incomingCall.caller.id;
    const pendingTimer = pendingCandidateTimersRef.current[incomingCall.caller.id];
    if (pendingTimer) {
      clearTimeout(pendingTimer);
      delete pendingCandidateTimersRef.current[incomingCall.caller.id];
    }
    setIncomingCandidates(pendingCandidatesRef.current[incomingCall.caller.id] || []);
    pendingCandidatesRef.current[incomingCall.caller.id] = [];
    incomingCallRef.current = null;
    setCallContact(incomingCall.caller);
    setIncomingSdp(incomingCall.sdp);
    
    
    
    
    
    
    
    
    
    if (incomingCall.type === 'audio') {
      setShowAudioCall(true);
    } else {
      setShowVideoCall(true);
    }
    setIncomingCall(null);
  };
  acceptIncomingCallRef.current = handleAcceptCall;

  const handleDeclineCall = () => {
    if (!socket || !incomingCall) return;
    socket.emit('call:end', { receiverId: incomingCall.caller.id });
    pendingCandidatesRef.current[incomingCall.caller.id] = [];
    const timer = pendingCandidateTimersRef.current[incomingCall.caller.id];
    if (timer) {
      clearTimeout(timer);
      delete pendingCandidateTimersRef.current[incomingCall.caller.id];
    }
    incomingCallRef.current = null;
    setIncomingCandidates([]);
    setIncomingCall(null);
  };

  const handleAcceptGroupCall = () => {
    if (!incomingGroupCall || !user) return;
    const group = conversationsRef.current.find(c => c.id === incomingGroupCall.groupId && c.isGroup);
    let members: GroupCallMember[] = (group?.members || []).map(m => ({ id: m.id, username: m.username, avatar: m.avatar }));
    if (members.length === 0 && incomingGroupCall.initiator.id !== user.id) {
      members = [{ id: incomingGroupCall.initiator.id, username: incomingGroupCall.initiator.username, avatar: incomingGroupCall.initiator.avatar }];
    }
    if (!members.some(m => m.id === user.id)) {
      members.push({ id: user.id, username: user.username, avatar: user.avatar || '' });
    }
    const initiatorId = incomingGroupCall.initiator.id;
    const initiatorTimer = pendingCandidateTimersRef.current[initiatorId];
    if (initiatorTimer) {
      clearTimeout(initiatorTimer);
      delete pendingCandidateTimersRef.current[initiatorId];
    }
    setGroupCallType(incomingGroupCall.type);
    setGroupCallCandidates(pendingCandidatesRef.current[initiatorId] || []);
    pendingCandidatesRef.current[initiatorId] = [];
    groupCallActiveRef.current = true;
    setGroupCall({
      groupId: incomingGroupCall.groupId,
      groupName: incomingGroupCall.groupName,
      members,
      direction: 'incoming',
      initiatorId,
      initialSdp: incomingGroupCall.sdp,
    });
    incomingGroupCallRef.current = null;
    setIncomingGroupCall(null);
  };

  const handleDeclineGroupCall = () => {
    if (!incomingGroupCall) return;
    if (socket) socket.emit('call:end', { receiverId: incomingGroupCall.initiator.id, groupId: incomingGroupCall.groupId });
    pendingCandidatesRef.current[incomingGroupCall.initiator.id] = [];
    incomingGroupCallRef.current = null;
    setIncomingGroupCall(null);
  };

  const endDirectCall = () => {
    setShowAudioCall(false);
    setShowVideoCall(false);
    const id = callContactRef.current?.id || acceptedCallerIdRef.current;
    if (id) {
      acceptedCallerIdRef.current = null;
      pendingCandidatesRef.current[id] = [];
      const timer = pendingCandidateTimersRef.current[id];
      if (timer) {
        clearTimeout(timer);
        delete pendingCandidateTimersRef.current[id];
      }
    }
    setIncomingCandidates([]);
    setCallContact(null);
    setIncomingSdp(undefined);
  };

  const incomingGroupTimerRef = useRef<ReturnType<typeof setTimeout>>(null);
  const declineGroupCallRef = useRef<() => void>(() => {});
  declineGroupCallRef.current = handleDeclineGroupCall;
  useEffect(() => {
    if (!incomingGroupCall) return;
    incomingGroupTimerRef.current = setTimeout(() => declineGroupCallRef.current(), 60000);
    return () => {
      if (incomingGroupTimerRef.current) clearTimeout(incomingGroupTimerRef.current);
    };
  }, [incomingGroupCall]);

  const typingUsername = activeConv?.isGroup
    ? 'Someone'
    : activeConv?.contact?.username || '';
  const isHoliday = new Date().getMonth() === 11 && new Date().getDate() === 25;

  const showTyping = Array.from(typingUsers).filter(id => {
    if (activeConv?.isGroup) return id !== user?.id;
    return true;
  });

  useEffect(() => {
    setCallActive(showAudioCall || showVideoCall || !!groupCall || !!incomingGroupCall);
  }, [showAudioCall, showVideoCall, groupCall, incomingGroupCall]);

  useEffect(() => () => setCallActive(false), []);

  return (
    <Wrapper>
      {!conversationsLoaded && (
        <LoadingOverlay>
          <LoadingLogo src="/echoza-logo.svg" alt="Echoza" />
          <LoadingSpinner />
          <LoadingText>Loading conversations...</LoadingText>
        </LoadingOverlay>
      )}
      <Sidebar
        conversations={conversations}
        activeChat={activeChat}
        onSelectChat={handleSelectChat}
        onDeleteChat={handleDeleteChat}
        onSearch={handleSearch}
        onAddChat={() => setShowNewChat(true)}
        onOpenSettings={() => setShowSettings(true)}
        showSidebar={showSidebar}
        onToggleSidebar={() => setShowSidebar(false)}
      />
      <Main>
        {showInactivityBanner && (
          <InactivityBanner role="status">
            <InactivityBannerBody>
              <strong>New here?</strong>{' '}
              Echoza accounts auto-delete after 2 weeks of inactivity — every conversation, message, and contact goes with it. Sign in regularly to keep your account.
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
                {messages.length === 0 && (
                  <EmptyChat>
                    <FiMessageSquare size={40} />
                    {isHoliday ? (
                      <p>No messages yet. Say hello and share some holiday cheer!</p>
                    ) : (
                      <p>No messages yet. Say hello!</p>
                    )}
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
                  <TypingIndicator key={uid} username={
                    activeConv.isGroup
                      ? (typingNames[uid] || messages.find(m => m.senderId === uid)?.senderUsername || 'Someone')
                      : typingUsername
                  } />
                ))}
                <MessagesEnd ref={messagesEndRef} />
              </MessagesContainer>
              {showScrollToBottom && (
                <ScrollToBottomButton
                  type="button"
                  aria-label="Scroll to latest messages"
                  onClick={() => { scrollToBottom(true); setShowScrollToBottom(false); }}
                >
                  <FiChevronDown size={20} />
                </ScrollToBottomButton>
              )}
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
              <FiMessageSquare size={60} />
              <h3>Welcome to Echoza</h3>
              <p>Select a conversation or click + to start</p>
            </EmptyChat>
          )}
        </ChatArea>
      </Main>

      {showAudioCall && (activeConv?.contact || callContact) && (
        <AudioCallUI
          contact={callContact || activeConv!.contact!}
          onEnd={endDirectCall}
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
          onEnd={endDirectCall}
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

      {groupCall && socket && user && (
        <GroupCallModal
          group={{ id: groupCall.groupId, name: groupCall.groupName }}
          members={groupCall.members}
          socket={socket}
          user={user}
          direction={groupCall.direction}
          initialSdp={groupCall.initialSdp}
          initialCandidates={groupCallCandidates}
          initiatorId={groupCall.initiatorId}
          type={groupCallType}
          onEnd={() => {
            groupCallActiveRef.current = false;
            setGroupCall(null);
            setGroupCallCandidates([]);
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
          onClose={() => setShowSettings(false)}
        />
      )}

      <PermissionOnboarding />
      <PwaGuide />
      <InstallBanner />
      {callEndedNotice && <CallEndedToast>Call already ended</CallEndedToast>}
      {!showAudioCall && !showVideoCall && !incomingCall && !incomingGroupCall && !groupCall && (
        <Footer>© 2026 Arnav Jugessur · All Rights Reserved Echoza</Footer>
      )}
    </Wrapper>
  );
}
