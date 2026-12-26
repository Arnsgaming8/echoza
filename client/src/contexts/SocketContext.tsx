import { createContext, useContext, useEffect, useMemo, ReactNode, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { useAuth } from './AuthContext';
import { apiUrl } from '../utils/api';

interface SocketContextType {
  socket: Socket | null;
  onlineUsers: string[];
  inCallUsers: string[];
  selfOnline: boolean;
  connected: boolean;
}

const SocketContext = createContext<SocketContextType>({
  socket: null,
  onlineUsers: [],
  inCallUsers: [],
  selfOnline: false,
  connected: false,
});

const PRESENCE_HEARTBEAT_MS = 15_000;
const CALL_ACTIVE_EVENT = 'echoza:call-active';

export function setCallActive(active: boolean) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(CALL_ACTIVE_EVENT, { detail: { active } }));
}

export function SocketProvider({ children }: { children: ReactNode }) {
  const { user, isAuthenticated } = useAuth();
  const [socket, setSocket] = useState<Socket | null>(null);
  const [onlineUsers, setOnlineUsers] = useState<string[]>([]);
  const [inCallUsers, setInCallUsers] = useState<string[]>([]);
  const [selfOnline, setSelfOnline] = useState(false);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!isAuthenticated || !user?.id) {
      setSocket(null);
      setConnected(false);
      setSelfOnline(false);
      setOnlineUsers([]);
      setInCallUsers([]);
      return;
    }

    let cancelled = false;
    let callActive = false;
    let lastHidden = typeof document !== 'undefined' ? document.hidden : false;
    const currentUserId = user.id;

    const newSocket = io(apiUrl('/'), {
      withCredentials: true,
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 800,
      reconnectionDelayMax: 4000,
      reconnectionAttempts: Infinity,
      randomizationFactor: 0.3,
      timeout: 15000,
    });

    const isSelfOnline = () => !(typeof document !== 'undefined' && document.hidden) || callActive;

    const emitHeartbeat = (hiddenOverride?: boolean) => {
      if (!newSocket.connected || cancelled) return;
      const hidden = hiddenOverride ?? (typeof document !== 'undefined' && document.hidden);
      const online = !hidden || callActive;
      newSocket.emit('presence:heartbeat', { hidden, online, callActive });
      setSelfOnline(online);
    };

    newSocket.on('connect', () => {
      if (cancelled) return;
      setConnected(true);
      setSocket(newSocket);
      emitHeartbeat();
    });

    newSocket.on('disconnect', () => {
      if (cancelled) return;
      setConnected(false);
      setSelfOnline(false);
    });

    newSocket.on('online-users', (userIds: string[]) => {
      if (cancelled) return;
      const list = Array.isArray(userIds) ? userIds : [];
      setOnlineUsers(list);
      setSelfOnline(list.includes(currentUserId) && isSelfOnline());
    });

    newSocket.on('presence:call-list', (userIds: string[]) => {
      if (cancelled) return;
      setInCallUsers(Array.isArray(userIds) ? userIds : []);
    });

    const handleVisibilityChange = () => {
      if (cancelled || typeof document === 'undefined') return;
      if (document.hidden !== lastHidden) {
        lastHidden = document.hidden;
        emitHeartbeat();
      }
    };

    const handlePageHide = () => emitHeartbeat(true);
    const handlePageShow = () => {
      lastHidden = typeof document !== 'undefined' && document.hidden;
      emitHeartbeat();
    };
    const handleCallActive = (event: Event) => {
      callActive = (event as CustomEvent<{ active?: boolean }>).detail?.active === true;
      emitHeartbeat();
    };

    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && (!document.hidden || callActive)) {
        emitHeartbeat();
      }
    }, PRESENCE_HEARTBEAT_MS);

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', handlePageHide);
      window.addEventListener('pageshow', handlePageShow);
      window.addEventListener(CALL_ACTIVE_EVENT, handleCallActive);
    }

    return () => {
      cancelled = true;
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('pagehide', handlePageHide);
        window.removeEventListener('pageshow', handlePageShow);
        window.removeEventListener(CALL_ACTIVE_EVENT, handleCallActive);
      }
      clearInterval(interval);
      newSocket.disconnect();
      setSocket(null);
      setConnected(false);
      setSelfOnline(false);
      setOnlineUsers([]);
      setInCallUsers([]);
    };
  }, [isAuthenticated, user?.id]);

  const value = useMemo<SocketContextType>(
    () => ({ socket, onlineUsers, inCallUsers, selfOnline, connected }),
    [socket, onlineUsers, inCallUsers, selfOnline, connected]
  );

  return (
    <SocketContext.Provider value={value}>
      {children}
    </SocketContext.Provider>
  );
}

export function useSocket() {
  return useContext(SocketContext);
}
