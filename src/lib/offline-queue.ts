/**
 * M R S Encrypted Offline Outbox Queue
 * - Stores ONLY AES-256-GCM ciphertext envelopes (never plaintext)
 * - Auto-flushes on network reconnect with exponential backoff
 */

import type { EncryptedMessage } from '../types';
import { sendEncryptedMessage, stripUndefinedFields } from './firestore-service';

const OUTBOX_STORAGE_KEY = 'mrs_offline_outbox_v1';

export interface QueuedEncryptedMessage {
  localId: string;
  conversationId: string;
  message: Omit<EncryptedMessage, 'id' | 'decryptedContent' | 'decryptionError'>;
  queuedAt: string;
  attempts: number;
  nextRetryAt: number;
}

type QueueListener = (items: QueuedEncryptedMessage[]) => void;
const listeners = new Set<QueueListener>();
let flushingPromise: Promise<number> | null = null;

function notifyListeners(): void {
  const items = readOfflineQueue();
  listeners.forEach((cb) => {
    try {
      cb(items);
    } catch {
      // ignore subscriber error
    }
  });
}

export function readOfflineQueue(): QueuedEncryptedMessage[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(OUTBOX_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeOfflineQueue(items: QueuedEncryptedMessage[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(OUTBOX_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
  notifyListeners();
}

export function subscribeOfflineQueue(listener: QueueListener): () => void {
  listeners.add(listener);
  listener(readOfflineQueue());
  return () => {
    listeners.delete(listener);
  };
}

export function enqueueOfflineMessage(
  conversationId: string,
  message: Omit<EncryptedMessage, 'id' | 'decryptedContent' | 'decryptionError'>
): QueuedEncryptedMessage {
  const sanitizedMessage: Omit<EncryptedMessage, 'id' | 'decryptedContent' | 'decryptionError'> =
    stripUndefinedFields({
      ...message,
      keyFingerprint: message.keyFingerprint?.trim() ? message.keyFingerprint : 'device-local-key',
      status: 'sending',
    });
  const item: QueuedEncryptedMessage = {
    localId: `q_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    conversationId,
    message: sanitizedMessage,
    queuedAt: new Date().toISOString(),
    attempts: 0,
    nextRetryAt: Date.now(),
  };
  const queue = readOfflineQueue();
  queue.push(item);
  writeOfflineQueue(queue);
  return item;
}

export function clearOfflineQueue(): void {
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(OUTBOX_STORAGE_KEY);
  }
  notifyListeners();
}

export async function flushOfflineQueue(): Promise<number> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return 0;
  }
  if (flushingPromise) return flushingPromise;

  flushingPromise = (async () => {
    const queue = readOfflineQueue();
    if (queue.length === 0) return 0;

    let sentCount = 0;
    const remaining: QueuedEncryptedMessage[] = [];
    const now = Date.now();

    for (const entry of queue) {
      if (entry.nextRetryAt > now) {
        remaining.push(entry);
        continue;
      }

      try {
        await sendEncryptedMessage(
          entry.conversationId,
          stripUndefinedFields({
            ...entry.message,
            keyFingerprint: entry.message.keyFingerprint?.trim()
              ? entry.message.keyFingerprint
              : 'device-local-key',
            status: 'sent',
          })
        );
        sentCount += 1;
      } catch {
        const nextAttempts = entry.attempts + 1;
        // Exponential backoff capped at 5 minutes
        const delayMs = Math.min(300_000, 2000 * Math.pow(2, Math.min(nextAttempts, 7)));
        remaining.push({
          ...entry,
          attempts: nextAttempts,
          nextRetryAt: Date.now() + delayMs,
        });
      }
    }

    writeOfflineQueue(remaining);
    return sentCount;
  })();

  try {
    return await flushingPromise;
  } finally {
    flushingPromise = null;
  }
}
