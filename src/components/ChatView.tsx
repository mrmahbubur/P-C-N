import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { MRSUser, Conversation, EncryptedMessage, ContactRequest } from '../types';
import {
  subscribeToMessages,
  fetchOlderMessages,
  sendEncryptedMessage,
  markMessagesAsRead,
  setTypingStatus,
  deleteMessageForUser,
  deleteMessageForEveryone,
  editEncryptedMessage,
  addMessageReaction,
  toggleStarredMessage,
  updateConversationOptions,
  pinConversationMessage,
  markConversationUnread,
  subscribeToConversations,
  getOrCreateConversation,
  clearConversationMessages,
  deleteEntireConversation,
  subscribeToContactRequests,
  lookupExactPeer,
  updatePrivacySettings,
  markViewOnceOpened,
  getDirectoryProfile,
} from '../lib/firestore-service';
import {
  getConversationKey,
  getOrAdvanceSendRatchetEpoch,
  encryptText,
  decryptTextWithCompat,
  checkPeerKeyStatus,
  trustNewPeerKey,
  PeerKeyCheckResult,
} from '../crypto/e2ee';
import {
  loadVaultConfig,
  toggleChatPinLock,
  verifySixDigitPin,
} from '../crypto/local-vault';
import { enqueueOfflineMessage } from '../lib/offline-queue';
import { compressImageUnder300KB, parseSafeUrls } from '../lib/media-utils';
import { useI18n } from '../i18n/translations';
import {
  MessageSquare,
  MessageSquarePlus,
  Send,
  Paperclip,
  Phone,
  Video,
  Search,
  Check,
  CheckCheck,
  CornerDownRight,
  X,
  Lock,
  FileText,
  Pin,
  PinOff,
  Star,
  Clock,
  Mic,
  Play,
  Pause,
  Smile,
  Edit2,
  MoreVertical,
  Shield,
  ArrowLeft,
  KeyRound,
  Info,
  Copy,
  Trash2,
  Bell,
  BellOff,
  ShieldCheck,
  ShieldAlert,
  Folder,
  CheckCircle2,
  Archive,
  ArchiveRestore,
  Forward,
  Ban,
  AlertCircle,
  AlertTriangle,
  Loader2,
  MailOpen,
  UserPen,
  Camera,
  Eye,
  EyeOff,
  ArrowDown,
} from 'lucide-react';

interface ChatViewProps {
  currentUser: MRSUser;
  localPrivateKey: CryptoKey;
  directory: MRSUser[];
  activePeer: MRSUser | null;
  onSelectPeer: (peer: MRSUser | null) => void;
  onInitiateCall: (peer: MRSUser, type: 'audio' | 'video') => void;
  onOpenAttachmentModal: (convId: string, peer: MRSUser) => void;
  onVerifySafetyNumber: (peer: MRSUser) => void;
  onPeerResolved?: (peer: MRSUser) => void;
  onUserUpdated?: (updatedUser: MRSUser) => void;
}

const REACTION_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
const COMMON_EMOJIS = ['😀', '😂', '😍', '😎', '🙏', '👍', '🔥', '🎉', '🔒', '🛡️', '⚡', '💯'];

