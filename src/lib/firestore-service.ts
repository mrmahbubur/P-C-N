import {
  db,
  auth,
  doc,
  collection,
  setDoc,
  getDoc,
  getDocs,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  increment,
  OperationType,
  handleFirestoreError,
} from './firebase';
import { apiFetch } from './api-client';
import {
  MRSUser,
  Conversation,
  EncryptedMessage,
  EncryptedAttachment,
  CallSession,
  CallRecord,
  ContactRequest,
  StatusUpdate,
  AuditLogEntry,
  SecurityIncident,
  PrivacySettings,
} from '../types';

// ================= SANITIZATION HELPERS =================

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function stripUndefinedFields<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedFields(item)) as unknown as T;
  }
  if (isPlainObject(value)) {
    const clean: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value)) {
      if (val !== undefined) {
        clean[key] = stripUndefinedFields(val);
      }
    }
    return clean as T;
  }
  return value;
}

// ================= USER & PRIVATE PEER RESOLUTION (ZERO BULK DIRECTORY) =================

export async function getUserProfile(uid: string): Promise<MRSUser | null> {
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (snap.exists()) {
      return snap.data() as MRSUser;
    }
    return null;
  } catch (err) {
    console.warn('[Profile Read]', err);
    return null;
  }
}

export async function getDirectoryProfile(uid: string): Promise<MRSUser | null> {
  try {
    const snap = await getDoc(doc(db, 'directory', uid));
    if (snap.exists()) {
      return snap.data() as MRSUser;
    }
    return null;
  } catch {
    return null;
  }
}

export async function saveUserProfile(user: MRSUser): Promise<void> {
  const nowIso = new Date().toISOString();
  const safePublicKey = user.publicKey?.trim() ? user.publicKey : 'pending-key-sync';
  const safeFingerprint = user.keyFingerprint?.trim() ? user.keyFingerprint : 'pending-key-sync';

  try {
    const userRef = doc(db, 'users', user.uid);
    const userSnap = await getDoc(userRef);

    if (userSnap.exists()) {
      const userUpdates = stripUndefinedFields({
        displayName: user.displayName,
        recoveryEmail: user.recoveryEmail,
        isRecoveryEmailVerified: user.isRecoveryEmailVerified,
        ...(user.publicKey?.trim() ? { publicKey: user.publicKey } : {}),
        ...(user.keyFingerprint?.trim() ? { keyFingerprint: user.keyFingerprint } : {}),
        status: user.status || 'online',
        statusMessage: user.statusMessage,
        avatarUrl: user.avatarUrl,
        lastSeen: nowIso,
        privacySettings: user.privacySettings,
        secretCode: user.secretCode,
      });
      await updateDoc(userRef, userUpdates);
    } else {
      const newProfile = stripUndefinedFields({
        uid: user.uid,
        mrsId: user.mrsId,
        displayName: user.displayName,
        secretCode: user.secretCode ?? '',
        role: user.role || 'operative',
        isSuspended: Boolean(user.isSuspended),
        isApproved: user.isApproved ?? true,
        recoveryEmail: user.recoveryEmail,
        isRecoveryEmailVerified: user.isRecoveryEmailVerified,
        publicKey: safePublicKey,
        keyFingerprint: safeFingerprint,
        status: user.status || 'online',
        statusMessage: user.statusMessage ?? '',
        avatarUrl: user.avatarUrl ?? '',
        lastSeen: user.lastSeen || nowIso,
        email: user.email,
        privacySettings: user.privacySettings,
        createdAt: user.createdAt || nowIso,
      });
      await setDoc(userRef, newProfile);
    }

    const dirRef = doc(db, 'directory', user.uid);
    const dirSnap = await getDoc(dirRef);

    if (dirSnap.exists()) {
      const dirUpdates = stripUndefinedFields({
        displayName: user.displayName,
        ...(user.publicKey?.trim() ? { publicKey: user.publicKey } : {}),
        ...(user.keyFingerprint?.trim() ? { keyFingerprint: user.keyFingerprint } : {}),
        status: user.status || 'online',
        statusMessage: user.statusMessage,
        avatarUrl: user.avatarUrl,
        lastSeen: nowIso,
        secretCode: user.secretCode,
      });
      await updateDoc(dirRef, dirUpdates);
    } else {
      const newDirProfile = stripUndefinedFields({
        uid: user.uid,
        mrsId: user.mrsId,
        displayName: user.displayName,
        secretCode: user.secretCode ?? '',
        role: user.role || 'operative',
        publicKey: user.publicKey || '',
        keyFingerprint: user.keyFingerprint || '',
        isSuspended: Boolean(user.isSuspended),
        status: user.status || 'online',
        statusMessage: user.statusMessage ?? '',
        avatarUrl: user.avatarUrl ?? '',
        lastSeen: nowIso,
      });
      await setDoc(dirRef, newDirProfile);
    }
  } catch (err) {
    console.warn('[Profile Write]', err);
  }
}

