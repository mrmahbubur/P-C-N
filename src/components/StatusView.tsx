import React, { useState, useEffect, useRef, useMemo } from 'react';
import { MRSUser, StatusUpdate, ContactRequest } from '../types';
import {
  publishStatusUpdate,
  subscribeToStatuses,
  recordStatusView,
  deleteStatus,
  sendEncryptedMessage,
  getOrCreateConversation,
  subscribeToContactRequests,
  lookupExactPeer,
} from '../lib/firestore-service';
import { getConversationKey, encryptText } from '../crypto/e2ee';
import {
  Radio,
  Plus,
  Trash2,
  Eye,
  X,
  Send,
  Clock,
  Shield,
  Palette,
  Image as ImageIcon,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  AlertTriangle,
  Film,
  Type,
} from 'lucide-react';

interface StatusViewProps {
  currentUser: MRSUser;
  directory: MRSUser[];
  localPrivateKey: CryptoKey;
  onOpenDirectChat: (user: MRSUser) => void;
  onPeerResolved?: (peer: MRSUser) => void;
}

const BG_PALETTES = [
  { id: 'navy', label: 'Deep Navy', className: 'bg-[#101C35]' },
  { id: 'blue', label: 'Royal Blue', className: 'bg-[#1E40AF]' },
  { id: 'emerald', label: 'Forest Green', className: 'bg-[#166534]' },
  { id: 'slate', label: 'Charcoal', className: 'bg-[#1E293B]' },
  { id: 'amber', label: 'Warm Amber', className: 'bg-[#92400E]' },
  { id: 'crimson', label: 'Crimson', className: 'bg-[#991B1B]' },
];

const formatTime24 = (isoString: string) => {
  try {
    return new Date(isoString).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  } catch {
    return '';
  }
};

const formatRemaining24h = (expiresAtIso: string) => {
  const msLeft = Math.max(0, new Date(expiresAtIso).getTime() - Date.now());
  const hrs = Math.floor(msLeft / (1000 * 60 * 60));
  const mins = Math.floor((msLeft % (1000 * 60 * 60)) / (1000 * 60));
  if (hrs > 0) return `${hrs}h ${mins}m left`;
  return `${mins}m left`;
};

async function compressImageToDataUrl(file: File): Promise<{ dataUrl: string; mimeType: string }> {
  const bitmap = await createImageBitmap(file);
  const maxDim = 1080;
  let width = bitmap.width;
  let height = bitmap.height;
  if (width > maxDim || height > maxDim) {
    const scale = Math.min(maxDim / width, maxDim / height);
    width = Math.round(width * scale);
    height = Math.round(height * scale);
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Image processing context unavailable.');
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
  if (dataUrl.length > 650_000) {
    return { dataUrl: canvas.toDataURL('image/jpeg', 0.55), mimeType: 'image/jpeg' };
  }
  return { dataUrl, mimeType: 'image/jpeg' };
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read selected file.'));
    reader.readAsDataURL(file);
  });
}

