import React, { useState, useEffect, useRef } from 'react';
import { MRSUser, EncryptedAttachment } from '../types';
import {
  saveEncryptedAttachment,
  subscribeToAttachments,
  sendEncryptedMessage,
  logAuditEvent,
} from '../lib/firestore-service';
import { apiFetch } from '../lib/api-client';
import {
  getConversationKey,
  decryptBinary,
  encryptText,
  decryptText,
  encryptFileWithFreshKey,
  decryptFileWithWrappedKey,
} from '../crypto/e2ee';
import { compressImageUnder300KB } from '../lib/media-utils';
import {
  FileText,
  Upload,
  Download,
  X,
  Lock,
  AlertTriangle,
  Film,
  Music,
  Image as ImageIcon,
  Archive,
  Eye,
} from 'lucide-react';

interface AttachmentModalProps {
  conversationId: string;
  currentUser: MRSUser;
  peerUser: MRSUser;
  localPrivateKey: CryptoKey;
  onClose: () => void;
}

interface DecryptedCacheItem {
  blobUrl: string;
  fileName: string;
  fileType: string;
}

export const AttachmentModal: React.FC<AttachmentModalProps> = ({
  conversationId,
  currentUser,
  peerUser,
  localPrivateKey,
  onClose,
}) => {
  const [attachments, setAttachments] = useState<EncryptedAttachment[]>([]);
  const [decryptedFiles, setDecryptedFiles] = useState<Record<string, DecryptedCacheItem>>({});
  const [previewAttachmentId, setPreviewAttachmentId] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [isEncrypting, setIsEncrypting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sharedKey, setSharedKey] = useState<CryptoKey | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const createdUrlsRef = useRef<string[]>([]);

  useEffect(() => {
    return () => {
      createdUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  useEffect(() => {
    async function getKey() {
      try {
        const key = await getConversationKey(
          localPrivateKey,
          peerUser.publicKey,
          currentUser.mrsId,
          peerUser.mrsId
        );
        setSharedKey(key);
      } catch (err) {
        console.error('[AttachmentModal] Could not derive conversation key:', err);
      }
    }
    getKey();
  }, [currentUser.mrsId, localPrivateKey, peerUser.publicKey, peerUser.mrsId]);

  useEffect(() => {
    const unsubscribe = subscribeToAttachments(conversationId, currentUser.uid, (atts) => {
      setAttachments(atts);
    });
    return () => {
      unsubscribe?.();
    };
  }, [conversationId, currentUser.uid]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !sharedKey) return;

    setErrorMsg(null);
    setUploadProgress(10);
    setIsEncrypting(true);
    abortControllerRef.current = new AbortController();

    try {
      // Compress images strictly under 300 KB client-side before encryption
      let payloadBuffer: ArrayBuffer;
      let effectiveType = file.type || 'application/octet-stream';
      let effectiveSize = file.size;

      if (file.type.startsWith('image/')) {
        const compressed = await compressImageUnder300KB(file);
        payloadBuffer = compressed.buffer;
        effectiveType = compressed.mimeType;
        effectiveSize = compressed.bytes;
      } else {
        payloadBuffer = await file.arrayBuffer();
      }

      // 1. Authenticated server-side validation
      const valRes = await apiFetch('/api/attachments/validate', {
        method: 'POST',
        body: JSON.stringify({
          fileName: file.name,
          fileType: effectiveType,
          fileSizeBytes: effectiveSize,
        }),
        signal: abortControllerRef.current.signal,
      });

      if (!valRes.ok) {
        const errJson = await valRes.json().catch(() => ({}));
        throw new Error(errJson.error || 'Server rejected file validation');
      }

      setUploadProgress(35);
      setUploadProgress(60);

      // 2. Client-side Per-File Fresh AES-256-GCM encryption + wrapping raw key under channel key
      const { encryptedPayload, iv, wrappedFileKey, wrappedFileKeyIv } =
        await encryptFileWithFreshKey(payloadBuffer, sharedKey);
      const encryptedNameObj = await encryptText(file.name, sharedKey);
      const encryptedFileName = `${encryptedNameObj.iv}:${encryptedNameObj.ciphertext}`;

      setUploadProgress(80);
      const attachmentId = `att_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;

      // 3. Upload ciphertext to authenticated backend vault with recipient ACL
      const vaultRes = await apiFetch('/api/attachments/upload', {
        method: 'POST',
        body: JSON.stringify({
          attachmentId,
          conversationId,
          recipientUid: peerUser.uid,
          allowedUids: [peerUser.uid],
          encryptedPayload,
        }),
        signal: abortControllerRef.current.signal,
      });
      if (!vaultRes.ok) {
        const vErr = await vaultRes.json().catch(() => ({}));
        throw new Error(vErr.error || 'Failed to upload encrypted file to vault.');
      }

      const firestorePayload = effectiveSize < 600 * 1024 ? encryptedPayload : 'vault-stored';

      const attachmentRecord: EncryptedAttachment = {
        attachmentId,
        conversationId,
        senderUid: currentUser.uid,
        recipientUid: peerUser.uid,
        fileNameEncrypted: encryptedFileName,
        fileType: effectiveType,
        fileSizeBytes: effectiveSize,
        encryptedPayload: firestorePayload,
        iv,
        wrappedFileKey,
        wrappedFileKeyIv,
        createdAt: new Date().toISOString(),
      };

      // 4. Record metadata in Firestore
      await saveEncryptedAttachment(attachmentRecord);

      // 5. Send encrypted message reference
      const msgCipher = await encryptText(`Shared encrypted file: ${file.name}`, sharedKey);
      await sendEncryptedMessage(conversationId, {
        conversationId,
        senderUid: currentUser.uid,
        senderMrsId: currentUser.mrsId,
        recipientUid: peerUser.uid,
        recipientMrsId: peerUser.mrsId,
        ciphertext: msgCipher.ciphertext,
        iv: msgCipher.iv,
        keyFingerprint: currentUser.keyFingerprint || 'device-local-key',
        hasAttachment: true,
        attachmentId,
        mediaType: effectiveType.startsWith('image/') ? 'image' : 'file',
        status: 'sent',
        timestamp: new Date().toISOString(),
        deletedFor: [],
      });

      await logAuditEvent({
        eventType: 'ATTACHMENT_ENCRYPTED_UPLOAD',
        actorUid: currentUser.uid,
        targetUid: peerUser.uid,
        details: `Encrypted file (${effectiveSize} bytes) with per-file AES-256-GCM key uploaded to ${conversationId}.`,
      });

      setUploadProgress(100);
      setTimeout(() => setUploadProgress(null), 900);
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        setErrorMsg('Upload cancelled.');
      } else {
        setErrorMsg(err instanceof Error ? err.message : String(err));
      }
      setUploadProgress(null);
    } finally {
      setIsEncrypting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const cancelUpload = () => {
    abortControllerRef.current?.abort();
  };

  const decryptAttachmentToCache = async (att: EncryptedAttachment): Promise<DecryptedCacheItem | null> => {
    if (!sharedKey) return null;
    if (decryptedFiles[att.attachmentId]) return decryptedFiles[att.attachmentId];

    setErrorMsg(null);
    let payloadToDecrypt = att.encryptedPayload;

    if (!payloadToDecrypt || payloadToDecrypt === 'vault-stored') {
      const res = await apiFetch(`/api/attachments/${att.attachmentId}`);
      if (res.ok) {
        const data = await res.json();
        payloadToDecrypt = data.encryptedPayload;
      }
    }

    if (!payloadToDecrypt || payloadToDecrypt === 'vault-stored') {
      throw new Error('Encrypted file payload is unavailable from the server vault.');
    }

    const decryptedBuffer =
      att.wrappedFileKey && att.wrappedFileKeyIv
        ? await decryptFileWithWrappedKey(
            payloadToDecrypt,
            att.iv,
            att.wrappedFileKey,
            att.wrappedFileKeyIv,
            sharedKey
          )
        : await decryptBinary(payloadToDecrypt, att.iv, sharedKey);

    let fileName = 'decrypted_file';
    try {
      const sepIdx = att.fileNameEncrypted.indexOf(':');
      if (sepIdx > 0) {
        const nameIv = att.fileNameEncrypted.slice(0, sepIdx);
        const nameCipher = att.fileNameEncrypted.slice(sepIdx + 1);
        fileName = await decryptText(nameCipher, nameIv, sharedKey);
      } else {
        fileName = await decryptText(att.fileNameEncrypted, att.iv, sharedKey);
      }
    } catch {
      // ignore fallback filename error
    }

    const blob = new Blob([decryptedBuffer], { type: att.fileType || 'application/octet-stream' });
    const blobUrl = URL.createObjectURL(blob);
    createdUrlsRef.current.push(blobUrl);

    const item: DecryptedCacheItem = {
      blobUrl,
      fileName,
      fileType: att.fileType || 'application/octet-stream',
    };
    setDecryptedFiles((prev) => ({
      ...prev,
      [att.attachmentId]: item,
    }));
    return item;
  };

  const handleDecryptAndDownload = async (att: EncryptedAttachment) => {
    try {
      const item = await decryptAttachmentToCache(att);
      if (!item) return;

      const link = document.createElement('a');
      link.href = item.blobUrl;
      link.download = item.fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Decryption failed: Required conversation key is missing.'
      );
    }
  };

  const handlePreview = async (att: EncryptedAttachment) => {
    if (previewAttachmentId === att.attachmentId) {
      setPreviewAttachmentId(null);
      return;
    }
    try {
      const item = await decryptAttachmentToCache(att);
      if (item) setPreviewAttachmentId(att.attachmentId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to decrypt attachment for preview.');
    }
  };

  const getFileIcon = (fileType: string) => {
    if (fileType.includes('image')) return <ImageIcon className="h-4 w-4 text-[#2563EB]" />;
    if (fileType.includes('video')) return <Film className="h-4 w-4 text-[#2563EB]" />;
    if (fileType.includes('audio')) return <Music className="h-4 w-4 text-[var(--mrs-warning)]" />;
    if (fileType.includes('zip')) return <Archive className="h-4 w-4 text-[var(--mrs-success)]" />;
    return <FileText className="h-4 w-4 text-[var(--mrs-text-secondary)]" />;
  };

  const isPreviewable = (fileType: string) =>
    fileType.startsWith('image/') ||
    fileType.startsWith('audio/') ||
    fileType.startsWith('video/') ||
    fileType === 'application/pdf';

  const previewItem = previewAttachmentId ? decryptedFiles[previewAttachmentId] : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="flex flex-col w-full max-w-lg max-h-[85vh] rounded-2xl border border-[var(--mrs-border-strong)] bg-[var(--mrs-surface)] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--mrs-border)] bg-[var(--mrs-secondary-panel)] p-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--mrs-border-strong)] bg-[var(--mrs-selected)] text-[var(--mrs-selected-text)]">
              <Lock className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[var(--mrs-text)]">Encrypted Vault Attachments</h3>
              <p className="text-[11px] text-[var(--mrs-text-secondary)] font-mono">
                Channel with {peerUser.mrsId}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close attachments"
            className="rounded-lg p-1.5 text-[var(--mrs-text-muted)] hover:bg-[var(--mrs-hover)] hover:text-[var(--mrs-text)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Upload Zone */}
        <div className="p-4 border-b border-[var(--mrs-border)] bg-[var(--mrs-surface)]">
          <input
            ref={fileInputRef}
            type="file"
            onChange={handleFileChange}
            disabled={isEncrypting}
            className="hidden"
            accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip,.jpg,.jpeg,.png,.webp,.mp3,.wav,.mp4"
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isEncrypting}
            className="w-full flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-[var(--mrs-border-strong)] bg-[var(--mrs-secondary-panel)] p-5 text-center hover:border-[#2563EB] hover:bg-[var(--mrs-selected)] transition"
          >
            <Upload className="h-7 w-7 text-[#2563EB] mb-2" />
            <p className="text-xs font-bold text-[var(--mrs-text)]">
              Select File to Encrypt &amp; Send
            </p>
            <p className="text-[11px] text-[var(--mrs-text-secondary)] mt-1">
              PDF, DOCX, XLSX, PPTX, TXT, ZIP, PNG, JPG, WEBP, MP3, WAV, MP4 (Max 25 MB)
            </p>
          </button>

          {uploadProgress !== null && (
            <div className="mt-3">
              <div className="flex items-center justify-between text-[11px] font-mono text-[var(--mrs-text-secondary)] mb-1">
                <span>Encrypting with AES-256-GCM...</span>
                <span>{uploadProgress}%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--mrs-border)]">
                <div
                  className="h-full bg-[#2563EB] transition-all duration-300"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
              <button
                type="button"
                onClick={cancelUpload}
                className="mt-2 text-[11px] font-semibold text-[var(--mrs-error-text)] hover:underline"
              >
                Cancel Upload
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="mt-3 flex items-center gap-2 rounded-lg border border-[var(--mrs-error)]/40 bg-[var(--mrs-error-bg)] p-2.5 text-xs text-[var(--mrs-error-text)]">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span className="flex-1">{errorMsg}</span>
            </div>
          )}
        </div>

        {/* Inline Decrypted Document / Media Preview */}
        {previewItem && (
          <div className="border-b border-[var(--mrs-border)] bg-[var(--mrs-surface)] p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="font-mono text-xs font-bold text-[var(--mrs-text)] truncate">
                {previewItem.fileName}
              </span>
              <button
                type="button"
                onClick={() => setPreviewAttachmentId(null)}
                className="text-xs font-semibold text-[var(--mrs-text-secondary)] hover:text-[var(--mrs-text)]"
              >
                Close Preview
              </button>
            </div>
            {previewItem.fileType.startsWith('image/') && (
              <img
                src={previewItem.blobUrl}
                alt={previewItem.fileName}
                className="max-h-52 w-full object-contain rounded-lg border border-[var(--mrs-border)] bg-[var(--mrs-secondary-panel)]"
              />
            )}
            {previewItem.fileType.startsWith('audio/') && (
              <audio controls src={previewItem.blobUrl} className="w-full" />
            )}
            {previewItem.fileType.startsWith('video/') && (
              <video
                controls
                src={previewItem.blobUrl}
                className="max-h-52 w-full rounded-lg border border-[var(--mrs-border)] bg-black"
              />
            )}
            {previewItem.fileType === 'application/pdf' && (
              <iframe
                src={previewItem.blobUrl}
                title={previewItem.fileName}
                className="h-56 w-full rounded-lg border border-[var(--mrs-border)] bg-white"
              />
            )}
          </div>
        )}

        {/* Existing Attachments List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          <h4 className="text-[11px] font-bold uppercase tracking-wider text-[var(--mrs-text-secondary)] mb-2">
            Conversation Vault Files ({attachments.length})
          </h4>

          {attachments.length === 0 ? (
            <div className="text-center py-8 text-xs text-[var(--mrs-text-muted)]">
              No files uploaded to this conversation yet.
            </div>
          ) : (
            attachments.map((att) => {
              const isMine = att.senderUid === currentUser.uid;
              const cached = decryptedFiles[att.attachmentId];

              return (
                <div
                  key={att.attachmentId}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--mrs-border)] bg-[var(--mrs-secondary-panel)] p-3 hover:border-[var(--mrs-border-strong)] transition"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--mrs-border)] bg-[var(--mrs-surface)]">
                      {getFileIcon(att.fileType)}
                    </div>
                    <div className="min-w-0">
                      <p className="font-mono text-xs font-bold text-[var(--mrs-text)] truncate">
                        {cached?.fileName || `Encrypted File (${(att.fileSizeBytes / (1024 * 1024)).toFixed(2)} MB)`}
                      </p>
                      <div className="flex items-center gap-2 text-[10px] text-[var(--mrs-text-secondary)] font-mono">
                        <span>{isMine ? 'Sent by you' : `From ${peerUser.mrsId}`}</span>
                        <span>•</span>
                        <span>{new Date(att.createdAt).toLocaleDateString()}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {isPreviewable(att.fileType) && (
                      <button
                        type="button"
                        onClick={() => handlePreview(att)}
                        className="flex items-center gap-1 rounded-lg border border-[var(--mrs-secondary-btn-border)] bg-[var(--mrs-secondary-btn-bg)] px-2.5 py-1.5 text-xs font-semibold text-[var(--mrs-secondary-btn-text)] hover:bg-[var(--mrs-hover)] transition"
                        title="Decrypt & Preview"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>{previewAttachmentId === att.attachmentId ? 'Hide' : 'View'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDecryptAndDownload(att)}
                      className="flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] transition"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Save</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