export async function fetchPeerProfiles(
  uids: string[],
  mrsIds: string[]
): Promise<MRSUser[]> {
  try {
    const res = await apiFetch('/api/contacts/peers', {
      method: 'POST',
      body: JSON.stringify({ uids, mrsIds }),
    });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data.peers) ? (data.peers as MRSUser[]) : [];
  } catch {
    return [];
  }
}

export async function lookupExactPeer(rawQuery: string): Promise<MRSUser | null> {
  const clean = rawQuery.trim();
  if (clean.length < 3) return null;

  const res = await apiFetch('/api/contacts/lookup', {
    method: 'POST',
    body: JSON.stringify({ query: clean }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `No contact found matching "${clean}".`);
  }
  return (data.user as MRSUser) || null;
}

export async function updateUserStatus(
  uid: string,
  status: 'online' | 'away' | 'offline'
): Promise<void> {
  try {
    await updateDoc(doc(db, 'directory', uid), {
      status,
      lastSeen: new Date().toISOString(),
    });
  } catch {
    // Non-fatal
  }
}

export async function updatePrivacySettings(
  uid: string,
  privacySettings: Partial<PrivacySettings>
): Promise<void> {
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    const currentPrivacy = (snap.exists() ? snap.data()?.privacySettings : {}) || {};
    const merged = { ...currentPrivacy, ...privacySettings };
    await updateDoc(doc(db, 'users', uid), {
      privacySettings: merged,
    });
    await apiFetch('/api/auth/sync-profile', {
      method: 'POST',
      body: JSON.stringify({ privacySettings: merged }),
    }).catch(() => {});
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

// ================= CONTACTS SYSTEM (EXACT M R S ID & SECRET CODE DISCOVERY) =================

export async function sendContactRequest(
  fromUser: MRSUser,
  toMrsIdOrSecret: string,
  autoAccept = true
): Promise<{ reqId: string; targetUser: MRSUser; conversationId: string }> {
  const rawInput = toMrsIdOrSecret.trim();
  const targetUser = await lookupExactPeer(rawInput);

  if (!targetUser) {
    throw new Error(`No user found with exact M R S ID or Secret Code "${rawInput}".`);
  }

  if (targetUser.mrsId === fromUser.mrsId || targetUser.uid === fromUser.uid) {
    throw new Error('You cannot send a contact request to yourself.');
  }

  const sortedMrsIds = [
    fromUser.mrsId.trim().toUpperCase(),
    targetUser.mrsId.trim().toUpperCase(),
  ].sort();
  const reqId = `req_${sortedMrsIds[0]}_${sortedMrsIds[1]}`;

  const requestRecord: ContactRequest & { toDisplayName?: string } = {
    id: reqId,
    fromUid: fromUser.uid,
    fromMrsId: fromUser.mrsId,
    fromDisplayName: fromUser.displayName,
    toUid: targetUser.uid,
    toMrsId: targetUser.mrsId,
    toDisplayName: targetUser.displayName,
    status: autoAccept ? 'accepted' : 'pending',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const contactRef = doc(db, 'contacts', reqId);
  try {
    const existingSnap = await getDoc(contactRef);
    if (existingSnap.exists()) {
      const existingData = existingSnap.data() as ContactRequest;
      if (existingData.status === 'blocked') {
        throw new Error('This contact connection is blocked.');
      }
      await updateDoc(contactRef, {
        status: autoAccept ? 'accepted' : 'pending',
        updatedAt: new Date().toISOString(),
      });
    } else {
      await setDoc(contactRef, requestRecord);
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('blocked')) throw err;
    handleFirestoreError(err, OperationType.CREATE, `contacts/${reqId}`);
  }

  const conversationId = await getOrCreateConversation(fromUser, targetUser);
  return { reqId, targetUser, conversationId };
}

export async function respondToContactRequest(
  requestId: string,
  status: 'accepted' | 'rejected' | 'blocked'
): Promise<void> {
  try {
    await updateDoc(doc(db, 'contacts', requestId), {
      status,
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `contacts/${requestId}`);
  }
}

export async function cancelContactRequest(requestId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'contacts', requestId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `contacts/${requestId}`);
  }
}

export const subscribeToContactRequests = subscribeToContacts;

export function subscribeToContacts(
  currentUser: MRSUser | string,
  onUpdate: (requests: ContactRequest[]) => void
) {
  const currentUid = typeof currentUser === 'string' ? currentUser : currentUser.uid;

  try {
    const q1 = query(collection(db, 'contacts'), where('fromUid', '==', currentUid));
    const q2 = query(collection(db, 'contacts'), where('toUid', '==', currentUid));

    const map = new Map<string, ContactRequest>();

    const notify = () => {
      onUpdate(Array.from(map.values()));
    };

    const unsub1 = onSnapshot(
      q1,
      (snap) => {
        snap.docChanges().forEach((c) => {
          if (c.type === 'removed') map.delete(c.doc.id);
          else map.set(c.doc.id, c.doc.data() as ContactRequest);
        });
        notify();
      },
      (error) => {
        console.warn('[Contacts Q1 Listener]', error);
      }
    );

    const unsub2 = onSnapshot(
      q2,
      (snap) => {
        snap.docChanges().forEach((c) => {
          if (c.type === 'removed') map.delete(c.doc.id);
          else map.set(c.doc.id, c.doc.data() as ContactRequest);
        });
        notify();
      },
      (error) => {
        console.warn('[Contacts Q2 Listener]', error);
      }
    );

    return () => {
      unsub1();
      unsub2();
    };
  } catch (err) {
    console.warn('[Contacts Listener]', err);
  }
}

// ================= CONVERSATIONS =================

export async function getOrCreateConversation(
  currentUser: MRSUser,
  peerUser: MRSUser
): Promise<string> {
  const clean1 = currentUser.mrsId.trim().toUpperCase();
  const clean2 = peerUser.mrsId.trim().toUpperCase();
  const sortedMrsIds = [clean1, clean2].sort();
  const convId = `conv_${sortedMrsIds[0]}_${sortedMrsIds[1]}`;

  try {
    const convRef = doc(db, 'conversations', convId);
    const snap = await getDoc(convRef);

    if (!snap.exists()) {
      const defaultDisappearing = currentUser.privacySettings?.defaultDisappearingDurationSeconds || 0;
      const newConv: Conversation = {
        id: convId,
        participantUids: Array.from(new Set([currentUser.uid, peerUser.uid])),
        participantMrsIds: sortedMrsIds,
        participantNames: {
          [currentUser.uid]: currentUser.displayName,
          [peerUser.uid]: peerUser.displayName,
          [clean1]: currentUser.displayName,
          [clean2]: peerUser.displayName,
        },
        unreadCounts: {
          [currentUser.uid]: 0,
          [peerUser.uid]: 0,
          [clean1]: 0,
          [clean2]: 0,
        },
        typingUsers: [],
        pinnedBy: [],
        archivedBy: [],
        mutedBy: [],
        unreadMarkBy: [],
        disappearingDurationSeconds: defaultDisappearing,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      await setDoc(convRef, newConv);
    } else {
      const data = snap.data();
      const existingUids: string[] = data?.participantUids || [];
      const archivedBy: string[] = data?.archivedBy || [];
      const updates: Record<string, unknown> = {};
      if (!existingUids.includes(currentUser.uid)) {
        updates.participantUids = Array.from(new Set([...existingUids, currentUser.uid]));
      }
      if (archivedBy.includes(currentUser.uid)) {
        updates.archivedBy = archivedBy.filter((u) => u !== currentUser.uid);
      }
      if (Object.keys(updates).length > 0) {
        await updateDoc(convRef, updates);
      }
    }
    return convId;
  } catch (err) {
    console.warn('[Conversation Write]', err);
    return convId;
  }
}

export function subscribeToConversations(
  currentUser: MRSUser | string,
  onUpdate: (conversations: Conversation[]) => void
) {
  const currentUid = typeof currentUser === 'string' ? currentUser : currentUser.uid;

  try {
    const convMap = new Map<string, Conversation>();

    const notify = () => {
      const convs = Array.from(convMap.values());
      convs.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
      onUpdate(convs);
    };

    const q1 = query(
      collection(db, 'conversations'),
      where('participantUids', 'array-contains', currentUid)
    );

    const unsub1 = onSnapshot(
      q1,
      (snapshot) => {
        snapshot.docChanges().forEach((change) => {
          if (change.type === 'removed') {
            convMap.delete(change.doc.id);
          } else {
            convMap.set(change.doc.id, { id: change.doc.id, ...change.doc.data() } as Conversation);
          }
        });
        notify();
      },
      (error) => {
        console.warn('[Conversations Listener Uid]', error);
      }
    );

    return () => {
      unsub1();
    };
  } catch (err) {
    console.warn('[Conversations Sub]', err);
  }
}

export async function updateConversationOptions(
  convId: string,
  updates: Partial<Conversation>
): Promise<void> {
  try {
    const allowedKeys = new Set([
      'participantNames',
      'unreadCounts',
      'typingUsers',
      'pinnedBy',
      'pinnedMessageId',
      'pinnedMessageSnippet',
      'unreadMarkBy',
      'archivedBy',
      'mutedBy',
      'disappearingDurationSeconds',
      'lastMessageSnippet',
      'lastMessageTimestamp',
      'updatedAt',
    ]);
    const sanitized: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(updates)) {
      if (allowedKeys.has(k) && v !== undefined) {
        sanitized[k] = v;
      }
    }
    if (Object.keys(sanitized).length === 0) return;
    await updateDoc(doc(db, 'conversations', convId), stripUndefinedFields(sanitized));
  } catch (err) {
    console.warn('[Conv Options Update]', err);
  }
}

export async function pinConversationMessage(
  convId: string,
  messageId: string | null,
  snippet: string | null
): Promise<void> {
  try {
    await updateDoc(doc(db, 'conversations', convId), {
      pinnedMessageId: messageId || '',
      pinnedMessageSnippet: snippet || '',
    });
  } catch (err) {
    console.warn('[Pin Message Update]', err);
  }
}

export async function markConversationUnread(
  convId: string,
  uid: string,
  markUnread: boolean
): Promise<void> {
  try {
    const convRef = doc(db, 'conversations', convId);
    const snap = await getDoc(convRef);
    if (!snap.exists()) return;
    const unreadMarkBy: string[] = snap.data()?.unreadMarkBy || [];
    const nextList = markUnread
      ? Array.from(new Set([...unreadMarkBy, uid]))
      : unreadMarkBy.filter((u) => u !== uid);
    await updateDoc(convRef, { unreadMarkBy: nextList });
  } catch (err) {
    console.warn('[Mark Unread Error]', err);
  }
}

// ================= MESSAGES & REACTIONS =================

export function subscribeToMessages(
  convId: string,
  onUpdate: (messages: EncryptedMessage[]) => void,
  maxCount = 50
) {
  try {
    const q = query(
      collection(db, 'conversations', convId, 'messages'),
      orderBy('timestamp', 'desc'),
      limit(maxCount)
    );

    return onSnapshot(
      q,
      (snapshot) => {
        const msgs: EncryptedMessage[] = [];
        const now = Date.now();
        snapshot.forEach((d) => {
          const data = d.data() as EncryptedMessage;
          if (data.expiresAt && new Date(data.expiresAt).getTime() < now) {
            return;
          }
          msgs.push({ ...data, id: d.id });
        });
        msgs.sort((a, b) => (a.timestamp || '').localeCompare(b.timestamp || ''));
        onUpdate(msgs);
      },
      (error) => {
        console.warn('[Messages Listener Desc]', error);
        try {
          const fallbackQ = query(
            collection(db, 'conversations', convId, 'messages'),
            limit(maxCount)
          );
          return onSnapshot(fallbackQ, (snap) => {
            const msgs: EncryptedMessage[] = [];
            const now = Date.now();
            snap.forEach((d) => {
              const data = d.data() as EncryptedMessage;
              if (data.expiresAt && new Date(data.expiresAt).getTime() < now) {
                return;
              }
              msgs.push({ ...data, id: d.id });
            });
            msgs.sort((a, b) => (a.timestamp || '').localeCompare(b.timestamp || ''));
            onUpdate(msgs);
          });
        } catch {}
      }
    );
  } catch (err) {
    console.warn('[Messages Sub]', err);
  }
}

export async function fetchOlderMessages(
  convId: string,
  beforeTimestamp: string,
  pageSize = 30
): Promise<EncryptedMessage[]> {
  try {
    const q = query(
      collection(db, 'conversations', convId, 'messages'),
      where('timestamp', '<', beforeTimestamp),
      orderBy('timestamp', 'desc'),
      limit(pageSize)
    );
    const snap = await getDocs(q);
    const now = Date.now();
    const older: EncryptedMessage[] = [];
    snap.forEach((d) => {
      const data = d.data() as EncryptedMessage;
      if (data.expiresAt && new Date(data.expiresAt).getTime() < now) return;
      older.push({ ...data, id: d.id });
    });
    older.sort((a, b) => (a.timestamp || '').localeCompare(b.timestamp || ''));
    return older;
  } catch {
    return [];
  }
}

export async function sendEncryptedMessage(
  convId: string,
  message: Omit<EncryptedMessage, 'id'>
): Promise<string> {
  const msgId = `msg_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
  const sanitizedMessage = stripUndefinedFields({
    ...message,
    keyFingerprint: message.keyFingerprint?.trim() ? message.keyFingerprint : 'device-local-key',
    id: msgId,
  });

  try {
    await setDoc(doc(db, 'conversations', convId, 'messages', msgId), sanitizedMessage);

    const convRef = doc(db, 'conversations', convId);
    let snippet = '[Encrypted Message]';
    if (message.hasAttachment) snippet = '[Encrypted File]';
    if (message.isVoiceNote) snippet = `Voice Message (${message.voiceDurationSeconds || 0}s)`;

    await setDoc(
      convRef,
      {
        id: convId,
        updatedAt: new Date().toISOString(),
        lastMessageSnippet: snippet,
        lastMessageTimestamp: message.timestamp,
        unreadCounts: {
          [message.recipientUid]: increment(1),
          ...(message.recipientMrsId ? { [message.recipientMrsId]: increment(1) } : {}),
        },
      },
      { merge: true }
    );

    // Trigger background push notification for peer devices (never blocks sending)
    apiFetch('/api/push/notify-message', {
      method: 'POST',
      body: JSON.stringify({
        recipientUid: message.recipientUid,
        recipientMrsId: message.recipientMrsId,
        conversationId: convId,
      }),
    }).catch(() => {});

    return msgId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `conversations/${convId}/messages/${msgId}`);
  }
}

export async function addMessageReaction(
  convId: string,
  msgId: string,
  uid: string,
  emoji: string
): Promise<void> {
  try {
    const msgRef = doc(db, 'conversations', convId, 'messages', msgId);
    const snap = await getDoc(msgRef);
    if (!snap.exists()) return;
    const currentReactions: Record<string, string> = snap.data()?.reactions || {};
    if (currentReactions[uid] === emoji) {
      delete currentReactions[uid];
    } else {
      currentReactions[uid] = emoji;
    }
    await updateDoc(msgRef, { reactions: currentReactions });
  } catch (err) {
    console.warn('[Add Reaction Error]', err);
  }
}

export async function editEncryptedMessage(
  convId: string,
  msgId: string,
  newCiphertext: string,
  newIv: string
): Promise<void> {
  try {
    const msgRef = doc(db, 'conversations', convId, 'messages', msgId);
    await updateDoc(msgRef, {
      ciphertext: newCiphertext,
      iv: newIv,
      isEdited: true,
      editedAt: new Date().toISOString(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `conversations/${convId}/messages/${msgId}`);
  }
}

export async function deleteMessageForEveryone(
  convId: string,
  msgId: string
): Promise<void> {
  try {
    const msgRef = doc(db, 'conversations', convId, 'messages', msgId);
    await updateDoc(msgRef, {
      deletedForEveryone: true,
      ciphertext: '',
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `conversations/${convId}/messages/${msgId}`);
  }
}

export async function deleteMessageForUser(
  convId: string,
  msgId: string,
  currentUid: string
): Promise<void> {
  try {
    const msgRef = doc(db, 'conversations', convId, 'messages', msgId);
    const snap = await getDoc(msgRef);
    if (!snap.exists()) return;
    const deletedFor: string[] = snap.data()?.deletedFor || [];
    if (!deletedFor.includes(currentUid)) {
      await updateDoc(msgRef, {
        deletedFor: [...deletedFor, currentUid],
      });
    }
  } catch (err) {
    console.warn('[Delete For Me Error]', err);
  }
}

export async function markViewOnceOpened(
  convId: string,
  msgId: string,
  currentUid: string
): Promise<void> {
  try {
    const msgRef = doc(db, 'conversations', convId, 'messages', msgId);
    const snap = await getDoc(msgRef);
    if (!snap.exists()) return;
    const viewedBy: string[] = snap.data()?.viewedBy || [];
    if (!viewedBy.includes(currentUid)) {
      await updateDoc(msgRef, {
        viewedBy: [...viewedBy, currentUid],
      });
    }
  } catch (err) {
    console.warn('[ViewOnce Update Error]', err);
  }
}

export async function clearConversationMessages(
  convId: string,
  currentUid: string
): Promise<void> {
  try {
    const q = query(collection(db, 'conversations', convId, 'messages'));
    const snap = await getDocs(q);
    const updates = snap.docs.map(async (docSnap) => {
      const data = docSnap.data();
      const deletedFor: string[] = data.deletedFor || [];
      if (!deletedFor.includes(currentUid)) {
        await updateDoc(docSnap.ref, {
          deletedFor: [...deletedFor, currentUid],
        });
      }
    });
    await Promise.all(updates);
  } catch (err) {
    console.warn('[Clear Conversation Error]', err);
  }
}

export async function deleteEntireConversation(
  convId: string,
  currentUid: string
): Promise<void> {
  try {
    await clearConversationMessages(convId, currentUid);
    const convRef = doc(db, 'conversations', convId);
    const snap = await getDoc(convRef);
    if (snap.exists()) {
      const data = snap.data();
      const archivedBy: string[] = data.archivedBy || [];
      if (!archivedBy.includes(currentUid)) {
        await updateDoc(convRef, {
          archivedBy: [...archivedBy, currentUid],
          lastMessageSnippet: 'Conversation cleared',
        });
      }
    }
  } catch (err) {
    console.warn('[Delete Conversation Error]', err);
  }
}

export async function toggleStarredMessage(
  convId: string,
  msgId: string,
  uid: string
): Promise<void> {
  try {
    const msgRef = doc(db, 'conversations', convId, 'messages', msgId);
    const snap = await getDoc(msgRef);
    if (!snap.exists()) return;
    const starredBy: string[] = snap.data()?.starredBy || [];
    const updated = starredBy.includes(uid)
      ? starredBy.filter((u) => u !== uid)
      : [...starredBy, uid];
    await updateDoc(msgRef, { starredBy: updated });
  } catch (err) {
    console.warn('[Toggle Star Error]', err);
  }
}

export async function markMessagesDelivered(
  convId: string,
  messages: EncryptedMessage[],
  currentUserOrUid: MRSUser | string
): Promise<void> {
  const currentUid = typeof currentUserOrUid === 'string' ? currentUserOrUid : currentUserOrUid.uid;
  const currentMrsId = typeof currentUserOrUid === 'string' ? '' : currentUserOrUid.mrsId;
  const nowIso = new Date().toISOString();

  try {
    const pending = messages.filter((msg) => {
      const isRecipient =
        msg.recipientUid === currentUid ||
        Boolean(currentMrsId && msg.recipientMrsId === currentMrsId) ||
        (msg.senderUid !== currentUid && (!currentMrsId || msg.senderMrsId !== currentMrsId));
      return isRecipient && msg.status === 'sent';
    });

    await Promise.all(
      pending.map((msg) =>
        updateDoc(doc(db, 'conversations', convId, 'messages', msg.id), {
          status: 'delivered',
          deliveredAt: nowIso,
        })
      )
    );
  } catch {
    // Non-fatal
  }
}

export async function markMessagesAsRead(
  convId: string,
  messages: EncryptedMessage[],
  currentUserOrUid: MRSUser | string,
  isActivelyViewing = true
): Promise<void> {
  const currentUid = typeof currentUserOrUid === 'string' ? currentUserOrUid : currentUserOrUid.uid;
  const currentMrsId = typeof currentUserOrUid === 'string' ? '' : currentUserOrUid.mrsId;
  const allowReadReceipt =
    typeof currentUserOrUid === 'string'
      ? true
      : currentUserOrUid.privacySettings?.readReceipts !== false;

  try {
    if (!isActivelyViewing || document.visibilityState === 'hidden') {
      await markMessagesDelivered(convId, messages, currentUserOrUid);
      return;
    }

    const nowIso = new Date().toISOString();
    const toUpdate = messages.filter((msg) => {
      const isRecipient =
        msg.recipientUid === currentUid ||
        Boolean(currentMrsId && msg.recipientMrsId === currentMrsId) ||
        (msg.senderUid !== currentUid && (!currentMrsId || msg.senderMrsId !== currentMrsId));
      if (!isRecipient) return false;
      if (allowReadReceipt) return msg.status !== 'read';
      return msg.status === 'sent';
    });

    await Promise.all(
      toUpdate.map((msg) =>
        updateDoc(doc(db, 'conversations', convId, 'messages', msg.id), {
          status: allowReadReceipt ? 'read' : 'delivered',
          ...(allowReadReceipt
            ? { readAt: nowIso, deliveredAt: msg.deliveredAt || nowIso }
            : { deliveredAt: nowIso }),
        })
      )
    );

    const convRef = doc(db, 'conversations', convId);
    const convSnap = await getDoc(convRef);
    const unreadMarkBy: string[] = convSnap.exists() ? convSnap.data()?.unreadMarkBy || [] : [];

    await setDoc(
      convRef,
      {
        unreadCounts: {
          [currentUid]: 0,
          ...(currentMrsId ? { [currentMrsId]: 0 } : {}),
        },
        unreadMarkBy: unreadMarkBy.filter((u) => u !== currentUid),
      },
      { merge: true }
    );
  } catch {
    // Non-fatal
  }
}

export async function setTypingStatus(
  convId: string,
  uid: string,
  isTyping: boolean
): Promise<void> {
  try {
    const convRef = doc(db, 'conversations', convId);
    const snap = await getDoc(convRef);
    if (!snap.exists()) return;
    const currentTyping: string[] = snap.data()?.typingUsers || [];
    const updated = isTyping
      ? Array.from(new Set([...currentTyping, uid]))
      : currentTyping.filter((u) => u !== uid);

    await updateDoc(convRef, { typingUsers: updated });
  } catch {}
}

// ================= ATTACHMENTS =================

export async function saveEncryptedAttachment(
  attachment: EncryptedAttachment
): Promise<void> {
  try {
    await setDoc(doc(db, 'attachments', attachment.attachmentId), stripUndefinedFields(attachment));
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `attachments/${attachment.attachmentId}`);
  }
}

export async function getEncryptedAttachment(
  attachmentId: string
): Promise<EncryptedAttachment | null> {
  try {
    const snap = await getDoc(doc(db, 'attachments', attachmentId));
    if (snap.exists()) return snap.data() as EncryptedAttachment;
    return null;
  } catch {
    return null;
  }
}

export function subscribeToAttachments(
  conversationId: string,
  currentUid: string,
  onUpdate: (attachments: EncryptedAttachment[]) => void
) {
  try {
    const attMap = new Map<string, EncryptedAttachment>();
    const notify = () => {
      const list = Array.from(attMap.values()).sort((a, b) =>
        (b.createdAt || '').localeCompare(a.createdAt || '')
      );
      onUpdate(list);
    };

    const q1 = query(
      collection(db, 'attachments'),
      where('conversationId', '==', conversationId),
      where('senderUid', '==', currentUid)
    );
    const q2 = query(
      collection(db, 'attachments'),
      where('conversationId', '==', conversationId),
      where('recipientUid', '==', currentUid)
    );

    const unsub1 = onSnapshot(
      q1,
      (snapshot) => {
        snapshot.docChanges().forEach((change) => {
          if (change.type === 'removed') attMap.delete(change.doc.id);
          else attMap.set(change.doc.id, change.doc.data() as EncryptedAttachment);
        });
        notify();
      },
      (error) => {
        console.warn('[Attachments Sent Listener]', error);
      }
    );

    const unsub2 = onSnapshot(
      q2,
      (snapshot) => {
        snapshot.docChanges().forEach((change) => {
          if (change.type === 'removed') attMap.delete(change.doc.id);
          else attMap.set(change.doc.id, change.doc.data() as EncryptedAttachment);
        });
        notify();
      },
      (error) => {
        console.warn('[Attachments Recv Listener]', error);
      }
    );

    return () => {
      unsub1();
      unsub2();
    };
  } catch (err) {
    console.warn('[Attachments Sub]', err);
  }
}

// ================= 24-HOUR STATUS UPDATES =================

export async function publishStatusUpdate(
  status: Omit<StatusUpdate, 'id'>
): Promise<string> {
  const statusId = `stat_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const record: StatusUpdate = stripUndefinedFields({
    ...status,
    id: statusId,
  });
  try {
    await setDoc(doc(db, 'statuses', statusId), record);
    return statusId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `statuses/${statusId}`);
  }
}

export function subscribeToStatuses(
  currentUid: string,
  onUpdate: (statuses: StatusUpdate[]) => void
) {
  try {
    const statusMap = new Map<string, StatusUpdate>();
    const notify = () => {
      const now = Date.now();
      const valid = Array.from(statusMap.values())
        .filter((item) => new Date(item.expiresAt).getTime() > now)
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onUpdate(valid);
    };

    const q1 = query(collection(db, 'statuses'), where('authorUid', '==', currentUid));
    const q2 = query(collection(db, 'statuses'), where('allowedUids', 'array-contains', currentUid));

    const unsub1 = onSnapshot(
      q1,
      (snapshot) => {
        snapshot.docChanges().forEach((change) => {
          if (change.type === 'removed') statusMap.delete(change.doc.id);
          else statusMap.set(change.doc.id, change.doc.data() as StatusUpdate);
        });
        notify();
      },
      (error) => {
        console.warn('[Statuses Author Listener]', error);
      }
    );

    const unsub2 = onSnapshot(
      q2,
      (snapshot) => {
        snapshot.docChanges().forEach((change) => {
          if (change.type === 'removed') statusMap.delete(change.doc.id);
          else statusMap.set(change.doc.id, change.doc.data() as StatusUpdate);
        });
        notify();
      },
      (error) => {
        console.warn('[Statuses Peer Listener]', error);
      }
    );

    return () => {
      unsub1();
      unsub2();
    };
  } catch (err) {
    console.warn('[Statuses Sub]', err);
  }
}

export async function recordStatusView(
  statusId: string,
  viewerUid: string,
  viewerMrsId: string
): Promise<void> {
  try {
    const statRef = doc(db, 'statuses', statusId);
    const snap = await getDoc(statRef);
    if (!snap.exists()) return;
    const viewers: StatusUpdate['viewers'] = snap.data()?.viewers || [];
    if (!viewers.some((v) => v.uid === viewerUid)) {
      viewers.push({ uid: viewerUid, mrsId: viewerMrsId, viewedAt: new Date().toISOString() });
      await updateDoc(statRef, { viewers });
    }
  } catch {}
}

export async function deleteStatus(statusId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'statuses', statusId));
  } catch (err) {
    console.warn('[Delete Status]', err);
  }
}

