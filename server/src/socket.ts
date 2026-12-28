








import { Server as SocketServer, Socket } from 'socket.io';
import { verifyAccessToken } from './auth.js';
import { getAccessTokenFromCookieHeader } from './http-auth.js';
import { v4 as uuidv4, v5 as uuidv5 } from 'uuid';
import { sendPushNotification } from './routes/push.routes.js';
import { touchActivity } from './account-deletion.js';
import { sendDiscordNotification } from './discord.js';
import { fetchOne, fetchAll } from './db.js';
import { encryptMessage, decryptMessage } from './message-crypto.js';
import { saveAttachment, deleteAttachmentFiles } from './attachments.js';
import { reserveUploadQuota, estimateBase64Bytes } from './upload-quota.js';
import {
  applyPairMiddleware,
  registerPairHandlersForSocket,
} from './socket.pair.js';
import { throttleSocketEvent } from './rate-limit.js';
import { isDeliverableEmail, isValidEmailFormat } from './validateEmail.js';

const LOCKED_USERNAMES = ['Arnav_Echoza', 'Adi'];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

function isAllowedAttachmentUrl(raw: string): boolean {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 2048) return false;
  if (/[\x00-\x1f\x7f]/.test(raw) || raw.includes('..') || raw.includes('\\')) return false;
  if (raw.startsWith('/uploads/') || raw.startsWith('/api/files/')) return true;
  if (/^https:\/\/echozachat\.com\/(?:uploads|api\/files)\//i.test(raw)) return true;
  const base = process.env.R2_PUBLIC_URL || '';
  return !!base && raw.startsWith(base);
}

async function isParticipant(conversationId: string, userId: string): Promise<boolean> {
  if (!isValidUuid(conversationId) || !isValidUuid(userId)) return false;
  try {
    const row = await fetchOne<{ user_id: string }>(
      `SELECT user_id FROM participants WHERE conversation_id = $1 AND user_id = $2`,
      [conversationId, userId],
    );
    return !!row;
  } catch {
    return false;
  }
}

async function hasDirectConversation(userA: string, userB: string): Promise<boolean> {
  if (!isValidUuid(userA) || !isValidUuid(userB) || userA === userB) return false;
  try {
    const [lo, hi] = [userA, userB].sort();
    const row = await fetchOne<{ id: string }>(
      `SELECT id FROM conversations
        WHERE direct_pair_key = $1 AND is_group = FALSE AND deleted_at IS NULL`,
      [lo + ':' + hi],
    );
    return !!row;
  } catch {
    return false;
  }
}

async function isCallableUser(receiverId: string): Promise<boolean> {
  if (!isValidUuid(receiverId)) return false;
  try {
    const row = await fetchOne<{ id: string; is_system: boolean }>(
      `SELECT id, is_system FROM profiles WHERE id = $1`,
      [receiverId],
    );
    return !!row && !row.is_system;
  } catch {
    return false;
  }
}

interface AuthSocket extends Socket {
  userId?: string;
  username?: string;
  avatar?: string;
  pairSessionId?: string;
  pairGuestUa?: string | null;
  pairGuestIp?: string | null;
}


const $1 = (v: unknown) => v;
void $1;

const onlineUsers = new Map<string, Map<string, { username: string; avatar: string }>>();


const userHeartbeats = new Map<string, { lastSeen: number; hidden: boolean; online: boolean; callActive: boolean }>();
const PRESENCE_STALE_MS = 30_000;
const PRESENCE_SWEEP_MS = 8_000;


const userActiveConversations = new Map<string, string | null>();

function isUserActivelyViewing(userId: string): boolean {
  const now = Date.now();
  for (const [key, presence] of userHeartbeats.entries()) {
    if (!key.startsWith(userId + ':')) continue;
    if (now - presence.lastSeen > PRESENCE_STALE_MS) continue;
    if (!presence.hidden) return true;
  }
  return false;
}

function isViewingConversation(userId: string, conversationId: string | undefined): boolean {
  if (!conversationId) return false;
  return userActiveConversations.get(userId) === conversationId;
}

const pendingCallTimers = new Map<string, ReturnType<typeof setTimeout>>();
const PENDING_CALL_TIMEOUT_MS = 60_000;
const pendingIncomingCalls = new Map<string, { callerId: string; callerUsername: string; callerAvatar: string; type: string; ts: number; sdp?: string; candidates?: RTCIceCandidateInit[] }>();

const processedMessageIds = new Set<string>();
function pendingCallKey(a: string, b: string): string {
  return [a, b].sort().join('_');
}
function clearPendingCall(a: string, b: string): void {
  const k = pendingCallKey(a, b);
  const t = pendingCallTimers.get(k);
  if (t) {
    clearTimeout(t);
    pendingCallTimers.delete(k);
  }
  pendingIncomingCalls.delete(a);
  pendingIncomingCalls.delete(b);
}

const recentCallPeers = new Map<string, number>();
// Last time a 1:1 call between a pair was answered. A second call:answer for
// the same call (another tab or device that auto-answered the same offer) is
// not relayed; that socket is told to close its copy of the call instead.
const answeredCallPeers = new Map<string, number>();
const DUPLICATE_ANSWER_WINDOW_MS = 5000;
const RECENT_CALL_TTL_MS = 2 * 60 * 60 * 1000;
function markRecentCall(a: string, b: string): void {
  const now = Date.now();
  recentCallPeers.set(pendingCallKey(a, b), now);
  if (recentCallPeers.size > 5000) {
    for (const [k, t] of recentCallPeers) {
      if (now - t > RECENT_CALL_TTL_MS) recentCallPeers.delete(k);
    }
  }
}
function hasRecentCall(a: string, b: string): boolean {
  const t = recentCallPeers.get(pendingCallKey(a, b));
  return !!t && Date.now() - t <= RECENT_CALL_TTL_MS;
}

export function getPendingCallForUser(userId: string): { callerId: string; callerUsername: string; callerAvatar: string; type: string; ts: number; sdp?: string; candidates?: RTCIceCandidateInit[] } | null {
  const entry = pendingIncomingCalls.get(userId);
  if (!entry) return null;
  return { ...entry, candidates: entry.candidates ? [...entry.candidates] : undefined };
}

export function appendPendingCallCandidate(receiverId: string, candidate: RTCIceCandidateInit): void {
  const entry = pendingIncomingCalls.get(receiverId);
  if (!entry) return;
  if (!entry.candidates) entry.candidates = [];
  entry.candidates.push(candidate);
}