function formatTime24(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

function formatDateTime24(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

function loadAliases(): Record<string, string> {
  try {
    const raw = localStorage.getItem('mrs_contact_aliases');
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export const ChatView: React.FC<ChatViewProps> = ({
  currentUser,
  localPrivateKey,
  directory,
  activePeer,
  onSelectPeer,
  onInitiateCall,
  onOpenAttachmentModal,
  onVerifySafetyNumber,
  onPeerResolved,
  onUserUpdated,
}) => {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [currentConvId, setCurrentConvId] = useState<string | null>(null);
  const [rawMessages, setRawMessages] = useState<EncryptedMessage[]>([]);
  const [olderMessages, setOlderMessages] = useState<EncryptedMessage[]>([]);
  const [hasMoreOlder, setHasMoreOlder] = useState(true);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);

  const [pendingMessages, setPendingMessages] = useState<
    (EncryptedMessage & { plainFallback?: string })[]
  >([]);
  const [decryptedMessages, setDecryptedMessages] = useState<EncryptedMessage[]>([]);

  const [inputText, setInputText] = useState('');
  const [replyingTo, setReplyingTo] = useState<EncryptedMessage | null>(null);
  const [editingMessage, setEditingMessage] = useState<EncryptedMessage | null>(null);
  const [forwardingMessage, setForwardingMessage] = useState<EncryptedMessage | null>(null);
  const [infoMessage, setInfoMessage] = useState<EncryptedMessage | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [sharedKey, setSharedKey] = useState<CryptoKey | null>(null);
  const [isPeerTyping, setIsPeerTyping] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [activeMessageMenuId, setActiveMessageMenuId] = useState<string | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [filterStarredOnly, setFilterStarredOnly] = useState(false);
  const [disappearingDuration, setDisappearingDuration] = useState<number>(0);
  const [showDisappearingMenu, setShowDisappearingMenu] = useState(false);
  const [inlineError, setInlineError] = useState<string | null>(null);

  // Unread divider tracking when conversation opens
  const [unreadDividerMsgId, setUnreadDividerMsgId] = useState<string | null>(null);
  const capturedUnreadRef = useRef<string | null>(null);

  // New Chat Modal state
  const [showNewChatModal, setShowNewChatModal] = useState(false);
  const [newChatSearch, setNewChatSearch] = useState('');
  const [isFindingPeer, setIsFindingPeer] = useState(false);
  const [newChatError, setNewChatError] = useState<string | null>(null);

  // Sidebar Filter & Search
  const [sidebarSearch, setSidebarSearch] = useState('');
  const [convFilter, setConvFilter] = useState<'all' | 'unread' | 'archived'>('all');

  // Contextual Right Panel
  const [showContactInfo, setShowContactInfo] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [showDeleteConvConfirm, setShowDeleteConvConfirm] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [aliases, setAliases] = useState<Record<string, string>>(loadAliases);
  const [editingAlias, setEditingAlias] = useState(false);
  const [aliasInput, setAliasInput] = useState('');

  // Appearance live preferences
  const [useTintedSurface, setUseTintedSurface] = useState<boolean>(
    () => localStorage.getItem('mrs_wallpaper') === 'tinted'
  );

  // Voice Note Recording State
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [voiceDuration, setVoiceDuration] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const voiceStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const voiceTimerRef = useRef<number | null>(null);

  const messagesScrollRef = useRef<HTMLDivElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);
  const shouldScrollToBottomRef = useRef(true);
  const autoRepairedPeersRef = useRef<Set<string>>(new Set());
  const rawMessagesRef = useRef<EncryptedMessage[]>([]);

  const { t } = useI18n();
  const [peerKeyStatus, setPeerKeyStatus] = useState<PeerKeyCheckResult | null>(null);
  const [isViewOnceComposer, setIsViewOnceComposer] = useState(false);
  const [viewOnceModalMsg, setViewOnceModalMsg] = useState<EncryptedMessage | null>(null);
  const [locallyViewedOnceIds, setLocallyViewedOnceIds] = useState<Record<string, boolean>>({});
  const [unlockedChatIds, setUnlockedChatIds] = useState<Record<string, boolean>>({});
  const [chatPinInput, setChatPinInput] = useState('');
  const [chatPinError, setChatPinError] = useState<string | null>(null);
  const [vaultVersion, setVaultVersion] = useState(0);
  const [showScrollToBottom, setShowScrollToBottom] = useState(false);

  const [contactRequests, setContactRequests] = useState<ContactRequest[]>([]);

  // Listen for live appearance changes from Settings
  useEffect(() => {
    const onAppearance = () => {
      setUseTintedSurface(localStorage.getItem('mrs_wallpaper') === 'tinted');
    };
    window.addEventListener('mrs_appearance_changed', onAppearance);
    return () => window.removeEventListener('mrs_appearance_changed', onAppearance);
  }, []);

  // Cleanup active mic stream on unmount
  useEffect(() => {
    return () => {
      if (voiceStreamRef.current) {
        voiceStreamRef.current.getTracks().forEach((t) => t.stop());
        voiceStreamRef.current = null;
      }
      if (voiceTimerRef.current) {
        clearInterval(voiceTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const unsubscribe = subscribeToConversations(currentUser, (convs) => {
      setConversations(convs);
    });
    return () => {
      unsubscribe?.();
    };
  }, [currentUser]);

  useEffect(() => {
    const unsubscribe = subscribeToContactRequests(currentUser, (reqs) => {
      setContactRequests(reqs);
    });
    return () => {
      unsubscribe?.();
    };
  }, [currentUser]);

  // Save/restore drafts when switching conversations
  useEffect(() => {
    if (!currentConvId) {
      setInputText('');
      return;
    }
    const savedDraft = localStorage.getItem(`mrs_chat_draft_${currentConvId}`) || '';
    setInputText(savedDraft);
    setEditingMessage(null);
    setReplyingTo(null);
    setOlderMessages([]);
    setHasMoreOlder(true);
    setPendingMessages([]);
    setInlineError(null);
    capturedUnreadRef.current = null;
    setUnreadDividerMsgId(null);
    shouldScrollToBottomRef.current = true;
  }, [currentConvId]);

  useEffect(() => {
    if (!currentConvId || editingMessage) return;
    if (inputText) {
      localStorage.setItem(`mrs_chat_draft_${currentConvId}`, inputText);
    } else {
      localStorage.removeItem(`mrs_chat_draft_${currentConvId}`);
    }
  }, [inputText, currentConvId, editingMessage]);

  // Auto-resize multiline textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [inputText]);

  const handleCopyText = (text: string, fieldName: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(fieldName);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const isSameDay = (d1Str: string, d2Str: string) => {
    const d1 = new Date(d1Str);
    const d2 = new Date(d2Str);
    return (
      d1.getFullYear() === d2.getFullYear() &&
      d1.getMonth() === d2.getMonth() &&
      d1.getDate() === d2.getDate()
    );
  };

  const formatDateSeparator = (timestamp: string) => {
    const d = new Date(timestamp);
    const now = new Date();
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);

    if (isSameDay(d.toISOString(), now.toISOString())) return 'Today';
    if (isSameDay(d.toISOString(), yesterday.toISOString())) return 'Yesterday';
    return d.toLocaleDateString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: d.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
    });
  };

  // Derive conversation, shared key & pin peer fingerprint when activePeer changes
  useEffect(() => {
    let isCancelled = false;
    if (!activePeer) {
      setCurrentConvId(null);
      setSharedKey(null);
      setShowContactInfo(false);
      setPeerKeyStatus(null);
      return;
    }

    async function initConversation() {
      if (!activePeer) return;
      try {
        const convId = await getOrCreateConversation(currentUser, activePeer);
        if (isCancelled) return;
        setCurrentConvId(convId);

        let peerPub = activePeer.publicKey;
        let peerFp = activePeer.keyFingerprint;
        if (!peerPub || peerPub.trim().length === 0) {
          const dirMatch = directory.find(
            (u) => u.mrsId === activePeer.mrsId || u.uid === activePeer.uid
          );
          if (dirMatch?.publicKey) {
            peerPub = dirMatch.publicKey;
            peerFp = peerFp || dirMatch.keyFingerprint;
          }
        }

        if (peerFp) {
          const pinStatus = checkPeerKeyStatus(currentUser.uid, activePeer.uid, peerFp);
          if (!isCancelled) setPeerKeyStatus(pinStatus);
        } else {
          if (!isCancelled) setPeerKeyStatus(null);
        }

        const epoch = getOrAdvanceSendRatchetEpoch(convId, false);
        const key = await getConversationKey(
          localPrivateKey,
          peerPub,
          currentUser.mrsId,
          activePeer.mrsId,
          epoch
        );

        if (!isCancelled) {
          setSharedKey(key);
        }
      } catch (err) {
        console.error('[Chat Init Error]', err);
      }
    }

    initConversation();
    return () => {
      isCancelled = true;
    };
  }, [activePeer, currentUser, localPrivateKey, directory]);

  const currentConversation = useMemo(
    () => conversations.find((c) => c.id === currentConvId) || null,
    [conversations, currentConvId]
  );

  // Sync conversation options
  useEffect(() => {
    if (!currentConversation) return;
    setDisappearingDuration(currentConversation.disappearingDurationSeconds || 0);
    setIsPeerTyping(
      Boolean(
        currentConversation.typingUsers?.includes(activePeer?.uid || '') ||
          currentConversation.typingUsers?.includes(activePeer?.mrsId || '')
      )
    );
  }, [currentConversation, activePeer?.uid, activePeer?.mrsId]);

  // Subscribe to messages & update delivery/read receipts
  useEffect(() => {
    if (!currentConvId) {
      rawMessagesRef.current = [];
      setRawMessages([]);
      setDecryptedMessages([]);
      return;
    }

    const unsubscribe = subscribeToMessages(currentConvId, (msgs) => {
      rawMessagesRef.current = msgs;
      setRawMessages(msgs);
      if (msgs.length < 50) {
        setHasMoreOlder(false);
      }

      if (capturedUnreadRef.current !== currentConvId) {
        capturedUnreadRef.current = currentConvId;
        const firstUnread = msgs.find(
          (m) => m.senderUid !== currentUser.uid && m.status !== 'read'
        );
        if (firstUnread) {
          setUnreadDividerMsgId(firstUnread.id);
        }
      }

      if (activePeer) {
        const activelyViewing = document.visibilityState === 'visible';
        markMessagesAsRead(currentConvId, msgs, currentUser, activelyViewing);
      }
    });

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible' && currentConvId && activePeer) {
        markMessagesAsRead(currentConvId, rawMessagesRef.current, currentUser, true);
      }
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      unsubscribe?.();
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [currentConvId, activePeer, currentUser]);

  // Combine older paged messages + live tail + optimistic pending messages
  const combinedRawMessages = useMemo(() => {
    const map = new Map<string, EncryptedMessage>();
    olderMessages.forEach((m) => map.set(m.id, m));
    rawMessages.forEach((m) => map.set(m.id, m));
    pendingMessages.forEach((p) => {
      if (!map.has(p.id)) {
        map.set(p.id, p);
      }
    });
    return Array.from(map.values()).sort((a, b) => (a.timestamp || '').localeCompare(b.timestamp || ''));
  }, [olderMessages, rawMessages, pendingMessages]);

  // Decrypt messages locally with epoch-aware ECDH+HKDF + automatic peer key repair
  useEffect(() => {
    let isCancelled = false;

    async function decryptAll() {
      if (combinedRawMessages.length === 0) {
        setDecryptedMessages([]);
        return;
      }

      const decryptedList: EncryptedMessage[] = [];
      let peerPub = activePeer?.publicKey;
      if ((!peerPub || peerPub.trim().length === 0) && activePeer) {
        const dirMatch = directory.find(
          (u) => u.mrsId === activePeer.mrsId || u.uid === activePeer.uid
        );
        peerPub = dirMatch?.publicKey;
      }

      let sawDecryptFailure = false;

      for (const msg of combinedRawMessages) {
        if (msg.deletedFor?.includes(currentUser.uid)) {
          continue;
        }

        if (msg.deletedForEveryone) {
          decryptedList.push({
            ...msg,
            decryptedContent: 'This message was deleted.',
          });
          continue;
        }

        const optimisticFallback = (msg as EncryptedMessage & { plainFallback?: string }).plainFallback;
        if (optimisticFallback && (msg.status === 'sending' || msg.status === 'failed')) {
          decryptedList.push({ ...msg, decryptedContent: optimisticFallback });
          continue;
        }

        if (msg.ciphertext && msg.iv && activePeer) {
          try {
            const plain = await decryptTextWithCompat(
              msg.ciphertext,
              msg.iv,
              localPrivateKey,
              peerPub,
              currentUser.mrsId,
              activePeer.mrsId,
              msg.keyEpoch || 0
            );
            decryptedList.push({ ...msg, decryptedContent: plain });
          } catch {
            sawDecryptFailure = true;
            decryptedList.push({
              ...msg,
              decryptedContent:
                optimisticFallback ||
                'Encrypted payload — Re-verify safety number (key mismatch on this device)',
              decryptionError: 'Key mismatch — Re-verify safety number',
            });
          }
        } else {
          decryptedList.push(msg);
        }
      }

      // Automatic Key Repair: if decrypt failed, re-fetch peer's public key once from Firestore directory
      if (
        !isCancelled &&
        sawDecryptFailure &&
        activePeer &&
        !autoRepairedPeersRef.current.has(activePeer.uid)
      ) {
        autoRepairedPeersRef.current.add(activePeer.uid);
        try {
          const freshPeer = await getDirectoryProfile(activePeer.uid);
          if (!isCancelled && freshPeer?.publicKey && freshPeer.publicKey !== peerPub) {
            onPeerResolved?.({ ...activePeer, ...freshPeer });
            return;
          }
        } catch {
          // non-fatal
        }
      }

      if (!isCancelled) {
        setDecryptedMessages(decryptedList);
      }
    }

    decryptAll();
    return () => {
      isCancelled = true;
    };
  }, [combinedRawMessages, sharedKey, currentUser, activePeer, localPrivateKey, directory, onPeerResolved]);

  // Auto-scroll on new messages unless user just loaded older history
  useEffect(() => {
    if (shouldScrollToBottomRef.current) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    } else {
      shouldScrollToBottomRef.current = true;
    }
  }, [decryptedMessages.length, currentConvId]);

  // Load Older Messages preserving scroll position
  const handleLoadOlderMessages = async () => {
    if (!currentConvId || combinedRawMessages.length === 0 || isLoadingOlder) return;
    const container = messagesScrollRef.current;
    const prevScrollHeight = container?.scrollHeight || 0;
    const earliestTimestamp = combinedRawMessages[0].timestamp;

    setIsLoadingOlder(true);
    shouldScrollToBottomRef.current = false;
    try {
      const older = await fetchOlderMessages(currentConvId, earliestTimestamp, 30);
      if (older.length < 30) {
        setHasMoreOlder(false);
      }
      if (older.length > 0) {
        setOlderMessages((prev) => [...older, ...prev]);
        requestAnimationFrame(() => {
          if (container) {
            const newScrollHeight = container.scrollHeight;
            container.scrollTop += newScrollHeight - prevScrollHeight;
          }
        });
      } else {
        setHasMoreOlder(false);
      }
    } finally {
      setIsLoadingOlder(false);
    }
  };

  // Typing status handler
  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInputText(e.target.value);
    if (!currentConvId) return;

    setTypingStatus(currentConvId, currentUser.uid, true);

    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = window.setTimeout(() => {
      if (currentConvId) {
        setTypingStatus(currentConvId, currentUser.uid, false);
      }
    }, 2500);
  };

  const isPeerBlocked = useMemo(() => {
    if (!activePeer) return false;
    return Boolean(currentUser.privacySettings?.blockedMrsIds?.includes(activePeer.mrsId));
  }, [activePeer, currentUser.privacySettings?.blockedMrsIds]);

  const handleToggleBlockPeer = async () => {
    if (!activePeer) return;
    const currentBlocked = currentUser.privacySettings?.blockedMrsIds || [];
    const nextBlocked = isPeerBlocked
      ? currentBlocked.filter((id) => id !== activePeer.mrsId)
      : Array.from(new Set([...currentBlocked, activePeer.mrsId]));

    const nextPrivacy = {
      profileVisibility: currentUser.privacySettings?.profileVisibility || 'contacts',
      lastSeenVisibility: currentUser.privacySettings?.lastSeenVisibility || 'contacts',
      onlineVisibility: currentUser.privacySettings?.onlineVisibility || 'contacts',
      readReceipts: currentUser.privacySettings?.readReceipts ?? true,
      statusAudience: currentUser.privacySettings?.statusAudience || 'all_contacts',
      defaultDisappearingDurationSeconds:
        currentUser.privacySettings?.defaultDisappearingDurationSeconds || 0,
      blockedMrsIds: nextBlocked,
    };

    try {
      await updatePrivacySettings(currentUser.uid, nextPrivacy);
      const updatedUser: MRSUser = { ...currentUser, privacySettings: nextPrivacy };
      if (localStorage.getItem('mrs_session_user')) {
        localStorage.setItem('mrs_session_user', JSON.stringify(updatedUser));
      }
      if (sessionStorage.getItem('mrs_session_user')) {
        sessionStorage.setItem('mrs_session_user', JSON.stringify(updatedUser));
      }
      onUserUpdated?.(updatedUser);
    } catch {
      setInlineError('Could not update block status.');
    }
  };

  // Send Encrypted Message (with forward-secrecy ratchet + offline ciphertext queue fallback)
  const submitMessage = async () => {
    if (!inputText.trim() || !currentConvId || !activePeer || isPeerBlocked) return;

    const textToSend = inputText.trim();
    setInlineError(null);

    if (editingMessage) {
      setIsSending(true);
      setInputText('');
      try {
        setTypingStatus(currentConvId, currentUser.uid, false);
        const editEpoch = editingMessage.keyEpoch || 0;
        const editKey = await getConversationKey(
          localPrivateKey,
          activePeer.publicKey,
          currentUser.mrsId,
          activePeer.mrsId,
          editEpoch
        );
        const { ciphertext, iv } = await encryptText(textToSend, editKey);
        await editEncryptedMessage(currentConvId, editingMessage.id, ciphertext, iv);
        setEditingMessage(null);
      } catch {
        setInlineError('Failed to save message edit.');
        setInputText(textToSend);
      } finally {
        setIsSending(false);
      }
      return;
    }

    const epoch = getOrAdvanceSendRatchetEpoch(currentConvId, true);
    const activeKey = await getConversationKey(
      localPrivateKey,
      activePeer.publicKey,
      currentUser.mrsId,
      activePeer.mrsId,
      epoch
    );
    setSharedKey(activeKey);

    const tempId = `tmp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const now = new Date();
    const expiresAt =
      disappearingDuration > 0
        ? new Date(now.getTime() + disappearingDuration * 1000).toISOString()
        : undefined;
    const viewOnceFlag = isViewOnceComposer;

    setInputText('');
    setIsViewOnceComposer(false);
    localStorage.removeItem(`mrs_chat_draft_${currentConvId}`);
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    setTypingStatus(currentConvId, currentUser.uid, false);

    try {
      const { ciphertext, iv } = await encryptText(textToSend, activeKey);
      const payload: Omit<EncryptedMessage, 'id'> = {
        conversationId: currentConvId,
        senderUid: currentUser.uid,
        senderMrsId: currentUser.mrsId,
        recipientUid: activePeer.uid,
        recipientMrsId: activePeer.mrsId,
        ciphertext,
        iv,
        keyFingerprint: currentUser.keyFingerprint || 'device-local-key',
        keyEpoch: epoch,
        mediaType: 'text',
        ...(viewOnceFlag ? { viewOnce: true, viewedBy: [] } : {}),
        status: 'sent',
        timestamp: now.toISOString(),
        ...(expiresAt ? { expiresAt } : {}),
        ...(replyingTo?.id ? { replyToMessageId: replyingTo.id } : {}),
        ...(replyingTo?.decryptedContent
          ? { replyToSnippet: replyingTo.decryptedContent.slice(0, 80) }
          : {}),
      };

      const optimisticItem: EncryptedMessage & { plainFallback?: string } = {
        ...payload,
        id: tempId,
        status: 'sending',
        plainFallback: textToSend,
      };
      setPendingMessages((prev) => [...prev, optimisticItem]);
      setReplyingTo(null);

      try {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          throw new Error('Offline mode');
        }
        await sendEncryptedMessage(currentConvId, payload);
        setPendingMessages((prev) => prev.filter((p) => p.id !== tempId));
      } catch {
        enqueueOfflineMessage(currentConvId, payload);
        setPendingMessages((prev) => prev.filter((p) => p.id !== tempId));
        setInlineError('Offline — Encrypted message queued locally and will send automatically when back online.');
      }
    } catch (err) {
      console.error('[Send Message Error]', err);
      setPendingMessages((prev) =>
        prev.map((p) => (p.id === tempId ? { ...p, status: 'failed' } : p))
      );
      setInlineError('Message failed to encrypt. Tap Retry.');
    }
  };

  const handleQuickPhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !currentConvId || !activePeer || isPeerBlocked) return;
    setInlineError(null);
    setIsSending(true);
    try {
      const compressed = await compressImageUnder300KB(file);
      const epoch = getOrAdvanceSendRatchetEpoch(currentConvId, true);
      const activeKey = await getConversationKey(
        localPrivateKey,
        activePeer.publicKey,
        currentUser.mrsId,
        activePeer.mrsId,
        epoch
      );
      const { ciphertext, iv } = await encryptText(compressed.dataUrl, activeKey);
      const now = new Date();
      const expiresAt =
        disappearingDuration > 0
          ? new Date(now.getTime() + disappearingDuration * 1000).toISOString()
          : undefined;
      const viewOnceFlag = isViewOnceComposer;
      setIsViewOnceComposer(false);

      const payload: Omit<EncryptedMessage, 'id'> = {
        conversationId: currentConvId,
        senderUid: currentUser.uid,
        senderMrsId: currentUser.mrsId,
        recipientUid: activePeer.uid,
        recipientMrsId: activePeer.mrsId,
        ciphertext,
        iv,
        keyFingerprint: currentUser.keyFingerprint || 'device-local-key',
        keyEpoch: epoch,
        mediaType: 'image',
        ...(viewOnceFlag ? { viewOnce: true, viewedBy: [] } : {}),
        status: 'sent',
        timestamp: now.toISOString(),
        ...(expiresAt ? { expiresAt } : {}),
      };

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        enqueueOfflineMessage(currentConvId, payload);
        setInlineError('Offline — Encrypted photo queued locally.');
      } else {
        await sendEncryptedMessage(currentConvId, payload);
      }
    } catch (err) {
      setInlineError(err instanceof Error ? err.message : 'Failed to compress or send encrypted image.');
    } finally {
      setIsSending(false);
      if (photoInputRef.current) photoInputRef.current.value = '';
    }
  };

  const handleRetryFailedMessage = async (failedMsg: EncryptedMessage) => {
    if (!currentConvId || !activePeer) return;
    setPendingMessages((prev) =>
      prev.map((p) => (p.id === failedMsg.id ? { ...p, status: 'sending' } : p))
    );
    try {
      const { id: _ignore, decryptedContent: _dc, ...rest } = failedMsg as EncryptedMessage & {
        plainFallback?: string;
      };
      delete (rest as Record<string, unknown>).plainFallback;
      await sendEncryptedMessage(currentConvId, { ...rest, status: 'sent' });
      setPendingMessages((prev) => prev.filter((p) => p.id !== failedMsg.id));
      setInlineError(null);
    } catch {
      setPendingMessages((prev) =>
        prev.map((p) => (p.id === failedMsg.id ? { ...p, status: 'failed' } : p))
      );
    }
  };

  const handleComposerKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submitMessage();
    }
  };

  // Voice Note Recording handlers (no window.alert)
  const startVoiceRecording = async () => {
    setInlineError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setInlineError('Microphone recording is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      voiceStreamRef.current = stream;
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.start();
      setIsRecordingVoice(true);
      setVoiceDuration(0);

      voiceTimerRef.current = window.setInterval(() => {
        setVoiceDuration((prev) => prev + 1);
      }, 1000);
    } catch (err) {
      console.error('[Voice Recording Error]', err);
      setInlineError('Microphone permission is required to record voice notes.');
    }
  };

  const cancelVoiceRecording = () => {
    if (mediaRecorderRef.current && isRecordingVoice) {
      mediaRecorderRef.current.stop();
    }
    if (voiceStreamRef.current) {
      voiceStreamRef.current.getTracks().forEach((t) => t.stop());
      voiceStreamRef.current = null;
    }
    if (voiceTimerRef.current) {
      clearInterval(voiceTimerRef.current);
      voiceTimerRef.current = null;
    }
    setIsRecordingVoice(false);
    setVoiceDuration(0);
    audioChunksRef.current = [];
  };

  const sendVoiceNote = async () => {
    if (!mediaRecorderRef.current || !currentConvId || !activePeer) {
      cancelVoiceRecording();
      return;
    }

    const epoch = getOrAdvanceSendRatchetEpoch(currentConvId, true);
    const activeKey = await getConversationKey(
      localPrivateKey,
      activePeer.publicKey,
      currentUser.mrsId,
      activePeer.mrsId,
      epoch
    );
    setSharedKey(activeKey);

    if (voiceTimerRef.current) {
      clearInterval(voiceTimerRef.current);
      voiceTimerRef.current = null;
    }

    const durationSnapshot = voiceDuration || 1;
    mediaRecorderRef.current.onstop = async () => {
      if (voiceStreamRef.current) {
        voiceStreamRef.current.getTracks().forEach((t) => t.stop());
        voiceStreamRef.current = null;
      }
      try {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        if (audioBlob.size > 600 * 1024) {
          setInlineError('Voice note exceeds 600 KB limit. Record a shorter message.');
          setIsRecordingVoice(false);
          setVoiceDuration(0);
          audioChunksRef.current = [];
          return;
        }
        const reader = new FileReader();

        reader.onloadend = async () => {
          try {
            const base64Audio = reader.result as string;
            const { ciphertext, iv } = await encryptText(base64Audio, activeKey);

            const now = new Date();
            const expiresAt =
              disappearingDuration > 0
                ? new Date(now.getTime() + disappearingDuration * 1000).toISOString()
                : undefined;

            const newMsg: Omit<EncryptedMessage, 'id'> = {
              conversationId: currentConvId,
              senderUid: currentUser.uid,
              senderMrsId: currentUser.mrsId,
              recipientUid: activePeer.uid,
              recipientMrsId: activePeer.mrsId,
              ciphertext,
              iv,
              keyFingerprint: currentUser.keyFingerprint || 'device-local-key',
              keyEpoch: epoch,
              mediaType: 'voice',
              status: 'sent',
              timestamp: now.toISOString(),
              isVoiceNote: true,
              voiceDurationSeconds: durationSnapshot,
              ...(expiresAt ? { expiresAt } : {}),
            };

            try {
              if (typeof navigator !== 'undefined' && navigator.onLine === false) {
                throw new Error('Offline');
              }
              await sendEncryptedMessage(currentConvId, newMsg);
            } catch {
              enqueueOfflineMessage(currentConvId, newMsg);
              setInlineError('Offline — Voice note queued locally.');
            }
          } catch {
            setInlineError('Could not encrypt or send voice note.');
          } finally {
            setIsRecordingVoice(false);
            setVoiceDuration(0);
            audioChunksRef.current = [];
          }
        };

        reader.readAsDataURL(audioBlob);
      } catch (err) {
        console.error('[Send Voice Error]', err);
        setIsRecordingVoice(false);
      }
    };

    mediaRecorderRef.current.stop();
  };

  // Forward Encrypted Message to a Verified Contact
  const handleForwardToPeer = async (targetPeer: MRSUser) => {
    if (!forwardingMessage || !forwardingMessage.decryptedContent) return;
    try {
      const targetConvId = await getOrCreateConversation(currentUser, targetPeer);
      const targetKey = await getConversationKey(
        localPrivateKey,
        targetPeer.publicKey,
        currentUser.mrsId,
        targetPeer.mrsId
      );
      const { ciphertext, iv } = await encryptText(forwardingMessage.decryptedContent, targetKey);
      const now = new Date().toISOString();
      await sendEncryptedMessage(targetConvId, {
        conversationId: targetConvId,
        senderUid: currentUser.uid,
        senderMrsId: currentUser.mrsId,
        recipientUid: targetPeer.uid,
        recipientMrsId: targetPeer.mrsId,
        ciphertext,
        iv,
        keyFingerprint: currentUser.keyFingerprint || 'device-local-key',
        status: 'sent',
        timestamp: now,
        forwarded: true,
        ...(forwardingMessage.isVoiceNote ? { isVoiceNote: true } : {}),
        ...(typeof forwardingMessage.voiceDurationSeconds === 'number'
          ? { voiceDurationSeconds: forwardingMessage.voiceDurationSeconds }
          : {}),
      });
      setForwardingMessage(null);
      setActiveMessageMenuId(null);
      onSelectPeer(targetPeer);
    } catch {
      setInlineError('Failed to forward message.');
    }
  };

  // Reactions, Pinning, Deletion, Conversation Actions
  const handleReaction = async (msgId: string, emoji: string) => {
    if (!currentConvId) return;
    await addMessageReaction(currentConvId, msgId, currentUser.uid, emoji);
    setActiveMessageMenuId(null);
  };

  const handleDeleteForMe = async (msgId: string) => {
    if (!currentConvId) return;
    await deleteMessageForUser(currentConvId, msgId, currentUser.uid);
    setActiveMessageMenuId(null);
  };

  const handleDeleteForEveryone = async (msgId: string) => {
    if (!currentConvId) return;
    await deleteMessageForEveryone(currentConvId, msgId);
    setActiveMessageMenuId(null);
  };

  const handleToggleStar = async (msgId: string) => {
    if (!currentConvId) return;
    await toggleStarredMessage(currentConvId, msgId, currentUser.uid);
    setActiveMessageMenuId(null);
  };

  const handleTogglePinMessage = async (msg: EncryptedMessage) => {
    if (!currentConvId) return;
    const isAlreadyPinned = currentConversation?.pinnedMessageId === msg.id;
    await pinConversationMessage(
      currentConvId,
      isAlreadyPinned ? null : msg.id,
      isAlreadyPinned ? null : msg.decryptedContent?.slice(0, 90) || '[Encrypted Message]'
    );
    setActiveMessageMenuId(null);
  };

  const handleSetDisappearing = async (seconds: number) => {
    if (!currentConvId) return;
    setDisappearingDuration(seconds);
    await updateConversationOptions(currentConvId, { disappearingDurationSeconds: seconds });
    setShowDisappearingMenu(false);
  };

  const handleTogglePinConversation = async (conv: Conversation) => {
    const currentPinned = conv.pinnedBy || [];
    const isPinned = currentPinned.includes(currentUser.uid);
    const updated = isPinned
      ? currentPinned.filter((u) => u !== currentUser.uid)
      : [...currentPinned, currentUser.uid];
    await updateConversationOptions(conv.id, { pinnedBy: updated });
  };

  const handleToggleMuteConversation = async (conv: Conversation) => {
    const currentMuted = conv.mutedBy || [];
    const isMutedNow = currentMuted.includes(currentUser.uid);
    const updated = isMutedNow
      ? currentMuted.filter((u) => u !== currentUser.uid)
      : [...currentMuted, currentUser.uid];
    await updateConversationOptions(conv.id, { mutedBy: updated });
  };

  const handleToggleArchiveConversation = async (conv: Conversation) => {
    const currentArchived = conv.archivedBy || [];
    const isArchivedNow = currentArchived.includes(currentUser.uid);
    const updated = isArchivedNow
      ? currentArchived.filter((u) => u !== currentUser.uid)
      : [...currentArchived, currentUser.uid];
    await updateConversationOptions(conv.id, { archivedBy: updated });
    if (!isArchivedNow && activePeer) {
      onSelectPeer(null);
    }
  };

  const handleMarkConvUnread = async (conv: Conversation) => {
    const isMarked = Boolean(conv.unreadMarkBy?.includes(currentUser.uid));
    await markConversationUnread(conv.id, currentUser.uid, !isMarked);
  };

  const handleSaveAlias = (mrsId: string) => {
    const next = { ...aliases };
    if (aliasInput.trim()) {
      next[mrsId] = aliasInput.trim();
    } else {
      delete next[mrsId];
    }
    setAliases(next);
    localStorage.setItem('mrs_contact_aliases', JSON.stringify(next));
    setEditingAlias(false);
  };

  // Resolve peer info for a conversation
  const resolvePeerForConversation = useCallback(
    (conv: Conversation): MRSUser => {
      const peerMrsId =
        conv.participantMrsIds?.find((id) => id !== currentUser.mrsId) ||
        directory.find((u) => conv.participantUids?.includes(u.uid) && u.uid !== currentUser.uid)
          ?.mrsId;

      const peerUid = conv.participantUids?.find((uid) => uid !== currentUser.uid);

      let match = directory.find(
        (u) => (peerMrsId && u.mrsId === peerMrsId) || (peerUid && u.uid === peerUid)
      );

      if (!match && peerMrsId) {
        const name =
          conv.participantNames?.[peerMrsId] ||
          conv.participantNames?.[peerUid || ''] ||
          peerMrsId;
        match = {
          uid: peerUid || peerMrsId,
          mrsId: peerMrsId,
          displayName: name,
          role: 'operative',
          isSuspended: false,
          isApproved: true,
          publicKey: '',
          keyFingerprint: '',
          status: 'offline',
          createdAt: new Date().toISOString(),
        };
      }

      return (
        match || {
          uid: peerUid || 'unknown_peer',
          mrsId: peerMrsId || 'MRS-OPERATIVE',
          displayName: 'Operative',
          role: 'operative',
          isSuspended: false,
          isApproved: true,
          publicKey: '',
          keyFingerprint: '',
          status: 'offline',
          createdAt: new Date().toISOString(),
        }
      );
    },
    [currentUser.mrsId, currentUser.uid, directory]
  );

  // Display helper using local alias if set
  const getPeerDisplayLabel = useCallback(
    (peer: MRSUser) => aliases[peer.mrsId] || peer.displayName || peer.mrsId,
    [aliases]
  );

  // Filter messages inside conversation
  const displayedMessages = useMemo(() => {
    return decryptedMessages.filter((msg) => {
      if (filterStarredOnly && !msg.starredBy?.includes(currentUser.uid)) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const content = msg.decryptedContent?.toLowerCase() || '';
        return content.includes(q);
      }
      return true;
    });
  }, [decryptedMessages, filterStarredOnly, searchQuery, currentUser.uid]);

  // Safe text renderer with http(s) link detection & search term highlighting (zero dangerouslySetInnerHTML)
  const renderHighlightedText = (text: string) => {
    const q = searchQuery.trim();
    const renderPlainSegment = (segmentText: string, keyPrefix: string) => {
      if (!q) return segmentText;
      const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`(${escaped})`, 'gi');
      const parts = segmentText.split(regex);
      return parts.map((part, idx) =>
        part.toLowerCase() === q.toLowerCase() ? (
          <mark
            key={`${keyPrefix}_${idx}`}
            className="rounded px-0.5"
            style={{
              backgroundColor: 'var(--mrs-warning-bg)',
              color: 'var(--mrs-warning-text)',
            }}
          >
            {part}
          </mark>
        ) : (
          <React.Fragment key={`${keyPrefix}_${idx}`}>{part}</React.Fragment>
        )
      );
    };

    const segments = parseSafeUrls(text);
    return segments.map((seg, idx) =>
      seg.href ? (
        <a
          key={idx}
          href={seg.href}
          target="_blank"
          rel="noopener noreferrer"
          className="underline font-medium hover:opacity-80"
          style={{ color: 'var(--mrs-primary)' }}
        >
          {renderPlainSegment(seg.text, `u${idx}`)}
        </a>
      ) : (
        <React.Fragment key={idx}>{renderPlainSegment(seg.text, `t${idx}`)}</React.Fragment>
      )
    );
  };

  // Unread & Archive counts
  const totalUnreadConvs = conversations.filter(
    (c) =>
      !c.archivedBy?.includes(currentUser.uid) &&
      ((c.unreadCounts?.[currentUser.uid] || 0) > 0 || c.unreadMarkBy?.includes(currentUser.uid))
  ).length;

  const totalArchivedConvs = conversations.filter((c) =>
    c.archivedBy?.includes(currentUser.uid)
  ).length;

  // Filtered sidebar conversations
  const filteredConversations = useMemo(() => {
    return conversations
      .filter((conv) => {
        const isArchived = Boolean(conv.archivedBy?.includes(currentUser.uid));
        if (convFilter === 'archived') {
          if (!isArchived) return false;
        } else {
          if (isArchived) return false;
        }
        if (convFilter === 'unread') {
          const unread = conv.unreadCounts?.[currentUser.uid] || 0;
          const markedUnread = Boolean(conv.unreadMarkBy?.includes(currentUser.uid));
          if (unread <= 0 && !markedUnread) return false;
        }
        if (!sidebarSearch.trim()) return true;
        const q = sidebarSearch.toLowerCase();
        const peer = resolvePeerForConversation(conv);
        const aliasName = aliases[peer.mrsId]?.toLowerCase() || '';
        return (
          peer.mrsId.toLowerCase().includes(q) ||
          peer.displayName.toLowerCase().includes(q) ||
          aliasName.includes(q) ||
          (conv.lastMessageSnippet && conv.lastMessageSnippet.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        const aPinned = a.pinnedBy?.includes(currentUser.uid) ? 1 : 0;
        const bPinned = b.pinnedBy?.includes(currentUser.uid) ? 1 : 0;
        if (aPinned !== bPinned) return bPinned - aPinned;
        const timeA = a.lastMessageTimestamp || a.updatedAt;
        const timeB = b.lastMessageTimestamp || b.updatedAt;
        return timeB.localeCompare(timeA);
      });
  }, [conversations, convFilter, sidebarSearch, currentUser.uid, resolvePeerForConversation, aliases]);

  // Verified contacts ONLY (conversations + accepted requests — NEVER public directory)
  const verifiedContacts = useMemo(() => {
    const map = new Map<string, MRSUser>();

    conversations.forEach((conv) => {
      const peer = resolvePeerForConversation(conv);
      if (peer && peer.mrsId !== currentUser.mrsId && peer.mrsId !== 'MRS-ADMIN-01') {
        map.set(peer.mrsId, peer);
      }
    });

    contactRequests
      .filter((r) => r.status === 'accepted')
      .forEach((r) => {
        const isFromMe = r.fromUid === currentUser.uid || r.fromMrsId === currentUser.mrsId;
        const peerMrsId = isFromMe ? r.toMrsId : r.fromMrsId;
        const peerUid = isFromMe ? r.toUid : r.fromUid;
        const peerName = isFromMe
          ? ((r as unknown as Record<string, string>).toDisplayName || peerMrsId)
          : (r.fromDisplayName || peerMrsId);

        if (peerMrsId && peerMrsId !== currentUser.mrsId && peerMrsId !== 'MRS-ADMIN-01') {
          const dirMatch = directory.find((u) => u.mrsId === peerMrsId || u.uid === peerUid);
          map.set(
            peerMrsId,
            dirMatch || {
              uid: peerUid || peerMrsId,
              mrsId: peerMrsId,
              displayName: peerName,
              role: 'operative',
              isSuspended: false,
              isApproved: true,
              publicKey: '',
              keyFingerprint: '',
              status: 'offline',
              createdAt: r.createdAt,
            }
          );
        }
      });

    return Array.from(map.values());
  }, [conversations, contactRequests, currentUser, directory, resolvePeerForConversation]);

  const newChatFilteredContacts = verifiedContacts.filter((u) => {
    if (!newChatSearch.trim()) return true;
    const q = newChatSearch.toLowerCase();
    return u.mrsId.toLowerCase().includes(q) || u.displayName.toLowerCase().includes(q);
  });

  const handleStartChatWithUser = (user: MRSUser) => {
    setShowNewChatModal(false);
    setNewChatSearch('');
    setNewChatError(null);
    onSelectPeer(user);
  };

  // Explicit exact peer lookup via /api/contacts/lookup (NO synthetic uid_, NO ID suggestions)
  const handleExactNewChatLookup = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const raw = newChatSearch.trim();
    if (raw.length < 3) {
      setNewChatError('Enter an exact M R S ID or Secret Code (minimum 3 characters).');
      return;
    }
    setIsFindingPeer(true);
    setNewChatError(null);
    try {
      const peer = await lookupExactPeer(raw);
      if (!peer) {
        setNewChatError(`No contact found matching "${raw}".`);
        return;
      }
      onPeerResolved?.(peer);
      setShowNewChatModal(false);
      setNewChatSearch('');
      onSelectPeer(peer);
    } catch (err: unknown) {
      setNewChatError(err instanceof Error ? err.message : 'Unable to locate contact.');
    } finally {
      setIsFindingPeer(false);
    }
  };

  const currentMuted = Boolean(currentConversation?.mutedBy?.includes(currentUser.uid));
  const currentArchived = Boolean(currentConversation?.archivedBy?.includes(currentUser.uid));

  return (
    <div
      className="flex h-full w-full overflow-hidden"
      style={{ backgroundColor: 'var(--mrs-background)', color: 'var(--mrs-text)' }}
    >
      {/* ================= LEFT SIDEBAR ================= */}
      <div
        className={`${
          activePeer ? 'hidden md:flex' : 'flex w-full'
        } md:w-84 lg:w-96 flex-shrink-0 border-r flex-col h-full relative`}
        style={{
          backgroundColor: 'var(--mrs-sidebar)',
          borderColor: 'var(--mrs-border)',
        }}
      >
        {/* Sidebar Header */}
        <div className="p-3 border-b" style={{ borderColor: 'var(--mrs-border)' }}>
          <div className="flex items-center justify-between mb-2.5">
            <div className="flex items-center gap-2">
              <div
                className="flex h-7 w-7 items-center justify-center rounded-lg border"
                style={{
                  backgroundColor: 'var(--mrs-selected)',
                  borderColor: 'var(--mrs-border-strong)',
                  color: 'var(--mrs-selected-text)',
                }}
              >
                <MessageSquare className="h-4 w-4" />
              </div>
              <h2 className="font-mono text-sm font-bold tracking-wider">CHATS</h2>
            </div>

            <div className="flex items-center gap-2">
              <span
                className="text-[11px] font-mono px-2 py-0.5 rounded-md border"
                style={{
                  backgroundColor: 'var(--mrs-secondary-panel)',
                  borderColor: 'var(--mrs-border)',
                  color: 'var(--mrs-text-secondary)',
                }}
              >
                {conversations.filter((c) => !c.archivedBy?.includes(currentUser.uid)).length} Active
              </span>

              <button
                type="button"
                onClick={() => {
                  setNewChatError(null);
                  setShowNewChatModal(true);
                }}
                className="hidden md:flex h-8 w-8 items-center justify-center rounded-lg transition"
                style={{
                  backgroundColor: 'var(--mrs-primary)',
                  color: '#FFFFFF',
                }}
                title="Start New Secure Chat"
              >
                <MessageSquarePlus className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Filter Conversations */}
          <div className="relative">
            <Search
              className="absolute left-3 top-2.5 h-3.5 w-3.5"
              style={{ color: 'var(--mrs-text-muted)' }}
            />
            <input
              type="text"
              value={sidebarSearch}
              onChange={(e) => setSidebarSearch(e.target.value)}
              placeholder="Filter active conversations..."
              className="w-full rounded-xl border pl-8 pr-7 py-1.5 text-xs focus:outline-none"
              style={{
                backgroundColor: 'var(--mrs-input-bg)',
                color: 'var(--mrs-input-text)',
                borderColor: 'var(--mrs-input-border)',
              }}
            />
            {sidebarSearch && (
              <button
                type="button"
                onClick={() => setSidebarSearch('')}
                className="absolute right-2.5 top-2.5"
                style={{ color: 'var(--mrs-text-muted)' }}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Filter Chips: All / Unread / Archived */}
          <div className="flex items-center gap-1.5 mt-2.5">
            {(
              [
                { id: 'all', label: 'All', badge: 0 },
                { id: 'unread', label: 'Unread', badge: totalUnreadConvs },
                { id: 'archived', label: 'Archived', badge: totalArchivedConvs },
              ] as const
            ).map((chip) => {
              const active = convFilter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setConvFilter(chip.id)}
                  className="rounded-lg px-2.5 py-1 text-[11px] font-semibold transition flex items-center gap-1.5 border"
                  style={{
                    backgroundColor: active ? 'var(--mrs-selected)' : 'var(--mrs-secondary-panel)',
                    color: active ? 'var(--mrs-selected-text)' : 'var(--mrs-text-secondary)',
                    borderColor: active ? 'var(--mrs-border-strong)' : 'var(--mrs-border)',
                  }}
                >
                  <span>{chip.label}</span>
                  {chip.badge > 0 && (
                    <span
                      className="flex h-3.5 min-w-3.5 items-center justify-center rounded-full px-1 text-[9px] font-bold"
                      style={{
                        backgroundColor: 'var(--mrs-primary)',
                        color: '#FFFFFF',
                      }}
                    >
                      {chip.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Conversation List */}
        <div className="flex-1 overflow-y-auto divide-y" style={{ borderColor: 'var(--mrs-border)' }}>
          {filteredConversations.length === 0 ? (
            <div className="p-8 text-center text-xs" style={{ color: 'var(--mrs-text-secondary)' }}>
              <div
                className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border"
                style={{
                  backgroundColor: 'var(--mrs-secondary-panel)',
                  borderColor: 'var(--mrs-border)',
                  color: 'var(--mrs-primary)',
                }}
              >
                <MessageSquare className="h-6 w-6" />
              </div>
              <p className="font-semibold" style={{ color: 'var(--mrs-text)' }}>
                {convFilter === 'archived'
                  ? 'No archived conversations'
                  : convFilter === 'unread'
                  ? 'No unread conversations'
                  : 'No active conversations'}
              </p>
              <p className="mt-1 text-[11px] max-w-[220px] mx-auto" style={{ color: 'var(--mrs-text-muted)' }}>
                Connect with verified contacts using their exact M R S ID or Secret Code.
              </p>
              {convFilter === 'all' && (
                <button
                  type="button"
                  onClick={() => {
                    setNewChatError(null);
                    setShowNewChatModal(true);
                  }}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition"
                  style={{
                    backgroundColor: 'var(--mrs-primary)',
                    color: '#FFFFFF',
                  }}
                >
                  <MessageSquarePlus className="h-4 w-4" />
                  Start New Chat
                </button>
              )}
            </div>
          ) : (
            filteredConversations.map((conv) => {
              const peer = resolvePeerForConversation(conv);
              const isSelected = activePeer?.mrsId === peer.mrsId;
              const isPinned = conv.pinnedBy?.includes(currentUser.uid);
              const isConvMuted = conv.mutedBy?.includes(currentUser.uid);
              const unreadCount = conv.unreadCounts?.[currentUser.uid] || 0;
              const markedUnread = Boolean(conv.unreadMarkBy?.includes(currentUser.uid));
              const draftText = localStorage.getItem(`mrs_chat_draft_${conv.id}`);
              const isTyping = Boolean(
                conv.typingUsers?.includes(peer.uid) || conv.typingUsers?.includes(peer.mrsId)
              );
              const displayLabel = getPeerDisplayLabel(peer);

              return (
                <div
                  key={conv.id}
                  onClick={() => onSelectPeer(peer)}
                  className="group relative flex items-center gap-3 p-3 cursor-pointer transition border-l-4"
                  style={{
                    backgroundColor: isSelected ? 'var(--mrs-selected)' : 'transparent',
                    borderLeftColor: isSelected ? 'var(--mrs-primary)' : 'transparent',
                    borderBottomColor: 'var(--mrs-border)',
                  }}
                >
                  {/* Peer Avatar */}
                  <div
                    className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border font-mono text-xs font-bold"
                    style={{
                      backgroundColor: 'var(--mrs-secondary-panel)',
                      borderColor: 'var(--mrs-border-strong)',
                      color: isSelected ? 'var(--mrs-selected-text)' : 'var(--mrs-text)',
                    }}
                  >
                    {peer.mrsId.slice(0, 6)}
                    {peer.status && (
                      <span
                        className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2"
                        style={{
                          borderColor: 'var(--mrs-sidebar)',
                          backgroundColor:
                            peer.status === 'online'
                              ? 'var(--mrs-online)'
                              : peer.status === 'away'
                              ? 'var(--mrs-away)'
                              : 'var(--mrs-offline)',
                        }}
                      />
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="text-xs font-bold truncate"
                          style={{
                            color: isSelected ? 'var(--mrs-selected-text)' : 'var(--mrs-text)',
                          }}
                        >
                          {displayLabel}
                        </span>
                        <span
                          className="font-mono text-[10px] truncate"
                          style={{ color: 'var(--mrs-text-secondary)' }}
                        >
                          {peer.mrsId}
                        </span>
                      </div>
                      {conv.lastMessageTimestamp && (
                        <span
                          className="text-[10px] font-mono shrink-0"
                          style={{ color: 'var(--mrs-metadata)' }}
                        >
                          {formatTime24(conv.lastMessageTimestamp)}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between mt-1 gap-2">
                      <p className="text-xs truncate flex-1">
                        {isTyping ? (
                          <span className="font-mono font-semibold" style={{ color: 'var(--mrs-primary)' }}>
                            typing...
                          </span>
                        ) : draftText ? (
                          <span style={{ color: 'var(--mrs-warning-text)' }}>
                            Draft: <span style={{ color: 'var(--mrs-text-secondary)' }}>{draftText}</span>
                          </span>
                        ) : (
                          <span style={{ color: 'var(--mrs-text-secondary)' }}>
                            {conv.lastMessageSnippet || 'Encrypted channel ready'}
                          </span>
                        )}
                      </p>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {isConvMuted && (
                          <BellOff className="h-3 w-3" style={{ color: 'var(--mrs-text-muted)' }} />
                        )}
                        {isPinned && (
                          <Pin className="h-3 w-3" style={{ color: 'var(--mrs-primary)' }} />
                        )}
                        {conv.disappearingDurationSeconds && conv.disappearingDurationSeconds > 0 && (
                          <Clock className="h-3 w-3" style={{ color: 'var(--mrs-warning)' }} />
                        )}
                        {(unreadCount > 0 || markedUnread) && (
                          <span
                            className="flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold"
                            style={{
                              backgroundColor: 'var(--mrs-primary)',
                              color: '#FFFFFF',
                            }}
                          >
                            {unreadCount > 0 ? unreadCount : ''}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Quick Hover Pin/Archive Actions */}
                  <div className="hidden group-hover:flex items-center gap-1 absolute right-2 top-2">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleTogglePinConversation(conv);
                      }}
                      className="rounded p-1 border"
                      style={{
                        backgroundColor: 'var(--mrs-surface)',
                        borderColor: 'var(--mrs-border)',
                        color: isPinned ? 'var(--mrs-primary)' : 'var(--mrs-text-secondary)',
                      }}
                      title={isPinned ? 'Unpin chat' : 'Pin chat'}
                    >
                      {isPinned ? <PinOff className="h-3 w-3" /> : <Pin className="h-3 w-3" />}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Mobile Floating Action Button (FAB) */}
        <div className="md:hidden absolute bottom-4 right-4 z-20">
          <button
            type="button"
            onClick={() => {
              setNewChatError(null);
              setShowNewChatModal(true);
            }}
            className="flex h-13 w-13 items-center justify-center rounded-full shadow-lg transition"
            style={{
              backgroundColor: 'var(--mrs-primary)',
              color: '#FFFFFF',
            }}
            title="Start New Chat"
          >
            <MessageSquarePlus className="h-6 w-6" />
          </button>
        </div>
      </div>

      {/* ================= MAIN CONVERSATION WORKSPACE ================= */}
      <div
        className={`${
          activePeer ? 'flex w-full' : 'hidden md:flex'
        } flex-1 flex-col overflow-hidden relative h-full`}
        style={{ backgroundColor: 'var(--mrs-chat-background)' }}
      >
        {activePeer ? (
          <>
            {/* Top Conversation Header */}
            <div
              className="flex items-center justify-between border-b px-3 sm:px-4 py-2.5 z-10"
              style={{
                backgroundColor: 'var(--mrs-surface)',
                borderColor: 'var(--mrs-border)',
              }}
            >
              <div
                className="flex items-center gap-2 sm:gap-3 min-w-0 cursor-pointer group"
                onClick={() => setShowContactInfo(!showContactInfo)}
                title="View Contact Info"
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectPeer(null);
                  }}
                  className="md:hidden rounded-lg p-1.5 transition"
                  style={{ color: 'var(--mrs-primary)' }}
                  title="Back to chats list"
                >
                  <ArrowLeft className="h-5 w-5" />
                </button>

                <div
                  className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border font-mono text-xs font-bold"
                  style={{
                    backgroundColor: 'var(--mrs-selected)',
                    borderColor: 'var(--mrs-border-strong)',
                    color: 'var(--mrs-selected-text)',
                  }}
                >
                  {activePeer.mrsId.slice(0, 6)}
                  <span
                    className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2"
                    style={{
                      borderColor: 'var(--mrs-surface)',
                      backgroundColor:
                        activePeer.status === 'online'
                          ? 'var(--mrs-online)'
                          : activePeer.status === 'away'
                          ? 'var(--mrs-away)'
                          : 'var(--mrs-offline)',
                    }}
                  />
                </div>

                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold truncate" style={{ color: 'var(--mrs-text)' }}>
                      {getPeerDisplayLabel(activePeer)}
                    </span>
                    <span
                      className="font-mono text-[11px] truncate hidden sm:inline"
                      style={{ color: 'var(--mrs-text-secondary)' }}
                    >
                      {activePeer.mrsId}
                    </span>
                    {disappearingDuration > 0 && (
                      <span
                        className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-mono"
                        style={{
                          backgroundColor: 'var(--mrs-warning-bg)',
                          color: 'var(--mrs-warning-text)',
                        }}
                      >
                        <Clock className="h-2.5 w-2.5" />
                        {disappearingDuration === 86400
                          ? '24h'
                          : disappearingDuration === 604800
                          ? '7d'
                          : '90d'}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] font-mono truncate" style={{ color: 'var(--mrs-text-secondary)' }}>
                    {isPeerTyping ? (
                      <span style={{ color: 'var(--mrs-primary)', fontWeight: 700 }}>typing...</span>
                    ) : activePeer.status === 'online' ? (
                      <span style={{ color: 'var(--mrs-online)', fontWeight: 600 }}>Online</span>
                    ) : (
                      `Last seen: ${activePeer.lastSeen ? formatTime24(activePeer.lastSeen) : 'Recent'}`
                    )}
                  </p>
                </div>
              </div>

              {/* Header Controls */}
              <div className="flex items-center gap-1 sm:gap-1.5">
                <button
                  type="button"
                  onClick={() => onInitiateCall(activePeer, 'audio')}
                  className="rounded-lg p-2 transition"
                  style={{ color: 'var(--mrs-call-accept)' }}
                  title="Audio Call"
                >
                  <Phone className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={() => onInitiateCall(activePeer, 'video')}
                  className="rounded-lg p-2 transition"
                  style={{ color: 'var(--mrs-primary)' }}
                  title="Video Call"
                >
                  <Video className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={() => setIsSearching(!isSearching)}
                  className="rounded-lg p-2 transition"
                  style={{
                    backgroundColor: isSearching ? 'var(--mrs-selected)' : 'transparent',
                    color: isSearching ? 'var(--mrs-selected-text)' : 'var(--mrs-text-secondary)',
                  }}
                  title="Search inside conversation"
                >
                  <Search className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={() => setFilterStarredOnly(!filterStarredOnly)}
                  className="rounded-lg p-2 transition"
                  style={{
                    backgroundColor: filterStarredOnly ? 'var(--mrs-warning-bg)' : 'transparent',
                    color: filterStarredOnly ? 'var(--mrs-warning-text)' : 'var(--mrs-text-secondary)',
                  }}
                  title="View Starred Messages"
                >
                  <Star className="h-4 w-4" />
                </button>

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowDisappearingMenu(!showDisappearingMenu)}
                    className="rounded-lg p-2 transition"
                    style={{
                      backgroundColor: disappearingDuration > 0 ? 'var(--mrs-warning-bg)' : 'transparent',
                      color: disappearingDuration > 0 ? 'var(--mrs-warning-text)' : 'var(--mrs-text-secondary)',
                    }}
                    title="Disappearing Messages Timer"
                  >
                    <Clock className="h-4 w-4" />
                  </button>

                  {showDisappearingMenu && (
                    <div
                      className="absolute right-0 top-10 z-30 w-44 rounded-xl border p-2 shadow-lg text-xs space-y-1"
                      style={{
                        backgroundColor: 'var(--mrs-surface)',
                        borderColor: 'var(--mrs-border-strong)',
                      }}
                    >
                      <p
                        className="px-2 py-1 font-bold text-[11px] border-b"
                        style={{ borderColor: 'var(--mrs-border)' }}
                      >
                        Disappearing Timer
                      </p>
                      {[
                        { label: 'Off', val: 0 },
                        { label: '24 Hours', val: 86400 },
                        { label: '7 Days', val: 604800 },
                        { label: '90 Days', val: 7776000 },
                      ].map((opt) => (
                        <button
                          key={opt.val}
                          type="button"
                          onClick={() => handleSetDisappearing(opt.val)}
                          className="w-full text-left px-2 py-1.5 rounded transition"
                          style={{
                            backgroundColor:
                              disappearingDuration === opt.val ? 'var(--mrs-selected)' : 'transparent',
                            color:
                              disappearingDuration === opt.val ? 'var(--mrs-selected-text)' : 'var(--mrs-text)',
                            fontWeight: disappearingDuration === opt.val ? 700 : 500,
                          }}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onVerifySafetyNumber(activePeer)}
                  className="hidden sm:inline-flex rounded-lg p-2 transition"
                  style={{ color: 'var(--mrs-text-secondary)' }}
                  title="Verify Safety Number"
                >
                  <Shield className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={() => setShowContactInfo(!showContactInfo)}
                  className="rounded-lg p-2 transition"
                  style={{
                    backgroundColor: showContactInfo ? 'var(--mrs-selected)' : 'transparent',
                    color: showContactInfo ? 'var(--mrs-selected-text)' : 'var(--mrs-text-secondary)',
                  }}
                  title="Contact Details & Vault"
                >
                  <Info className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Pinned Message Banner */}
            {currentConversation?.pinnedMessageId && currentConversation.pinnedMessageSnippet && (
              <div
                className="flex items-center justify-between border-b px-4 py-1.5 text-xs"
                style={{
                  backgroundColor: 'var(--mrs-secondary-panel)',
                  borderColor: 'var(--mrs-border)',
                }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Pin className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--mrs-primary)' }} />
                  <span className="font-semibold shrink-0">Pinned:</span>
                  <span className="truncate" style={{ color: 'var(--mrs-text-secondary)' }}>
                    {currentConversation.pinnedMessageSnippet}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => pinConversationMessage(currentConversation.id, null, null)}
                  className="text-[11px] font-semibold ml-2 shrink-0"
                  style={{ color: 'var(--mrs-text-muted)' }}
                  title="Unpin"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* In-Conversation Search Bar */}
            {isSearching && (
              <div
                className="flex items-center gap-2 border-b px-4 py-2"
                style={{
                  backgroundColor: 'var(--mrs-secondary-panel)',
                  borderColor: 'var(--mrs-border)',
                }}
              >
                <Search className="h-3.5 w-3.5" style={{ color: 'var(--mrs-text-muted)' }} />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search decrypted messages..."
                  className="flex-1 bg-transparent text-xs focus:outline-none"
                  style={{ color: 'var(--mrs-text)' }}
                  autoFocus
                />
                {searchQuery.trim() && (
                  <span className="text-[11px] font-mono" style={{ color: 'var(--mrs-text-secondary)' }}>
                    {displayedMessages.length} match{displayedMessages.length === 1 ? '' : 'es'}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setIsSearching(false);
                    setSearchQuery('');
                  }}
                  style={{ color: 'var(--mrs-text-muted)' }}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {/* MITM Key-Change Alert Banner */}
            {peerKeyStatus?.status === 'changed' && (
              <div
                className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5 text-xs"
                style={{
                  backgroundColor: 'var(--mrs-warning-bg)',
                  borderColor: 'var(--mrs-warning)',
                  color: 'var(--mrs-warning-text)',
                }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <ShieldAlert className="h-4 w-4 shrink-0 text-[var(--mrs-danger)]" />
                  <div>
                    <p className="font-bold">{t('keyChangedBanner')}</p>
                    <p className="text-[11px] opacity-90">{t('keyChangedSub')}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onVerifySafetyNumber(activePeer)}
                    className="rounded-lg bg-[var(--mrs-primary)] px-2.5 py-1 text-[11px] font-bold text-white"
                  >
                    {t('verifySafetyNumber')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (activePeer.keyFingerprint) {
                        trustNewPeerKey(currentUser.uid, activePeer.uid, activePeer.keyFingerprint, true);
                        setPeerKeyStatus(
                          checkPeerKeyStatus(currentUser.uid, activePeer.uid, activePeer.keyFingerprint)
                        );
                      }
                    }}
                    className="rounded-lg border border-[var(--mrs-border-strong)] bg-[var(--mrs-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--mrs-text)]"
                  >
                    {t('trustNewKey')}
                  </button>
                </div>
              </div>
            )}

            {/* Main Stream + Right Info Panel */}
            <div className="flex flex-1 min-w-0 overflow-hidden relative">
              <div className="flex-1 flex flex-col h-full min-w-0 overflow-hidden relative">
                {currentConvId &&
                loadVaultConfig().pinEnabled &&
                loadVaultConfig().lockedChatIds.includes(currentConvId) &&
                !unlockedChatIds[currentConvId] ? (
                  <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
                    <div
                      className="max-w-xs w-full rounded-2xl border p-6 shadow-xl space-y-3"
                      style={{
                        backgroundColor: 'var(--mrs-surface)',
                        borderColor: 'var(--mrs-border-strong)',
                      }}
                    >
                      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--mrs-selected)] text-[var(--mrs-primary)]">
                        <Lock className="h-6 w-6" />
                      </div>
                      <h4 className="font-mono text-sm font-bold">Chat Locked Behind PIN</h4>
                      <p className="text-[11px]" style={{ color: 'var(--mrs-text-secondary)' }}>
                        Enter your 6-digit vault PIN to open this private thread.
                      </p>
                      <input
                        type="password"
                        maxLength={6}
                        inputMode="numeric"
                        value={chatPinInput}
                        onChange={(e) => {
                          setChatPinInput(e.target.value.replace(/\D/g, ''));
                          setChatPinError(null);
                        }}
                        placeholder="6-digit PIN"
                        className="w-full rounded-xl border px-3 py-2 text-center font-mono text-sm tracking-[0.4em]"
                        style={{
                          backgroundColor: 'var(--mrs-input-bg)',
                          borderColor: 'var(--mrs-input-border)',
                          color: 'var(--mrs-input-text)',
                        }}
                      />
                      {chatPinError && (
                        <p className="text-[11px] font-semibold text-[var(--mrs-danger)]">{chatPinError}</p>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await verifySixDigitPin(chatPinInput);
                          if (res.success) {
                            setUnlockedChatIds((prev) => ({ ...prev, [currentConvId]: true }));
                            setChatPinInput('');
                            setChatPinError(null);
                          } else {
                            setChatPinError('Incorrect PIN.');
                          }
                        }}
                        className="w-full rounded-xl py-2 text-xs font-bold text-white"
                        style={{ backgroundColor: 'var(--mrs-primary)' }}
                      >
                        Unlock Chat
                      </button>
                    </div>
                  </div>
                ) : (
                <>
                <div
                  ref={messagesScrollRef}
                  onScroll={(e) => {
                    const el = e.currentTarget;
                    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
                    setShowScrollToBottom(distFromBottom > 180);
                  }}
                  className={`flex-1 overflow-y-auto p-3 sm:p-4 space-y-3 ${
                    useTintedSurface ? 'mrs-chat-surface-tinted' : 'mrs-chat-surface'
                  }`}
                >
                  {/* Load Older Messages */}
                  {hasMoreOlder && displayedMessages.length > 0 && !searchQuery && !filterStarredOnly && (
                    <div className="flex justify-center pt-1 pb-2">
                      <button
                        type="button"
                        onClick={handleLoadOlderMessages}
                        disabled={isLoadingOlder}
                        className="rounded-lg border px-3 py-1 text-[11px] font-semibold transition"
                        style={{
                          backgroundColor: 'var(--mrs-surface)',
                          borderColor: 'var(--mrs-border)',
                          color: 'var(--mrs-text-secondary)',
                        }}
                      >
                        {isLoadingOlder ? 'Loading history...' : 'Load earlier messages'}
                      </button>
                    </div>
                  )}

                  {displayedMessages.length === 0 ? (
                    <div
                      className="flex flex-col items-center justify-center h-full text-center p-6"
                      style={{ color: 'var(--mrs-text-secondary)' }}
                    >
                      <div
                        className="flex h-14 w-14 items-center justify-center rounded-2xl border mb-3"
                        style={{
                          backgroundColor: 'var(--mrs-surface)',
                          borderColor: 'var(--mrs-border-strong)',
                          color: 'var(--mrs-primary)',
                        }}
                      >
                        <Lock className="h-7 w-7" />
                      </div>
                      <p className="text-xs font-bold" style={{ color: 'var(--mrs-text)' }}>
                        End-to-End Encrypted Channel
                      </p>
                      <p className="text-[11px] max-w-sm mt-1">
                        Messages to <span className="font-mono font-semibold">{activePeer.mrsId}</span> are encrypted locally with AES-256-GCM.
                      </p>
                    </div>
                  ) : (
                    displayedMessages.map((msg, idx) => {
                      const isMine =
                        msg.senderUid === currentUser.uid || msg.senderMrsId === currentUser.mrsId;
                      const isStarred = msg.starredBy?.includes(currentUser.uid);
                      const isDeletedEveryone = msg.deletedForEveryone;
                      const isPinnedMsg = currentConversation?.pinnedMessageId === msg.id;
                      const showDateSeparator =
                        idx === 0 || !isSameDay(msg.timestamp, displayedMessages[idx - 1].timestamp);
                      const showUnreadDivider = unreadDividerMsgId === msg.id;

                      return (
                        <React.Fragment key={msg.id}>
                          {showDateSeparator && (
                            <div className="flex justify-center my-2 sticky top-2 z-10">
                              <span
                                className="rounded-lg border px-3 py-1 text-[11px] font-mono font-medium"
                                style={{
                                  backgroundColor: 'var(--mrs-date-separator)',
                                  borderColor: 'var(--mrs-border)',
                                  color: 'var(--mrs-text-secondary)',
                                }}
                              >
                                {formatDateSeparator(msg.timestamp)}
                              </span>
                            </div>
                          )}

                          {showUnreadDivider && (
                            <div className="flex items-center gap-3 my-2">
                              <div className="flex-1 h-px" style={{ backgroundColor: 'var(--mrs-primary)' }} />
                              <span
                                className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-md"
                                style={{
                                  backgroundColor: 'var(--mrs-selected)',
                                  color: 'var(--mrs-selected-text)',
                                }}
                              >
                                Unread Messages
                              </span>
                              <div className="flex-1 h-px" style={{ backgroundColor: 'var(--mrs-primary)' }} />
                            </div>
                          )}

                          <div
                            className={`group relative flex flex-col ${
                              isMine ? 'items-end' : 'items-start'
                            }`}
                          >
                            {msg.replyToSnippet && (
                              <div
                                className="mb-1 flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-lg border max-w-xs truncate"
                                style={{
                                  backgroundColor: 'var(--mrs-reply-bg)',
                                  borderColor: 'var(--mrs-border)',
                                  color: 'var(--mrs-text-secondary)',
                                }}
                              >
                                <CornerDownRight className="h-3 w-3 shrink-0" style={{ color: 'var(--mrs-primary)' }} />
                                <span className="truncate">{msg.replyToSnippet}</span>
                              </div>
                            )}

                            {/* Message Bubble */}
                            <div
                              className={`relative max-w-[85%] sm:max-w-md rounded-2xl px-4 py-2.5 border ${
                                isMine ? 'rounded-br-sm' : 'rounded-bl-sm'
                              }`}
                              style={{
                                backgroundColor: isDeletedEveryone
                                  ? 'var(--mrs-secondary-panel)'
                                  : isMine
                                  ? 'var(--mrs-outgoing-message)'
                                  : 'var(--mrs-incoming-message)',
                                color: isDeletedEveryone
                                  ? 'var(--mrs-text-muted)'
                                  : isMine
                                  ? 'var(--mrs-outgoing-text)'
                                  : 'var(--mrs-incoming-text)',
                                borderColor: isMine
                                  ? 'var(--mrs-border-strong)'
                                  : 'var(--mrs-border)',
                                borderStyle: isDeletedEveryone ? 'dashed' : 'solid',
                              }}
                            >
                              {/* Forwarded / Pinned Label */}
                              {(msg.forwarded || isPinnedMsg) && !isDeletedEveryone && (
                                <div
                                  className="flex items-center gap-2 text-[10px] font-semibold mb-1"
                                  style={{ color: 'var(--mrs-metadata)' }}
                                >
                                  {msg.forwarded && (
                                    <span className="inline-flex items-center gap-1">
                                      <Forward className="h-3 w-3" /> Forwarded
                                    </span>
                                  )}
                                  {isPinnedMsg && (
                                    <span className="inline-flex items-center gap-1" style={{ color: 'var(--mrs-primary)' }}>
                                      <Pin className="h-3 w-3" /> Pinned
                                    </span>
                                  )}
                                </div>
                              )}

                              {msg.viewOnce && !isDeletedEveryone ? (
                                (() => {
                                  const alreadyViewed =
                                    Boolean(msg.viewedBy?.includes(currentUser.uid)) ||
                                    Boolean(locallyViewedOnceIds[msg.id]);
                                  if (isMine) {
                                    return (
                                      <div className="flex items-center gap-2 text-xs italic opacity-85">
                                        <Eye className="h-4 w-4 shrink-0" />
                                        <span>{t('viewOnceLabel')} sent</span>
                                      </div>
                                    );
                                  }
                                  if (alreadyViewed) {
                                    return (
                                      <div className="flex items-center gap-2 text-xs italic opacity-75">
                                        <EyeOff className="h-4 w-4 shrink-0" />
                                        <span>{t('viewOnceOpened')}</span>
                                      </div>
                                    );
                                  }
                                  return (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setViewOnceModalMsg(msg);
                                        setLocallyViewedOnceIds((prev) => ({ ...prev, [msg.id]: true }));
                                        if (currentConvId) {
                                          void markViewOnceOpened(currentConvId, msg.id, currentUser.uid);
                                        }
                                      }}
                                      className="flex items-center gap-2 rounded-xl border border-[var(--mrs-primary)]/40 bg-[var(--mrs-selected)] px-3 py-1.5 text-xs font-bold text-[var(--mrs-selected-text)] hover:opacity-90 transition"
                                    >
                                      <Eye className="h-4 w-4" />
                                      <span>{t('viewOnceLabel')} — Tap to View</span>
                                    </button>
                                  );
                                })()
                              ) : msg.isVoiceNote && !isDeletedEveryone ? (
                                <div className="py-1">
                                  <AudioPlayer
                                    audioSrc={msg.decryptedContent || ''}
                                    durationSecs={msg.voiceDurationSeconds || 0}
                                  />
                                </div>
                              ) : msg.mediaType === 'image' &&
                                !msg.hasAttachment &&
                                msg.decryptedContent?.startsWith('data:image/') &&
                                !isDeletedEveryone ? (
                                <img
                                  src={msg.decryptedContent}
                                  alt="Encrypted media"
                                  className="max-h-64 w-full rounded-xl object-contain border border-[var(--mrs-border)] bg-black/20"
                                />
                              ) : msg.hasAttachment && !isDeletedEveryone ? (
                                <div
                                  className="mb-1.5 rounded-xl border p-2.5"
                                  style={{
                                    backgroundColor: 'var(--mrs-secondary-panel)',
                                    borderColor: 'var(--mrs-border)',
                                  }}
                                >
                                  <div className="flex items-center gap-2">
                                    <FileText className="h-4 w-4 shrink-0" style={{ color: 'var(--mrs-primary)' }} />
                                    <div className="flex-1 min-w-0">
                                      <span className="font-mono text-xs font-bold truncate block">
                                        Encrypted File
                                      </span>
                                      <span className="text-[10px]" style={{ color: 'var(--mrs-text-secondary)' }}>
                                        Vault Item: {msg.attachmentId?.slice(0, 14)}
                                      </span>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => onOpenAttachmentModal(currentConvId!, activePeer)}
                                      className="rounded-lg px-2.5 py-1 text-[11px] font-bold"
                                      style={{
                                        backgroundColor: 'var(--mrs-primary)',
                                        color: '#FFFFFF',
                                      }}
                                    >
                                      Open
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <p className="mrs-msg-text whitespace-pre-wrap break-words">
                                  {renderHighlightedText(msg.decryptedContent || '')}
                                </p>
                              )}

                              {/* Meta Footer: Status, Time, Delivery Ticks */}
                              <div
                                className="mt-1.5 flex items-center justify-end gap-1.5 text-[10px]"
                                style={{ color: 'var(--mrs-metadata)' }}
                              >
                                {msg.isEdited && (
                                  <span style={{ color: 'var(--mrs-status-edited)' }}>(edited)</span>
                                )}
                                {isStarred && (
                                  <Star className="h-3 w-3" style={{ color: 'var(--mrs-warning)' }} />
                                )}
                                <Lock className="h-2.5 w-2.5" />
                                <span className="font-mono">{formatTime24(msg.timestamp)}</span>

                                {isMine && !isDeletedEveryone && (
                                  <span className="inline-flex items-center gap-1">
                                    {msg.status === 'failed' ? (
                                      <button
                                        type="button"
                                        onClick={() => handleRetryFailedMessage(msg)}
                                        className="inline-flex items-center gap-1 font-bold underline"
                                        style={{ color: 'var(--mrs-status-failed)' }}
                                        title="Message failed to send. Tap to retry."
                                      >
                                        <AlertCircle className="h-3 w-3" />
                                        Retry
                                      </button>
                                    ) : msg.status === 'sending' ? (
                                      <Clock
                                        className="h-3 w-3"
                                        style={{ color: 'var(--mrs-status-sending)' }}
                                        aria-label="Sending"
                                      />
                                    ) : msg.status === 'read' ? (
                                      <CheckCheck
                                        className="h-3.5 w-3.5"
                                        style={{ color: 'var(--mrs-status-read)' }}
                                        aria-label="Read"
                                      />
                                    ) : msg.status === 'delivered' ? (
                                      <CheckCheck
                                        className="h-3.5 w-3.5"
                                        style={{ color: 'var(--mrs-status-delivered)' }}
                                        aria-label="Delivered"
                                      />
                                    ) : (
                                      <Check
                                        className="h-3.5 w-3.5"
                                        style={{ color: 'var(--mrs-status-sent)' }}
                                        aria-label="Sent"
                                      />
                                    )}
                                  </span>
                                )}
                              </div>

                              {/* Reactions Badge */}
                              {msg.reactions && Object.keys(msg.reactions).length > 0 && (
                                <div
                                  className="absolute -bottom-2.5 right-2 flex items-center gap-1 rounded-lg border px-2 py-0.5 shadow-sm"
                                  style={{
                                    backgroundColor: 'var(--mrs-surface)',
                                    borderColor: 'var(--mrs-border-strong)',
                                  }}
                                >
                                  {Array.from(new Set(Object.values(msg.reactions))).map((emoji) => (
                                    <span key={emoji} className="text-xs">
                                      {emoji}
                                    </span>
                                  ))}
                                  <span
                                    className="text-[10px] font-mono"
                                    style={{ color: 'var(--mrs-text-secondary)' }}
                                  >
                                    {Object.keys(msg.reactions).length}
                                  </span>
                                </div>
                              )}

                              {/* Floating Hover Action Toolbar */}
                              {!isDeletedEveryone && msg.status !== 'sending' && msg.status !== 'failed' && (
                                <div
                                  className={`absolute -top-3.5 opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1 rounded-xl border px-1.5 py-0.5 shadow-md z-10 ${
                                    isMine ? 'right-0' : 'left-0'
                                  }`}
                                  style={{
                                    backgroundColor: 'var(--mrs-surface)',
                                    borderColor: 'var(--mrs-border-strong)',
                                  }}
                                >
                                  {REACTION_EMOJIS.map((emoji) => (
                                    <button
                                      key={emoji}
                                      type="button"
                                      onClick={() => handleReaction(msg.id, emoji)}
                                      className="rounded p-0.5 text-xs hover:scale-125 transition-transform"
                                      title={`React ${emoji}`}
                                    >
                                      {emoji}
                                    </button>
                                  ))}

                                  <div className="h-3 w-px mx-0.5" style={{ backgroundColor: 'var(--mrs-border)' }} />

                                  <button
                                    type="button"
                                    onClick={() => setReplyingTo(msg)}
                                    className="rounded p-1"
                                    style={{ color: 'var(--mrs-text-secondary)' }}
                                    title="Reply"
                                  >
                                    <CornerDownRight className="h-3 w-3" />
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => handleToggleStar(msg.id)}
                                    className="rounded p-1"
                                    style={{
                                      color: isStarred ? 'var(--mrs-warning)' : 'var(--mrs-text-secondary)',
                                    }}
                                    title={isStarred ? 'Unstar' : 'Star'}
                                  >
                                    <Star className="h-3 w-3" />
                                  </button>

                                  {isMine && !msg.isVoiceNote && !msg.hasAttachment && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingMessage(msg);
                                        setInputText(msg.decryptedContent || '');
                                      }}
                                      className="rounded p-1"
                                      style={{ color: 'var(--mrs-primary)' }}
                                      title="Edit"
                                    >
                                      <Edit2 className="h-3 w-3" />
                                    </button>
                                  )}

                                  <div className="relative">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setActiveMessageMenuId(
                                          activeMessageMenuId === msg.id ? null : msg.id
                                        )
                                      }
                                      className="rounded p-1"
                                      style={{ color: 'var(--mrs-text-secondary)' }}
                                      title="More actions"
                                    >
                                      <MoreVertical className="h-3 w-3" />
                                    </button>

                                    {activeMessageMenuId === msg.id && (
                                      <div
                                        className="absolute right-0 top-6 z-40 w-40 rounded-xl border p-1 shadow-xl text-xs"
                                        style={{
                                          backgroundColor: 'var(--mrs-surface)',
                                          borderColor: 'var(--mrs-border-strong)',
                                        }}
                                      >
                                        <button
                                          type="button"
                                          onClick={() => handleTogglePinMessage(msg)}
                                          className="w-full text-left px-2.5 py-1.5 rounded flex items-center gap-2"
                                          style={{ color: 'var(--mrs-text)' }}
                                        >
                                          <Pin className="h-3.5 w-3.5" />
                                          <span>{isPinnedMsg ? 'Unpin' : 'Pin message'}</span>
                                        </button>
                                        {!msg.hasAttachment && (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setForwardingMessage(msg);
                                              setActiveMessageMenuId(null);
                                            }}
                                            className="w-full text-left px-2.5 py-1.5 rounded flex items-center gap-2"
                                            style={{ color: 'var(--mrs-text)' }}
                                          >
                                            <Forward className="h-3.5 w-3.5" />
                                            <span>Forward</span>
                                          </button>
                                        )}
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setInfoMessage(msg);
                                            setActiveMessageMenuId(null);
                                          }}
                                          className="w-full text-left px-2.5 py-1.5 rounded flex items-center gap-2"
                                          style={{ color: 'var(--mrs-text)' }}
                                        >
                                          <Info className="h-3.5 w-3.5" />
                                          <span>Message info</span>
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleDeleteForMe(msg.id)}
                                          className="w-full text-left px-2.5 py-1.5 rounded"
                                          style={{ color: 'var(--mrs-text-secondary)' }}
                                        >
                                          Delete for me
                                        </button>
                                        {isMine && (
                                          <button
                                            type="button"
                                            onClick={() => handleDeleteForEveryone(msg.id)}
                                            className="w-full text-left px-2.5 py-1.5 rounded font-semibold"
                                            style={{ color: 'var(--mrs-danger)' }}
                                          >
                                            Delete for everyone
                                          </button>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>
                        </React.Fragment>
                      );
                    })
                  )}
                  <div ref={messagesEndRef} />
                </div>

                {showScrollToBottom && (
                  <button
                    type="button"
                    onClick={() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })}
                    className="absolute bottom-20 right-4 z-20 flex h-9 w-9 items-center justify-center rounded-full border border-[var(--mrs-border-strong)] bg-[var(--mrs-surface)] text-[var(--mrs-text)] shadow-lg hover:bg-[var(--mrs-hover)] transition"
                    title="Scroll to latest messages"
                    aria-label="Scroll to bottom"
                  >
                    <ArrowDown className="h-4 w-4" />
                  </button>
                )}

                {/* Inline Error Banner */}
                {inlineError && (
                  <div
                    className="flex items-center justify-between border-t px-4 py-2 text-xs font-medium"
                    style={{
                      backgroundColor: 'var(--mrs-error-bg)',
                      borderColor: 'var(--mrs-border)',
                      color: 'var(--mrs-error-text)',
                    }}
                  >
                    <div className="flex items-center gap-2">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      <span>{inlineError}</span>
                    </div>
                    <button type="button" onClick={() => setInlineError(null)}>
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                {/* Replying Banner */}
                {replyingTo && (
                  <div
                    className="flex items-center justify-between border-t px-4 py-2 text-xs"
                    style={{
                      backgroundColor: 'var(--mrs-secondary-panel)',
                      borderColor: 'var(--mrs-border)',
                      color: 'var(--mrs-selected-text)',
                    }}
                  >
                    <div className="flex items-center gap-2 truncate">
                      <CornerDownRight className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">
                        Replying to: {replyingTo.decryptedContent?.slice(0, 60)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReplyingTo(null)}
                      style={{ color: 'var(--mrs-text-muted)' }}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                {/* Editing Banner */}
                {editingMessage && (
                  <div
                    className="flex items-center justify-between border-t px-4 py-2 text-xs"
                    style={{
                      backgroundColor: 'var(--mrs-warning-bg)',
                      borderColor: 'var(--mrs-border)',
                      color: 'var(--mrs-warning-text)',
                    }}
                  >
                    <div className="flex items-center gap-2 truncate">
                      <Edit2 className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">
                        Editing: {editingMessage.decryptedContent?.slice(0, 60)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingMessage(null);
                        setInputText('');
                      }}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                {/* Composer / Blocked / Voice Recording Bar */}
                {isPeerBlocked ? (
                  <div
                    className="flex items-center justify-between border-t px-4 py-3 text-xs"
                    style={{
                      backgroundColor: 'var(--mrs-surface)',
                      borderColor: 'var(--mrs-border)',
                    }}
                  >
                    <span style={{ color: 'var(--mrs-text-secondary)' }}>
                      You blocked {activePeer.mrsId}. Unblock to resume encrypted messaging.
                    </span>
                    <button
                      type="button"
                      onClick={handleToggleBlockPeer}
                      className="rounded-lg px-3 py-1.5 text-xs font-bold"
                      style={{
                        backgroundColor: 'var(--mrs-primary)',
                        color: '#FFFFFF',
                      }}
                    >
                      Unblock
                    </button>
                  </div>
                ) : isRecordingVoice ? (
                  <div
                    className="flex items-center justify-between border-t p-3"
                    style={{
                      backgroundColor: 'var(--mrs-error-bg)',
                      borderColor: 'var(--mrs-border)',
                    }}
                  >
                    <div className="flex items-center gap-3">
                      <Mic className="h-4 w-4" style={{ color: 'var(--mrs-danger)' }} />
                      <span className="font-mono text-sm font-bold" style={{ color: 'var(--mrs-error-text)' }}>
                        Recording {Math.floor(voiceDuration / 60)}:
                        {String(voiceDuration % 60).padStart(2, '0')}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={cancelVoiceRecording}
                        className="rounded-lg border px-3 py-1.5 text-xs font-semibold"
                        style={{
                          backgroundColor: 'var(--mrs-surface)',
                          color: 'var(--mrs-text)',
                          borderColor: 'var(--mrs-border-strong)',
                        }}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={sendVoiceNote}
                        className="flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold"
                        style={{
                          backgroundColor: 'var(--mrs-primary)',
                          color: '#FFFFFF',
                        }}
                      >
                        <Send className="h-3.5 w-3.5" />
                        Send Voice
                      </button>
                    </div>
                  </div>
                ) : (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      submitMessage();
                    }}
                    className="relative flex items-end gap-1.5 sm:gap-2 border-t p-2.5 sm:p-3"
                    style={{
                      backgroundColor: 'var(--mrs-surface)',
                      borderColor: 'var(--mrs-border)',
                    }}
                  >
                    <input
                      ref={photoInputRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={handleQuickPhotoSelect}
                      className="hidden"
                    />

                    <button
                      type="button"
                      onClick={() => setShowEmojiPicker(!showEmojiPicker)}
                      className="rounded-lg p-2 transition shrink-0"
                      style={{ color: 'var(--mrs-text-secondary)' }}
                      title="Emoji"
                    >
                      <Smile className="h-5 w-5" />
                    </button>

                    {showEmojiPicker && (
                      <div
                        className="absolute bottom-14 left-3 z-30 flex flex-wrap gap-1 rounded-2xl border p-2.5 shadow-xl w-60"
                        style={{
                          backgroundColor: 'var(--mrs-surface)',
                          borderColor: 'var(--mrs-border-strong)',
                        }}
                      >
                        {COMMON_EMOJIS.map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => {
                              setInputText((prev) => prev + emoji);
                              setShowEmojiPicker(false);
                            }}
                            className="text-lg p-1 hover:scale-125 transition-transform"
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => currentConvId && onOpenAttachmentModal(currentConvId, activePeer)}
                      className="rounded-lg p-2 transition shrink-0"
                      style={{ color: 'var(--mrs-text-secondary)' }}
                      title="Attach Encrypted File"
                    >
                      <Paperclip className="h-5 w-5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => photoInputRef.current?.click()}
                      className="rounded-lg p-2 transition shrink-0"
                      style={{ color: 'var(--mrs-text-secondary)' }}
                      title="Send Compressed Encrypted Photo (<300 KB)"
                    >
                      <Camera className="h-5 w-5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setIsViewOnceComposer((prev) => !prev)}
                      className="rounded-lg p-2 transition shrink-0"
                      style={{
                        backgroundColor: isViewOnceComposer ? 'var(--mrs-selected)' : 'transparent',
                        color: isViewOnceComposer ? 'var(--mrs-primary)' : 'var(--mrs-text-secondary)',
                      }}
                      title={isViewOnceComposer ? 'View-Once Active' : 'Toggle View-Once'}
                    >
                      <Eye className="h-5 w-5" />
                    </button>

                    <textarea
                      ref={textareaRef}
                      rows={1}
                      value={inputText}
                      onChange={handleInputChange}
                      onKeyDown={handleComposerKeyDown}
                      placeholder={
                        isViewOnceComposer
                          ? 'Type a View-Once encrypted message...'
                          : 'Type an encrypted message (Enter to send, Shift+Enter for new line)...'
                      }
                      disabled={isSending}
                      className="flex-1 rounded-xl border px-3.5 py-2 text-xs resize-none focus:outline-none max-h-[120px]"
                      style={{
                        backgroundColor: 'var(--mrs-input-bg)',
                        color: 'var(--mrs-input-text)',
                        borderColor: isViewOnceComposer ? 'var(--mrs-primary)' : 'var(--mrs-input-border)',
                      }}
                    />

                    {inputText.trim() ? (
                      <button
                        type="submit"
                        disabled={isSending}
                        className="flex h-9 w-9 items-center justify-center rounded-xl transition disabled:opacity-40 shrink-0"
                        style={{
                          backgroundColor: 'var(--mrs-primary)',
                          color: '#FFFFFF',
                        }}
                        title="Send Message"
                      >
                        <Send className="h-4 w-4" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={startVoiceRecording}
                        className="flex h-9 w-9 items-center justify-center rounded-xl border transition shrink-0"
                        style={{
                          backgroundColor: 'var(--mrs-secondary-btn-bg)',
                          borderColor: 'var(--mrs-secondary-btn-border)',
                          color: 'var(--mrs-primary)',
                        }}
                        title="Record Voice Note"
                      >
                        <Mic className="h-4 w-4" />
                      </button>
                    )}
                  </form>
                )}
                </>
                )}
              </div>

              {/* Right Contextual Contact Info Panel */}
              {showContactInfo && (
                <div
                  className="fixed inset-y-0 right-0 z-40 w-full sm:w-88 md:w-96 lg:relative lg:inset-auto lg:z-10 border-l flex flex-col h-full shadow-xl overflow-y-auto"
                  style={{
                    backgroundColor: 'var(--mrs-surface)',
                    borderColor: 'var(--mrs-border)',
                  }}
                >
                  <div
                    className="flex items-center justify-between border-b px-4 py-3 sticky top-0 z-10"
                    style={{
                      backgroundColor: 'var(--mrs-surface)',
                      borderColor: 'var(--mrs-border)',
                    }}
                  >
                    <div className="flex items-center gap-2">
                      <Info className="h-4 w-4" style={{ color: 'var(--mrs-primary)' }} />
                      <h3 className="font-mono text-sm font-bold">Contact Info</h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowContactInfo(false)}
                      className="rounded-lg p-1.5"
                      style={{ color: 'var(--mrs-text-secondary)' }}
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="p-4 space-y-4">
                    {/* Profile Summary Card */}
                    <div
                      className="flex flex-col items-center text-center p-4 rounded-2xl border"
                      style={{
                        backgroundColor: 'var(--mrs-secondary-panel)',
                        borderColor: 'var(--mrs-border)',
                      }}
                    >
                      <div
                        className="relative mb-3 flex h-18 w-18 items-center justify-center rounded-2xl border font-mono text-lg font-bold"
                        style={{
                          backgroundColor: 'var(--mrs-selected)',
                          borderColor: 'var(--mrs-border-strong)',
                          color: 'var(--mrs-selected-text)',
                        }}
                      >
                        {activePeer.mrsId.slice(0, 6)}
                        <span
                          className="absolute -bottom-1 -right-1 h-4 w-4 rounded-full border-2"
                          style={{
                            borderColor: 'var(--mrs-secondary-panel)',
                            backgroundColor:
                              activePeer.status === 'online'
                                ? 'var(--mrs-online)'
                                : activePeer.status === 'away'
                                ? 'var(--mrs-away)'
                                : 'var(--mrs-offline)',
                          }}
                        />
                      </div>

                      {editingAlias ? (
                        <div className="flex items-center gap-1.5 w-full mt-1">
                          <input
                            type="text"
                            value={aliasInput}
                            onChange={(e) => setAliasInput(e.target.value)}
                            placeholder="Custom nickname"
                            className="flex-1 rounded-lg border px-2.5 py-1 text-xs"
                            style={{
                              backgroundColor: 'var(--mrs-input-bg)',
                              color: 'var(--mrs-input-text)',
                              borderColor: 'var(--mrs-input-border)',
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveAlias(activePeer.mrsId)}
                            className="rounded-lg px-2.5 py-1 text-xs font-bold"
                            style={{ backgroundColor: 'var(--mrs-primary)', color: '#FFFFFF' }}
                          >
                            Save
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <h4 className="text-base font-bold">{getPeerDisplayLabel(activePeer)}</h4>
                          <button
                            type="button"
                            onClick={() => {
                              setAliasInput(aliases[activePeer.mrsId] || '');
                              setEditingAlias(true);
                            }}
                            style={{ color: 'var(--mrs-text-muted)' }}
                            title="Set local contact nickname"
                          >
                            <UserPen className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}

                      <span className="font-mono text-xs mt-0.5" style={{ color: 'var(--mrs-text-secondary)' }}>
                        {activePeer.mrsId}
                      </span>

                      <div
                        className="flex items-center justify-center gap-4 mt-4 w-full pt-3 border-t"
                        style={{ borderColor: 'var(--mrs-border)' }}
                      >
                        <button
                          type="button"
                          onClick={() => onInitiateCall(activePeer, 'audio')}
                          className="flex flex-col items-center gap-1 text-xs"
                        >
                          <div
                            className="flex h-10 w-10 items-center justify-center rounded-xl border"
                            style={{
                              backgroundColor: 'var(--mrs-surface)',
                              borderColor: 'var(--mrs-border-strong)',
                              color: 'var(--mrs-call-accept)',
                            }}
                          >
                            <Phone className="h-4 w-4" />
                          </div>
                          <span className="text-[11px]" style={{ color: 'var(--mrs-text-secondary)' }}>
                            Audio
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onInitiateCall(activePeer, 'video')}
                          className="flex flex-col items-center gap-1 text-xs"
                        >
                          <div
                            className="flex h-10 w-10 items-center justify-center rounded-xl border"
                            style={{
                              backgroundColor: 'var(--mrs-surface)',
                              borderColor: 'var(--mrs-border-strong)',
                              color: 'var(--mrs-primary)',
                            }}
                          >
                            <Video className="h-4 w-4" />
                          </div>
                          <span className="text-[11px]" style={{ color: 'var(--mrs-text-secondary)' }}>
                            Video
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setShowContactInfo(false);
                            setIsSearching(true);
                          }}
                          className="flex flex-col items-center gap-1 text-xs"
                        >
                          <div
                            className="flex h-10 w-10 items-center justify-center rounded-xl border"
                            style={{
                              backgroundColor: 'var(--mrs-surface)',
                              borderColor: 'var(--mrs-border-strong)',
                              color: 'var(--mrs-text-secondary)',
                            }}
                          >
                            <Search className="h-4 w-4" />
                          </div>
                          <span className="text-[11px]" style={{ color: 'var(--mrs-text-secondary)' }}>
                            Search
                          </span>
                        </button>
                      </div>
                    </div>

                    {/* Identifiers */}
                    <div
                      className="rounded-2xl border p-3 space-y-2"
                      style={{
                        backgroundColor: 'var(--mrs-secondary-panel)',
                        borderColor: 'var(--mrs-border)',
                      }}
                    >
                      <div
                        className="flex items-center justify-between p-2 rounded-xl border"
                        style={{
                          backgroundColor: 'var(--mrs-surface)',
                          borderColor: 'var(--mrs-border)',
                        }}
                      >
                        <div>
                          <span className="text-[10px] block" style={{ color: 'var(--mrs-text-muted)' }}>
                            M R S ID
                          </span>
                          <span className="font-mono text-xs font-bold">{activePeer.mrsId}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopyText(activePeer.mrsId, 'mrsId')}
                          style={{ color: 'var(--mrs-text-secondary)' }}
                        >
                          {copiedField === 'mrsId' ? (
                            <CheckCircle2 className="h-4 w-4" style={{ color: 'var(--mrs-success)' }} />
                          ) : (
                            <Copy className="h-4 w-4" />
                          )}
                        </button>
                      </div>

                      <div
                        className="p-2 rounded-xl border"
                        style={{
                          backgroundColor: 'var(--mrs-surface)',
                          borderColor: 'var(--mrs-border)',
                        }}
                      >
                        <span className="text-[10px] block" style={{ color: 'var(--mrs-text-muted)' }}>
                          About / Status
                        </span>
                        <p className="text-xs mt-0.5">
                          {activePeer.statusMessage || 'Available on M R S Private Network'}
                        </p>
                      </div>
                    </div>

                    {/* E2EE Verification */}
                    <div
                      className="rounded-2xl border p-3 space-y-2"
                      style={{
                        backgroundColor: 'var(--mrs-secondary-panel)',
                        borderColor: 'var(--mrs-border)',
                      }}
                    >
                      <div className="flex items-center gap-2">
                        <ShieldCheck className="h-4 w-4" style={{ color: 'var(--mrs-primary)' }} />
                        <h5 className="font-mono text-xs font-bold">Encryption & Safety Number</h5>
                      </div>
                      <div
                        className="rounded-xl p-2 border font-mono text-[10px] break-all"
                        style={{
                          backgroundColor: 'var(--mrs-surface)',
                          borderColor: 'var(--mrs-border)',
                          color: 'var(--mrs-text-secondary)',
                        }}
                      >
                        {activePeer.keyFingerprint || 'ECDH P-256 Authenticated Channel'}
                      </div>
                      <button
                        type="button"
                        onClick={() => onVerifySafetyNumber(activePeer)}
                        className="w-full flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition"
                        style={{
                          backgroundColor: 'var(--mrs-primary)',
                          color: '#FFFFFF',
                        }}
                      >
                        <Shield className="h-3.5 w-3.5" />
                        Verify Safety Number
                      </button>
                    </div>

                    {/* Shared Media & Vault */}
                    <div
                      className="rounded-2xl border p-3 space-y-2.5"
                      style={{
                        backgroundColor: 'var(--mrs-secondary-panel)',
                        borderColor: 'var(--mrs-border)',
                      }}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <Folder className="h-4 w-4" style={{ color: 'var(--mrs-primary)' }} />
                          <span className="font-mono text-xs font-bold">Shared Vault</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => currentConvId && onOpenAttachmentModal(currentConvId, activePeer)}
                          className="text-[11px] font-bold hover:underline"
                          style={{ color: 'var(--mrs-primary)' }}
                        >
                          Open Vault
                        </button>
                      </div>
                      <p className="text-[11px]" style={{ color: 'var(--mrs-text-secondary)' }}>
                        {decryptedMessages.filter((m) => m.hasAttachment || m.isVoiceNote).length} encrypted attachment(s) or voice note(s).
                      </p>
                    </div>

                    {/* Persisted Conversation Actions */}
                    <div
                      className="rounded-2xl border p-2 space-y-1 text-xs"
                      style={{
                        backgroundColor: 'var(--mrs-secondary-panel)',
                        borderColor: 'var(--mrs-border)',
                      }}
                    >
                      {currentConversation && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleToggleMuteConversation(currentConversation)}
                            className="w-full flex items-center justify-between p-2.5 rounded-xl"
                            style={{ color: 'var(--mrs-text)' }}
                          >
                            <div className="flex items-center gap-2.5">
                              {currentMuted ? (
                                <BellOff className="h-4 w-4" style={{ color: 'var(--mrs-warning)' }} />
                              ) : (
                                <Bell className="h-4 w-4" style={{ color: 'var(--mrs-text-secondary)' }} />
                              )}
                              <span>Mute Notifications</span>
                            </div>
                            <span className="text-[11px] font-mono" style={{ color: 'var(--mrs-text-secondary)' }}>
                              {currentMuted ? 'Muted' : 'Active'}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleMarkConvUnread(currentConversation)}
                            className="w-full flex items-center gap-2.5 p-2.5 rounded-xl"
                            style={{ color: 'var(--mrs-text)' }}
                          >
                            <MailOpen className="h-4 w-4" style={{ color: 'var(--mrs-text-secondary)' }} />
                            <span>
                              {currentConversation.unreadMarkBy?.includes(currentUser.uid)
                                ? 'Unmark Unread Flag'
                                : 'Mark as Unread'}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleToggleArchiveConversation(currentConversation)}
                            className="w-full flex items-center gap-2.5 p-2.5 rounded-xl"
                            style={{ color: 'var(--mrs-text)' }}
                          >
                            {currentArchived ? (
                              <ArchiveRestore className="h-4 w-4" style={{ color: 'var(--mrs-primary)' }} />
                            ) : (
                              <Archive className="h-4 w-4" style={{ color: 'var(--mrs-text-secondary)' }} />
                            )}
                            <span>{currentArchived ? 'Unarchive Chat' : 'Archive Chat'}</span>
                          </button>
                        </>
                      )}

                      {currentConvId && loadVaultConfig().pinEnabled && (
                        <button
                          type="button"
                          onClick={() => {
                            toggleChatPinLock(currentConvId);
                            setVaultVersion((v) => v + 1);
                          }}
                          data-vault-ver={vaultVersion}
                          className="w-full flex items-center justify-between p-2.5 rounded-xl font-semibold"
                          style={{ color: 'var(--mrs-primary)' }}
                        >
                          <div className="flex items-center gap-2.5">
                            <Lock className="h-4 w-4" />
                            <span>Secret Chat PIN Lock</span>
                          </div>
                          <span className="text-[11px] font-mono">
                            {loadVaultConfig().lockedChatIds.includes(currentConvId) ? 'Locked' : 'Off'}
                          </span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={handleToggleBlockPeer}
                        className="w-full flex items-center gap-2.5 p-2.5 rounded-xl font-semibold"
                        style={{ color: 'var(--mrs-warning-text)' }}
                      >
                        <Ban className="h-4 w-4" />
                        <span>{isPeerBlocked ? 'Unblock Contact' : 'Block Contact'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowClearConfirm(true)}
                        className="w-full flex items-center gap-2.5 p-2.5 rounded-xl font-semibold"
                        style={{ color: 'var(--mrs-danger)' }}
                      >
                        <Trash2 className="h-4 w-4" />
                        <span>Clear Messages</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowDeleteConvConfirm(true)}
                        className="w-full flex items-center gap-2.5 p-2.5 rounded-xl font-semibold"
                        style={{ color: 'var(--mrs-danger)' }}
                      >
                        <Trash2 className="h-4 w-4" />
                        <span>Delete & Archive Conversation</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </>
        ) : (
          /* Desktop Empty Welcome Screen (Solid M R S surfaces, zero large gradients) */
          <div className="flex flex-col items-center justify-center h-full text-center p-6 sm:p-12">
            <div
              className="mb-5 flex h-20 w-20 items-center justify-center rounded-2xl border"
              style={{
                backgroundColor: 'var(--mrs-surface)',
                borderColor: 'var(--mrs-border-strong)',
              }}
            >
              <img
                src="/mrs-logo/mrs-logo-symbol.png"
                alt="M R S"
                className="h-12 w-12 object-contain"
              />
            </div>

            <h2 className="font-mono text-2xl font-bold tracking-wider">M R S</h2>
            <p
              className="font-mono text-xs font-bold uppercase tracking-widest mt-1"
              style={{ color: 'var(--mrs-primary)' }}
            >
              Private Communication Network
            </p>
            <p className="text-xs max-w-md mt-3 leading-relaxed" style={{ color: 'var(--mrs-text-secondary)' }}>
              Send and receive end-to-end encrypted messages, voice notes, files, and peer-to-peer WebRTC calls.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-lg mt-6 w-full text-left">
              <div
                className="p-3 rounded-xl border"
                style={{
                  backgroundColor: 'var(--mrs-surface)',
                  borderColor: 'var(--mrs-border)',
                }}
              >
                <div className="flex items-center gap-1.5 font-mono text-xs font-bold mb-1" style={{ color: 'var(--mrs-primary)' }}>
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>E2EE Enclave</span>
                </div>
                <p className="text-[11px]" style={{ color: 'var(--mrs-text-secondary)' }}>
                  ECDH P-256 and AES-256-GCM browser cryptography.
                </p>
              </div>

              <div
                className="p-3 rounded-xl border"
                style={{
                  backgroundColor: 'var(--mrs-surface)',
                  borderColor: 'var(--mrs-border)',
                }}
              >
                <div className="flex items-center gap-1.5 font-mono text-xs font-bold mb-1" style={{ color: 'var(--mrs-primary)' }}>
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>Exact ID Lookup</span>
                </div>
                <p className="text-[11px]" style={{ color: 'var(--mrs-text-secondary)' }}>
                  Exact M R S ID and Secret Code discovery without suggestions.
                </p>
              </div>

              <div
                className="p-3 rounded-xl border"
                style={{
                  backgroundColor: 'var(--mrs-surface)',
                  borderColor: 'var(--mrs-border)',
                }}
              >
                <div className="flex items-center gap-1.5 font-mono text-xs font-bold mb-1" style={{ color: 'var(--mrs-success)' }}>
                  <Lock className="h-3.5 w-3.5" />
                  <span>Real State</span>
                </div>
                <p className="text-[11px]" style={{ color: 'var(--mrs-text-secondary)' }}>
                  Verified delivery receipts and hardware media channels.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setNewChatError(null);
                setShowNewChatModal(true);
              }}
              className="mt-7 inline-flex items-center gap-2 rounded-xl px-6 py-3 text-xs font-bold transition"
              style={{
                backgroundColor: 'var(--mrs-primary)',
                color: '#FFFFFF',
              }}
            >
              <MessageSquarePlus className="h-4 w-4" />
              Start New Secure Chat
            </button>
          </div>
        )}
      </div>

      {/* ================= CLEAR MESSAGES MODAL ================= */}
      {showClearConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div
            className="w-full max-w-sm rounded-2xl border p-5 shadow-xl text-center space-y-3"
            style={{
              backgroundColor: 'var(--mrs-surface)',
              borderColor: 'var(--mrs-border-strong)',
            }}
          >
            <h4 className="font-mono text-sm font-bold">Clear Chat Messages?</h4>
            <p className="text-xs" style={{ color: 'var(--mrs-text-secondary)' }}>
              Removes messages in this conversation for your account. This cannot be undone.
            </p>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowClearConfirm(false)}
                className="flex-1 rounded-xl border py-2 text-xs font-bold"
                style={{
                  backgroundColor: 'var(--mrs-secondary-btn-bg)',
                  color: 'var(--mrs-secondary-btn-text)',
                  borderColor: 'var(--mrs-secondary-btn-border)',
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (currentConvId) {
                    await clearConversationMessages(currentConvId, currentUser.uid);
                  }
                  setShowClearConfirm(false);
                }}
                className="flex-1 rounded-xl py-2 text-xs font-bold"
                style={{ backgroundColor: 'var(--mrs-danger)', color: '#FFFFFF' }}
              >
                Clear All
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= DELETE CONVERSATION MODAL ================= */}
      {showDeleteConvConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div
            className="w-full max-w-sm rounded-2xl border p-5 shadow-xl text-center space-y-3"
            style={{
              backgroundColor: 'var(--mrs-surface)',
              borderColor: 'var(--mrs-border-strong)',
            }}
          >
            <h4 className="font-mono text-sm font-bold">Delete & Archive Conversation?</h4>
            <p className="text-xs" style={{ color: 'var(--mrs-text-secondary)' }}>
              Clears all message history for your account and archives this thread.
            </p>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowDeleteConvConfirm(false)}
                className="flex-1 rounded-xl border py-2 text-xs font-bold"
                style={{
                  backgroundColor: 'var(--mrs-secondary-btn-bg)',
                  color: 'var(--mrs-secondary-btn-text)',
                  borderColor: 'var(--mrs-secondary-btn-border)',
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (currentConvId) {
                    await deleteEntireConversation(currentConvId, currentUser.uid);
                  }
                  setShowDeleteConvConfirm(false);
                  setShowContactInfo(false);
                  onSelectPeer(null);
                }}
                className="flex-1 rounded-xl py-2 text-xs font-bold"
                style={{ backgroundColor: 'var(--mrs-danger)', color: '#FFFFFF' }}
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= MESSAGE INFO MODAL ================= */}
      {infoMessage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div
            className="w-full max-w-sm rounded-2xl border p-5 shadow-xl space-y-3 text-xs"
            style={{
              backgroundColor: 'var(--mrs-surface)',
              borderColor: 'var(--mrs-border-strong)',
            }}
          >
            <div className="flex items-center justify-between">
              <h4 className="font-mono text-sm font-bold">Message Information</h4>
              <button type="button" onClick={() => setInfoMessage(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div
              className="rounded-xl border p-3 space-y-2"
              style={{
                backgroundColor: 'var(--mrs-secondary-panel)',
                borderColor: 'var(--mrs-border)',
              }}
            >
              <div className="flex justify-between">
                <span style={{ color: 'var(--mrs-text-secondary)' }}>Status:</span>
                <span className="font-mono font-bold uppercase">{infoMessage.status}</span>
              </div>
              <div className="flex justify-between">
                <span style={{ color: 'var(--mrs-text-secondary)' }}>Sent:</span>
                <span className="font-mono">{formatDateTime24(infoMessage.timestamp)}</span>
              </div>
              <div className="flex justify-between">
                <span style={{ color: 'var(--mrs-text-secondary)' }}>Delivered:</span>
                <span className="font-mono">{formatDateTime24(infoMessage.deliveredAt)}</span>
              </div>
              <div className="flex justify-between">
                <span style={{ color: 'var(--mrs-text-secondary)' }}>Read:</span>
                <span className="font-mono">{formatDateTime24(infoMessage.readAt)}</span>
              </div>
              {infoMessage.keyFingerprint && (
                <div className="pt-1 border-t" style={{ borderColor: 'var(--mrs-border)' }}>
                  <span className="block mb-0.5" style={{ color: 'var(--mrs-text-secondary)' }}>
                    Sender Key Fingerprint:
                  </span>
                  <span className="font-mono text-[10px] break-all">{infoMessage.keyFingerprint}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================= FORWARD MESSAGE MODAL ================= */}
      {forwardingMessage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div
            className="w-full max-w-sm rounded-2xl border p-4 shadow-xl space-y-3"
            style={{
              backgroundColor: 'var(--mrs-surface)',
              borderColor: 'var(--mrs-border-strong)',
            }}
          >
            <div className="flex items-center justify-between">
              <h4 className="font-mono text-sm font-bold">Forward to Verified Contact</h4>
              <button type="button" onClick={() => setForwardingMessage(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-64 overflow-y-auto space-y-1.5">
              {verifiedContacts.length === 0 ? (
                <p className="text-xs py-4 text-center" style={{ color: 'var(--mrs-text-muted)' }}>
                  No verified contacts available to forward to.
                </p>
              ) : (
                verifiedContacts.map((peer) => (
                  <button
                    key={peer.mrsId}
                    type="button"
                    onClick={() => handleForwardToPeer(peer)}
                    className="w-full flex items-center justify-between p-2.5 rounded-xl border text-left transition"
                    style={{
                      backgroundColor: 'var(--mrs-secondary-panel)',
                      borderColor: 'var(--mrs-border)',
                    }}
                  >
                    <div>
                      <span className="text-xs font-bold block">{getPeerDisplayLabel(peer)}</span>
                      <span className="font-mono text-[10px]" style={{ color: 'var(--mrs-text-secondary)' }}>
                        {peer.mrsId}
                      </span>
                    </div>
                    <Forward className="h-4 w-4" style={{ color: 'var(--mrs-primary)' }} />
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================= NEW CHAT MODAL (EXACT LOOKUP, ZERO SUGGESTIONS) ================= */}
      {showNewChatModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div
            className="relative w-full max-w-md rounded-2xl border shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
            style={{
              backgroundColor: 'var(--mrs-surface)',
              borderColor: 'var(--mrs-border-strong)',
            }}
          >
            <div
              className="flex items-center justify-between border-b px-4 py-3"
              style={{ borderColor: 'var(--mrs-border)' }}
            >
              <div className="flex items-center gap-2">
                <MessageSquarePlus className="h-4 w-4" style={{ color: 'var(--mrs-primary)' }} />
                <div>
                  <h3 className="font-mono text-sm font-bold">New Secure Chat</h3>
                  <p className="text-[11px]" style={{ color: 'var(--mrs-text-secondary)' }}>
                    Select a contact or enter an exact M R S ID / Secret Code
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowNewChatModal(false);
                  setNewChatSearch('');
                  setNewChatError(null);
                }}
                className="rounded-lg p-1.5"
                style={{ color: 'var(--mrs-text-secondary)' }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Exact Lookup Form */}
            <form
              onSubmit={handleExactNewChatLookup}
              className="p-3 border-b space-y-2"
              style={{ borderColor: 'var(--mrs-border)' }}
            >
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search
                    className="absolute left-3 top-2.5 h-3.5 w-3.5"
                    style={{ color: 'var(--mrs-text-muted)' }}
                  />
                  <input
                    type="text"
                    value={newChatSearch}
                    onChange={(e) => {
                      setNewChatSearch(e.target.value);
                      if (newChatError) setNewChatError(null);
                    }}
                    placeholder="Exact M R S ID or Secret Code"
                    className="w-full rounded-xl border pl-8 pr-7 py-2 text-xs focus:outline-none font-mono"
                    style={{
                      backgroundColor: 'var(--mrs-input-bg)',
                      color: 'var(--mrs-input-text)',
                      borderColor: 'var(--mrs-input-border)',
                    }}
                    autoFocus
                  />
                  {newChatSearch && (
                    <button
                      type="button"
                      onClick={() => {
                        setNewChatSearch('');
                        setNewChatError(null);
                      }}
                      className="absolute right-2.5 top-2.5"
                      style={{ color: 'var(--mrs-text-muted)' }}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <button
                  type="submit"
                  disabled={isFindingPeer || !newChatSearch.trim()}
                  className="rounded-xl px-3.5 py-2 text-xs font-bold transition disabled:opacity-50 inline-flex items-center gap-1"
                  style={{
                    backgroundColor: 'var(--mrs-primary)',
                    color: '#FFFFFF',
                  }}
                >
                  {isFindingPeer && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Find</span>
                </button>
              </div>

              {newChatError && (
                <div
                  className="rounded-lg px-3 py-2 text-xs font-medium"
                  style={{
                    backgroundColor: 'var(--mrs-error-bg)',
                    color: 'var(--mrs-error-text)',
                  }}
                >
                  {newChatError}
                </div>
              )}
            </form>

            {/* Verified Contacts Only (never enumerates or suggests unknown IDs) */}
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              <div
                className="px-2 py-1 text-[10px] font-mono font-bold tracking-wider uppercase"
                style={{ color: 'var(--mrs-text-secondary)' }}
              >
                My Contacts ({newChatFilteredContacts.length})
              </div>

              {newChatFilteredContacts.length === 0 ? (
                <div className="p-4 text-center text-xs" style={{ color: 'var(--mrs-text-secondary)' }}>
                  <p>
                    {newChatSearch.trim()
                      ? 'Press Find to check whether this exact M R S ID or Secret Code exists.'
                      : 'No contacts added yet. Enter an exact M R S ID or Secret Code above and tap Find.'}
                  </p>
                </div>
              ) : (
                newChatFilteredContacts.map((user) => (
                  <div
                    key={user.mrsId}
                    onClick={() => handleStartChatWithUser(user)}
                    className="flex items-center justify-between p-2.5 rounded-xl cursor-pointer transition border"
                    style={{
                      backgroundColor: 'var(--mrs-secondary-panel)',
                      borderColor: 'var(--mrs-border)',
                    }}
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border font-mono text-xs font-bold"
                        style={{
                          backgroundColor: 'var(--mrs-surface)',
                          borderColor: 'var(--mrs-border-strong)',
                          color: 'var(--mrs-selected-text)',
                        }}
                      >
                        {user.displayName.slice(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <span className="text-xs font-bold block">{getPeerDisplayLabel(user)}</span>
                        <span className="font-mono text-[10px]" style={{ color: 'var(--mrs-text-secondary)' }}>
                          {user.mrsId}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleStartChatWithUser(user);
                      }}
                      className="rounded-lg px-2.5 py-1 text-xs font-bold"
                      style={{
                        backgroundColor: 'var(--mrs-primary)',
                        color: '#FFFFFF',
                      }}
                    >
                      Chat
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
      {/* ================= VIEW-ONCE MODAL ================= */}
      {viewOnceModalMsg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div
            className="w-full max-w-md rounded-2xl border p-5 shadow-2xl space-y-4"
            style={{
              backgroundColor: 'var(--mrs-surface)',
              borderColor: 'var(--mrs-border-strong)',
            }}
          >
            <div className="flex items-center justify-between border-b border-[var(--mrs-border)] pb-2">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--mrs-primary)]">
                <Eye className="h-4 w-4" />
                <span>{t('viewOnceLabel')}</span>
              </div>
              <button
                type="button"
                onClick={() => setViewOnceModalMsg(null)}
                className="rounded-lg p-1 text-[var(--mrs-text-secondary)] hover:bg-[var(--mrs-hover)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {viewOnceModalMsg.mediaType === 'image' &&
            viewOnceModalMsg.decryptedContent?.startsWith('data:image/') ? (
              <img
                src={viewOnceModalMsg.decryptedContent}
                alt="View once encrypted photo"
                className="max-h-96 w-full rounded-xl object-contain bg-black"
              />
            ) : (
              <p className="rounded-xl border border-[var(--mrs-border)] bg-[var(--mrs-secondary-panel)] p-4 text-sm whitespace-pre-wrap break-words">
                {viewOnceModalMsg.decryptedContent}
              </p>
            )}

            <button
              type="button"
              onClick={() => setViewOnceModalMsg(null)}
              className="w-full rounded-xl py-2.5 text-xs font-bold text-white"
              style={{ backgroundColor: 'var(--mrs-primary)' }}
            >
              Close & Clear From View
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

// Subcomponent: Real Voice Note Audio Player with 1x / 1.5x / 2x Playback Speed
interface AudioPlayerProps {
  audioSrc: string;
  durationSecs: number;
}

const AudioPlayer: React.FC<AudioPlayerProps> = ({ audioSrc, durationSecs }) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [playbackRate, setPlaybackRate] = useState<1 | 1.5 | 2>(1);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onTimeUpdate = () => setCurrentTime(audio.currentTime);
    const onEnded = () => {
      setIsPlaying(false);
      setCurrentTime(0);
    };

    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('ended', onEnded);

    return () => {
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('ended', onEnded);
    };
  }, []);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  const togglePlay = () => {
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
    } else {
      audioRef.current.playbackRate = playbackRate;
      audioRef.current.play().catch(() => {});
      setIsPlaying(true);
    }
  };

  const cycleSpeed = () => {
    setPlaybackRate((prev) => (prev === 1 ? 1.5 : prev === 1.5 ? 2 : 1));
  };

  const formatSecs = (s: number) => {
    const mins = Math.floor(s / 60);
    const secs = Math.floor(s % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const hasValidAudio = Boolean(
    audioSrc &&
      (audioSrc.startsWith('data:') || audioSrc.startsWith('blob:') || audioSrc.startsWith('http'))
  );

  return (
    <div className="flex items-center gap-2.5 w-64 py-1">
      {hasValidAudio && <audio ref={audioRef} src={audioSrc} preload="metadata" />}

      <button
        type="button"
        onClick={togglePlay}
        disabled={!hasValidAudio}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition disabled:opacity-40"
        style={{
          backgroundColor: 'var(--mrs-primary)',
          color: '#FFFFFF',
        }}
      >
        {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
      </button>

      <div className="flex-1">
        <div className="flex items-center gap-1 h-5">
          {[30, 70, 45, 90, 60, 80, 50, 75, 40, 85, 55, 65].map((h, i) => (
            <div
              key={i}
              className="w-1 rounded-full transition-all"
              style={{
                height: `${h * 0.2}px`,
                backgroundColor: isPlaying ? 'var(--mrs-primary)' : 'var(--mrs-border-strong)',
              }}
            />
          ))}
        </div>
        <div
          className="flex justify-between text-[10px] font-mono mt-0.5"
          style={{ color: 'var(--mrs-metadata)' }}
        >
          <span>{formatSecs(currentTime)}</span>
          <span>{formatSecs(durationSecs)}</span>
        </div>
      </div>

      <button
        type="button"
        onClick={cycleSpeed}
        className="rounded-lg border border-[var(--mrs-border)] bg-[var(--mrs-secondary-panel)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--mrs-text)] hover:bg-[var(--mrs-hover)] shrink-0"
        title="Playback speed (1x / 1.5x / 2x)"
      >
        {playbackRate}x
      </button>
    </div>
  );
};