// ================= WEBRTC CALLS & CALL HISTORY =================

export async function createCallSession(callSession: CallSession): Promise<string> {
  try {
    const cleanSession = stripUndefinedFields({
      callId: callSession.callId,
      callerUid: callSession.callerUid,
      callerMrsId: callSession.callerMrsId,
      callerName: callSession.callerName,
      calleeUid: callSession.calleeUid,
      calleeMrsId: callSession.calleeMrsId,
      calleeName: callSession.calleeName,
      type: callSession.type,
      status: callSession.status,
      offer: callSession.offer,
      answer: callSession.answer,
      callerCandidates: callSession.callerCandidates,
      calleeCandidates: callSession.calleeCandidates,
      createdAt: callSession.createdAt,
      endedAt: callSession.endedAt,
      durationSeconds: callSession.durationSeconds,
      failureReason: callSession.failureReason,
    });
    await setDoc(doc(db, 'calls', callSession.callId), cleanSession);
    return callSession.callId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `calls/${callSession.callId}`);
  }
}

export function subscribeToCallSession(
  callId: string,
  onUpdate: (session: CallSession) => void
) {
  try {
    return onSnapshot(
      doc(db, 'calls', callId),
      (snap) => {
        if (snap.exists()) onUpdate(snap.data() as CallSession);
      },
      (error) => {
        console.warn('[CallSession Listener]', error);
      }
    );
  } catch (err) {
    console.warn('[CallSession Sub]', err);
  }
}

