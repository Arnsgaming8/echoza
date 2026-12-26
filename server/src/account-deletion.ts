import { fetchAll, tx } from './db.js';
import { invalidatePasswordChangedAtCache } from './auth.js';
import { sendPushNotification } from './routes/push.routes.js';
import { SYSTEM_ACCOUNT_USERNAME } from './bootstrap.js';

export const ACCOUNT_INACTIVITY_DAYS = 14;
export const EXPIRY_WARNING_LEAD_DAYS = 1;

export const ACCOUNT_DELETION_SWEEP_INTERVAL_MS = 60 * 60 * 1000;
export const EXPIRY_WARNING_SWEEP_INTERVAL_MS = 60 * 60 * 1000;

const ACTIVITY_TOUCH_THROTTLE_MS = 60 * 60 * 1000;

let emitFn: ((userId: string, event: string, data: any) => void) | null = null;

export function setNotifyDeletedAccount( fn: (userId: string, event: string, data: any) => void ): void {
  emitFn = fn;
}

export async function touchLastSignIn(userId: string): Promise<void> {
  try {
    await fetchAll(
      `UPDATE profiles SET last_sign_in_at = NOW() WHERE id = $1`,
      [userId],
    );
  } catch (err: any) {
    console.warn('[account-deletion] touchLastSignIn failed:', err?.message || err);
  }
}

export async function touchActivity(userId: string): Promise<void> {
  try {
    await fetchAll(
      `UPDATE profiles SET last_sign_in_at = NOW()
        WHERE id = $1
          AND (last_sign_in_at IS NULL OR last_sign_in_at < NOW() - interval '1 hour')`,
      [userId],
    );
  } catch (err: any) {
    console.warn('[account-deletion] touchActivity failed:', err?.message || err);
  }
}

export async function runExpiryWarningSweep(): Promise<number> {
  const days = ACCOUNT_INACTIVITY_DAYS - EXPIRY_WARNING_LEAD_DAYS;
  let warned = 0;
  try {
    const candidates = await fetchAll<{ id: string }>(
      `SELECT p.id
         FROM profiles p
         JOIN push_subscriptions ps ON ps.user_id = p.id
        WHERE p.is_system = FALSE
          AND (
            (p.last_sign_in_at IS NOT NULL
              AND p.last_sign_in_at < NOW() - ($1 || ' days')::interval)
            OR (p.last_sign_in_at IS NULL
              AND p.created_at < NOW() - ($1 || ' days')::interval)
          )
          AND (
            p.last_expiry_warned_at IS NULL
            OR p.last_expiry_warned_at < COALESCE(p.last_sign_in_at, p.created_at)
          )
        GROUP BY p.id`,
      [String(days)],
    );

    for (const cand of candidates) {
      const results = await sendPushNotification(
        cand.id,
        SYSTEM_ACCOUNT_USERNAME,
        `Your Echoza account will be deleted in about a day due to inactivity. Open Echoza to keep it!`,
        '/',
        undefined,
        { tag: 'echoza-expiry-warning' },
      );
      if (results.some(r => r.ok)) {
        await fetchAll(
          `UPDATE profiles SET last_expiry_warned_at = NOW() WHERE id = $1`,
          [cand.id],
        );
        warned++;
      }
    }
  } catch (err: any) {
    console.error('[account-deletion] expiry warning sweep failed:', err?.message || err);
    return warned;
  }
  if (warned > 0) {
    console.log(`[account-deletion] expiry warning sweep: warned=${warned}`);
  }
  return warned;
}

let expiryWarnInterval: NodeJS.Timeout | null = null;
export function startExpiryWarningSweeper(): void {
  if (expiryWarnInterval) return;
  setTimeout(() => {
    void runExpiryWarningSweep();
  }, 15_000);
  expiryWarnInterval = setInterval(() => {
    void runExpiryWarningSweep();
  }, EXPIRY_WARNING_SWEEP_INTERVAL_MS);
  console.log(
    `[account-deletion] expiry warning sweeper started, interval=${EXPIRY_WARNING_SWEEP_INTERVAL_MS}ms (${EXPIRY_WARNING_LEAD_DAYS}d before ${ACCOUNT_INACTIVITY_DAYS}d deletion)`,
  );
}