export const StatusView: React.FC<StatusViewProps> = ({
  currentUser,
  directory,
  localPrivateKey,
  onOpenDirectChat,
  onPeerResolved,
}) => {
  const [statuses, setStatuses] = useState<StatusUpdate[]>([]);
  const [contactRequests, setContactRequests] = useState<ContactRequest[]>([]);
  const [showCreateModal, setShowCreateModal] = useState(false);

  const [statusMode, setStatusMode] = useState<'text' | 'media'>('text');
  const [statusText, setStatusText] = useState('');
  const [selectedBg, setSelectedBg] = useState(BG_PALETTES[0].className);
  const [mediaDataUrl, setMediaDataUrl] = useState<string | null>(null);
  const [mediaMime, setMediaMime] = useState<'image' | 'video' | null>(null);
  const [mediaFileMime, setMediaFileMime] = useState<string>('');
  const [createError, setCreateError] = useState<string | null>(null);

  const [statusAudience, setStatusAudience] = useState<'all_contacts' | 'selected' | 'excluded'>(
    currentUser.privacySettings?.statusAudience || 'all_contacts'
  );
  const [selectedPeerUids, setSelectedPeerUids] = useState<string[]>([]);
  const [isPublishing, setIsPublishing] = useState(false);

  // Interactive viewer state
  const [viewerQueue, setViewerQueue] = useState<StatusUpdate[]>([]);
  const [viewerIndex, setViewerIndex] = useState<number>(0);
  const [isPaused, setIsPaused] = useState(false);
  const [viewerProgress, setViewerProgress] = useState(0);
  const [replyText, setReplyText] = useState('');
  const [replyError, setReplyError] = useState<string | null>(null);
  const [isReplying, setIsReplying] = useState(false);

  const mediaInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const unsubscribe = subscribeToStatuses(currentUser.uid, (all) => {
      setStatuses(all);
    });
    return () => {
      unsubscribe?.();
    };
  }, [currentUser.uid]);

  useEffect(() => {
    const unsub = subscribeToContactRequests(currentUser, (reqs) => {
      setContactRequests(reqs);
    });
    return () => {
      unsub?.();
    };
  }, [currentUser]);

  const approvedContacts = useMemo(() => {
    const map = new Map<string, MRSUser>();
    contactRequests
      .filter((r) => r.status === 'accepted')
      .forEach((r) => {
        const isFromMe = r.fromUid === currentUser.uid || r.fromMrsId === currentUser.mrsId;
        const peerMrsId = isFromMe ? r.toMrsId : r.fromMrsId;
        const peerUid = isFromMe ? r.toUid : r.fromUid;
        const peerName = isFromMe
          ? ((r as unknown as { toDisplayName?: string }).toDisplayName || peerMrsId)
          : (r.fromDisplayName || peerMrsId);
        if (peerMrsId && peerMrsId !== currentUser.mrsId && peerMrsId !== 'MRS-ADMIN-01') {
          const match = directory.find((u) => u.mrsId === peerMrsId || (peerUid && u.uid === peerUid));
          map.set(
            peerMrsId,
            match || {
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
  }, [contactRequests, currentUser, directory]);

  const blockedMrsIds = currentUser.privacySettings?.blockedMrsIds || [];

  const myStatuses = statuses.filter(
    (s) => s.authorUid === currentUser.uid || s.authorMrsId === currentUser.mrsId
  );

  const contactStatuses = statuses.filter((s) => {
    if (s.authorUid === currentUser.uid || s.authorMrsId === currentUser.mrsId) return false;
    if (s.authorMrsId === 'MRS-ADMIN-01') return false;
    if (blockedMrsIds.includes(s.authorMrsId)) return false;

    if (s.audience === 'selected') {
      const allowed = s.allowedUids || [];
      if (!allowed.includes(currentUser.uid) && !allowed.includes(currentUser.mrsId)) return false;
    }
    if (s.audience === 'excluded') {
      const excluded = s.excludedUids || [];
      if (excluded.includes(currentUser.uid) || excluded.includes(currentUser.mrsId)) return false;
    }
    return true;
  });

  const viewingStatus = viewerQueue.length > 0 ? viewerQueue[viewerIndex] || null : null;

  // Auto-advance timer inside status viewer
  useEffect(() => {
    if (!viewingStatus || isPaused) return;
    setViewerProgress(0);
    const durationMs = viewingStatus.type === 'video' ? 12000 : 6000;
    const stepMs = 100;
    let elapsed = 0;

    const interval = window.setInterval(() => {
      elapsed += stepMs;
      const pct = Math.min(100, (elapsed / durationMs) * 100);
      setViewerProgress(pct);
      if (elapsed >= durationMs) {
        clearInterval(interval);
        if (viewerIndex + 1 < viewerQueue.length) {
          const nextIdx = viewerIndex + 1;
          setViewerIndex(nextIdx);
          const nextSt = viewerQueue[nextIdx];
          if (nextSt && nextSt.authorUid !== currentUser.uid) {
            recordStatusView(nextSt.id, currentUser.uid, currentUser.mrsId);
          }
        } else {
          setViewerQueue([]);
          setViewerIndex(0);
        }
      }
    }, stepMs);

    return () => clearInterval(interval);
  }, [viewingStatus?.id, isPaused, viewerIndex, viewerQueue, currentUser.uid, currentUser.mrsId]);

  const handleMediaFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCreateError(null);

    try {
      if (file.type.startsWith('image/')) {
        const { dataUrl, mimeType } = await compressImageToDataUrl(file);
        setMediaDataUrl(dataUrl);
        setMediaMime('image');
        setMediaFileMime(mimeType);
      } else if (file.type.startsWith('video/')) {
        if (file.size > 550 * 1024) {
          setCreateError('Video clip exceeds 550 KB maximum for 24-hour status updates.');
          return;
        }
        const dataUrl = await readFileAsDataUrl(file);
        setMediaDataUrl(dataUrl);
        setMediaMime('video');
        setMediaFileMime(file.type);
      } else {
        setCreateError('Unsupported format. Choose an image (PNG/JPG/WEBP) or short MP4/WEBM clip.');
      }
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Failed to load media.');
    } finally {
      if (mediaInputRef.current) mediaInputRef.current.value = '';
    }
  };

  const toggleAudiencePeer = (uid: string) => {
    setSelectedPeerUids((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (statusMode === 'text' && !statusText.trim()) return;
    if (statusMode === 'media' && !mediaDataUrl) {
      setCreateError('Please select an image or video file.');
      return;
    }

    setIsPublishing(true);
    setCreateError(null);
    try {
      const now = new Date();
      const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();

      const computedAllowedUids =
        statusAudience === 'selected'
          ? Array.from(new Set(selectedPeerUids.filter(Boolean))).slice(0, 199)
          : statusAudience === 'excluded'
          ? Array.from(
              new Set(
                approvedContacts
                  .map((c) => c.uid)
                  .filter((uid) => uid && !selectedPeerUids.includes(uid))
              )
            ).slice(0, 199)
          : Array.from(new Set(approvedContacts.map((c) => c.uid).filter(Boolean))).slice(0, 199);

      await publishStatusUpdate({
        authorUid: currentUser.uid,
        authorMrsId: currentUser.mrsId,
        authorDisplayName: currentUser.displayName,
        authorAvatarUrl: currentUser.avatarUrl,
        type: statusMode === 'media' && mediaMime ? mediaMime : 'text',
        text: statusText.trim(),
        backgroundColor: selectedBg,
        ...(mediaDataUrl
          ? { mediaPayloadEncrypted: mediaDataUrl, mediaType: mediaFileMime }
          : {}),
        viewers: [],
        audience: statusAudience,
        allowedUids: computedAllowedUids,
        ...(statusAudience === 'excluded' ? { excludedUids: selectedPeerUids } : {}),
        createdAt: now.toISOString(),
        expiresAt,
      });

      setStatusText('');
      setMediaDataUrl(null);
      setMediaMime(null);
      setSelectedPeerUids([]);
      setShowCreateModal(false);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Could not publish status.');
    } finally {
      setIsPublishing(false);
    }
  };

  const handleOpenStatus = async (status: StatusUpdate, groupList: StatusUpdate[]) => {
    const authorStatuses = groupList.filter((s) => s.authorMrsId === status.authorMrsId);
    const queue = authorStatuses.length > 0 ? authorStatuses : [status];
    const startIdx = Math.max(0, queue.findIndex((s) => s.id === status.id));
    setViewerQueue(queue);
    setViewerIndex(startIdx);
    setIsPaused(false);
    setReplyError(null);

    if (status.authorUid !== currentUser.uid) {
      await recordStatusView(status.id, currentUser.uid, currentUser.mrsId);
    }
  };

  const handlePrevStatus = () => {
    if (viewerIndex > 0) {
      setViewerIndex(viewerIndex - 1);
    }
  };

  const handleNextStatus = () => {
    if (viewerIndex + 1 < viewerQueue.length) {
      const nextIdx = viewerIndex + 1;
      setViewerIndex(nextIdx);
      const nextSt = viewerQueue[nextIdx];
      if (nextSt && nextSt.authorUid !== currentUser.uid) {
        recordStatusView(nextSt.id, currentUser.uid, currentUser.mrsId);
      }
    } else {
      setViewerQueue([]);
      setViewerIndex(0);
    }
  };

  const handleSendStatusReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyText.trim() || !viewingStatus) return;
    setReplyError(null);
    setIsReplying(true);

    try {
      let authorUser = directory.find(
        (u) => u.uid === viewingStatus.authorUid || (viewingStatus.authorMrsId && u.mrsId === viewingStatus.authorMrsId)
      );
      if (!authorUser && viewingStatus.authorMrsId) {
        const fetched = await lookupExactPeer(viewingStatus.authorMrsId).catch(() => null);
        if (fetched) {
          authorUser = fetched;
          onPeerResolved?.(fetched);
        }
      }
      if (!authorUser) {
        setReplyError('Could not resolve peer identity for encrypted reply.');
        return;
      }

      const convId = await getOrCreateConversation(currentUser, authorUser);
      const sharedKey = await getConversationKey(
        localPrivateKey,
        authorUser.publicKey,
        currentUser.mrsId,
        authorUser.mrsId
      );

      const snippet = `Status reply: "${replyText.trim()}"${viewingStatus.text ? ` (on "${viewingStatus.text.slice(0, 30)}")` : ''}`;
      const encrypted = await encryptText(snippet, sharedKey);

      await sendEncryptedMessage(convId, {
        conversationId: convId,
        senderUid: currentUser.uid,
        senderMrsId: currentUser.mrsId,
        recipientUid: authorUser.uid,
        recipientMrsId: authorUser.mrsId,
        ciphertext: encrypted.ciphertext,
        iv: encrypted.iv,
        keyFingerprint: currentUser.keyFingerprint || 'device-local-key',
        status: 'sent',
        timestamp: new Date().toISOString(),
        deletedFor: [],
      });

      setReplyText('');
      setViewerQueue([]);
      onOpenDirectChat(authorUser);
    } catch (err) {
      setReplyError(err instanceof Error ? err.message : 'Could not send reply.');
    } finally {
      setIsReplying(false);
    }
  };

  return (
    <div className="flex flex-col h-full bg-[var(--mrs-background)] overflow-y-auto p-4 sm:p-6 space-y-6 text-[var(--mrs-text)]">
      {/* Top Banner */}
      <div className="flex items-center justify-between border-b border-[var(--mrs-border)] bg-[var(--mrs-surface)] -mx-4 -mt-4 sm:-mx-6 sm:-mt-6 p-4 sm:p-6">
        <div>
          <div className="flex items-center gap-2">
            <Radio className="h-5 w-5 text-[#2563EB]" />
            <h2 className="text-base sm:text-lg font-bold text-[var(--mrs-text)] tracking-wide">
              24-Hour Status Updates
            </h2>
          </div>
          <p className="text-xs text-[var(--mrs-text-secondary)] mt-0.5">
            Share text, photo, or clip updates visible only to chosen contacts for 24 hours.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setCreateError(null);
            setShowCreateModal(true);
          }}
          className="flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#1D4ED8] active:bg-[#1E40AF] transition"
        >
          <Plus className="h-4 w-4" />
          <span>New Status</span>
        </button>
      </div>

      {/* My Status Section */}
      <div className="rounded-2xl border border-[var(--mrs-border)] bg-[var(--mrs-surface)] p-4">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--mrs-text-secondary)] mb-3">
          My Status
        </h3>

        {myStatuses.length === 0 ? (
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="w-full flex items-center gap-3.5 p-2.5 rounded-xl text-left hover:bg-[var(--mrs-hover)] transition"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-dashed border-[#2563EB] bg-[var(--mrs-selected)] text-[#2563EB]">
              <Plus className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-bold text-[var(--mrs-text)]">Add to My Status</p>
              <p className="text-[11px] text-[var(--mrs-text-secondary)]">
                Share a 24-hour text, photo, or clip update
              </p>
            </div>
          </button>
        ) : (
          <div className="space-y-2">
            {myStatuses.map((st) => (
              <div
                key={st.id}
                className="flex items-center justify-between rounded-xl border border-[var(--mrs-border)] bg-[var(--mrs-secondary-panel)] p-3"
              >
                <button
                  type="button"
                  onClick={() => handleOpenStatus(st, myStatuses)}
                  className="flex items-center gap-3 flex-1 min-w-0 text-left"
                >
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-[#2563EB] bg-[var(--mrs-surface)] font-mono text-xs font-bold text-[#2563EB] overflow-hidden">
                    {st.type === 'image' && st.mediaPayloadEncrypted ? (
                      <img src={st.mediaPayloadEncrypted} alt="" className="h-full w-full object-cover" />
                    ) : (
                      st.authorMrsId.slice(-3)
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs text-[var(--mrs-text)] truncate font-semibold">
                      {st.text || (st.type === 'image' ? 'Photo Status' : st.type === 'video' ? 'Video Status' : 'Status Update')}
                    </p>
                    <div className="flex items-center gap-2 text-[11px] text-[var(--mrs-text-secondary)] font-mono mt-0.5">
                      <Clock className="h-3 w-3 text-[#2563EB]" />
                      <span>{formatTime24(st.createdAt)}</span>
                      <span>•</span>
                      <span>{formatRemaining24h(st.expiresAt)}</span>
                      <span>•</span>
                      <span className="text-[#2563EB] font-bold">{st.viewers.length} views</span>
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => deleteStatus(st.id)}
                  className="rounded-lg p-2 text-[var(--mrs-text-muted)] hover:bg-[var(--mrs-error-bg)] hover:text-[var(--mrs-error-text)] transition"
                  title="Delete Status"
                  aria-label="Delete status"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Contacts Recent Updates */}
      <div className="rounded-2xl border border-[var(--mrs-border)] bg-[var(--mrs-surface)] p-4">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--mrs-text-secondary)] mb-3">
          Recent Updates ({contactStatuses.length})
        </h3>

        {contactStatuses.length === 0 ? (
          <p className="text-xs text-[var(--mrs-text-muted)] py-8 text-center">
            No active status updates from your contacts.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            {contactStatuses.map((st) => {
              const hasViewed = st.viewers.some((v) => v.uid === currentUser.uid);
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => handleOpenStatus(st, contactStatuses)}
                  className="flex items-center gap-3.5 rounded-xl border border-[var(--mrs-border)] bg-[var(--mrs-secondary-panel)] p-3 text-left hover:border-[var(--mrs-border-strong)] hover:bg-[var(--mrs-hover)] transition"
                >
                  <div
                    className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 p-0.5 font-mono text-xs font-bold ${
                      hasViewed
                        ? 'border-[var(--mrs-status-viewed)] text-[var(--mrs-text-muted)]'
                        : 'border-[var(--mrs-status-unseen)] text-[#2563EB]'
                    }`}
                  >
                    <div className="h-full w-full rounded-full bg-[var(--mrs-surface)] flex items-center justify-center overflow-hidden">
                      {st.type === 'image' && st.mediaPayloadEncrypted ? (
                        <img src={st.mediaPayloadEncrypted} alt="" className="h-full w-full object-cover" />
                      ) : (
                        st.authorMrsId.slice(-3)
                      )}
                    </div>
                  </div>
                  <div className="min-w-0">
                    <p className="font-mono text-xs font-bold text-[var(--mrs-text)] truncate">
                      {st.authorMrsId}
                    </p>
                    <p className="text-[11px] text-[var(--mrs-text-secondary)] truncate">
                      {st.authorDisplayName}
                    </p>
                    <p className="text-[10px] text-[var(--mrs-text-muted)] font-mono mt-0.5">
                      {formatTime24(st.createdAt)} · {formatRemaining24h(st.expiresAt)}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Create Status Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="w-full max-w-md my-auto rounded-2xl border border-[var(--mrs-border-strong)] bg-[var(--mrs-surface)] overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between border-b border-[var(--mrs-border)] bg-[var(--mrs-secondary-panel)] p-4">
              <h3 className="text-sm font-bold text-[var(--mrs-text)]">Create 24-Hour Status</h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                aria-label="Close create status"
                className="rounded-lg p-1 text-[var(--mrs-text-muted)] hover:bg-[var(--mrs-hover)] hover:text-[var(--mrs-text)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handlePublish} className="p-5 space-y-4">
              {/* Mode Switch */}
              <div className="flex gap-1.5 rounded-xl border border-[var(--mrs-border)] bg-[var(--mrs-secondary-panel)] p-1">
                <button
                  type="button"
                  onClick={() => setStatusMode('text')}
                  className={`flex-1 flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition ${
                    statusMode === 'text'
                      ? 'bg-[var(--mrs-selected)] text-[var(--mrs-selected-text)]'
                      : 'text-[var(--mrs-text-secondary)]'
                  }`}
                >
                  <Type className="h-3.5 w-3.5" />
                  <span>Text Card</span>
                </button>
                <button
                  type="button"
                  onClick={() => setStatusMode('media')}
                  className={`flex-1 flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition ${
                    statusMode === 'media'
                      ? 'bg-[var(--mrs-selected)] text-[var(--mrs-selected-text)]'
                      : 'text-[var(--mrs-text-secondary)]'
                  }`}
                >
                  <ImageIcon className="h-3.5 w-3.5" />
                  <span>Photo / Video</span>
                </button>
              </div>

              {statusMode === 'text' ? (
                <>
                  <div className={`h-44 rounded-xl ${selectedBg} p-4 flex items-center justify-center text-center`}>
                    <textarea
                      value={statusText}
                      onChange={(e) => setStatusText(e.target.value)}
                      placeholder="Write your 24-hour status..."
                      maxLength={250}
                      required={statusMode === 'text'}
                      className="w-full h-full bg-transparent text-center font-sans text-sm font-bold text-white placeholder-white/60 focus:outline-none resize-none"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-[var(--mrs-text-secondary)] uppercase mb-1.5 flex items-center gap-1.5">
                      <Palette className="h-3.5 w-3.5 text-[#2563EB]" />
                      <span>Card Color</span>
                    </label>
                    <div className="flex items-center gap-2">
                      {BG_PALETTES.map((bg) => (
                        <button
                          key={bg.id}
                          type="button"
                          onClick={() => setSelectedBg(bg.className)}
                          aria-label={bg.label}
                          className={`h-7 w-7 rounded-full ${bg.className} border-2 transition ${
                            selectedBg === bg.className ? 'border-[#2563EB] scale-110' : 'border-transparent'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                </>
              ) : (
                <div className="space-y-3">
                  <input
                    ref={mediaInputRef}
                    type="file"
                    accept="image/*,video/mp4,video/webm"
                    onChange={handleMediaFileSelected}
                    className="hidden"
                  />
                  {mediaDataUrl ? (
                    <div className="relative rounded-xl overflow-hidden border border-[var(--mrs-border)] bg-black">
                      {mediaMime === 'video' ? (
                        <video controls src={mediaDataUrl} className="max-h-48 w-full object-contain" />
                      ) : (
                        <img src={mediaDataUrl} alt="Status preview" className="max-h-48 w-full object-contain" />
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setMediaDataUrl(null);
                          setMediaMime(null);
                        }}
                        className="absolute top-2 right-2 rounded-lg bg-black/70 px-2 py-1 text-[11px] font-semibold text-white hover:bg-black"
                      >
                        Change
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => mediaInputRef.current?.click()}
                      className="w-full flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-[var(--mrs-border-strong)] bg-[var(--mrs-secondary-panel)] p-6 hover:border-[#2563EB] transition"
                    >
                      <div className="flex items-center gap-2 text-[#2563EB] mb-1.5">
                        <ImageIcon className="h-5 w-5" />
                        <Film className="h-5 w-5" />
                      </div>
                      <span className="text-xs font-bold text-[var(--mrs-text)]">Choose Photo or Short Clip</span>
                      <span className="text-[11px] text-[var(--mrs-text-secondary)] mt-0.5">
                        Photos auto-optimized; clips up to 550 KB
                      </span>
                    </button>
                  )}

                  <input
                    type="text"
                    value={statusText}
                    onChange={(e) => setStatusText(e.target.value)}
                    placeholder="Add a caption (optional)..."
                    maxLength={140}
                    className="w-full rounded-xl border border-[var(--mrs-input-border)] bg-[var(--mrs-input-bg)] px-3 py-2 text-xs text-[var(--mrs-input-text)] placeholder-[var(--mrs-input-placeholder)] focus:border-[var(--mrs-input-focus)] focus:outline-none"
                  />
                </div>
              )}

              {/* Audience Selector + Checklist */}
              <div>
                <label className="text-[11px] font-bold text-[var(--mrs-text-secondary)] uppercase mb-1 flex items-center gap-1.5">
                  <Shield className="h-3.5 w-3.5 text-[#2563EB]" />
                  <span>Privacy Audience</span>
                </label>
                <select
                  value={statusAudience}
                  onChange={(e) => {
                    setStatusAudience(e.target.value as 'all_contacts' | 'selected' | 'excluded');
                    setSelectedPeerUids([]);
                  }}
                  className="w-full rounded-xl border border-[var(--mrs-input-border)] bg-[var(--mrs-input-bg)] p-2 text-xs text-[var(--mrs-input-text)] focus:border-[var(--mrs-input-focus)] focus:outline-none"
                >
                  <option value="all_contacts">All Approved Contacts</option>
                  <option value="selected">Only Selected Contacts...</option>
                  <option value="excluded">All Contacts Except...</option>
                </select>

                {(statusAudience === 'selected' || statusAudience === 'excluded') && (
                  <div className="mt-2 max-h-28 overflow-y-auto rounded-xl border border-[var(--mrs-border)] bg-[var(--mrs-secondary-panel)] p-2 space-y-1">
                    {approvedContacts.length === 0 ? (
                      <p className="text-[11px] text-[var(--mrs-text-muted)] text-center py-2">
                        No approved contacts available to choose.
                      </p>
                    ) : (
                      approvedContacts.map((c) => {
                        const checked = selectedPeerUids.includes(c.uid) || selectedPeerUids.includes(c.mrsId);
                        return (
                          <label
                            key={c.mrsId}
                            className="flex items-center gap-2 text-xs text-[var(--mrs-text)] cursor-pointer p-1 rounded hover:bg-[var(--mrs-hover)]"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleAudiencePeer(c.uid || c.mrsId)}
                              className="accent-[#2563EB]"
                            />
                            <span className="font-mono font-semibold">{c.mrsId}</span>
                            <span className="text-[var(--mrs-text-secondary)]">({c.displayName})</span>
                          </label>
                        );
                      })
                    )}
                  </div>
                )}
              </div>

              {createError && (
                <div className="flex items-center gap-2 rounded-xl border border-[var(--mrs-error)]/40 bg-[var(--mrs-error-bg)] p-2.5 text-xs text-[var(--mrs-error-text)]">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{createError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isPublishing || (statusMode === 'text' ? !statusText.trim() : !mediaDataUrl)}
                className="w-full rounded-xl bg-[#2563EB] py-2.5 text-xs font-bold text-white uppercase hover:bg-[#1D4ED8] active:bg-[#1E40AF] disabled:bg-[var(--mrs-primary-disabled)] transition"
              >
                {isPublishing ? 'Publishing...' : 'Publish Status'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Status Viewer Modal (--mrs-status-viewer-bg #101827, --mrs-status-control-bg #253247) */}
      {viewingStatus && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1220]/95 p-2 sm:p-4">
          <div className="relative flex flex-col w-full max-w-lg h-[90vh] rounded-2xl overflow-hidden border border-[#263449] bg-[#101827] shadow-2xl">
            {/* Segmented Progress Track */}
            <div className="px-3 pt-3 pb-1 flex items-center gap-1.5 bg-[#101827]">
              {viewerQueue.map((item, idx) => (
                <div
                  key={item.id}
                  className="h-1 flex-1 rounded-full bg-[#64748B]/40 overflow-hidden"
                >
                  <div
                    className="h-full bg-white transition-all duration-100"
                    style={{
                      width:
                        idx < viewerIndex
                          ? '100%'
                          : idx === viewerIndex
                          ? `${viewerProgress}%`
                          : '0%',
                    }}
                  />
                </div>
              ))}
            </div>

            {/* Top Viewer Header */}
            <div className="px-4 py-2.5 border-b border-[#263449] bg-[#101827] flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-full border border-[#2563EB] bg-[#253247] font-mono text-xs font-bold text-white">
                  {viewingStatus.authorMrsId.slice(-3)}
                </div>
                <div>
                  <p className="font-mono text-xs font-bold text-white">{viewingStatus.authorMrsId}</p>
                  <p className="text-[11px] text-[#A8B5C7]">
                    {viewingStatus.authorDisplayName} · {formatTime24(viewingStatus.createdAt)} ({formatRemaining24h(viewingStatus.expiresAt)})
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setIsPaused(!isPaused)}
                  aria-label={isPaused ? 'Resume' : 'Pause'}
                  className="rounded-lg bg-[#253247] p-1.5 text-white hover:opacity-90"
                >
                  {isPaused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => setViewerQueue([])}
                  aria-label="Close status viewer"
                  className="rounded-lg bg-[#253247] p-1.5 text-white hover:opacity-90"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Canvas */}
            <div
              className={`relative flex-1 flex flex-col items-center justify-center p-6 ${
                viewingStatus.type === 'text' ? viewingStatus.backgroundColor || BG_PALETTES[0].className : 'bg-[#101827]'
              } text-center overflow-hidden`}
            >
              {viewingStatus.type === 'image' && viewingStatus.mediaPayloadEncrypted && (
                <img
                  src={viewingStatus.mediaPayloadEncrypted}
                  alt={viewingStatus.text || 'Status image'}
                  className="max-h-full max-w-full object-contain rounded-xl"
                />
              )}
              {viewingStatus.type === 'video' && viewingStatus.mediaPayloadEncrypted && (
                <video
                  src={viewingStatus.mediaPayloadEncrypted}
                  controls
                  autoPlay
                  className="max-h-full max-w-full rounded-xl"
                />
              )}
              {viewingStatus.text && (
                <p
                  className={`${
                    viewingStatus.type === 'text'
                      ? 'text-lg sm:text-xl font-bold text-white leading-relaxed max-w-md'
                      : 'mt-3 text-sm font-medium text-white bg-[#253247]/90 px-3 py-1.5 rounded-lg'
                  }`}
                >
                  {viewingStatus.text}
                </p>
              )}

              {viewerIndex > 0 && (
                <button
                  type="button"
                  onClick={handlePrevStatus}
                  aria-label="Previous status"
                  className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-[#253247]/80 p-2 text-white hover:bg-[#253247]"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
              )}
              {viewerIndex + 1 < viewerQueue.length && (
                <button
                  type="button"
                  onClick={handleNextStatus}
                  aria-label="Next status"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-[#253247]/80 p-2 text-white hover:bg-[#253247]"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              )}
            </div>

            {/* Footer: Viewers or Private Reply */}
            <div className="p-4 border-t border-[#263449] bg-[#101827]">
              {viewingStatus.authorUid === currentUser.uid || viewingStatus.authorMrsId === currentUser.mrsId ? (
                <div>
                  <div className="flex items-center gap-2 text-xs font-bold text-white mb-2 font-mono">
                    <Eye className="h-4 w-4 text-[#60A5FA]" />
                    <span>Viewed by {viewingStatus.viewers.length}</span>
                  </div>
                  <div className="max-h-24 overflow-y-auto space-y-1 text-xs font-mono text-[#A8B5C7]">
                    {viewingStatus.viewers.length === 0 ? (
                      <p className="text-[#8493A8] italic">No views yet.</p>
                    ) : (
                      viewingStatus.viewers.map((v, i) => (
                        <div key={i} className="flex justify-between">
                          <span className="text-white font-semibold">{v.mrsId}</span>
                          <span>{formatTime24(v.viewedAt)}</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  {replyError && (
                    <p className="text-xs text-[#FCA5A5]">{replyError}</p>
                  )}
                  <form onSubmit={handleSendStatusReply} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder={`Reply privately to ${viewingStatus.authorMrsId}...`}
                      className="flex-1 rounded-xl border border-[#34445C] bg-[#152238] px-3.5 py-2 text-xs text-[#F1F5F9] placeholder-[#8493A8] focus:border-[#60A5FA] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={isReplying || !replyText.trim()}
                      className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#2563EB] text-white hover:bg-[#1D4ED8] disabled:opacity-40 transition"
                      aria-label="Send reply"
                    >
                      <Send className="h-4 w-4" />
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