async function emitAndPersistCallMissed(
  io: SocketServer,
  callerUserId: string,
  callerUsername: string,
  receiverId: string,
  callType: string,
): Promise<void> {
  try {
    const receiverProfile = await fetchOne<{ id: string; is_system: boolean }>(
      `SELECT id, is_system FROM profiles WHERE id = $1`,
      [receiverId],
    );
    if (!receiverProfile || receiverProfile.is_system) return;
    let conversationId = await resolveDirectConversation(callerUserId, receiverId);
    if (!conversationId) {
      const newId = uuidv4();
      const pairKey = [callerUserId, receiverId].sort().join(':');
      const convIns = await fetchOne<{ id: string }>(
         `
        INSERT INTO conversations (id, is_group, direct_pair_key)
          VALUES ($1, FALSE, $2)
        ON CONFLICT (direct_pair_key) WHERE is_group = FALSE DO NOTHING
        RETURNING id`,
        [newId, pairKey],
      );
      let resolvedConvId = convIns?.id;
      if (!resolvedConvId) {
        
        
        
        
        
        const recovered = await fetchOne<{ id: string }>(
          `SELECT id FROM conversations
             WHERE direct_pair_key = $1 AND is_group = FALSE`,
          [pairKey],
        );
        if (!recovered?.id) return;
        resolvedConvId = recovered.id;
      }
      conversationId = resolvedConvId;
      await fetchAll(
        `INSERT INTO participants (conversation_id, user_id)
           VALUES ($1, $2), ($1, $3)
           ON CONFLICT DO NOTHING`,
        [conversationId, callerUserId, receiverId],
      );
    }

    const bucket = Math.floor(Date.now() / 60_000);
    const dedupKey = `callmissed:${[callerUserId, receiverId].sort().join('_')}:${bucket}`;
    const safeId = uuidv5(dedupKey, '6ba7b810-9dad-11d1-80b4-00c04fd430c8');
    const createdAt = new Date().toISOString();
    const content = callType === 'video' ? '__MISSED_VIDEO__' : '__MISSED_AUDIO__';

    
    
    
    const storedContent = encryptMessage(content);
    const inserted = await fetchOne<{ id: string }>(
      `INSERT INTO messages (id, conversation_id, sender_id, content, created_at)
         VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (id) DO NOTHING
       RETURNING id`,
      [safeId, conversationId, callerUserId, storedContent, createdAt],
    );
    if (!inserted) return;

    await fetchOne(
      `UPDATE conversations
          SET last_message = $1, last_message_at = $2, last_message_sender_id = $3
        WHERE id = $4`,
      [storedContent, createdAt, callerUserId, conversationId],
    ).catch((err: any) => console.warn('[call:missed] conversation update skipped:', err?.message));

    const message = {
      id: safeId,
      conversationId,
      senderId: callerUserId,
      senderUsername: callerUsername,
      content,
      attachments: [],
      read: false,
      createdAt,
      isGroup: false,
    };
    emitToUser(io, callerUserId, 'message:sent', message);
    emitToUser(io, receiverId, 'message:new', message);
    emitToUser(io, receiverId, 'conversation:update', { conversationId });
    if (!isUserActivelyViewing(receiverId)) {
      sendPushNotification(
        receiverId,
        `Missed ${callType} call from ${callerUsername}`,
        '',
        '/',
        conversationId,
        { tag: `missed-call-${callerUserId}`, data: { callType, callerId: callerUserId } },
      ).catch(() => {});
    }
    if (await isReceiverMonitored(receiverId)) {
      await sendDiscordNotification(
        `**${callerUsername}** called but **${receiverId}** missed the **${callType}** call`,
      );
    }
  } catch (err) {
    console.error('[emitAndPersistCallMissed] failed:', err);
  }
}

async function isReceiverMonitored(receiverId: string): Promise<boolean> {
  
  const monitoredUsername = process.env.MONITORED_USERNAME;
  if (!monitoredUsername) return false;
  const row = await fetchOne<{ id: string }>(
    `SELECT id FROM profiles WHERE id = $1 AND username = $2`,
    [receiverId, monitoredUsername],
  );
  return !!row;
}


function emitToUser(io: SocketServer, userId: string, event: string, data: any) {
  const sockets = onlineUsers.get(userId);
  if (!sockets) return;
  for (const socketId of sockets.keys()) {
    io.to(socketId).emit(event, data);
  }
}

function emitToUserExcept(
  io: SocketServer,
  userId: string,
  exceptSocketId: string,
  event: string,
  data: any,
) {
  const sockets = onlineUsers.get(userId);
  if (!sockets) return;
  for (const socketId of sockets.keys()) {
    if (socketId !== exceptSocketId) io.to(socketId).emit(event, data);
  }
}

async function emitToGroupMembers(
  io: SocketServer,
  groupId: string,
  event: string,
  data: any,
  excludeUserId?: string,
) {
  const members = await fetchAll<{ user_id: string }>(
    `SELECT user_id FROM participants WHERE conversation_id = $1`,
    [groupId],
  );
  for (const row of members) {
    if (row.user_id !== excludeUserId) emitToUser(io, row.user_id, event, data);
  }
}function onlinePresenceUserIds(): string[] {
  const now = Date.now();
  const ids = new Set<string>();
  for (const [key, presence] of userHeartbeats.entries()) {
    if (now - presence.lastSeen <= PRESENCE_STALE_MS && presence.online) {
      ids.add(key.split(':')[0]);
    }
  }
  return Array.from(ids);
}

function inCallUserIds(): string[] {
  const now = Date.now();
  const ids = new Set<string>();
  for (const [key, presence] of userHeartbeats.entries()) {
    if (now - presence.lastSeen <= PRESENCE_STALE_MS && presence.online && presence.callActive) {
      ids.add(key.split(':')[0]);
    }
  }
  return Array.from(ids);
}

function presenceSocketKey(userId: string, socketId: string): string {
  return `${userId}:${socketId}`;
}
function broadcastPresence(io: SocketServer): void {
  io.emit('online-users', onlinePresenceUserIds());
  io.emit('presence:call-list', inCallUserIds());
}

function startPresenceSweep(io: SocketServer): NodeJS.Timeout {
  return setInterval(() => {
    const now = Date.now();
    let changed = false;
    const wasOnline = new Set(onlinePresenceUserIds());
    for (const [key, presence] of [...userHeartbeats.entries()]) {
      if (now - presence.lastSeen <= PRESENCE_STALE_MS) continue;
      userHeartbeats.delete(key);
      changed = true;
    }
    if (changed) {
      const nowOnline = new Set(onlinePresenceUserIds());
      broadcastPresence(io);
      for (const userId of wasOnline) {
        if (!nowOnline.has(userId)) io.emit('user:offline', { userId });
      }
    }
  }, PRESENCE_SWEEP_MS);
}


async function resolveDirectConversation(
  userA: string,
  userB: string,
): Promise<string | null> {
  const [userLo, userHi] = [userA, userB].sort();

  
  
  const fast = await fetchOne<{ id: string; deleted_at: string | null }>(
    `SELECT id, deleted_at FROM conversations
       WHERE direct_pair_key = $1 AND is_group = FALSE`,
    [userLo + ':' + userHi],
  );
  if (fast?.id) {
    if (fast.deleted_at) {
      await fetchOne(
        `UPDATE conversations SET deleted_at = NULL WHERE id = $1`,
        [fast.id],
      );
    }
    await fetchAll(
      `INSERT INTO participants (conversation_id, user_id)
         VALUES ($1, $2), ($1, $3)
       ON CONFLICT DO NOTHING`,
      [fast.id, userA, userB],
    );
    return fast.id;
  }

  
  
  
  const loConvs = await fetchAll<{ conversation_id: string }>(
    `SELECT conversation_id FROM participants WHERE user_id = $1`,
    [userLo],
  );
  if (loConvs.length === 0) return null;

  const convIds = loConvs.map(c => c.conversation_id);
  const matches = await fetchAll<{ conversation_id: string }>(
    `SELECT conversation_id FROM participants
       WHERE conversation_id = ANY($1::uuid[]) AND user_id = $2`,
    [convIds, userHi],
  );
  if (matches.length === 0) return null;

  const candidateIds = matches.map(m => m.conversation_id);
  const dated = await fetchAll<{ id: string; created_at: string }>(
    `SELECT id, created_at FROM conversations
       WHERE id = ANY($1::uuid[]) AND is_group = FALSE
       ORDER BY created_at ASC`,
    [candidateIds],
  );
  if (dated.length === 0) return null;

  const allParts = await fetchAll<{ conversation_id: string }>(
    `SELECT conversation_id FROM participants WHERE conversation_id = ANY($1::uuid[])`,
    [candidateIds],
  );
  const counts = new Map<string, number>();
  for (const p of allParts) {
    counts.set(p.conversation_id, (counts.get(p.conversation_id) || 0) + 1);
  }
  const canonical = dated.find(row => counts.get(row.id) === 2);
  if (!canonical?.id) return null;

  const pairKey = userLo + ':' + userHi;
  await fetchOne(
    `UPDATE conversations SET deleted_at = NULL WHERE id = $1`,
    [canonical.id],
  );
  await fetchOne(
    `UPDATE conversations
        SET direct_pair_key = $1
      WHERE id = $2
        AND direct_pair_key IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM conversations
           WHERE direct_pair_key = $1 AND is_group = FALSE AND id <> $2
        )`,
    [pairKey, canonical.id],
  );
  await fetchAll(
    `INSERT INTO participants (conversation_id, user_id)
       VALUES ($1, $2), ($1, $3)
     ON CONFLICT DO NOTHING`,
    [canonical.id, userA, userB],
  );
  return canonical.id;
}




