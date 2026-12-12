export type UserRole =
  | 'super_admin'
  | 'security_admin'
  | 'account_admin'
  | 'officer'
  | 'operative';

export type UserStatus = 'online' | 'away' | 'offline';

export type RegistrationMode = 'open' | 'approval_required';

export interface PrivacySettings {
  profileVisibility: 'everyone' | 'contacts' | 'nobody';
  lastSeenVisibility: 'everyone' | 'contacts' | 'nobody';
  onlineVisibility: 'everyone' | 'contacts' | 'nobody';
  readReceipts: boolean;
  statusAudience: 'all_contacts' | 'selected' | 'excluded';
  statusExcludedUids?: string[];
  statusAllowedUids?: string[];
  defaultDisappearingDurationSeconds: number; // 0 = off, 86400 = 24h, 604800 = 7d, 7776000 = 90d
  blockedMrsIds: string[];
}

export interface MRSUser {
  uid: string;
  mrsId: string; // e.g. "MRS-1001"
  displayName: string;
  secretCode?: string; // Unique secret code for peer discovery (e.g. "SEC-XXXX-XXXX")
  role: UserRole;
  isSuspended: boolean;
  isApproved: boolean; // For verification approval mode
  recoveryEmail?: string;
  isRecoveryEmailVerified?: boolean;
  publicKey: string; // JSON Web Key format string
  keyFingerprint: string; // SHA-256 colon-delimited hex
  status: UserStatus;
  statusMessage?: string;
  avatarUrl?: string;
  lastSeen?: string;
  email?: string;
  privacySettings?: PrivacySettings;
  createdAt: string;
}

export interface ContactRequest {
  id: string;
  fromUid: string;
  fromMrsId: string;
  fromDisplayName: string;
  toUid: string;
  toMrsId: string;
  status: 'pending' | 'accepted' | 'rejected' | 'blocked';
  createdAt: string;
  updatedAt: string;
}

export interface Conversation {
  id: string;
  participantUids: string[];
  participantMrsIds: string[];
  participantNames?: Record<string, string>;
  lastMessageSnippet?: string;
  lastMessageTimestamp?: string;
  unreadCounts?: Record<string, number>;
  typingUsers?: string[];
  pinnedBy?: string[];
  pinnedMessageId?: string;
  pinnedMessageSnippet?: string;
  unreadMarkBy?: string[];
  archivedBy?: string[];
  mutedBy?: string[];
  disappearingDurationSeconds?: number;
  createdAt: string;
  updatedAt: string;
}

export type MessageDeliveryStatus = 'sending' | 'sent' | 'delivered' | 'read' | 'failed';

export interface EncryptedMessage {
  id: string;
  conversationId: string;
  senderUid: string;
  senderMrsId: string;
  recipientUid: string;
  recipientMrsId?: string;
  ciphertext: string; // base64 AES-GCM ciphertext
  iv: string; // base64 12-byte IV
  keyFingerprint: string;
  keyEpoch?: number; // Symmetric forward-secrecy ratchet epoch (rotates every 50 msgs / 24h)
  replyToMessageId?: string;
  replyToSnippet?: string;
  hasAttachment?: boolean;
  attachmentId?: string;
  mediaType?: string; // 'text' | 'image' | 'voice' | 'file'
  viewOnce?: boolean;
  viewedBy?: string[];
  isVoiceNote?: boolean;
  voiceDurationSeconds?: number;
  isEdited?: boolean;
  editedAt?: string;
  forwarded?: boolean;
  reactions?: Record<string, string>; // uid -> emoji reaction
  starredBy?: string[];
  status: MessageDeliveryStatus;
  timestamp: string;
  deliveredAt?: string;
  readAt?: string;
  expiresAt?: string;
  deletedFor?: string[];
  deletedForEveryone?: boolean;
  // Decrypted client cache
  decryptedContent?: string;
  decryptionError?: string;
}

export interface EncryptedAttachment {
  attachmentId: string;
  conversationId: string;
  senderUid: string;
  recipientUid: string;
  fileNameEncrypted: string;
  fileType: string;
  fileSizeBytes: number;
  encryptedPayload: string; // base64 encrypted bytes
  iv: string; // base64 IV
  wrappedFileKey?: string; // Per-file AES-256-GCM key wrapped by conversation key
  wrappedFileKeyIv?: string; // 12-byte IV for wrappedFileKey
  viewOnce?: boolean;
  createdAt: string;
  // Decrypted client cache
  decryptedBlobUrl?: string;
  decryptedFileName?: string;
}

export interface StatusUpdate {
  id: string;
  authorUid: string;
  authorMrsId: string;
  authorDisplayName: string;
  authorAvatarUrl?: string;
  type: 'text' | 'image' | 'video';
  text?: string;
  backgroundColor?: string;
  fontStyle?: string;
  mediaPayloadEncrypted?: string;
  mediaIv?: string;
  mediaType?: string;
  viewers: { uid: string; mrsId: string; viewedAt: string }[];
  audience: 'all_contacts' | 'selected' | 'excluded';
  allowedUids?: string[];
  excludedUids?: string[];
  createdAt: string;
  expiresAt: string;
}

export type CallType = 'audio' | 'video';
export type CallStatus =
  | 'initiating'
  | 'ringing'
  | 'accepted'
  | 'rejected'
  | 'cancelled'
  | 'ended'
  | 'missed'
  | 'failed';

export interface RTCCandidateItem {
  candidate: string;
  sdpMid: string | null;
  sdpMLineIndex: number | null;
  usernameFragment?: string | null;
}

export interface CallSession {
  callId: string;
  callerUid: string;
  callerMrsId: string;
  callerName?: string;
  calleeUid: string;
  calleeMrsId: string;
  calleeName?: string;
  type: CallType;
  status: CallStatus;
  offer?: RTCSessionDescriptionInit;
  answer?: RTCSessionDescriptionInit;
  callerCandidates?: RTCCandidateItem[];
  calleeCandidates?: RTCCandidateItem[];
  createdAt: string;
  endedAt?: string;
  durationSeconds?: number;
  failureReason?: string;
}

export interface CallRecord {
  id: string;
  callId: string;
  callerUid: string;
  callerMrsId: string;
  callerName: string;
  calleeUid: string;
  calleeMrsId: string;
  calleeName: string;
  type: CallType;
  status: 'completed' | 'missed' | 'rejected' | 'failed';
  durationSeconds: number;
  timestamp: string;
}

export interface AuditLogEntry {
  id: string;
  eventType: string;
  actorUid: string;
  targetUid?: string;
  details: string;
  ipHint?: string;
  timestamp: string;
}

export interface SecurityIncident {
  id: string;
  incidentRef: string;
  category: 'suspicious_login' | 'harassment' | 'unauthorized_access' | 'malware_report' | 'other';
  reportedByMrsId: string;
  targetMrsId?: string;
  status: 'open' | 'investigating' | 'resolved' | 'dismissed';
  assignedOfficer?: string;
  details: string;
  resolutionNotes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ExceptionalAccessRequest {
  id: string;
  requestedBy: string;
  incidentRef: string;
  justification: string;
  targetMrsId: string;
  resourceType: 'call_metadata' | 'status_history' | 'security_telemetry';
  status: 'pending' | 'approved' | 'rejected' | 'expired';
  approvedBy?: string;
  expiresAt?: string;
  createdAt: string;
}

export interface TestResult {
  id: number;
  title: string;
  category: string;
  status: 'pending' | 'running' | 'passed' | 'failed' | 'skipped';
  message: string;
  durationMs?: number;
  details?: string;
}