export interface AccountDeletionResult {
  deleted: number;
  orphanConversations: number;
}

export async function runAccountDeletionSweep(): Promise<AccountDeletionResult> {
  const days = ACCOUNT_INACTIVITY_DAYS;
  let deleted = 0;
  let orphanConversations = 0;
  try {
    await tx(async (client) => {
      const cand = await client.query<{ id: string }>(
        `SELECT id FROM profiles
          WHERE is_system = FALSE
            AND (
              (last_sign_in_at IS NOT NULL
                AND last_sign_in_at < NOW() - ($1 || ' days')::interval)
              OR (last_sign_in_at IS NULL
                AND created_at < NOW() - ($1 || ' days')::interval)
            )`,
        [String(days)],
      );
      const candidateIds = cand.rows.map(r => r.id);
      if (candidateIds.length === 0) return;

      const affectedRows = await client.query<{
        conversation_id: string;
        remaining_user_id: string | null;
      }>(
        `SELECT p.conversation_id,
                (SELECT p2.user_id FROM participants p2
                  WHERE p2.conversation_id = p.conversation_id
                    AND NOT (p2.user_id = ANY($1::uuid[]))
                  LIMIT 1) AS remaining_user_id
           FROM participants p
           JOIN conversations c ON c.id = p.conversation_id AND c.is_group = FALSE
          WHERE p.user_id = ANY($1::uuid[])`,
        [candidateIds],
      );

      const notifyMap = new Map<string, string[]>();
      for (const row of affectedRows.rows) {
        if (row.remaining_user_id) {
          const arr = notifyMap.get(row.remaining_user_id) || [];
          arr.push(row.conversation_id);
          notifyMap.set(row.remaining_user_id, arr);
        }
      }

      const convR = await client.query(
        `DELETE FROM conversations
          WHERE NOT EXISTS (
            SELECT 1 FROM participants p
              WHERE p.conversation_id = conversations.id
                AND NOT (p.user_id = ANY($1::uuid[]))
          )`,
        [candidateIds],
      );
      orphanConversations = convR.rowCount ?? 0;

      const profR = await client.query(
        `DELETE FROM profiles WHERE id = ANY($1::uuid[])`,
        [candidateIds],
      );
      deleted = profR.rowCount ?? 0;
      for (const deletedId of candidateIds) invalidatePasswordChangedAtCache(deletedId);

      if (emitFn && notifyMap.size > 0) {
        for (const [remainingUserId, convIds] of notifyMap) {
          for (const convId of convIds) {
            emitFn(remainingUserId, 'conversation:deleted', { conversationId: convId });
          }
        }
      }
    });
  } catch (err: any) {
    console.error('[account-deletion] sweep failed:', err?.message || err);
    return { deleted, orphanConversations };
  }
  if (deleted > 0) {
    console.log(
      `[account-deletion] sweep: users_deleted=${deleted}, orphan_conversations_removed=${orphanConversations}`,
    );
  }
  return { deleted, orphanConversations };
}

let sweepInterval: NodeJS.Timeout | null = null;
export function startAccountDeletionSweeper(): void {
  if (sweepInterval) return;
  setTimeout(() => {
    void runAccountDeletionSweep();
  }, 5_000);
  sweepInterval = setInterval(() => {
    void runAccountDeletionSweep();
  }, ACCOUNT_DELETION_SWEEP_INTERVAL_MS);
  console.log(
    `[account-deletion] sweeper started, interval=${ACCOUNT_DELETION_SWEEP_INTERVAL_MS}ms (${ACCOUNT_INACTIVITY_DAYS}d threshold)`,
  );
}