export function subscribeToIncomingCalls(
  currentUser: MRSUser | string,
  onCall: (session: CallSession) => void
) {
  const currentUid = typeof currentUser === 'string' ? currentUser : currentUser.uid;

  try {
    const q1 = query(
      collection(db, 'calls'),
      where('calleeUid', '==', currentUid),
      where('status', '==', 'ringing')
    );

    const unsub1 = onSnapshot(
      q1,
      (snapshot) => {
        snapshot.docChanges().forEach((change) => {
          if (change.type === 'added' || change.type === 'modified') {
            const data = change.doc.data() as CallSession;
            if (data.status === 'ringing') onCall(data);
          }
        });
      },
      (error) => {
        console.warn('[Incoming Calls Listener Uid]', error);
      }
    );

    return () => {
      unsub1();
    };
  } catch (err) {
    console.warn('[Incoming Calls Sub]', err);
  }
}

export async function updateCallSession(
  callId: string,
  updates: Partial<CallSession>
): Promise<void> {
  try {
    const allowedKeys = new Set([
      'status',
      'offer',
      'answer',
      'callerCandidates',
      'calleeCandidates',
      'endedAt',
      'durationSeconds',
      'failureReason',
    ]);
    const sanitized: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(updates)) {
      if (allowedKeys.has(k) && v !== undefined) {
        sanitized[k] = v;
      }
    }
    if (Object.keys(sanitized).length === 0) return;
    await updateDoc(doc(db, 'calls', callId), stripUndefinedFields(sanitized));
  } catch {}
}

