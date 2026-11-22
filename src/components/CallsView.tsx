import React, { useState, useEffect, useMemo } from 'react';
import { MRSUser, CallRecord, CallType, ContactRequest } from '../types';
import {
  subscribeToCallHistory,
  deleteCallRecord,
  clearCallHistory,
  subscribeToContactRequests,
  lookupExactPeer,
} from '../lib/firestore-service';
import {
  Phone,
  Video,
  PhoneIncoming,
  PhoneOutgoing,
  PhoneMissed,
  Clock,
  Search,
  Plus,
  Calendar,
  X,
  PhoneCall,
  Trash2,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';

interface CallsViewProps {
  currentUser: MRSUser;
  directory: MRSUser[];
  onInitiateCall: (peer: MRSUser, type: CallType) => void;
  onSelectUserForChat?: (peer: MRSUser) => void;
  activeCallId?: string | null;
  onReopenCall?: () => void;
  onPeerResolved?: (peer: MRSUser) => void;
}

export const CallsView: React.FC<CallsViewProps> = ({
  currentUser,
  directory,
  onInitiateCall,
  activeCallId,
  onReopenCall,
  onPeerResolved,
}) => {
  const [callHistory, setCallHistory] = useState<CallRecord[]>([]);
  const [filter, setFilter] = useState<'all' | 'missed' | 'incoming' | 'outgoing'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showNewCallModal, setShowNewCallModal] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [contactRequests, setContactRequests] = useState<ContactRequest[]>([]);
  const [directDialId, setDirectDialId] = useState('');
  const [dialError, setDialError] = useState<string | null>(null);
  const [isDialing, setIsDialing] = useState(false);

  useEffect(() => {
    const unsubscribe = subscribeToCallHistory(currentUser, (records) => {
      setCallHistory(records);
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

  const availableContacts = useMemo(() => {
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
          const dirMatch = directory.find((u) => u.mrsId === peerMrsId || (peerUid && u.uid === peerUid));
          map.set(
            peerMrsId,
            dirMatch || {
              uid: peerUid || '',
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

  const formatDuration = (totalSeconds: number) => {
    if (totalSeconds <= 0) return '0s';
    const hrs = Math.floor(totalSeconds / 3600);
    const mins = Math.floor((totalSeconds % 3600) / 60);
    const secs = totalSeconds % 60;
    if (hrs > 0) return `${hrs}h ${mins}m ${secs}s`;
    if (mins > 0) return `${mins}m ${secs}s`;
    return `${secs}s`;
  };

  // Strict 24-hour HH:mm timestamp format
  const formatDate = (isoString: string) => {
    try {
      const date = new Date(isoString);
      const now = new Date();
      const timeStr = date.toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
      if (date.toDateString() === now.toDateString()) {
        return timeStr;
      }
      return `${date.toLocaleDateString([], { month: 'short', day: 'numeric' })} ${timeStr}`;
    } catch {
      return isoString;
    }
  };

  const filteredRecords = callHistory.filter((rec) => {
    const isCaller = rec.callerUid === currentUser.uid || rec.callerMrsId === currentUser.mrsId;

    if (filter === 'missed' && rec.status !== 'missed') return false;
    if (filter === 'incoming' && isCaller) return false;
    if (filter === 'outgoing' && !isCaller) return false;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const peerMrsId = isCaller ? rec.calleeMrsId : rec.callerMrsId;
      const peerName = isCaller ? rec.calleeName : rec.callerName;
      return (
        peerMrsId.toLowerCase().includes(q) ||
        (peerName && peerName.toLowerCase().includes(q))
      );
    }
    return true;
  });

  const handleDeleteRecord = async (recordId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    await deleteCallRecord(recordId);
    setCallHistory((prev) => prev.filter((r) => r.id !== recordId));
  };

  const handleClearAllHistory = async () => {
    const ids = callHistory.map((r) => r.id);
    await clearCallHistory(ids);
    setCallHistory([]);
    setShowClearConfirm(false);
    setFeedback('Call history cleared.');
    setTimeout(() => setFeedback(null), 3000);
  };

  const handleDirectDial = async (type: CallType) => {
    const query = directDialId.trim();
    if (!query) return;

    setIsDialing(true);
    setDialError(null);
    try {
      const resolved = await lookupExactPeer(query);
      if (!resolved) {
        setDialError(`No user found with exact M R S ID or Secret Code "${query}".`);
        return;
      }
      if (resolved.mrsId === currentUser.mrsId || resolved.uid === currentUser.uid) {
        setDialError('You cannot place a call to your own account.');
        return;
      }
      onPeerResolved?.(resolved);
      setShowNewCallModal(false);
      setDirectDialId('');
      onInitiateCall(resolved, type);
    } catch (err) {
      setDialError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsDialing(false);
    }
  };

  const handleCallBackFromRecord = async (record: CallRecord, type: CallType) => {
    const isCaller = record.callerUid === currentUser.uid || record.callerMrsId === currentUser.mrsId;
    const peerUid = isCaller ? record.calleeUid : record.callerUid;
    const peerMrsId = isCaller ? record.calleeMrsId : record.callerMrsId;
    const peerName = isCaller ? record.calleeName : record.callerName;

    let target = directory.find((u) => (peerUid && u.uid === peerUid) || (peerMrsId && u.mrsId === peerMrsId));
    if (!target && peerMrsId) {
      try {
        const fetched = await lookupExactPeer(peerMrsId);
        if (fetched) {
          target = fetched;
          onPeerResolved?.(fetched);
        }
      } catch {
        // fallback below if uid present
      }
    }

    if (!target) {
      target = {
        uid: peerUid,
        mrsId: peerMrsId,
        displayName: peerName || peerMrsId,
        role: 'operative',
        isSuspended: false,
        isApproved: true,
        publicKey: '',
        keyFingerprint: '',
        status: 'offline',
        createdAt: record.timestamp,
      };
    }

    onInitiateCall(target, type);
  };

  return (
    <div className="flex h-full flex-col bg-[var(--mrs-background)] overflow-hidden text-[var(--mrs-text)]">
      {activeCallId && (
        <div className="flex items-center justify-between border-b border-[var(--mrs-success)]/40 bg-[var(--mrs-success-bg)] px-4 py-2.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-2.5 w-2.5 rounded-full bg-[var(--mrs-call-accept)]" />
            <span className="text-xs font-bold text-[var(--mrs-success-text)]">
              Active Call in Progress
            </span>
          </div>
          <button
            type="button"
            onClick={onReopenCall}
            className="flex items-center gap-1.5 rounded-lg bg-[#16A34A] px-3 py-1 text-xs font-bold text-white hover:opacity-90 transition"
          >
            <PhoneCall className="h-3.5 w-3.5" />
            <span>Return to Call</span>
          </button>
        </div>
      )}

      {/* Header & Controls */}
      <div className="border-b border-[var(--mrs-border)] bg-[var(--mrs-surface)] p-4 sm:p-5">
        <div className="mx-auto flex max-w-4xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-mono text-lg sm:text-xl font-black tracking-wider text-[var(--mrs-text)]">
                CALLS
              </h2>
              <span className="rounded border border-[var(--mrs-border-strong)] bg-[var(--mrs-selected)] px-2 py-0.5 text-[10px] font-bold text-[var(--mrs-selected-text)] uppercase tracking-wider">
                WebRTC Voice &amp; Video
              </span>
            </div>
            <p className="text-xs text-[var(--mrs-text-secondary)] mt-0.5">
              End-to-end encrypted peer-to-peer voice and video call records.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {callHistory.length > 0 && (
              <button
                type="button"
                onClick={() => setShowClearConfirm(true)}
                className="flex items-center gap-1 rounded-xl border border-[var(--mrs-secondary-btn-border)] bg-[var(--mrs-secondary-btn-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--mrs-secondary-btn-text)] hover:border-[var(--mrs-danger)]/40 hover:bg-[var(--mrs-error-bg)] hover:text-[var(--mrs-error-text)] transition"
                title="Clear Call History"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Clear Log</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setDialError(null);
                setShowNewCallModal(true);
              }}
              className="flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#1D4ED8] active:bg-[#1E40AF] transition"
            >
              <Plus className="h-4 w-4" />
              <span>New Call</span>
            </button>
          </div>
        </div>

        {/* Filter Tabs & Search */}
        <div className="mx-auto mt-4 max-w-4xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex rounded-xl border border-[var(--mrs-border)] bg-[var(--mrs-secondary-panel)] p-1 overflow-x-auto gap-1">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`rounded-lg px-3 py-1 text-xs font-semibold whitespace-nowrap transition ${
                filter === 'all'
                  ? 'bg-[var(--mrs-selected)] text-[var(--mrs-selected-text)]'
                  : 'text-[var(--mrs-text-secondary)] hover:text-[var(--mrs-text)]'
              }`}
            >
              All ({callHistory.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('missed')}
              className={`rounded-lg px-3 py-1 text-xs font-semibold whitespace-nowrap transition ${
                filter === 'missed'
                  ? 'bg-[var(--mrs-error-bg)] text-[var(--mrs-error-text)]'
                  : 'text-[var(--mrs-text-secondary)] hover:text-[var(--mrs-text)]'
              }`}
            >
              Missed ({callHistory.filter((r) => r.status === 'missed').length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('incoming')}
              className={`rounded-lg px-3 py-1 text-xs font-semibold whitespace-nowrap transition ${
                filter === 'incoming'
                  ? 'bg-[var(--mrs-selected)] text-[var(--mrs-selected-text)]'
                  : 'text-[var(--mrs-text-secondary)] hover:text-[var(--mrs-text)]'
              }`}
            >
              Incoming ({callHistory.filter((r) => r.calleeUid === currentUser.uid || r.calleeMrsId === currentUser.mrsId).length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('outgoing')}
              className={`rounded-lg px-3 py-1 text-xs font-semibold whitespace-nowrap transition ${
                filter === 'outgoing'
                  ? 'bg-[var(--mrs-selected)] text-[var(--mrs-selected-text)]'
                  : 'text-[var(--mrs-text-secondary)] hover:text-[var(--mrs-text)]'
              }`}
            >
              Outgoing ({callHistory.filter((r) => r.callerUid === currentUser.uid || r.callerMrsId === currentUser.mrsId).length})
            </button>
          </div>

          <div className="relative flex-1 sm:max-w-xs">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-[var(--mrs-text-muted)]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter call logs..."
              className="w-full rounded-xl border border-[var(--mrs-input-border)] bg-[var(--mrs-input-bg)] py-2 pl-9 pr-7 text-xs text-[var(--mrs-input-text)] placeholder-[var(--mrs-input-placeholder)] focus:border-[var(--mrs-input-focus)] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear filter"
                className="absolute right-2.5 top-2.5 text-[var(--mrs-text-muted)] hover:text-[var(--mrs-text)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {feedback && (
        <div className="mx-auto mt-3 w-full max-w-4xl px-4">
          <div className="flex items-center gap-2 rounded-xl border border-[var(--mrs-success)]/40 bg-[var(--mrs-success-bg)] px-3.5 py-2 text-xs font-semibold text-[var(--mrs-success-text)]">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{feedback}</span>
          </div>
        </div>
      )}

      {/* Call History List */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-5">
        <div className="mx-auto max-w-4xl space-y-2.5">
          {filteredRecords.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--mrs-border-strong)] bg-[var(--mrs-surface)] py-16 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full border border-[var(--mrs-border-strong)] bg-[var(--mrs-selected)] text-[var(--mrs-selected-text)] mb-3">
                <Phone className="h-6 w-6" />
              </div>
              <h3 className="font-mono text-sm font-bold text-[var(--mrs-text)]">
                {filter === 'missed'
                  ? 'No missed calls'
                  : filter === 'incoming'
                  ? 'No incoming calls'
                  : filter === 'outgoing'
                  ? 'No outgoing calls'
                  : 'No call history yet'}
              </h3>
              <p className="mt-1 max-w-xs text-xs text-[var(--mrs-text-secondary)]">
                Encrypted peer-to-peer calls will appear here.
              </p>
              <button
                type="button"
                onClick={() => setShowNewCallModal(true)}
                className="mt-4 flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-bold text-white hover:bg-[#1D4ED8] transition"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Start Secure Call</span>
              </button>
            </div>
          ) : (
            filteredRecords.map((record) => {
              const isCaller = record.callerUid === currentUser.uid || record.callerMrsId === currentUser.mrsId;
              const peerMrsId = isCaller ? record.calleeMrsId : record.callerMrsId;
              const peerName = isCaller ? record.calleeName : record.callerName;
              const isMissed = record.status === 'missed';
              const isVideo = record.type === 'video';

              return (
                <div
                  key={record.id}
                  className="group flex items-center justify-between rounded-xl border border-[var(--mrs-border)] bg-[var(--mrs-surface)] p-3 sm:p-3.5 transition hover:border-[var(--mrs-border-strong)] hover:bg-[var(--mrs-hover)]"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div
                      className={`flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-xl border ${
                        isMissed
                          ? 'border-[var(--mrs-error)]/40 bg-[var(--mrs-error-bg)] text-[var(--mrs-error-text)]'
                          : isCaller
                          ? 'border-[var(--mrs-border-strong)] bg-[var(--mrs-selected)] text-[var(--mrs-selected-text)]'
                          : 'border-[var(--mrs-success)]/40 bg-[var(--mrs-success-bg)] text-[var(--mrs-success-text)]'
                      }`}
                    >
                      {isMissed ? (
                        <PhoneMissed className="h-5 w-5" />
                      ) : isCaller ? (
                        <PhoneOutgoing className="h-5 w-5" />
                      ) : (
                        <PhoneIncoming className="h-5 w-5" />
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm sm:text-base font-bold text-[var(--mrs-text)] truncate">
                          {peerMrsId}
                        </span>
                        {peerName && peerName !== peerMrsId && (
                          <span className="text-xs text-[var(--mrs-text-secondary)] hidden sm:inline truncate">
                            ({peerName})
                          </span>
                        )}
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                            isVideo
                              ? 'bg-[var(--mrs-selected)] text-[var(--mrs-selected-text)]'
                              : 'bg-[var(--mrs-secondary-panel)] text-[var(--mrs-text-secondary)] border border-[var(--mrs-border)]'
                          }`}
                        >
                          {isVideo ? 'Video' : 'Voice'}
                        </span>
                      </div>

                      <div className="mt-1 flex items-center gap-3 text-xs text-[var(--mrs-text-secondary)]">
                        <span className="flex items-center gap-1 text-[11px] font-mono">
                          <Calendar className="h-3 w-3 text-[var(--mrs-text-muted)]" />
                          {formatDate(record.timestamp)}
                        </span>
                        {record.durationSeconds > 0 && (
                          <span className="flex items-center gap-1 font-mono text-[11px] text-[#2563EB] font-medium">
                            <Clock className="h-3 w-3" />
                            {formatDuration(record.durationSeconds)}
                          </span>
                        )}
                        {isMissed && (
                          <span className="text-[11px] font-bold text-[var(--mrs-error-text)]">
                            Missed
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleCallBackFromRecord(record, 'audio')}
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--mrs-border)] bg-[var(--mrs-secondary-panel)] text-[#2563EB] hover:bg-[var(--mrs-selected)] transition"
                      title={`Voice Call ${peerMrsId}`}
                      aria-label={`Voice call ${peerMrsId}`}
                    >
                      <Phone className="h-4 w-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleCallBackFromRecord(record, 'video')}
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--mrs-border)] bg-[var(--mrs-secondary-panel)] text-[#2563EB] hover:bg-[var(--mrs-selected)] transition"
                      title={`Video Call ${peerMrsId}`}
                      aria-label={`Video call ${peerMrsId}`}
                    >
                      <Video className="h-4 w-4" />
                    </button>

                    <button
                      type="button"
                      onClick={(e) => handleDeleteRecord(record.id, e)}
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--mrs-border)] bg-[var(--mrs-secondary-panel)] text-[var(--mrs-text-muted)] hover:border-[var(--mrs-danger)]/40 hover:bg-[var(--mrs-error-bg)] hover:text-[var(--mrs-error-text)] transition"
                      title="Remove from history"
                      aria-label="Delete call record"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Clear Call History Confirmation Modal */}
      {showClearConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm rounded-2xl border border-[var(--mrs-border-strong)] bg-[var(--mrs-surface)] p-5 shadow-2xl">
            <div className="flex items-center gap-2.5 text-[var(--mrs-error-text)]">
              <Trash2 className="h-5 w-5" />
              <h3 className="text-base font-bold text-[var(--mrs-text)]">Clear Call History?</h3>
            </div>
            <p className="mt-2 text-xs text-[var(--mrs-text-secondary)] leading-relaxed">
              This will permanently delete all call logs from your account.
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowClearConfirm(false)}
                className="rounded-xl border border-[var(--mrs-secondary-btn-border)] bg-[var(--mrs-secondary-btn-bg)] px-3.5 py-2 text-xs font-semibold text-[var(--mrs-secondary-btn-text)] hover:bg-[var(--mrs-hover)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleClearAllHistory}
                className="rounded-xl bg-[#DC2626] px-4 py-2 text-xs font-bold text-white hover:bg-[#B91C1C] transition"
              >
                Clear All
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Start New Call Modal */}
      {showNewCallModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl border border-[var(--mrs-border-strong)] bg-[var(--mrs-surface)] p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[var(--mrs-border)] pb-3">
              <div className="flex items-center gap-2">
                <Phone className="h-5 w-5 text-[#2563EB]" />
                <h3 className="text-base font-bold text-[var(--mrs-text)]">Start New Call</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowNewCallModal(false)}
                aria-label="Close modal"
                className="rounded-lg p-1 text-[var(--mrs-text-muted)] hover:bg-[var(--mrs-hover)] hover:text-[var(--mrs-text)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="mt-2.5 text-xs text-[var(--mrs-text-secondary)]">
              Call an existing contact or dial an exact M R S ID or Secret Code.
            </p>

            {/* Direct Dial by Exact Identifier */}
            <div className="mt-3 rounded-xl border border-[var(--mrs-border)] bg-[var(--mrs-secondary-panel)] p-3">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--mrs-text-secondary)] mb-1.5">
                Direct Dial (Exact M R S ID or Secret Code)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={directDialId}
                  onChange={(e) => {
                    setDirectDialId(e.target.value);
                    setDialError(null);
                  }}
                  placeholder="Exact ID or Secret Code"
                  className="flex-1 rounded-xl border border-[var(--mrs-input-border)] bg-[var(--mrs-input-bg)] px-3 py-2 text-xs font-mono text-[var(--mrs-input-text)] placeholder-[var(--mrs-input-placeholder)] focus:border-[var(--mrs-input-focus)] focus:outline-none"
                />
                <button
                  type="button"
                  disabled={!directDialId.trim() || isDialing}
                  onClick={() => handleDirectDial('audio')}
                  className="flex items-center gap-1 rounded-xl border border-[var(--mrs-secondary-btn-border)] bg-[var(--mrs-secondary-btn-bg)] px-3 py-2 text-xs font-semibold text-[var(--mrs-secondary-btn-text)] hover:bg-[var(--mrs-hover)] disabled:opacity-40 transition"
                >
                  <Phone className="h-3.5 w-3.5 text-[#2563EB]" />
                  <span>Voice</span>
                </button>
                <button
                  type="button"
                  disabled={!directDialId.trim() || isDialing}
                  onClick={() => handleDirectDial('video')}
                  className="flex items-center gap-1 rounded-xl bg-[#2563EB] px-3 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:bg-[var(--mrs-primary-disabled)] transition"
                >
                  <Video className="h-3.5 w-3.5" />
                  <span>Video</span>
                </button>
              </div>
              {dialError && (
                <div className="mt-2 flex items-center gap-1.5 text-xs text-[var(--mrs-error-text)]">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span>{dialError}</span>
                </div>
              )}
            </div>

            {/* Contacts List */}
            <div className="mt-4">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--mrs-text-secondary)] block mb-2">
                My Contacts ({availableContacts.length})
              </span>
              <div className="max-h-52 overflow-y-auto space-y-2">
                {availableContacts.length === 0 ? (
                  <p className="py-4 text-center text-xs text-[var(--mrs-text-muted)]">
                    No contacts yet. Enter an exact M R S ID above to dial directly.
                  </p>
                ) : (
                  availableContacts.map((contact) => (
                    <div
                      key={contact.mrsId}
                      className="flex items-center justify-between rounded-xl border border-[var(--mrs-border)] bg-[var(--mrs-secondary-panel)] p-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-[var(--mrs-text)] truncate">
                            {contact.displayName}
                          </span>
                          <span className="text-[11px] font-mono text-[var(--mrs-text-secondary)]">
                            {contact.mrsId}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setShowNewCallModal(false);
                            onInitiateCall(contact, 'audio');
                          }}
                          className="flex items-center gap-1 rounded-lg border border-[var(--mrs-secondary-btn-border)] bg-[var(--mrs-surface)] px-2.5 py-1.5 text-xs font-semibold text-[#2563EB] hover:bg-[var(--mrs-selected)]"
                        >
                          <Phone className="h-3.5 w-3.5" />
                          <span>Voice</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowNewCallModal(false);
                            onInitiateCall(contact, 'video');
                          }}
                          className="flex items-center gap-1 rounded-lg bg-[#2563EB] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
                        >
                          <Video className="h-3.5 w-3.5" />
                          <span>Video</span>
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="mt-4 border-t border-[var(--mrs-border)] pt-3">
              <button
                type="button"
                onClick={() => setShowNewCallModal(false)}
                className="w-full rounded-xl border border-[var(--mrs-secondary-btn-border)] bg-[var(--mrs-secondary-btn-bg)] py-2 text-xs font-semibold text-[var(--mrs-secondary-btn-text)] hover:bg-[var(--mrs-hover)]"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
