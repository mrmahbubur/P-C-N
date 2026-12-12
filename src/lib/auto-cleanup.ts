/**
 * M R S Automatic Startup Cleanup
 * Runs silently after authentication to purge:
 * - Expired disappearing messages authored by the current user
 * - Stale pending/rejected contact requests older than 30 days
 * - Stale local ratchet cache entries older than 90 days
 */

import { collection, deleteDoc, doc, getDocs, query, where } from './firebase';
import { db } from './firebase';
import type { ContactRequest } from '../types';

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const NINETY_DAYS_MS = 90 * 24 * 60 * 60 * 1000;

export interface CleanupSummary {
  expiredMessagesDeleted: number;
  staleRequestsDeleted: number;
  staleLocalStatesPruned: number;
}

export async function runStartupCleanup(uid: string): Promise<CleanupSummary> {
  const summary: CleanupSummary = {
    expiredMessagesDeleted: 0,
    staleRequestsDeleted: 0,
    staleLocalStatesPruned: 0,
  };

  const now = Date.now();

  // 1. Prune stale pending/rejected contact requests older than 30 days
  try {
    const q1 = query(collection(db, 'contacts'), where('fromUid', '==', uid));
    const q2 = query(collection(db, 'contacts'), where('toUid', '==', uid));
    const [s1, s2] = await Promise.all([getDocs(q1), getDocs(q2)]);
    const candidates = [...s1.docs, ...s2.docs];
    const seen = new Set<string>();

    for (const d of candidates) {
      if (seen.has(d.id)) continue;
      seen.add(d.id);
      const data = d.data() as ContactRequest;
      if (data.status === 'pending' || data.status === 'rejected') {
        const ts = new Date(data.updatedAt || data.createdAt || 0).getTime();
        if (Number.isFinite(ts) && ts > 0 && now - ts > THIRTY_DAYS_MS) {
          await deleteDoc(doc(db, 'contacts', d.id)).catch(() => {});
          summary.staleRequestsDeleted += 1;
        }
      }
    }
  } catch {
    // Non-fatal
  }

  // 2. Clean expired disappearing messages authored by the current user across active conversations
  try {
    const convSnap = await getDocs(
      query(collection(db, 'conversations'), where('participantUids', 'array-contains', uid))
    );
    const nowIso = new Date(now).toISOString();
    for (const convDoc of convSnap.docs.slice(0, 15)) {
      const msgSnap = await getDocs(
        query(
          collection(db, 'conversations', convDoc.id, 'messages'),
          where('expiresAt', '<', nowIso)
        )
      ).catch(() => null);
      if (!msgSnap) continue;
      for (const mDoc of msgSnap.docs) {
        const data = mDoc.data();
        if (data?.senderUid === uid) {
          await deleteDoc(doc(db, 'conversations', convDoc.id, 'messages', mDoc.id)).catch(() => {});
          summary.expiredMessagesDeleted += 1;
        }
      }
    }
  } catch {
    // Non-fatal
  }

  // 3. Prune expired local ratchet state older than 90 days
  if (typeof localStorage !== 'undefined') {
    try {
      const keysToDelete: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key || !key.startsWith('mrs_ratchet_state_')) continue;
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        try {
          const parsed = JSON.parse(raw);
          if (typeof parsed?.epochStartedAt === 'number' && now - parsed.epochStartedAt > NINETY_DAYS_MS) {
            keysToDelete.push(key);
          }
        } catch {
          keysToDelete.push(key);
        }
      }
      keysToDelete.forEach((k) => localStorage.removeItem(k));
      summary.staleLocalStatesPruned = keysToDelete.length;
    } catch {
      // ignore
    }
  }

  return summary;
}
