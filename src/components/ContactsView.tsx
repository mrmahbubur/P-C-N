import React, { useState } from 'react';
import { MRSUser, ContactRequest } from '../types';
import {
  sendContactRequest,
  respondToContactRequest,
  cancelContactRequest,
  updatePrivacySettings,
  lookupExactPeer,
} from '../lib/firestore-service';
import {
  Users,
  UserPlus,
  Search,
  MessageSquare,
  Phone,
  Video,
  Check,
  X,
  ShieldCheck,
  Ban,
  Clock,
  ArrowUpRight,
  ArrowDownLeft,
  Copy,
  CheckCircle2,
  UserMinus,
  AlertTriangle,
} from 'lucide-react';

interface ContactsViewProps {
  currentUser: MRSUser;
  directory: MRSUser[];
  contactRequests: ContactRequest[];
  onSelectUserForChat: (user: MRSUser) => void;
  onInitiateCall: (user: MRSUser, type: 'audio' | 'video') => void;
  onVerifySafetyNumber?: (user: MRSUser) => void;
  onPeerResolved?: (user: MRSUser) => void;
}

export const ContactsView: React.FC<ContactsViewProps> = ({
  currentUser,
  directory,
  contactRequests,
  onSelectUserForChat,
  onInitiateCall,
  onPeerResolved,
}) => {
  const [subTab, setSubTab] = useState<'approved' | 'requests' | 'add' | 'blocked'>('approved');
  const [searchIdInput, setSearchIdInput] = useState('');
  const [contactSearchQuery, setContactSearchQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [lookupResult, setLookupResult] = useState<MRSUser | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [requirePeerApproval, setRequirePeerApproval] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [copiedOwnCode, setCopiedOwnCode] = useState(false);
  const [copiedOwnId, setCopiedOwnId] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleCopyOwnCode = () => {
    if (!currentUser.secretCode) return;
    navigator.clipboard.writeText(currentUser.secretCode);
    setCopiedOwnCode(true);
    setTimeout(() => setCopiedOwnCode(false), 2000);
  };

  const handleCopyOwnId = () => {
    navigator.clipboard.writeText(currentUser.mrsId);
    setCopiedOwnId(true);
    setTimeout(() => setCopiedOwnId(false), 2000);
  };

  const acceptedRequests = contactRequests.filter((r) => r.status === 'accepted');
  const approvedPeerUids = new Set<string>();
  const approvedPeerMrsIds = new Set<string>();
  const requestIdByPeerMrsId = new Map<string, string>();

  acceptedRequests.forEach((r) => {
    const isFromMe = r.fromUid === currentUser.uid || r.fromMrsId === currentUser.mrsId;
    const isToMe = r.toUid === currentUser.uid || r.toMrsId === currentUser.mrsId;

    if (isFromMe) {
      if (r.toUid) approvedPeerUids.add(r.toUid);
      if (r.toMrsId) {
        approvedPeerMrsIds.add(r.toMrsId);
        requestIdByPeerMrsId.set(r.toMrsId, r.id);
      }
    }
    if (isToMe) {
      if (r.fromUid) approvedPeerUids.add(r.fromUid);
      if (r.fromMrsId) {
        approvedPeerMrsIds.add(r.fromMrsId);
        requestIdByPeerMrsId.set(r.fromMrsId, r.id);
      }
    }
  });

  const approvedContactsMap = new Map<string, MRSUser>();

  directory.forEach((u) => {
    if (u.mrsId !== currentUser.mrsId && u.uid !== currentUser.uid && u.mrsId !== 'MRS-ADMIN-01') {
      if (approvedPeerUids.has(u.uid) || approvedPeerMrsIds.has(u.mrsId)) {
        approvedContactsMap.set(u.mrsId, u);
      }
    }
  });

  acceptedRequests.forEach((r) => {
    const isFromMe = r.fromUid === currentUser.uid || r.fromMrsId === currentUser.mrsId;
    const peerMrsId = isFromMe ? r.toMrsId : r.fromMrsId;
    const peerUid = isFromMe ? r.toUid : r.fromUid;
    const peerName = isFromMe
      ? ((r as unknown as { toDisplayName?: string }).toDisplayName || peerMrsId)
      : (r.fromDisplayName || peerMrsId);

    if (peerMrsId && peerMrsId !== currentUser.mrsId && peerMrsId !== 'MRS-ADMIN-01' && !approvedContactsMap.has(peerMrsId)) {
      approvedContactsMap.set(peerMrsId, {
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
      });
    }
  });

  const approvedContacts = Array.from(approvedContactsMap.values());

  const filteredApprovedContacts = approvedContacts.filter((c) => {
    if (!contactSearchQuery.trim()) return true;
    const q = contactSearchQuery.toLowerCase();
    return (
      c.displayName.toLowerCase().includes(q) ||
      c.mrsId.toLowerCase().includes(q) ||
      (c.statusMessage && c.statusMessage.toLowerCase().includes(q))
    );
  });

  const incomingPending = contactRequests.filter(
    (r) =>
      r.status === 'pending' &&
      (r.toUid === currentUser.uid || r.toMrsId === currentUser.mrsId)
  );

  const outgoingPending = contactRequests.filter(
    (r) =>
      r.status === 'pending' &&
      (r.fromUid === currentUser.uid || r.fromMrsId === currentUser.mrsId)
  );

  const blockedMrsIds = currentUser.privacySettings?.blockedMrsIds || [];

  // Exact lookup triggered ONLY on explicit form submit (never live dropdown suggestions)
  const handleExactLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = searchIdInput.trim();
    if (!raw) return;

    setIsSearching(true);
    setLookupResult(null);
    setLookupError(null);

    try {
      const peer = await lookupExactPeer(raw);
      if (!peer) {
        setLookupError(`No contact found matching exact M R S ID or Secret Code "${raw}".`);
        return;
      }
      if (peer.mrsId === currentUser.mrsId || peer.uid === currentUser.uid) {
        setLookupError('You cannot add your own account as a contact.');
        return;
      }
      setLookupResult(peer);
      onPeerResolved?.(peer);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsSearching(false);
    }
  };

  const handleConnect = async (targetIdOrCode: string) => {
    const input = targetIdOrCode.trim();
    if (!input) return;

    setIsSending(true);
    setFeedback(null);

    try {
      const result = await sendContactRequest(currentUser, input, !requirePeerApproval);
      onPeerResolved?.(result.targetUser);
      setFeedback({
        type: 'success',
        text: requirePeerApproval
          ? `Contact invitation sent to ${result.targetUser.displayName} (${result.targetUser.mrsId}).`
          : `Connected with ${result.targetUser.displayName} (${result.targetUser.mrsId}). Encrypted chat ready.`,
      });
      setSearchIdInput('');
      setLookupResult(null);
      if (!requirePeerApproval) {
        onSelectUserForChat(result.targetUser);
      } else {
        setSubTab('requests');
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setIsSending(false);
    }
  };

  const handleAccept = async (req: ContactRequest) => {
    try {
      await respondToContactRequest(req.id, 'accepted');
      setFeedback({ type: 'success', text: `Approved contact connection with ${req.fromMrsId}.` });
      const peer = directory.find((u) => u.mrsId === req.fromMrsId || u.uid === req.fromUid);
      if (peer) {
        onSelectUserForChat(peer);
      }
    } catch {
      setFeedback({ type: 'error', text: 'Could not accept request.' });
    }
  };

  const handleReject = async (req: ContactRequest) => {
    try {
      await respondToContactRequest(req.id, 'rejected');
    } catch {
      setFeedback({ type: 'error', text: 'Could not decline request.' });
    }
  };

  const handleCancelOutgoing = async (reqId: string) => {
    try {
      await cancelContactRequest(reqId);
      setFeedback({ type: 'success', text: 'Invitation withdrawn.' });
    } catch {
      setFeedback({ type: 'error', text: 'Could not cancel invitation.' });
    }
  };

  const handleRemoveContact = async (mrsId: string) => {
    const reqId = requestIdByPeerMrsId.get(mrsId);
    if (!reqId) return;
    try {
      await cancelContactRequest(reqId);
      setFeedback({ type: 'success', text: `${mrsId} removed from contacts.` });
    } catch {
      setFeedback({ type: 'error', text: 'Could not remove contact.' });
    }
  };

  const handleBlockUser = async (mrsId: string) => {
    const currentBlocked = currentUser.privacySettings?.blockedMrsIds || [];
    if (!currentBlocked.includes(mrsId)) {
      const updated = [...currentBlocked, mrsId];
      await updatePrivacySettings(currentUser.uid, { blockedMrsIds: updated });
      setFeedback({ type: 'success', text: `${mrsId} blocked.` });
    }
  };

  const handleUnblockUser = async (mrsId: string) => {
    const currentBlocked = currentUser.privacySettings?.blockedMrsIds || [];
    const updated = currentBlocked.filter((id) => id !== mrsId);
    await updatePrivacySettings(currentUser.uid, { blockedMrsIds: updated });
    setFeedback({ type: 'success', text: `${mrsId} unblocked.` });
  };

  return (
    <div className="flex h-full flex-col bg-[var(--mrs-background)] overflow-hidden text-[var(--mrs-text)]">
      {/* Header & Own Identity Discovery Card */}
      <div className="border-b border-[var(--mrs-border)] bg-[var(--mrs-surface)] p-4 sm:p-5">
        <div className="mx-auto flex max-w-4xl flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-mono text-lg sm:text-xl font-black tracking-wider text-[var(--mrs-text)]">
                CONTACTS
              </h2>
              <span className="rounded border border-[var(--mrs-border-strong)] bg-[var(--mrs-selected)] px-2 py-0.5 text-[10px] font-bold text-[var(--mrs-selected-text)] uppercase tracking-wider">
                Exact ID Discovery
              </span>
            </div>
            <p className="text-xs text-[var(--mrs-text-secondary)] mt-0.5">
              Connect strictly by exact M R S ID or Secret Code. No public listings or ID suggestions.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex flex-col items-end rounded-xl border border-[var(--mrs-border-strong)] bg-[var(--mrs-secondary-panel)] px-3 py-1.5">
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-[var(--mrs-text-secondary)] font-mono">Your ID:</span>
                <span className="font-mono text-xs font-bold text-[var(--mrs-text)]">{currentUser.mrsId}</span>
                <button
                  type="button"
                  onClick={handleCopyOwnId}
                  className="text-[var(--mrs-text-muted)] hover:text-[#2563EB] p-0.5"
                  title="Copy your M R S ID"
                  aria-label="Copy M R S ID"
                >
                  {copiedOwnId ? <Check className="h-3.5 w-3.5 text-[var(--mrs-success)]" /> : <Copy className="h-3.5 w-3.5" />}
                </button>
              </div>
              {currentUser.secretCode && (
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="text-[10px] text-[var(--mrs-text-muted)] font-mono">Code:</span>
                  <span className="font-mono text-[10px] font-bold text-[#2563EB] tracking-wider">
                    {currentUser.secretCode}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyOwnCode}
                    className="text-[var(--mrs-text-muted)] hover:text-[#2563EB] p-0.5"
                    title="Copy your Secret Code"
                    aria-label="Copy Secret Code"
                  >
                    {copiedOwnCode ? <Check className="h-3.5 w-3.5 text-[var(--mrs-success)]" /> : <Copy className="h-3.5 w-3.5" />}
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setSubTab('add')}
              className="flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#1D4ED8] active:bg-[#1E40AF] transition"
            >
              <UserPlus className="h-4 w-4" />
              <span>Add</span>
            </button>
          </div>
        </div>

        {/* Sub Navigation Tabs */}
        <div className="mx-auto mt-4 max-w-4xl flex items-center gap-1 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => setSubTab('approved')}
            className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition ${
              subTab === 'approved'
                ? 'bg-[var(--mrs-selected)] text-[var(--mrs-selected-text)] border border-[var(--mrs-border-strong)]'
                : 'text-[var(--mrs-text-secondary)] hover:bg-[var(--mrs-hover)] hover:text-[var(--mrs-text)]'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            <span>My Contacts ({approvedContacts.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('requests')}
            className={`relative flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition ${
              subTab === 'requests'
                ? 'bg-[var(--mrs-selected)] text-[var(--mrs-selected-text)] border border-[var(--mrs-border-strong)]'
                : 'text-[var(--mrs-text-secondary)] hover:bg-[var(--mrs-hover)] hover:text-[var(--mrs-text)]'
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            <span>Requests</span>
            {incomingPending.length > 0 && (
              <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-[#2563EB] px-1 text-[9px] font-bold text-white">
                {incomingPending.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setSubTab('add')}
            className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition ${
              subTab === 'add'
                ? 'bg-[var(--mrs-selected)] text-[var(--mrs-selected-text)] border border-[var(--mrs-border-strong)]'
                : 'text-[var(--mrs-text-secondary)] hover:bg-[var(--mrs-hover)] hover:text-[var(--mrs-text)]'
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>Add by M R S ID</span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('blocked')}
            className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition ${
              subTab === 'blocked'
                ? 'bg-[var(--mrs-selected)] text-[var(--mrs-selected-text)] border border-[var(--mrs-border-strong)]'
                : 'text-[var(--mrs-text-secondary)] hover:bg-[var(--mrs-hover)] hover:text-[var(--mrs-text)]'
            }`}
          >
            <Ban className="h-3.5 w-3.5" />
            <span>Blocked ({blockedMrsIds.length})</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div className="mx-auto mt-3 w-full max-w-4xl px-4">
          <div
            className={`flex items-center justify-between rounded-xl border p-3 text-xs font-semibold ${
              feedback.type === 'success'
                ? 'border-[var(--mrs-success)]/40 bg-[var(--mrs-success-bg)] text-[var(--mrs-success-text)]'
                : 'border-[var(--mrs-error)]/40 bg-[var(--mrs-error-bg)] text-[var(--mrs-error-text)]'
            }`}
          >
            <div className="flex items-center gap-2">
              {feedback.type === 'success' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              aria-label="Dismiss notification"
              className="p-0.5 hover:opacity-75"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-5">
        <div className="mx-auto max-w-4xl">
          {/* TAB 1: APPROVED CONTACTS */}
          {subTab === 'approved' && (
            <div>
              {approvedContacts.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--mrs-border-strong)] bg-[var(--mrs-surface)] py-16 text-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full border border-[var(--mrs-border-strong)] bg-[var(--mrs-selected)] text-[var(--mrs-selected-text)] mb-3">
                    <Users className="h-6 w-6" />
                  </div>
                  <h3 className="font-mono text-sm font-bold text-[var(--mrs-text)]">No contacts yet</h3>
                  <p className="mt-1 max-w-xs text-xs text-[var(--mrs-text-secondary)]">
                    Share your M R S ID or enter a peer&apos;s exact M R S ID to start an encrypted conversation.
                  </p>
                  <button
                    type="button"
                    onClick={() => setSubTab('add')}
                    className="mt-4 flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-bold text-white hover:bg-[#1D4ED8] transition"
                  >
                    <UserPlus className="h-4 w-4" />
                    <span>Connect with M R S ID</span>
                  </button>
                </div>
              ) : (
                <div>
                  <div className="mb-4 relative">
                    <Search className="absolute left-3.5 top-3 h-4 w-4 text-[var(--mrs-text-muted)]" />
                    <input
                      type="text"
                      value={contactSearchQuery}
                      onChange={(e) => setContactSearchQuery(e.target.value)}
                      placeholder="Filter my contacts by Name or M R S ID..."
                      className="w-full rounded-xl border border-[var(--mrs-input-border)] bg-[var(--mrs-input-bg)] pl-10 pr-10 py-2.5 text-xs text-[var(--mrs-input-text)] placeholder-[var(--mrs-input-placeholder)] focus:border-[var(--mrs-input-focus)] focus:outline-none"
                    />
                    {contactSearchQuery && (
                      <button
                        type="button"
                        onClick={() => setContactSearchQuery('')}
                        aria-label="Clear filter"
                        className="absolute right-3.5 top-3 text-[var(--mrs-text-muted)] hover:text-[var(--mrs-text)]"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>

                  {filteredApprovedContacts.length === 0 ? (
                    <div className="rounded-xl border border-[var(--mrs-border)] bg-[var(--mrs-surface)] p-8 text-center text-xs text-[var(--mrs-text-secondary)]">
                      No contacts matching &quot;{contactSearchQuery}&quot;.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {filteredApprovedContacts.map((contact) => (
                        <div
                          key={contact.mrsId}
                          className="flex items-center justify-between rounded-xl border border-[var(--mrs-border)] bg-[var(--mrs-surface)] p-3.5 hover:border-[var(--mrs-border-strong)] hover:bg-[var(--mrs-hover)] transition"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--mrs-border-strong)] bg-[var(--mrs-selected)] font-mono text-sm font-bold text-[var(--mrs-selected-text)]">
                              {contact.mrsId.replace('MRS-', '').slice(0, 3)}
                              {contact.status && (
                                <span
                                  className={`absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-[var(--mrs-surface)] ${
                                    contact.status === 'online'
                                      ? 'bg-[var(--mrs-online)]'
                                      : contact.status === 'away'
                                      ? 'bg-[var(--mrs-away)]'
                                      : 'bg-[var(--mrs-offline)]'
                                  }`}
                                  title={contact.status}
                                />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono text-sm font-bold text-[var(--mrs-text)] truncate">
                                  {contact.mrsId}
                                </span>
                                <span className="text-xs text-[var(--mrs-text-secondary)] truncate">
                                  ({contact.displayName})
                                </span>
                              </div>
                              <p className="text-[11px] text-[var(--mrs-text-muted)] truncate mt-0.5">
                                {contact.statusMessage || 'End-to-end encrypted contact'}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => onSelectUserForChat(contact)}
                              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--mrs-border)] bg-[var(--mrs-secondary-panel)] text-[#2563EB] hover:bg-[var(--mrs-selected)] transition"
                              title="Open encrypted chat"
                              aria-label={`Message ${contact.mrsId}`}
                            >
                              <MessageSquare className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onInitiateCall(contact, 'audio')}
                              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--mrs-border)] bg-[var(--mrs-secondary-panel)] text-[#2563EB] hover:bg-[var(--mrs-selected)] transition"
                              title="Audio Call"
                              aria-label={`Audio call ${contact.mrsId}`}
                            >
                              <Phone className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onInitiateCall(contact, 'video')}
                              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--mrs-border)] bg-[var(--mrs-secondary-panel)] text-[#2563EB] hover:bg-[var(--mrs-selected)] transition"
                              title="Video Call"
                              aria-label={`Video call ${contact.mrsId}`}
                            >
                              <Video className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveContact(contact.mrsId)}
                              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--mrs-border)] bg-[var(--mrs-secondary-panel)] text-[var(--mrs-text-secondary)] hover:bg-[var(--mrs-hover)] hover:text-[var(--mrs-text)] transition"
                              title="Remove contact"
                              aria-label={`Remove ${contact.mrsId}`}
                            >
                              <UserMinus className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleBlockUser(contact.mrsId)}
                              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--mrs-border)] bg-[var(--mrs-secondary-panel)] text-[var(--mrs-text-muted)] hover:border-[var(--mrs-danger)]/40 hover:bg-[var(--mrs-error-bg)] hover:text-[var(--mrs-error-text)] transition"
                              title="Block contact"
                              aria-label={`Block ${contact.mrsId}`}
                            >
                              <Ban className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: PENDING & SENT REQUESTS */}
          {subTab === 'requests' && (
            <div className="space-y-6">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--mrs-text)] mb-3 flex items-center gap-2">
                  <ArrowDownLeft className="h-4 w-4 text-[var(--mrs-success)]" />
                  <span>Received Invitations ({incomingPending.length})</span>
                </h3>
                {incomingPending.length === 0 ? (
                  <p className="text-xs text-[var(--mrs-text-muted)] rounded-xl border border-[var(--mrs-border)] bg-[var(--mrs-surface)] p-4">
                    No incoming connection requests waiting for approval.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {incomingPending.map((req) => (
                      <div
                        key={req.id}
                        className="flex items-center justify-between rounded-xl border border-[var(--mrs-border)] bg-[var(--mrs-surface)] p-3.5"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-sm font-bold text-[var(--mrs-text)]">
                              {req.fromMrsId}
                            </span>
                            <span className="text-xs text-[var(--mrs-text-secondary)]">
                              ({req.fromDisplayName})
                            </span>
                          </div>
                          <span className="text-[11px] text-[var(--mrs-text-muted)] font-mono">
                            Sent {new Date(req.createdAt).toLocaleDateString()}
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleAccept(req)}
                            className="flex items-center gap-1 rounded-lg bg-[#16A34A] px-3 py-1.5 text-xs font-bold text-white hover:opacity-90 transition"
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>Accept</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleReject(req)}
                            className="flex items-center gap-1 rounded-lg border border-[var(--mrs-secondary-btn-border)] bg-[var(--mrs-secondary-btn-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--mrs-secondary-btn-text)] hover:bg-[var(--mrs-hover)] transition"
                          >
                            <X className="h-3.5 w-3.5" />
                            <span>Decline</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--mrs-text)] mb-3 flex items-center gap-2">
                  <ArrowUpRight className="h-4 w-4 text-[#2563EB]" />
                  <span>Sent Invitations ({outgoingPending.length})</span>
                </h3>
                {outgoingPending.length === 0 ? (
                  <p className="text-xs text-[var(--mrs-text-muted)] rounded-xl border border-[var(--mrs-border)] bg-[var(--mrs-surface)] p-4">
                    No pending outgoing invitations.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {outgoingPending.map((req) => (
                      <div
                        key={req.id}
                        className="flex items-center justify-between rounded-xl border border-[var(--mrs-border)] bg-[var(--mrs-surface)] p-3.5"
                      >
                        <div className="flex items-center gap-2.5">
                          <Clock className="h-4 w-4 text-[var(--mrs-warning)]" />
                          <div>
                            <span className="font-mono text-xs font-bold text-[var(--mrs-text)]">
                              Invitation to {req.toMrsId}
                            </span>
                            <span className="text-[11px] text-[var(--mrs-text-secondary)] block">
                              Awaiting peer response
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="rounded bg-[var(--mrs-warning-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--mrs-warning-text)]">
                            Pending
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCancelOutgoing(req.id)}
                            className="rounded-lg border border-[var(--mrs-secondary-btn-border)] bg-[var(--mrs-secondary-btn-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--mrs-secondary-btn-text)] hover:bg-[var(--mrs-error-bg)] hover:text-[var(--mrs-error-text)] transition"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: ADD CONTACT BY EXACT M R S ID / SECRET CODE */}
          {subTab === 'add' && (
            <div className="max-w-lg mx-auto">
              <div className="rounded-2xl border border-[var(--mrs-border-strong)] bg-[var(--mrs-surface)] p-5 sm:p-6 shadow-sm">
                <div className="flex items-center gap-2.5 mb-3">
                  <UserPlus className="h-5 w-5 text-[#2563EB]" />
                  <h3 className="text-sm sm:text-base font-bold text-[var(--mrs-text)]">
                    Connect via Exact M R S ID or Secret Code
                  </h3>
                </div>

                <p className="text-xs text-[var(--mrs-text-secondary)] leading-relaxed">
                  Enter an exact M R S ID or unique Secret Code and press Find. Zero live directory suggestions are displayed.
                </p>

                <form onSubmit={handleExactLookup} className="mt-4 space-y-3">
                  <div>
                    <label className="text-[11px] font-bold text-[var(--mrs-text-secondary)] uppercase tracking-wider block mb-1.5">
                      Exact M R S ID or Secret Code
                    </label>
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <Search className="absolute left-3.5 top-3 h-4 w-4 text-[var(--mrs-text-muted)]" />
                        <input
                          type="text"
                          value={searchIdInput}
                          onChange={(e) => {
                            setSearchIdInput(e.target.value);
                            setLookupResult(null);
                            setLookupError(null);
                          }}
                          placeholder="Enter exact ID or Secret Code"
                          className="w-full rounded-xl border border-[var(--mrs-input-border)] bg-[var(--mrs-input-bg)] py-2.5 pl-10 pr-4 text-xs font-mono text-[var(--mrs-input-text)] placeholder-[var(--mrs-input-placeholder)] focus:border-[var(--mrs-input-focus)] focus:outline-none"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={isSearching || searchIdInput.trim().length < 3}
                        className="rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-bold text-white hover:bg-[#1D4ED8] active:bg-[#1E40AF] disabled:bg-[var(--mrs-primary-disabled)] transition"
                      >
                        {isSearching ? 'Finding...' : 'Find'}
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      id="reqApproval"
                      checked={requirePeerApproval}
                      onChange={(e) => setRequirePeerApproval(e.target.checked)}
                      className="rounded border-[var(--mrs-input-border)] accent-[#2563EB]"
                    />
                    <label htmlFor="reqApproval" className="text-xs text-[var(--mrs-text-secondary)] cursor-pointer">
                      Send as pending invitation (require acceptance before chatting)
                    </label>
                  </div>
                </form>

                {lookupError && (
                  <div className="mt-4 flex items-center gap-2 rounded-xl border border-[var(--mrs-error)]/40 bg-[var(--mrs-error-bg)] p-3 text-xs text-[var(--mrs-error-text)]">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>{lookupError}</span>
                  </div>
                )}

                {/* Exact Lookup Result Card */}
                {lookupResult && (
                  <div className="mt-4 rounded-xl border border-[var(--mrs-success)]/40 bg-[var(--mrs-success-bg)] p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--mrs-success)]/40 bg-[var(--mrs-surface)] font-mono text-sm font-bold text-[var(--mrs-success-text)]">
                          {lookupResult.mrsId.replace('MRS-', '').slice(0, 3)}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-sm font-bold text-[var(--mrs-text)] truncate">
                              {lookupResult.mrsId}
                            </span>
                            <span className="text-xs text-[var(--mrs-text-secondary)] truncate">
                              ({lookupResult.displayName})
                            </span>
                          </div>
                          <span className="text-[11px] text-[var(--mrs-success-text)] font-medium">
                            Exact match found
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleConnect(lookupResult.mrsId)}
                        disabled={isSending}
                        className="shrink-0 rounded-xl bg-[#2563EB] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#1D4ED8] transition disabled:opacity-50"
                      >
                        {isSending ? 'Connecting...' : requirePeerApproval ? 'Send Request' : 'Connect'}
                      </button>
                    </div>
                  </div>
                )}

                <div className="mt-5 pt-4 border-t border-[var(--mrs-border)] flex items-center justify-between text-xs text-[var(--mrs-text-secondary)]">
                  <span>
                    Your M R S ID: <strong className="font-mono text-[var(--mrs-text)]">{currentUser.mrsId}</strong>
                  </span>
                  {currentUser.secretCode && (
                    <span className="font-mono text-[11px] text-[#2563EB] font-semibold">
                      {currentUser.secretCode}
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: BLOCKED CONTACTS */}
          {subTab === 'blocked' && (
            <div>
              {blockedMrsIds.length === 0 ? (
                <div className="rounded-2xl border border-[var(--mrs-border)] bg-[var(--mrs-surface)] p-10 text-center text-xs text-[var(--mrs-text-muted)]">
                  <ShieldCheck className="h-8 w-8 text-[var(--mrs-text-muted)] mx-auto mb-2" />
                  <p>You have not blocked any contacts.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {blockedMrsIds.map((mrsId) => (
                    <div
                      key={mrsId}
                      className="flex items-center justify-between rounded-xl border border-[var(--mrs-border)] bg-[var(--mrs-surface)] p-3.5"
                    >
                      <div className="flex items-center gap-2.5">
                        <Ban className="h-4 w-4 text-[var(--mrs-danger)]" />
                        <span className="font-mono text-sm font-bold text-[var(--mrs-text)]">{mrsId}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleUnblockUser(mrsId)}
                        className="rounded-lg border border-[var(--mrs-secondary-btn-border)] bg-[var(--mrs-secondary-btn-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--mrs-secondary-btn-text)] hover:bg-[var(--mrs-hover)] transition"
                      >
                        Unblock
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