export function setupSocket(io: SocketServer): void {
  applyPairMiddleware(io);

  io.use(async (socket: AuthSocket, next) => {
    if (socket.pairSessionId) return next();

    const token = getAccessTokenFromCookieHeader(socket.handshake.headers.cookie);
    if (!token) return next(new Error('Authentication required'));

    const decoded = await verifyAccessToken(token);
    if (!decoded) return next(new Error('Invalid token'));

    
    
    
    const profile = await fetchOne<{ username: string; avatar: string }>(
      `SELECT username, avatar FROM profiles WHERE id = $1`,
      [decoded.userId],
    );
    if (!profile) return next(new Error('User no longer exists'));

    socket.userId = decoded.userId;
    socket.username = profile.username;
    socket.avatar = profile.avatar;
    next();
  });

  io.on('connection', async (socket: AuthSocket) => {
    registerPairHandlersForSocket(io, socket);
    if (socket.pairSessionId) return;

    const userId = socket.userId!;
    const username = socket.username!;

    if (!onlineUsers.has(userId)) onlineUsers.set(userId, new Map());
    onlineUsers.get(userId)!.set(socket.id, { username, avatar: socket.avatar || '' });
    userHeartbeats.set(presenceSocketKey(userId, socket.id), {
      lastSeen: Date.now(), hidden: true, online: false, callActive: false,
    });
    broadcastPresence(io);

    
    
    socket.on('presence:heartbeat', ({ hidden, online, callActive }: { hidden?: boolean; online?: boolean; callActive?: boolean } = {}) => {
      if (throttleSocketEvent(socket)) return;
      if (!userId) return;
      const key = presenceSocketKey(userId, socket.id);
      const wasOnline = userHeartbeats.get(key)?.online === true;
      const nextHidden = hidden === true;
      const nextCallActive = callActive === true;
      const nextOnline = online === true && (!nextHidden || nextCallActive);
      const callStateChanged = userHeartbeats.get(key)?.callActive !== nextCallActive;
      userHeartbeats.set(key, {
        lastSeen: Date.now(),
        hidden: nextHidden,
        online: nextOnline,
        callActive: nextCallActive,
      });
      const isOnlineNow = onlinePresenceUserIds().includes(userId);
      if (!wasOnline && isOnlineNow) io.emit('user:online', { userId, username, inCall: nextCallActive });
      if (callStateChanged) io.emit('presence:call', { userId, inCall: nextCallActive });
      if (wasOnline && !isOnlineNow) io.emit('user:offline', { userId });
      broadcastPresence(io);
      socket.emit('online-users', onlinePresenceUserIds());
    });

    
    socket.on('users:search', async ({ query: q }: { query: string }) => {
      if (throttleSocketEvent(socket)) return;
      try {
        let rows;
        if (!q.trim()) {
          rows = await fetchAll<{ id: string; username: string; avatar: string }>(
            `SELECT id, username, avatar FROM profiles
               WHERE id <> $1 AND is_system = FALSE
               LIMIT 50`,
            [userId],
          );
        } else {
          rows = await fetchAll<{ id: string; username: string; avatar: string }>(
            `SELECT id, username, avatar FROM profiles
               WHERE LOWER(username) LIKE LOWER($1)
                 AND id <> $2
                 AND is_system = FALSE
               LIMIT 20`,
            ['%' + q + '%', userId],
          );
        }
        const onlineSet = new Set(onlinePresenceUserIds());
        socket.emit('users:search', rows.map(p => ({ ...p, online: onlineSet.has(p.id) })));
      } catch (err: any) {
        console.error('[users:search] error:', err);
        socket.emit('users:search', []);
      }
    });

    
    socket.on('conversations:list', async () => {
      if (throttleSocketEvent(socket)) return;
      try {
        const convRows = await fetchAll<any>(
          `WITH my_parts AS (
            SELECT conversation_id, last_read_at FROM participants WHERE user_id = $1
          ),
          unread AS (
            SELECT m.conversation_id,
              COUNT(*) FILTER (
                WHERE m.sender_id <> $1
                  AND (mp.last_read_at IS NULL OR m.created_at > mp.last_read_at)
              )::int AS cnt
            FROM messages m
            JOIN my_parts mp ON mp.conversation_id = m.conversation_id
            GROUP BY m.conversation_id
          )
          SELECT c.id, c.is_group, c.group_name, c.group_avatar,
                 c.last_message, c.last_message_at, c.created_at,
                 COALESCE(u.cnt, 0) AS unread
            FROM conversations c
            JOIN my_parts mp ON mp.conversation_id = c.id
            LEFT JOIN unread u ON u.conversation_id = c.id
            WHERE c.deleted_at IS NULL
            ORDER BY c.last_message_at DESC NULLS LAST`,
          [userId],
        );

        const convIds = convRows.map((r: any) => r.id);
        if (convIds.length === 0) {
          socket.emit('conversations:list', []);
          return;
        }

        const partRows = await fetchAll<any>(
          `SELECT p.conversation_id, p.user_id, prof.username, prof.avatar
             FROM participants p
             JOIN profiles prof ON prof.id = p.user_id
            WHERE p.conversation_id = ANY($1::uuid[])`,
          [convIds],
        );

        const participantMap = new Map<string, any[]>();
        for (const row of partRows) {
          if (!participantMap.has(row.conversation_id)) {
            participantMap.set(row.conversation_id, []);
          }
          participantMap.get(row.conversation_id)!.push({
            id: row.user_id,
            username: row.username,
            avatar: row.avatar,
            online: onlinePresenceUserIds().includes(row.user_id),
          });
        }

        const conversations: any[] = [];
        for (const row of convRows) {
          const members = participantMap.get(row.id) || [];
          const otherParticipants = members.filter((m: any) => m.id !== userId);
          if (row.is_group) {
            conversations.push({
              id: row.id,
              isGroup: true,
              groupName: row.group_name || 'Unnamed Group',
              groupAvatar: row.group_avatar || '',
              members,
              lastMessage: decryptMessage(row.last_message || ''),
              lastTime: row.last_message_at || '',
              unread: row.unread,
            });
          } else {
            const contact = otherParticipants[0] ? {
              ...otherParticipants[0],
              online: onlinePresenceUserIds().includes(otherParticipants[0].id),
            } : { id: '', username: '', avatar: '', online: false };
            conversations.push({
              id: row.id,
              isGroup: false,
              contact,
              lastMessage: decryptMessage(row.last_message || ''),
              lastTime: row.last_message_at || '',
              unread: row.unread,
            });
          }
        }
        socket.emit('conversations:list', conversations);
      } catch (err: any) {
        console.error('[Server] conversations:list error:', err);
        socket.emit('conversations:list', []);
      }
    });

    
    socket.on('messages:get', async ({ conversationId }: { conversationId: string }) => {
      if (throttleSocketEvent(socket)) return;
      try {
        if (!isValidUuid(conversationId)) return;
        const membership = await fetchOne<{ user_id: string }>(
          `SELECT user_id FROM participants
             WHERE conversation_id = $1 AND user_id = $2`,
          [conversationId, userId],
        );
        if (!membership) {
          socket.emit('messages:list', { conversationId, messages: [] });
          return;
        }
        const msgRows = await fetchAll<{
          id: string;
          conversation_id: string;
          sender_id: string;
          content: string;
          attachments: any[];
          created_at: string;
        }>(
          `SELECT id, conversation_id, sender_id, content, attachments, created_at
             FROM messages
            WHERE conversation_id = $1
            ORDER BY created_at ASC`,
          [conversationId],
        );
        const messageIds = msgRows.map(m => m.id);
        const readReceipts = new Map<string, Set<string>>();
        if (messageIds.length > 0) {
          const rrRows = await fetchAll<{ message_id: string; user_id: string }>(
            `SELECT message_id, user_id FROM read_receipts
               WHERE message_id = ANY($1::uuid[])`,
            [messageIds],
          );
          for (const rr of rrRows) {
            if (!readReceipts.has(rr.message_id)) {
              readReceipts.set(rr.message_id, new Set());
            }
            readReceipts.get(rr.message_id)!.add(rr.user_id);
          }
        }
        const messages = msgRows.map(row => {
          const readers = readReceipts.get(row.id) || new Set();
          return {
            id: row.id,
            conversationId: row.conversation_id,
            senderId: row.sender_id,
            content: decryptMessage(row.content),
            attachments: row.attachments || [],
            read: readers.size > 0,
            createdAt: row.created_at,
          };
        });
        socket.emit('messages:list', { conversationId, messages });
      } catch (err: any) {
        console.error('[messages:get] error:', err);
        socket.emit('messages:list', { conversationId, messages: [] });
      }
    });    socket.on('direct:start', async ({ receiverId }: { receiverId: string }) => {
      if (throttleSocketEvent(socket)) return;
      try {
        if (!isValidUuid(receiverId) || receiverId === userId) {
          socket.emit('direct:started', { conversationId: null, receiverId, error: 'user_not_available' });
          return;
        }
        const target = await fetchOne<{ id: string; is_system: boolean }>(
          `SELECT id, is_system FROM profiles WHERE id = $1`,
          [receiverId],
        );
        if (!target || target.is_system) {
          socket.emit('direct:started', { conversationId: null, receiverId, error: 'user_not_available' });
          return;
        }
        let conversationId = await resolveDirectConversation(userId, receiverId);
        if (!conversationId) {
          const newId = uuidv4();
          const pair = [userId, receiverId].sort();
          const directPairKey = pair[0] + ':' + pair[1];
          const ins = await fetchOne<{ id: string }>(
            `INSERT INTO conversations (id, is_group, direct_pair_key)
               VALUES ($1, FALSE, $2)
             ON CONFLICT (direct_pair_key) WHERE is_group = FALSE DO NOTHING
             RETURNING id`,
            [newId, directPairKey],
          );
          let resolvedConvId = ins?.id;
          if (!resolvedConvId) {
            const recovered = await fetchOne<{ id: string }>(
              `SELECT id FROM conversations
                 WHERE direct_pair_key = $1 AND is_group = FALSE`,
              [directPairKey],
            );
            if (!recovered?.id) {
              socket.emit('direct:started', { conversationId: null, receiverId, error: 'race_unresolvable' });
              return;
            }
            resolvedConvId = recovered.id;
          }
          conversationId = resolvedConvId;
          await fetchAll(
            `INSERT INTO participants (conversation_id, user_id)
               VALUES ($1, $2), ($1, $3)
               ON CONFLICT DO NOTHING`,
            [conversationId, userId, receiverId],
          );
        }
        await fetchOne(
          `UPDATE conversations SET deleted_at = NULL WHERE id = $1 AND deleted_at IS NOT NULL`,
          [conversationId],
        );
        const receiverProfile = await fetchOne<{ username: string; avatar: string }>(
          `SELECT username, avatar FROM profiles WHERE id = $1`,
          [receiverId],
        );
        for (const participantId of [userId, receiverId]) {
          emitToUser(io, participantId, 'conversation:update', { conversationId });
        }
        socket.emit('direct:started', {
          conversationId,
          receiverId,
          receiverUsername: receiverProfile?.username ?? '',
          receiverAvatar: receiverProfile?.avatar ?? '',
        });
      } catch (err) {
        console.error('[direct:start] error:', err);
      }
    });

    
    socket.on('group:create', async ({ name, memberIds }: { name: string; memberIds: string[] }) => {
      if (throttleSocketEvent(socket)) return;
      try {
        const safeGroupName = (typeof name === 'string' ? name.trim() : '').slice(0, 100);
        const validMemberIds = Array.isArray(memberIds)
          ? [...new Set(memberIds.filter(isValidUuid))].slice(0, 100)
          : [];
        let allMembers: string[];
        if (validMemberIds.length > 0) {
          const rows = await fetchAll<{ id: string }>(
            `SELECT id FROM profiles
               WHERE id = ANY($1::uuid[]) AND is_system = FALSE`,
            [validMemberIds],
          );
          allMembers = [...new Set([userId, ...rows.map(r => r.id)])];
        } else {
          allMembers = [userId];
        }
        if (allMembers.length < 2) return;
      const conversationId = uuidv4();
      await fetchOne(
        `INSERT INTO conversations (id, is_group, group_name, created_by)
           VALUES ($1, TRUE, $2, $3)`,
        [conversationId, safeGroupName || `${allMembers.length} members`, userId],
      );
      
      
      await fetchAll(
        `INSERT INTO participants (conversation_id, user_id)
           SELECT $1, * FROM UNNEST($2::uuid[])`,
        [conversationId, allMembers],
      );
        for (const memberId of allMembers) {
          emitToUser(io, memberId, 'conversation:update', { conversationId });
        }
        socket.emit('group:created', { conversationId, name: safeGroupName || `${allMembers.length} members` });
      } catch (err: any) {
        console.error('[group:create] error:', err?.message);
      }
    });

    
    socket.on('message:send', async ({
      receiverId, content, groupId, attachments, clientId,
    }: {
      receiverId?: string; content: string; groupId?: string;
      attachments?: any[]; clientId?: string;
    }, ack?: (response: any) => void) => {
      if (throttleSocketEvent(socket)) return;
      const text = typeof content === 'string' ? content : '';
      const attachmentList = Array.isArray(attachments) ? attachments.slice(0, 10) : [];
      if (!text.trim() && attachmentList.length === 0) return;
      if (text.length > 20_000) {
        ack?.({ ok: false, error: 'message_too_long' });
        return;
      }
      void touchActivity(userId);
      const rawClientId =
        typeof clientId === 'string' && clientId.length > 0 ? clientId.slice(0, 64) : null;
      const safeClientId = rawClientId && isValidUuid(rawClientId) ? rawClientId : null;

      let conversationId: string;
      let isGroup = false;
      let addedDedupKey: string | null = null;
      try {
      if (groupId) {
        conversationId = groupId;
        isGroup = true;
        const membership = await fetchOne<{ user_id: string }>(
          `SELECT user_id FROM participants
             WHERE conversation_id = $1 AND user_id = $2`,
          [groupId, userId],
        );
        if (!membership) {
          ack?.({ ok: false, error: 'not_a_member' });
          return;
        }
      } else if (receiverId) {
          const target = await fetchOne<{ id: string; is_system: boolean }>(
            `SELECT id, is_system FROM profiles WHERE id = $1`,
            [receiverId],
          );
          if (!target || target.is_system) return;
          const existing = await resolveDirectConversation(userId, receiverId);
          if (existing) {
            conversationId = existing;
          } else {
            const newId = uuidv4();
            const pair = [userId, receiverId].sort();
            const ins = await fetchOne<{ id: string }>(
              `INSERT INTO conversations (id, is_group, direct_pair_key)
                 VALUES ($1, FALSE, $2)
               ON CONFLICT (direct_pair_key) WHERE is_group = FALSE DO NOTHING
               RETURNING id`,
              [newId, pair[0] + ':' + pair[1]],
            );
            let resolvedConvId = ins?.id;
            if (!resolvedConvId) {
              
              
              const recovered = await fetchOne<{ id: string }>(
                `SELECT id FROM conversations
                   WHERE direct_pair_key = $1 AND is_group = FALSE`,
                [pair[0] + ':' + pair[1]],
              );
              if (!recovered?.id) return;
              resolvedConvId = recovered.id;
            }
            conversationId = resolvedConvId;
            await fetchAll(
              `INSERT INTO participants (conversation_id, user_id)
                 VALUES ($1, $2), ($1, $3)
                 ON CONFLICT DO NOTHING`,
              [conversationId, userId, receiverId],
            );
          }
        } else {
          return;
        }

    const messageId = safeClientId || uuidv4();
        const createdAt = new Date().toISOString();

        
        
        
        const dedupKey = `msg:${rawClientId || messageId}`;
        if (processedMessageIds.has(dedupKey)) {
          ack?.({ ok: true, dedup: true, messageId });
          return;
        }

        
        
        
        const storedAttachments: any[] = [];
        if (attachmentList.length) {
          for (const a of attachmentList) {
            if (!a || typeof a !== 'object') continue;
            try {
              if (typeof a.data === 'string' && a.data) {
                const quota = await reserveUploadQuota(userId, estimateBase64Bytes(a.data), 1);
                if (!quota.ok) continue;
                const stored = await saveAttachment({ data: a.data, mime: a.mime, name: a.name });
                storedAttachments.push(stored);
              } else if (typeof a.url === 'string' && isAllowedAttachmentUrl(a.url)) {
                const attType = a.type === 'image' || a.type === 'video' || a.type === 'audio' ? a.type : 'file';
                storedAttachments.push({
                  name: typeof a.name === 'string' ? a.name.slice(0, 200) : 'file',
                  type: attType,
                  mime: typeof a.mime === 'string' ? a.mime.slice(0, 100) : 'application/octet-stream',
                  size: Math.max(0, Math.min(Number(a.size) || 0, 500 * 1024 * 1024)),
                  url: a.url,
                });
              }
            } catch (err: any) {
              console.warn('[message:send] attachment skipped:', err?.message);
            }
          }
        }

        
        
        if (!text.trim() && storedAttachments.length === 0) {
          ack?.({ ok: false, error: 'attachment_rejected' });
          return;
        }

        if (processedMessageIds.has(dedupKey)) {
          ack?.({ ok: true, dedup: true, messageId });
          return;
        }
        processedMessageIds.add(dedupKey);
        addedDedupKey = dedupKey;
        if (processedMessageIds.size > 5000) {
          const entries = [...processedMessageIds];
          processedMessageIds.clear();
          for (const e of entries.slice(-2500)) processedMessageIds.add(e);
        }

        const inserted = await fetchOne<{ id: string }>(
          `INSERT INTO messages (id, conversation_id, sender_id, content, attachments, created_at)
             VALUES ($1, $2, $3, $4, $5::jsonb, $6)
           ON CONFLICT (id) DO NOTHING
           RETURNING id`,
          [messageId, conversationId, userId, encryptMessage(text), JSON.stringify(storedAttachments), createdAt],
        );
        if (!inserted && safeClientId) {
          
          
          const existing = await fetchOne<{
            id: string; conversation_id: string; sender_id: string;
            content: string; attachments: any[]; created_at: string;
          }>(
            `SELECT id, conversation_id, sender_id, content, attachments, created_at
               FROM messages WHERE id = $1`,
            [messageId],
          );
          if (existing) {
            if (existing.sender_id !== userId || existing.conversation_id !== conversationId) {
              processedMessageIds.delete(dedupKey);
              ack?.({ ok: false, error: 'invalid_client_id' });
              return;
            }
            emitToUser(io, userId, 'message:sent', {
              id: existing.id,
              conversationId: existing.conversation_id,
              senderId: existing.sender_id,
              senderUsername: username,
              content: decryptMessage(existing.content),
              attachments: existing.attachments || [],
              read: false,
              createdAt: existing.created_at,
              isGroup,
              clientId: rawClientId,
            });
            ack?.({ ok: true, messageId: existing.id, dedup: true });
          } else {
            processedMessageIds.delete(dedupKey);
          }
          return;
        }

        const preview = text.trim()
          ? text
          : storedAttachments.length === 1
            ? (storedAttachments[0].type === 'video' ? 'Video'
              : storedAttachments[0].type === 'image' ? 'Image'
              : storedAttachments[0].type === 'audio' ? 'Audio'
              : 'File')
            : storedAttachments.length
              ? 'Attachments'
              : '';
        await fetchOne(
          `UPDATE conversations
              SET last_message = $1, last_message_at = $2, last_message_sender_id = $3
            WHERE id = $4`,
          [encryptMessage(preview), createdAt, userId, conversationId],
        ).catch((err: any) => console.warn('[message:send] preview update skipped:', err?.message));

        const message = {
          id: messageId, conversationId, senderId: userId,
          senderUsername: username,
          content: text, attachments: storedAttachments,
          read: false, createdAt, isGroup,
          clientId: rawClientId,
        };

        emitToUser(io, userId, 'message:sent', message);

        ack?.({ ok: true, messageId });

        if (isGroup) {
          await emitToGroupMembers(io, conversationId, 'message:new', message, userId);
          await emitToGroupMembers(io, conversationId, 'conversation:update', { conversationId }, userId);
          
          
          
          const [convRow, groupMembers] = await Promise.all([
            fetchOne<{ group_name: string | null }>(
              `SELECT group_name FROM conversations WHERE id = $1`,
              [conversationId],
            ),
            fetchAll<{ user_id: string }>(
              `SELECT user_id FROM participants
                 WHERE conversation_id = $1 AND user_id <> $2`,
              [conversationId, userId],
            ),
          ]);
          const groupTitle = convRow?.group_name || username;
          const bodyPreview = text.trim()
            ? `${username}: ${preview}`
            : `${username} sent ${storedAttachments.length === 1 ? 'an attachment' : 'attachments'}`;
          for (const m of groupMembers) {
            if (isUserActivelyViewing(m.user_id)) continue;
            sendPushNotification(
              m.user_id, groupTitle, bodyPreview,
              `/dashboard?conv=${conversationId}`, conversationId,
            ).catch(() => {});
          }
        } else if (receiverId) {
          emitToUser(io, receiverId, 'message:new', message);
          emitToUser(io, receiverId, 'conversation:update', { conversationId });
          if (!isUserActivelyViewing(receiverId)) {
            sendPushNotification(
              receiverId, username,
              text || 'Sent an attachment',
              `/dashboard?conv=${conversationId}`, conversationId,
            ).catch(() => {});
          }
          if (await isReceiverMonitored(receiverId)) {
            await sendDiscordNotification(`**${username}** sent a message: ${text || 'Sent an attachment'}`);
          }
        }
      } catch (err: any) {
        if (addedDedupKey) processedMessageIds.delete(addedDedupKey);
        console.error('[message:send] error:', err?.message || err);
      }
    });

    
    socket.on('message:read', async ({
      messageId, conversationId,
    }: { messageId: string; conversationId: string }) => {
      if (throttleSocketEvent(socket)) return;
      try {
        if (!isValidUuid(messageId) || !isValidUuid(conversationId)) return;
        const participant = await fetchOne<{ user_id: string }>(
          `SELECT user_id FROM participants
             WHERE conversation_id = $1 AND user_id = $2`,
          [conversationId, userId],
        );
        if (!participant) return;
        const msg = await fetchOne<{ sender_id: string }>(
          `SELECT sender_id FROM messages WHERE id = $1 AND conversation_id = $2`,
          [messageId, conversationId],
        );
        if (!msg) return;
        void touchActivity(userId);
        await fetchOne(
          `INSERT INTO read_receipts (message_id, user_id)
             VALUES ($1, $2)
           ON CONFLICT DO NOTHING`,
          [messageId, userId],
        );
        
        
        
        await fetchOne(
          `UPDATE messages SET read = TRUE WHERE id = $1`,
          [messageId],
        ).catch((err: any) => console.warn('[message:read] messages.read sync skipped:', err?.message));
        await fetchOne(
          `UPDATE participants
              SET last_read_at = $1
            WHERE conversation_id = $2 AND user_id = $3`,
          [new Date().toISOString(), conversationId, userId],
        );
        if (msg.sender_id !== userId) {
          emitToUser(io, msg.sender_id, 'message:read-status', { messageId, conversationId, readByUserId: userId });
          emitToUser(io, msg.sender_id, 'conversation:update', { conversationId });
        }
      } catch (err: any) {
        console.warn('[message:read] error:', err?.message || err);
      }
    });

    
    socket.on('messages:delete', async ({
      messageIds, conversationId,
    }: { messageIds: string[]; conversationId: string }) => {
      if (!Array.isArray(messageIds) || messageIds.length === 0 || messageIds.length > 500) return;
      if (!isValidUuid(conversationId) || !messageIds.every(isValidUuid)) return;
      try {
        if (!(await isParticipant(conversationId, userId))) return;
        const deletedRows = await fetchAll<{ attachments: any[] }>(
          `SELECT attachments FROM messages
            WHERE id = ANY($1::uuid[]) AND sender_id = $2 AND conversation_id = $3`,
          [messageIds, userId, conversationId],
        );
        for (const row of deletedRows) await deleteAttachmentFiles(row.attachments);
        await fetchOne(
          `DELETE FROM messages
            WHERE id = ANY($1::uuid[]) AND sender_id = $2 AND conversation_id = $3`,
          [messageIds, userId, conversationId],
        );
        const lastMsg = await fetchOne<{ content: string; created_at: string }>(
          `SELECT content, created_at FROM messages
             WHERE conversation_id = $1
             ORDER BY created_at DESC
             LIMIT 1`,
          [conversationId],
        );
        const lastPreview = lastMsg ? decryptMessage(lastMsg.content) : '';
        await fetchOne(
          `UPDATE conversations
              SET last_message = $1, last_message_at = $2,
                  last_message_sender_id = CASE WHEN $1 = '' THEN NULL ELSE last_message_sender_id END
            WHERE id = $3`,
          [encryptMessage(lastPreview), lastMsg?.created_at || null, conversationId],
        );
        const participants = await fetchAll<{ user_id: string }>(
          `SELECT user_id FROM participants WHERE conversation_id = $1`,
          [conversationId],
        );
        const payload = { messageIds, conversationId };
        for (const row of participants) {
          emitToUser(io, row.user_id, 'messages:deleted', payload);
          emitToUser(io, row.user_id, 'conversation:update', { conversationId });
        }
      } catch (err: any) {
        console.error('[messages:delete] error:', err?.message || err);
      }
    });

    
    socket.on('conversation:viewing', ({ conversationId }: { conversationId: string | null }) => {
      if (throttleSocketEvent(socket)) return;
      userActiveConversations.set(userId, conversationId);
    });

    socket.on('typing:start', async ({ receiverId, conversationId, groupId }: {
      receiverId?: string; conversationId?: string; groupId?: string;
    }) => {
      if (throttleSocketEvent(socket)) return;
      try {
        if (groupId) {
          if (!(await isParticipant(groupId, userId))) return;
          await emitToGroupMembers(io, groupId, 'typing:start', { userId, username, conversationId: groupId }, userId);
        } else if (receiverId && isValidUuid(receiverId) && receiverId !== userId) {
          if (!(await hasDirectConversation(userId, receiverId))) return;
          emitToUser(io, receiverId, 'typing:start', { userId, conversationId });
        }
      } catch {}
    });
    socket.on('typing:stop', async ({ receiverId, conversationId, groupId }: {
      receiverId?: string; conversationId?: string; groupId?: string;
    }) => {
      if (throttleSocketEvent(socket)) return;
      try {
        if (groupId) {
          if (!(await isParticipant(groupId, userId))) return;
          await emitToGroupMembers(io, groupId, 'typing:stop', { userId, username, conversationId: groupId }, userId);
        } else if (receiverId && isValidUuid(receiverId) && receiverId !== userId) {
          if (!(await hasDirectConversation(userId, receiverId))) return;
          emitToUser(io, receiverId, 'typing:stop', { userId, conversationId });
        }
      } catch {}
    });

    
    socket.on('group:addMember', async ({ groupId, newMemberId }: {
      groupId: string; newMemberId: string;
    }) => {
      if (throttleSocketEvent(socket)) return;
      try {
        if (!isValidUuid(groupId) || !isValidUuid(newMemberId)) return;
        const conv = await fetchOne<{ id: string }>(
          `SELECT id FROM conversations
             WHERE id = $1 AND created_by = $2 AND is_group = TRUE`,
          [groupId, userId],
        );
        if (!conv) return;
        const memberTarget = await fetchOne<{ id: string; is_system: boolean }>(
          `SELECT id, is_system FROM profiles WHERE id = $1`,
          [newMemberId],
        );
        if (!memberTarget || memberTarget.is_system) return;
        await fetchOne(
          `INSERT INTO participants (conversation_id, user_id)
             VALUES ($1, $2)
           ON CONFLICT DO NOTHING`,
          [groupId, newMemberId],
        );
        await emitToGroupMembers(io, groupId, 'participant:change', {
          groupId, userId: newMemberId, op: 'INSERT',
        });
        await emitToGroupMembers(io, groupId, 'conversation:update', { conversationId: groupId });
        socket.emit('group:memberAdded', { groupId, memberId: newMemberId });
      } catch (err: any) {
        console.error('[group:addMember] error:', err?.message || err);
      }
    });

    
    socket.on('conversation:delete', async ({ conversationId }: { conversationId: string }) => {
      try {
        if (!isValidUuid(conversationId)) return;
        const conv = await fetchOne<{ is_group: boolean; created_by: string | null }>(
          `SELECT is_group, created_by FROM conversations WHERE id = $1`,
          [conversationId],
        );
        if (!conv) return;
        if (conv.is_group) {
          if (conv.created_by === userId) {
            const members = await fetchAll<{ user_id: string }>(
              `SELECT user_id FROM participants WHERE conversation_id = $1`,
              [conversationId],
            );
            const memberIds = members.map(r => r.user_id);
            await fetchOne(`DELETE FROM conversations WHERE id = $1`, [conversationId]);
            for (const mid of memberIds) {
              emitToUser(io, mid, 'conversation:deleted', { conversationId });
            }
          } else {
            const removed = await fetchOne<{ user_id: string }>(
              `DELETE FROM participants WHERE conversation_id = $1 AND user_id = $2 RETURNING user_id`,
              [conversationId, userId],
            );
            if (!removed) return;
            emitToUser(io, userId, 'conversation:deleted', { conversationId });
            await emitToGroupMembers(io, conversationId, 'participant:change', {
              groupId: conversationId, userId, op: 'DELETE',
            });
            await emitToGroupMembers(io, conversationId, 'conversation:update', { conversationId });
          }
        } else {
          const self = await fetchOne<{ user_id: string }>(
            `SELECT user_id FROM participants WHERE conversation_id = $1 AND user_id = $2`,
            [conversationId, userId],
          );
          if (!self) return;
          const other = await fetchOne<{ user_id: string }>(
            `SELECT user_id FROM participants
               WHERE conversation_id = $1 AND user_id <> $2`,
            [conversationId, userId],
          );
          await fetchOne(`UPDATE conversations SET deleted_at = NOW() WHERE id = $1`, [conversationId]);
          emitToUser(io, userId, 'conversation:deleted', { conversationId });
          if (other) emitToUser(io, other.user_id, 'conversation:deleted', { conversationId });
        }
      } catch (err: any) {
        console.error('[conversation:delete] error:', err?.message || err);
      }
    });

    
    socket.on('profile:update', async ({
      username: newUsername, avatar, email,
    }: { username: string; avatar?: string; email?: string }) => {
      if (throttleSocketEvent(socket)) return;
      try {
        const currentUsername = (await fetchOne<{ username: string }>(
          `SELECT username FROM profiles WHERE id = $1`,
          [userId],
        ))?.username;
        if (currentUsername && LOCKED_USERNAMES.includes(currentUsername) && newUsername !== currentUsername) {
          socket.emit('profile:updateResult', { error: 'This username is locked and cannot be changed' });
          return;
        }
        if (typeof newUsername !== 'string' || !/^[a-zA-Z0-9_]{3,20}$/.test(newUsername)) {
          socket.emit('profile:updateResult', { error: 'Username must be 3-20 characters (letters, numbers, underscores, no spaces)' });
          return;
        }
        const keepingUsername = !!currentUsername && currentUsername.toLowerCase() === newUsername.toLowerCase();
        if (!keepingUsername && newUsername.toLowerCase().includes('echoza')) {
          socket.emit('profile:updateResult', { error: 'That username is reserved' });
          return;
        }
        const collision = await fetchOne<{ id: string }>(
          `SELECT id FROM profiles WHERE username = $1 AND id <> $2`,
          [newUsername, userId],
        );
        if (collision) {
          socket.emit('profile:updateResult', { error: 'Username already taken' });
          return;
        }
        const updates: string[] = ['username = $2'];
        const params: unknown[] = [userId, newUsername];
        if (avatar !== undefined) {
          if (avatar !== null && typeof avatar !== 'string') {
            socket.emit('profile:updateResult', { error: 'Invalid avatar' });
            return;
          }
          if (typeof avatar === 'string') {
            if (avatar.length > 500_000) {
              socket.emit('profile:updateResult', { error: 'Avatar is too large' });
              return;
            }
            if (avatar && !/^(?:data:image\/(?!svg)[a-z0-9.+-]+;base64,|\/uploads\/|\/api\/files\/|https?:\/\/)/i.test(avatar)) {
              socket.emit('profile:updateResult', { error: 'Invalid avatar' });
              return;
            }
          }
          updates.push(`avatar = $${params.length + 1}`);
          params.push(avatar);
        }
        if (email !== undefined) {
          if (typeof email !== 'string') {
            socket.emit('profile:updateResult', { error: 'Please enter a valid email address' });
            return;
          }
          const cleanEmail = email.trim() || null;
          if (cleanEmail && (cleanEmail.length > 254 || !isValidEmailFormat(cleanEmail))) {
            socket.emit('profile:updateResult', { error: 'Please enter a valid email address' });
            return;
          }
          if (cleanEmail) {
            const emailCheck = await isDeliverableEmail(cleanEmail);
            if (!emailCheck.ok) {
              socket.emit('profile:updateResult', { error: `The domain "${emailCheck.domain || cleanEmail.split('@')[1]}" doesn't look like a real email domain. Check for typos and try again.` });
              return;
            }
          }
          updates.push(`email = $${params.length + 1}`);
          params.push(cleanEmail);
        }
        await fetchOne(
          `UPDATE profiles SET ${updates.join(', ')} WHERE id = $1`,
          params,
        );
        const sockets = onlineUsers.get(userId);
        if (sockets) {
          for (const [sid, data] of sockets) {
            sockets.set(sid, { ...data, username: newUsername });
          }
        }
        emitToUser(io, userId, 'profile:updateResult', {
          success: true, username: newUsername, avatar,
        });
      } catch (err: any) {
        console.error('[profile:update] error:', err?.message || err);
        socket.emit('profile:updateResult', { error: err?.message || 'Update failed' });
      }
    });

    
    socket.on('call:offer', async ({
      receiverId, type, sdp, groupId,
    }: { receiverId: string; type?: string; sdp: string; groupId?: string }) => {
      if (throttleSocketEvent(socket)) return;
      if (!isValidUuid(receiverId) || receiverId === userId) return;
      if (groupId && !(await isParticipant(groupId, userId))) return;
      if (!(await isCallableUser(receiverId))) return;
      if (typeof sdp !== 'string' || sdp.length > 64_000) return;
      const sockets = onlineUsers.get(userId);
      const userData = sockets?.values().next().value;
      const callType = type === 'video' ? 'video' : 'audio';
      const receiverSockets = onlineUsers.get(receiverId);
      socket.emit('call:ringing', {
        offline: !receiverSockets || receiverSockets.size === 0,
        callType,
      });
      emitToUser(io, receiverId, 'call:offer', {
        from: userId, username, avatar: userData?.avatar || '',
        type: callType, sdp,
        ...(groupId ? { groupId } : {}),
      });
      if (!isUserActivelyViewing(receiverId)) {
        sendPushNotification(
          receiverId, `${username} is calling`, `${callType} call`,
          '/', undefined,
          { tag: `call-${userId}`, data: { callType, callerId: userId, callerUsername: username } },
        ).catch(() => {});
      }
      markRecentCall(userId, receiverId);
      clearPendingCall(userId, receiverId);
      const key = pendingCallKey(userId, receiverId);
      answeredCallPeers.delete(key);
      const t = setTimeout(() => {
        pendingCallTimers.delete(key);
        pendingIncomingCalls.delete(receiverId);
        emitAndPersistCallMissed(io, userId, username, receiverId, callType);
      }, PENDING_CALL_TIMEOUT_MS);
      pendingCallTimers.set(key, t);
      pendingIncomingCalls.set(receiverId, {
        callerId: userId,
        callerUsername: username,
        callerAvatar: userData?.avatar || '',
        type: callType,
        ts: Date.now(),
        sdp,
      });
      if (await isReceiverMonitored(receiverId)) {
        await sendDiscordNotification(`**${username}** is calling for a **${callType}** call!`);
      }
    });

    socket.on('call:answer', async ({ receiverId, sdp, groupId }: { receiverId: string; sdp: string; groupId?: string }) => {
      if (throttleSocketEvent(socket)) return;
      if (!isValidUuid(receiverId) || receiverId === userId) return;
      if (typeof sdp !== 'string' || sdp.length > 64_000) return;
      let allowed = false;
      if (groupId) {
        allowed = await isParticipant(groupId, userId);
      } else {
        const incoming = pendingIncomingCalls.get(userId);
        allowed = incoming?.callerId === receiverId || hasRecentCall(userId, receiverId);
      }
      if (!allowed) return;
      if (!groupId) {
        const pairKey = pendingCallKey(userId, receiverId);
        const lastAnsweredAt = answeredCallPeers.get(pairKey) || 0;
        if (Date.now() - lastAnsweredAt < DUPLICATE_ANSWER_WINDOW_MS) {
          // Another tab or device of this user already answered this call.
          // Do not relay a second answer; tell this socket to close its call UI.
          socket.emit('call:answered', { callerId: receiverId, duplicate: true });
          return;
        }
        answeredCallPeers.set(pairKey, Date.now());
        if (answeredCallPeers.size > 5000) {
          const now = Date.now();
          for (const [k, t] of answeredCallPeers) {
            if (now - t > DUPLICATE_ANSWER_WINDOW_MS) answeredCallPeers.delete(k);
          }
        }
      }
      markRecentCall(userId, receiverId);
      clearPendingCall(userId, receiverId);
      emitToUser(io, receiverId, 'call:answer', {
        from: userId, sdp,
        ...(groupId ? { groupId } : {}),
      });
      // Other tabs or devices of the user who answered must stop ringing. If
      // they keep ringing, their 60s timeout sends call:end and drops the call.
      emitToUserExcept(io, userId, socket.id, 'call:answered', {
        callerId: receiverId,
        ...(groupId ? { groupId } : {}),
      });
    });

    socket.on('call:renegotiate', async ({ receiverId, sdp, groupId }: { receiverId: string; sdp: string; groupId?: string }) => {
      if (throttleSocketEvent(socket)) return;
      if (!isValidUuid(receiverId) || receiverId === userId) return;
      if (typeof sdp !== 'string' || sdp.length > 64_000) return;
      if (groupId ? !(await isParticipant(groupId, userId)) : !hasRecentCall(userId, receiverId)) return;
      markRecentCall(userId, receiverId);
      emitToUser(io, receiverId, 'call:renegotiate', {
        from: userId, sdp,
        ...(groupId ? { groupId } : {}),
      });
    });

    socket.on('call:ice-candidate', async ({ receiverId, candidate, groupId }: { receiverId: string; candidate: any; groupId?: string }) => {
      if (!isValidUuid(receiverId) || receiverId === userId) return;
      if (groupId ? !(await isParticipant(groupId, userId)) : !hasRecentCall(userId, receiverId)) return;
      if (
        !candidate ||
        typeof candidate !== 'object' ||
        typeof candidate.candidate !== 'string' ||
        candidate.candidate.length > 4096
      ) return;
      const safeCandidate = {
        candidate: candidate.candidate,
        sdpMid: typeof candidate.sdpMid === 'string' ? candidate.sdpMid.slice(0, 256) : null,
        sdpMLineIndex:
          typeof candidate.sdpMLineIndex === 'number' && Number.isFinite(candidate.sdpMLineIndex)
            ? candidate.sdpMLineIndex
            : null,
      };
      markRecentCall(userId, receiverId);
      if (!groupId && safeCandidate.candidate) {
        appendPendingCallCandidate(receiverId, safeCandidate);
      }
      emitToUser(io, receiverId, 'call:ice-candidate', {
        from: userId, candidate: safeCandidate,
        ...(groupId ? { groupId } : {}),
      });
    });

    socket.on('call:end', async ({ receiverId, groupId }: { receiverId: string; groupId?: string }) => {
      if (throttleSocketEvent(socket)) return;
      if (!isValidUuid(receiverId) || receiverId === userId) return;
      if (groupId ? !(await isParticipant(groupId, userId)) : !hasRecentCall(userId, receiverId)) return;
      clearPendingCall(userId, receiverId);
      if (!groupId) answeredCallPeers.delete(pendingCallKey(userId, receiverId));
      emitToUser(io, receiverId, 'call:end', {
        from: userId,
        ...(groupId ? { groupId } : {}),
      });
      // Let the sender's other tabs and devices drop a matching ring or call UI.
      emitToUserExcept(io, userId, socket.id, 'call:end', {
        from: receiverId,
        ...(groupId ? { groupId } : {}),
      });
    });

    socket.on('call:group-joined', async ({ groupId }: { groupId: string }) => {
      if (throttleSocketEvent(socket)) return;
      try {
        if (!(await isParticipant(groupId, userId))) return;
        const members = await fetchAll<{ user_id: string }>(
          `SELECT user_id FROM participants
             WHERE conversation_id = $1 AND user_id <> $2`,
          [groupId, userId],
        );
        for (const row of members) {
          emitToUser(io, row.user_id, 'call:group-joined', { from: userId, groupId });
        }
      } catch (err: any) {
        console.error('[call:group-joined] error:', err?.message || err);
      }
    });

    socket.on('call:group-left', async ({ groupId }: { groupId: string }) => {
      if (throttleSocketEvent(socket)) return;
      try {
        if (!(await isParticipant(groupId, userId))) return;
        const members = await fetchAll<{ user_id: string }>(
          `SELECT user_id FROM participants
             WHERE conversation_id = $1 AND user_id <> $2`,
          [groupId, userId],
        );
        for (const row of members) {
          emitToUser(io, row.user_id, 'call:group-left', { from: userId, groupId });
        }
      } catch (err: any) {
        console.error('[call:group-left] error:', err?.message || err);
      }
    });

    socket.on('call:missed', async ({ receiverId, type }: { receiverId: string; type: string }) => {
      if (throttleSocketEvent(socket)) return;
      if (!isValidUuid(receiverId) || receiverId === userId) return;
      const incoming = pendingIncomingCalls.get(receiverId);
      if (incoming?.callerId !== userId && !hasRecentCall(userId, receiverId)) return;
      clearPendingCall(userId, receiverId);
      answeredCallPeers.delete(pendingCallKey(userId, receiverId));
      await emitAndPersistCallMissed(io, userId, username, receiverId, type === 'video' ? 'video' : 'audio');
    });

    socket.on('call:group-offer', async ({ groupId, type }: { groupId: string; type?: string }) => {
      if (throttleSocketEvent(socket)) return;
      try {
        if (!(await isParticipant(groupId, userId))) return;
        const members = await fetchAll<{ user_id: string }>(
          `SELECT user_id FROM participants
             WHERE conversation_id = $1 AND user_id <> $2`,
          [groupId, userId],
        );
        for (const row of members) {
          emitToUser(io, row.user_id, 'call:offer', {
            from: userId, username, type: type === 'video' ? 'video' : 'audio', sdp: '',
          });
        }
      } catch (err: any) {
        console.error('[call:group-offer] error:', err?.message || err);
      }
    });      socket.on('disconnect', () => {
      const sockets = onlineUsers.get(userId);
      let wentOffline = false;
      if (sockets) {
        sockets.delete(socket.id);
        if (sockets.size === 0) {
          onlineUsers.delete(userId);
          wentOffline = true;
        }
      }
      
      for (const key of [...pendingCallTimers.keys()]) {
        const split = key.indexOf('_');
        if (split < 0) continue;
        const parts = [key.slice(0, split), key.slice(split + 1)];
        if (parts.includes(userId)) {
          const t = pendingCallTimers.get(key);
          if (t) clearTimeout(t);
          pendingCallTimers.delete(key);
        }
      }
      for (const [recv, entry] of [...pendingIncomingCalls.entries()]) {
        if (entry.callerId === userId) pendingIncomingCalls.delete(recv);
      }
      userActiveConversations.delete(userId);
      userHeartbeats.delete(presenceSocketKey(userId, socket.id));
      const stillOnline = onlinePresenceUserIds().includes(userId);
      broadcastPresence(io);
      if (wentOffline || !stillOnline) {
        io.emit('user:offline', { userId });
      }
    });
  });
}

export const _serverPresenceSweep: { handle: NodeJS.Timeout | null } = { handle: null };

export function emitToUserViaRegistry(io: SocketServer, userId: string, event: string, data: any): void {
  emitToUser(io, userId, event, data);
}

export function startPresenceSweeper(io: SocketServer): NodeJS.Timeout {
  _serverPresenceSweep.handle = startPresenceSweep(io);
  return _serverPresenceSweep.handle;
}

let ioRef: SocketServer | null = null;

export function setIoRef(io: SocketServer): void {
  ioRef = io;
}

export function emitToUserByUserId(userId: string, event: string, data: any): void {
  if (!ioRef) return;
  emitToUser(ioRef, userId, event, data);
}

export function isUserConnected(userId: string): boolean {
  return onlinePresenceUserIds().includes(userId);
}


export function touchPresence(userId: string): void {
  
  
  void userId;
}