export async function addCallIceCandidate(
  callId: string,
  candidate: any,
  isCaller: boolean
): Promise<void> {
  try {
    const callRef = doc(db, 'calls', callId);
    const snap = await getDoc(callRef);
    if (!snap.exists()) return;
    const currentCandidates = isCaller
      ? snap.data()?.callerCandidates || []
      : snap.data()?.calleeCandidates || [];

    const field = isCaller ? 'callerCandidates' : 'calleeCandidates';
    await updateDoc(callRef, {
      [field]: [...currentCandidates, stripUndefinedFields(candidate)],
    });
  } catch {}
}

export async function saveCallRecord(record: CallRecord): Promise<void> {
  try {
    await setDoc(doc(db, 'call_history', record.id), stripUndefinedFields(record));
  } catch {}
}

export function subscribeToCallHistory(
  currentUser: MRSUser | string,
  onUpdate: (records: CallRecord[]) => void
) {
  const currentUid = typeof currentUser === 'string' ? currentUser : currentUser.uid;

  try {
    const map = new Map<string, CallRecord>();

    const notify = () => {
      const sorted = Array.from(map.values()).sort((a, b) => b.timestamp.localeCompare(a.timestamp));
      onUpdate(sorted);
    };

    const q1 = query(collection(db, 'call_history'), where('callerUid', '==', currentUid));
    const q2 = query(collection(db, 'call_history'), where('calleeUid', '==', currentUid));

    const u1 = onSnapshot(
      q1,
      (snap) => {
        snap.docChanges().forEach((c) => {
          if (c.type === 'removed') map.delete(c.doc.id);
          else map.set(c.doc.id, c.doc.data() as CallRecord);
        });
        notify();
      },
      (error) => console.warn('[Call History Q1 Listener]', error)
    );

    const u2 = onSnapshot(
      q2,
      (snap) => {
        snap.docChanges().forEach((c) => {
          if (c.type === 'removed') map.delete(c.doc.id);
          else map.set(c.doc.id, c.doc.data() as CallRecord);
        });
        notify();
      },
      (error) => console.warn('[Call History Q2 Listener]', error)
    );

    return () => {
      u1();
      u2();
    };
  } catch (err) {
    console.warn('[Call History Sub]', err);
  }
}

