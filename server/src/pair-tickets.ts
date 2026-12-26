import { randomBytes } from 'crypto';

interface PairTicketEntry {
  userId: string;
  expiresAt: number;
}

const PAIR_TICKET_TTL_MS = 60 * 1000;
const PAIR_TICKET_MAX = 1000;
const tickets = new Map<string, PairTicketEntry>();

function pruneExpired(now: number): void {
  for (const [ticket, entry] of tickets) {
    if (entry.expiresAt <= now) tickets.delete(ticket);
  }
}

export function createPairTicket(userId: string): string {
  const now = Date.now();
  pruneExpired(now);
  if (tickets.size >= PAIR_TICKET_MAX) {
    const oldest = tickets.keys().next().value;
    if (oldest) tickets.delete(oldest);
  }
  const ticket = randomBytes(32).toString('base64url');
  tickets.set(ticket, { userId, expiresAt: now + PAIR_TICKET_TTL_MS });
  return ticket;
}

export function consumePairTicket(ticket: string): { userId: string } | null {
  const entry = tickets.get(ticket);
  if (!entry) return null;
  tickets.delete(ticket);
  if (entry.expiresAt <= Date.now()) return null;
  return { userId: entry.userId };
}