export async function deleteCallRecord(recordId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'call_history', recordId));
  } catch (err) {
    console.warn('[Delete Call Record Error]', err);
  }
}

export async function clearCallHistory(recordIds: string[]): Promise<void> {
  for (const id of recordIds) {
    try {
      await deleteDoc(doc(db, 'call_history', id));
    } catch {}
  }
}

// ================= AUDIT LOGS & REPORTS =================

export async function logAuditEvent(
  event: Omit<AuditLogEntry, 'id' | 'timestamp'>
): Promise<void> {
  try {
    const logId = `log_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    await setDoc(
      doc(db, 'audit_logs', logId),
      stripUndefinedFields({
        ...event,
        id: logId,
        timestamp: new Date().toISOString(),
      })
    );
  } catch {}
}

export async function submitIncidentReport(
  incident: Omit<SecurityIncident, 'id' | 'createdAt' | 'updatedAt' | 'status'> & { reporterUid?: string }
): Promise<string> {
  const id = `inc_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
  const record: SecurityIncident & { reporterUid: string } = stripUndefinedFields({
    ...incident,
    reporterUid: incident.reporterUid || auth.currentUser?.uid || '',
    id,
    status: 'open',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  try {
    await setDoc(doc(db, 'reports', id), record);
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `reports/${id}`);
  }
}
