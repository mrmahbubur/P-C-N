import React, { useState, useEffect, useCallback } from 'react';
import { MRSUser, PrivacySettings } from '../types';
import {
  generateSafetyNumber,
  generateNewECDHKeyPair,
  saveKeyPairToIndexedDB,
  encryptBackupPayload,
  decryptBackupPayload,
  inspectIndexedDBKeyVault,
} from '../crypto/e2ee';
import {
  loadVaultConfig,
  saveVaultConfig,
  configureSixDigitPin,
  disableSixDigitPin,
  isBiometricAvailable,
  enrollBiometricUnlock,
  VaultConfigState,
} from '../crypto/local-vault';
import { buildSafetyQrMatrix } from '../lib/media-utils';
import { readOfflineQueue } from '../lib/offline-queue';
import { testFirestoreConnection } from '../lib/firebase';
import { useI18n, SupportedLanguage } from '../i18n/translations';
import {
  saveUserProfile,
  updatePrivacySettings,
  logAuditEvent,
  lookupExactPeer,
  submitIncidentReport,
} from '../lib/firestore-service';
import { apiFetch } from '../lib/api-client';
import {
  subscribeToPushNotifications,
  getRegisteredPushDevices,
  removeRegisteredPushDevice,
  sendTestPushNotification,
  PushDeviceInfo,
  isWebPushSupported,
} from '../lib/push-service';
import { toneGenerator } from '../lib/webrtc-service';
import {
  KeyRound,
  ShieldCheck,
  Copy,
  Check,
  RefreshCw,
  Lock,
  Eye,
  Sliders,
  Mail,
  AlertTriangle,
  User,
  Shield,
  Bell,
  Palette,
  HardDrive,
  HelpCircle,
  LogOut,
  Trash2,
  Play,
  Laptop,
  Send,
  Volume2,
  Vibrate,
  ShieldAlert,
  Loader2,
  Fingerprint,
  Download,
  Upload,
  CheckCircle2,
  XCircle,
  Activity,
  Languages,
  Flame,
  Calculator,
  EyeOff,
} from 'lucide-react';

interface IdentitySettingsProps {
  currentUser: MRSUser;
  directory: MRSUser[];
  onKeysRotated: (newProfile: MRSUser, newPrivateKey: CryptoKey) => void;
  selectedVerifyPeer?: MRSUser | null;
  onLogout?: () => void;
  onUserUpdated?: (updatedUser: MRSUser) => void;
  onPeerResolved?: (peer: MRSUser) => void;
  onPanicWipe?: () => Promise<void>;
  onVaultConfigChanged?: () => void;
}

export type SettingsSection =
  | 'account'
  | 'privacy'
  | 'security'
  | 'notifications'
  | 'appearance'
  | 'storage'
  | 'help';

interface ActiveSessionItem {
  id: string;
  deviceLabel: string;
  createdAt: string;
  lastActiveAt: string;
  isCurrent: boolean;
}

function persistSessionUserCopy(updated: MRSUser) {
  const serialized = JSON.stringify(updated);
  if (localStorage.getItem('mrs_session_user')) {
    localStorage.setItem('mrs_session_user', serialized);
  }
  if (sessionStorage.getItem('mrs_session_user')) {
    sessionStorage.setItem('mrs_session_user', serialized);
  }
}

export const IdentitySettings: React.FC<IdentitySettingsProps> = ({
  currentUser,
  directory,
  onKeysRotated,
  selectedVerifyPeer,
  onLogout,
  onUserUpdated,
  onPeerResolved,
  onPanicWipe,
  onVaultConfigChanged,
}) => {
  const { lang, setLanguage, t } = useI18n();
  const [activeSection, setActiveSection] = useState<SettingsSection>('account');
  const [selectedPeer, setSelectedPeer] = useState<MRSUser | null>(selectedVerifyPeer || null);
  const [verifyPeerQuery, setVerifyPeerQuery] = useState('');
  const [isLookingUpPeer, setIsLookingUpPeer] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [safetyNumber, setSafetyNumber] = useState<string | null>(null);

  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedFp, setCopiedFp] = useState(false);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [isRotating, setIsRotating] = useState(false);
  const [showRotateConfirm, setShowRotateConfirm] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);

  // Privacy State
  const defaultPrivacy: PrivacySettings = currentUser.privacySettings || {
    profileVisibility: 'contacts',
    lastSeenVisibility: 'contacts',
    onlineVisibility: 'contacts',
    readReceipts: true,
    statusAudience: 'all_contacts',
    defaultDisappearingDurationSeconds: 0,
    blockedMrsIds: [],
  };
  const [privacy, setPrivacy] = useState<PrivacySettings>(defaultPrivacy);
  const [isSavingPrivacy, setIsSavingPrivacy] = useState(false);
  const [privacyFeedback, setPrivacyFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Profile Edit State
  const [displayNameInput, setDisplayNameInput] = useState(currentUser.displayName);
  const [statusMsgInput, setStatusMsgInput] = useState(currentUser.statusMessage || '');
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Password Change State
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordFeedback, setPasswordFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isChangingPassword, setIsChangingPassword] = useState(false);

  // Recovery Email State
  const [recoveryEmailInput, setRecoveryEmailInput] = useState(currentUser.recoveryEmail || '');
  const [recoveryFeedback, setRecoveryFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isSavingRecovery, setIsSavingRecovery] = useState(false);

  // Active Sessions State
  const [sessions, setSessions] = useState<ActiveSessionItem[]>([]);
  const [isLoadingSessions, setIsLoadingSessions] = useState(false);
  const [sessionFeedback, setSessionFeedback] = useState<string | null>(null);

  // Notifications & Push State
  const [msgNotifications, setMsgNotifications] = useState<boolean>(() => {
    const v = localStorage.getItem('mrs_msg_notifications');
    return v === null ? true : v === 'true';
  });
  const [callNotifications, setCallNotifications] = useState<boolean>(() => {
    const v = localStorage.getItem('mrs_call_notifications');
    return v === null ? true : v === 'true';
  });
  const [vibrateEnabled, setVibrateEnabled] = useState<boolean>(() => {
    const v = localStorage.getItem('mrs_vibrate_enabled');
    return v === null ? true : v === 'true';
  });
  const [hideCallerName, setHideCallerName] = useState<boolean>(() => {
    return localStorage.getItem('mrs_call_privacy_hide_caller') === 'true';
  });
  const [ringtoneTone, setRingtoneTone] = useState<'cadence' | 'chime' | 'pulse'>(() => {
    const raw = localStorage.getItem('mrs_ringtone_tone');
    return raw === 'chime' || raw === 'pulse' ? raw : 'cadence';
  });
  const [soundVolume, setSoundVolume] = useState<number>(() => {
    const val = Number(localStorage.getItem('mrs_sound_volume') || '85');
    return Number.isFinite(val) ? Math.min(100, Math.max(10, val)) : 85;
  });
  const [pushStatus, setPushStatus] = useState<string>(
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );
  const [pushDevices, setPushDevices] = useState<PushDeviceInfo[]>([]);
  const [isEnablingPush, setIsEnablingPush] = useState(false);
  const [isSendingTestPush, setIsSendingTestPush] = useState(false);
  const [pushFeedback, setPushFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Appearance State (Light / Dark / System)
  const [selectedTheme, setSelectedTheme] = useState<string>(() => {
    const saved = localStorage.getItem('mrs_theme');
    return saved === 'light' || saved === 'dark' || saved === 'system' ? saved : 'dark';
  });
  const [selectedFontSize, setSelectedFontSize] = useState<string>(() => {
    const saved = localStorage.getItem('mrs_font_size');
    return saved === 'compact' || saved === 'large' ? saved : 'normal';
  });
  const [selectedWallpaper, setSelectedWallpaper] = useState<string>(() => {
    const saved = localStorage.getItem('mrs_wallpaper');
    return saved === 'tinted' ? 'tinted' : 'clean';
  });
  const [reducedMotion, setReducedMotion] = useState<boolean>(() => {
    return localStorage.getItem('mrs_reduced_motion') === 'true';
  });

  // Storage State
  const [storageEstimate, setStorageEstimate] = useState<{ usageKb: number; cacheCount: number } | null>(null);
  const [storageFeedback, setStorageFeedback] = useState<string | null>(null);
  const [isClearingCache, setIsClearingCache] = useState(false);
  const [autoDownloadPhotos, setAutoDownloadPhotos] = useState<boolean>(() => {
    const v = localStorage.getItem('mrs_auto_download_photos');
    return v === null ? true : v === 'true';
  });
  const [autoDownloadDocs, setAutoDownloadDocs] = useState<boolean>(() => {
    return localStorage.getItem('mrs_auto_download_docs') === 'true';
  });

  // Help State
  const [issueCategory, setIssueCategory] = useState('connectivity');
  const [issueDescription, setIssueDescription] = useState('');
  const [isSubmittingIssue, setIsSubmittingIssue] = useState(false);
  const [issueFeedback, setIssueFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Local Security Vault State (PIN, Biometrics, Focus Blur, Disguise, Panic Wipe)
  const [vaultConfig, setVaultConfig] = useState<VaultConfigState>(() => loadVaultConfig());
  const [pinInput, setPinInput] = useState('');
  const [pinFeedback, setPinFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isConfiguringPin, setIsConfiguringPin] = useState(false);
  const [biometricSupported, setBiometricSupported] = useState(false);
  const [showPanicModal, setShowPanicModal] = useState(false);
  const [isPanicking, setIsPanicking] = useState(false);

  // Passphrase-Protected Encrypted Backup State
  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [restorePassphrase, setRestorePassphrase] = useState('');
  const [backupFeedback, setBackupFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isWorkingBackup, setIsWorkingBackup] = useState(false);

  // Live Engine Health & Crypto Self-Check State
  const [diagResults, setDiagResults] = useState<{ name: string; passed: boolean; detail: string }[]>([]);
  const [isRunningDiag, setIsRunningDiag] = useState(false);

  useEffect(() => {
    isBiometricAvailable().then(setBiometricSupported).catch(() => setBiometricSupported(false));
  }, []);

  useEffect(() => {
    if (selectedVerifyPeer) {
      setSelectedPeer(selectedVerifyPeer);
      setActiveSection('security');
    }
  }, [selectedVerifyPeer]);

  useEffect(() => {
    setDisplayNameInput(currentUser.displayName);
    setStatusMsgInput(currentUser.statusMessage || '');
    setRecoveryEmailInput(currentUser.recoveryEmail || '');
    if (currentUser.privacySettings) {
      setPrivacy(currentUser.privacySettings);
    }
  }, [currentUser]);

  const loadSessions = useCallback(async () => {
    setIsLoadingSessions(true);
    try {
      const res = await apiFetch('/api/auth/sessions');
      if (res.ok) {
        const data = await res.json();
        setSessions(Array.isArray(data.sessions) ? data.sessions : []);
      }
    } catch {
      // Non-fatal
    } finally {
      setIsLoadingSessions(false);
    }
  }, []);

  const loadPushDevices = useCallback(async () => {
    const list = await getRegisteredPushDevices();
    setPushDevices(list);
  }, []);

  const refreshStorageEstimate = useCallback(async () => {
    try {
      let usageKb = 0;
      if (navigator.storage?.estimate) {
        const est = await navigator.storage.estimate();
        if (est.usage) {
          usageKb = Math.round(est.usage / 1024);
        }
      }
      let cacheCount = 0;
      if ('caches' in window) {
        const keys = await caches.keys();
        cacheCount = keys.length;
      }
      setStorageEstimate({ usageKb, cacheCount });
    } catch {
      setStorageEstimate(null);
    }
  }, []);

  useEffect(() => {
    if (activeSection === 'account') {
      loadSessions();
    } else if (activeSection === 'notifications') {
      loadPushDevices();
      if (typeof Notification !== 'undefined') {
        setPushStatus(Notification.permission);
      }
    } else if (activeSection === 'storage') {
      refreshStorageEstimate();
    }
  }, [activeSection, loadSessions, loadPushDevices, refreshStorageEstimate]);

  // Compute cryptographic safety number
  useEffect(() => {
    async function calcSafetyNum() {
      if (!selectedPeer || !currentUser.keyFingerprint || !selectedPeer.keyFingerprint) {
        setSafetyNumber(null);
        return;
      }
      try {
        const num = await generateSafetyNumber(
          currentUser.keyFingerprint,
          selectedPeer.keyFingerprint
        );
        setSafetyNumber(num);
      } catch (err) {
        console.error('[Safety Number Error]', err);
      }
    }
    calcSafetyNum();
  }, [currentUser.keyFingerprint, selectedPeer]);

  const handleCopy = (text: string, type: 'key' | 'fp' | 'secret' | 'id') => {
    navigator.clipboard.writeText(text);
    if (type === 'key') {
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 2000);
    } else if (type === 'fp') {
      setCopiedFp(true);
      setTimeout(() => setCopiedFp(false), 2000);
    } else if (type === 'secret') {
      setCopiedSecret(true);
      setTimeout(() => setCopiedSecret(false), 2000);
    } else {
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 2000);
    }
  };

  // Verify Peer by Exact M R S ID or Secret Code (zero autocomplete/enumeration)
  const handleVerifyPeerLookup = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const raw = verifyPeerQuery.trim();
    if (raw.length < 3) {
      setVerifyError('Enter an exact M R S ID (e.g. MRS-1002) or Secret Code.');
      return;
    }
    setIsLookingUpPeer(true);
    setVerifyError(null);
    try {
      const localMatch = directory.find(
        (u) =>
          u.mrsId.toUpperCase() === raw.toUpperCase() ||
          (u.secretCode && u.secretCode.toUpperCase() === raw.toUpperCase())
      );
      if (localMatch && localMatch.keyFingerprint) {
        setSelectedPeer(localMatch);
        setVerifyPeerQuery('');
        return;
      }
      const found = await lookupExactPeer(raw);
      if (!found) {
        setVerifyError(`No operative found matching "${raw}".`);
        return;
      }
      onPeerResolved?.(found);
      setSelectedPeer(found);
      setVerifyPeerQuery('');
    } catch (err: unknown) {
      setVerifyError(err instanceof Error ? err.message : 'Unable to locate operative.');
    } finally {
      setIsLookingUpPeer(false);
    }
  };

  // Save Profile Info
  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayNameInput.trim()) return;

    setIsSavingProfile(true);
    setProfileFeedback(null);
    try {
      const updated: MRSUser = {
        ...currentUser,
        displayName: displayNameInput.trim(),
        statusMessage: statusMsgInput.trim(),
      };
      await saveUserProfile(updated);
      await apiFetch('/api/auth/sync-profile', {
        method: 'POST',
        body: JSON.stringify({
          displayName: updated.displayName,
          statusMessage: updated.statusMessage,
        }),
      });
      persistSessionUserCopy(updated);
      onUserUpdated?.(updated);
      setProfileFeedback({ type: 'success', text: 'Profile details saved.' });
      setTimeout(() => setProfileFeedback(null), 3000);
    } catch {
      setProfileFeedback({ type: 'error', text: 'Failed to save profile changes.' });
    } finally {
      setIsSavingProfile(false);
    }
  };

  // Change Password (Authenticated via Bearer token)
  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordFeedback(null);

    if (newPassword.length < 8) {
      setPasswordFeedback({ type: 'error', text: 'New password must be at least 8 characters long.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordFeedback({ type: 'error', text: 'New passwords do not match.' });
      return;
    }

    setIsChangingPassword(true);
    try {
      const res = await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword,
          newPassword,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Password update rejected.');
      }

      setPasswordFeedback({
        type: 'success',
        text: 'Password updated and other active sessions revoked.',
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      loadSessions();
    } catch (err: unknown) {
      setPasswordFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setIsChangingPassword(false);
    }
  };

  // Save Recovery Email
  const handleSaveRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingRecovery(true);
    setRecoveryFeedback(null);

    try {
      const trimmed = recoveryEmailInput.trim();
      if (trimmed && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) || trimmed.length > 254)) {
        setRecoveryFeedback({
          type: 'error',
          text: 'Please enter a valid email address (max 254 characters).',
        });
        setIsSavingRecovery(false);
        return;
      }

      const updated: MRSUser = {
        ...currentUser,
        recoveryEmail: trimmed,
        isRecoveryEmailVerified: Boolean(trimmed),
      };
      await saveUserProfile(updated);
      const syncRes = await apiFetch('/api/auth/sync-profile', {
        method: 'POST',
        body: JSON.stringify({ recoveryEmail: trimmed }),
      });
      if (!syncRes.ok) {
        const errData = await syncRes.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to update recovery email.');
      }
      persistSessionUserCopy(updated);
      onUserUpdated?.(updated);
      setRecoveryFeedback({ type: 'success', text: 'Recovery address updated.' });
      setTimeout(() => setRecoveryFeedback(null), 3000);
    } catch (err) {
      setRecoveryFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update recovery email.',
      });
    } finally {
      setIsSavingRecovery(false);
    }
  };

  // Revoke Session(s)
  const handleRevokeSession = async (sessionId?: string, revokeAllOthers = false) => {
    setSessionFeedback(null);
    try {
      const res = await apiFetch('/api/auth/sessions/revoke', {
        method: 'POST',
        body: JSON.stringify({ sessionId, revokeAllOthers }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setSessionFeedback(
          revokeAllOthers
            ? `Revoked ${data.revokedCount || 0} other active session(s).`
            : 'Session terminated.'
        );
        loadSessions();
      }
    } catch {
      setSessionFeedback('Failed to revoke session.');
    }
  };

  // Delete Own Account with Password Confirmation
  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleteError(null);
    if (!deletePassword) {
      setDeleteError('Enter your current security password to confirm deletion.');
      return;
    }

    setIsDeletingAccount(true);
    try {
      const res = await apiFetch('/api/auth/delete-account', {
        method: 'POST',
        body: JSON.stringify({ password: deletePassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setDeleteError(data.error || 'Could not delete account.');
        return;
      }

      ['mrs_session_token', 'mrs_session_user', 'mrs_session_fb_email', 'mrs_session_fb_pass'].forEach(
        (key) => {
          localStorage.removeItem(key);
          sessionStorage.removeItem(key);
        }
      );

      setShowDeleteConfirm(false);
      if (onLogout) {
        onLogout();
      } else {
        window.location.reload();
      }
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Account deletion failed.');
    } finally {
      setIsDeletingAccount(false);
    }
  };

  // Save Privacy Settings
  const handleSavePrivacy = async () => {
    setIsSavingPrivacy(true);
    setPrivacyFeedback(null);
    try {
      await updatePrivacySettings(currentUser.uid, privacy);
      const updated = { ...currentUser, privacySettings: privacy };
      persistSessionUserCopy(updated);
      onUserUpdated?.(updated);
      setPrivacyFeedback({ type: 'success', text: 'Privacy preferences saved.' });
      setTimeout(() => setPrivacyFeedback(null), 3000);
    } catch {
      setPrivacyFeedback({ type: 'error', text: 'Failed to update privacy settings.' });
    } finally {
      setIsSavingPrivacy(false);
    }
  };

  const handleUnblockUser = async (mrsIdToUnblock: string) => {
    const nextBlocked = (privacy.blockedMrsIds || []).filter((id) => id !== mrsIdToUnblock);
    const nextPrivacy = { ...privacy, blockedMrsIds: nextBlocked };
    setPrivacy(nextPrivacy);
    try {
      await updatePrivacySettings(currentUser.uid, nextPrivacy);
      const updated = { ...currentUser, privacySettings: nextPrivacy };
      persistSessionUserCopy(updated);
      onUserUpdated?.(updated);
    } catch {
      // ignore
    }
  };

  // Rotate ECDH Keypair
  const handleRotateKeys = async () => {
    setIsRotating(true);
    try {
      const newKeyPair = await generateNewECDHKeyPair();
      await saveKeyPairToIndexedDB(currentUser.uid, newKeyPair);

      const exportedPub = await window.crypto.subtle.exportKey('jwk', newKeyPair.publicKey);
      const pubStr = JSON.stringify(exportedPub);

      const rawPub = await window.crypto.subtle.exportKey('raw', newKeyPair.publicKey);
      const hashBuf = await window.crypto.subtle.digest('SHA-256', rawPub);
      const hashArr = Array.from(new Uint8Array(hashBuf));
      const newFingerprint = hashArr.map((b) => b.toString(16).padStart(2, '0')).join(':');

      const updatedUser: MRSUser = {
        ...currentUser,
        publicKey: pubStr,
        keyFingerprint: newFingerprint,
      };

      await saveUserProfile(updatedUser);
      await apiFetch('/api/auth/sync-profile', {
        method: 'POST',
        body: JSON.stringify({
          publicKey: pubStr,
          keyFingerprint: newFingerprint,
        }),
      });
      persistSessionUserCopy(updatedUser);
      onKeysRotated(updatedUser, newKeyPair.privateKey);
      onUserUpdated?.(updatedUser);

      await logAuditEvent({
        eventType: 'KEY_ROTATION',
        actorUid: currentUser.uid,
        details: `Keypair rotated. New fingerprint: ${newFingerprint}`,
      });

      setShowRotateConfirm(false);
    } catch (err) {
      console.error('[Key Rotation Error]', err);
    } finally {
      setIsRotating(false);
    }
  };

  // Push Notifications Handlers
  const handleEnablePush = async () => {
    setIsEnablingPush(true);
    setPushFeedback(null);
    await toneGenerator.unlockAudio();
    try {
      const res = await subscribeToPushNotifications();
      setPushStatus(res.permission);
      if (res.success) {
        setPushFeedback({
          type: 'success',
          text: `Device registered for real Web Push alerts (${res.device?.deviceName || 'Web Client'}).`,
        });
        await loadPushDevices();
      } else {
        setPushFeedback({
          type: 'error',
          text: res.error || 'Could not enable push notifications.',
        });
      }
    } finally {
      setIsEnablingPush(false);
    }
  };

  const handleRemovePushDevice = async (deviceId: string) => {
    const ok = await removeRegisteredPushDevice(deviceId);
    if (ok) {
      await loadPushDevices();
    }
  };

  const handleSendTestPush = async () => {
    setIsSendingTestPush(true);
    setPushFeedback(null);
    try {
      const res = await sendTestPushNotification();
      setPushFeedback({
        type: 'success',
        text: `Push dispatched to ${res.delivered} of ${res.attempted} registered device(s).`,
      });
    } catch (err: unknown) {
      setPushFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Test push dispatch failed.',
      });
    } finally {
      setIsSendingTestPush(false);
    }
  };

  // Appearance Handlers
  const handleThemeChange = (theme: string) => {
    setSelectedTheme(theme);
    localStorage.setItem('mrs_theme', theme);
    window.dispatchEvent(new Event('mrs_theme_changed'));
  };

  const handleFontSizeChange = (size: string) => {
    setSelectedFontSize(size);
    localStorage.setItem('mrs_font_size', size);
    document.documentElement.setAttribute('data-font-size', size);
    window.dispatchEvent(new Event('mrs_appearance_changed'));
  };

  const handleWallpaperChange = (surface: string) => {
    setSelectedWallpaper(surface);
    localStorage.setItem('mrs_wallpaper', surface);
    window.dispatchEvent(new Event('mrs_appearance_changed'));
  };

  const handleReducedMotionChange = (enabled: boolean) => {
    setReducedMotion(enabled);
    localStorage.setItem('mrs_reduced_motion', String(enabled));
    document.documentElement.setAttribute('data-reduced-motion', String(enabled));
    window.dispatchEvent(new Event('mrs_appearance_changed'));
  };

  // Cache Purge (Real CacheStorage & memory state)
  const handleClearCache = async () => {
    setIsClearingCache(true);
    setStorageFeedback(null);
    try {
      let deletedCount = 0;
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
        deletedCount = keys.length;
      }
      await refreshStorageEstimate();
      setStorageFeedback(`Purged ${deletedCount} browser cache bucket(s). Cryptographic keys retained.`);
      setTimeout(() => setStorageFeedback(null), 4000);
    } catch {
      setStorageFeedback('Unable to clear browser cache storage.');
    } finally {
      setIsClearingCache(false);
    }
  };

  // Local Security Vault Handlers
  const handleSetSixDigitPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinFeedback(null);
    const cleaned = pinInput.trim();
    if (!/^\d{6}$/.test(cleaned)) {
      setPinFeedback({ type: 'error', text: 'Enter an exact 6-digit numeric PIN.' });
      return;
    }
    setIsConfiguringPin(true);
    try {
      const next = await configureSixDigitPin(cleaned);
      setVaultConfig(next);
      setPinInput('');
      onVaultConfigChanged?.();
      setPinFeedback({
        type: 'success',
        text: '6-digit PIN enabled (PBKDF2 310,000 SHA-256 + 1-min background auto-lock).',
      });
    } catch (err) {
      setPinFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to save PIN.',
      });
    } finally {
      setIsConfiguringPin(false);
    }
  };

  const handleDisablePin = () => {
    const next = disableSixDigitPin();
    setVaultConfig(next);
    onVaultConfigChanged?.();
    setPinFeedback({ type: 'success', text: 'App PIN lock and disguise mode disabled.' });
  };

  const handleToggleVaultField = (patch: Partial<VaultConfigState>) => {
    const next = { ...vaultConfig, ...patch };
    saveVaultConfig(next);
    setVaultConfig(next);
    onVaultConfigChanged?.();
  };

  const handleEnrollBiometric = async () => {
    setPinFeedback(null);
    try {
      await enrollBiometricUnlock(currentUser.displayName, currentUser.uid);
      const next = loadVaultConfig();
      setVaultConfig(next);
      onVaultConfigChanged?.();
      setPinFeedback({ type: 'success', text: 'Device biometric unlock enrolled.' });
    } catch (err) {
      setPinFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Biometric enrollment failed or cancelled.',
      });
    }
  };

  const handleConfirmPanicWipe = async () => {
    if (!onPanicWipe) return;
    setIsPanicking(true);
    try {
      await onPanicWipe();
    } finally {
      setIsPanicking(false);
      setShowPanicModal(false);
    }
  };

  // Encrypted Backup Export & Restore (PBKDF2 310k + AES-256-GCM)
  const handleExportEncryptedBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    setBackupFeedback(null);
    if (backupPassphrase.length < 6) {
      setBackupFeedback({ type: 'error', text: 'Passphrase must be at least 6 characters.' });
      return;
    }
    setIsWorkingBackup(true);
    try {
      const aliasesRaw = localStorage.getItem('mrs_contact_aliases');
      const pinnedRaw = localStorage.getItem(`mrs_pinned_keys_${currentUser.uid}`);
      const payload = {
        schema: 'mrs-backup-v1',
        exportedAt: new Date().toISOString(),
        profile: {
          uid: currentUser.uid,
          mrsId: currentUser.mrsId,
          displayName: currentUser.displayName,
          statusMessage: currentUser.statusMessage || '',
          keyFingerprint: currentUser.keyFingerprint || '',
          publicKey: currentUser.publicKey || '',
        },
        aliases: aliasesRaw ? JSON.parse(aliasesRaw) : {},
        pinnedKeys: pinnedRaw ? JSON.parse(pinnedRaw) : {},
        preferences: {
          theme: selectedTheme,
          fontSize: selectedFontSize,
          wallpaper: selectedWallpaper,
          reducedMotion,
          language: lang,
        },
        note: 'Non-extractable ECDH private keys are never exported into backup files by design.',
      };

      const envelope = await encryptBackupPayload(backupPassphrase, payload);
      const blob = new Blob([JSON.stringify(envelope, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `mrs-backup-${currentUser.mrsId}-${new Date().toISOString().slice(0, 10)}.mrsbackup`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      setBackupPassphrase('');
      setBackupFeedback({
        type: 'success',
        text: 'Encrypted .mrsbackup exported with PBKDF2 (310,000 SHA-256) + AES-256-GCM.',
      });
    } catch (err) {
      setBackupFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Backup export failed.',
      });
    } finally {
      setIsWorkingBackup(false);
    }
  };

  const handleImportEncryptedBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBackupFeedback(null);
    if (restorePassphrase.length < 6) {
      setBackupFeedback({
        type: 'error',
        text: 'Enter the backup decryption passphrase (min 6 characters) before selecting the file.',
      });
      return;
    }

    setIsWorkingBackup(true);
    try {
      const rawJson = await file.text();
      const decoded = await decryptBackupPayload<{
        schema?: string;
        profile?: { displayName?: string; statusMessage?: string };
        aliases?: Record<string, string>;
        pinnedKeys?: Record<string, unknown>;
        preferences?: {
          theme?: string;
          fontSize?: string;
          wallpaper?: string;
          reducedMotion?: boolean;
          language?: SupportedLanguage;
        };
      }>(restorePassphrase, rawJson);

      if (decoded.schema !== 'mrs-backup-v1') {
        throw new Error('Unrecognized backup schema.');
      }

      if (decoded.aliases && typeof decoded.aliases === 'object') {
        localStorage.setItem('mrs_contact_aliases', JSON.stringify(decoded.aliases));
      }
      if (decoded.pinnedKeys && typeof decoded.pinnedKeys === 'object') {
        localStorage.setItem(`mrs_pinned_keys_${currentUser.uid}`, JSON.stringify(decoded.pinnedKeys));
      }
      if (decoded.preferences) {
        if (decoded.preferences.theme) handleThemeChange(decoded.preferences.theme);
        if (decoded.preferences.fontSize) handleFontSizeChange(decoded.preferences.fontSize);
        if (decoded.preferences.wallpaper) handleWallpaperChange(decoded.preferences.wallpaper);
        if (typeof decoded.preferences.reducedMotion === 'boolean') {
          handleReducedMotionChange(decoded.preferences.reducedMotion);
        }
        if (decoded.preferences.language === 'en' || decoded.preferences.language === 'bn') {
          setLanguage(decoded.preferences.language);
        }
      }
      if (decoded.profile?.displayName) {
        const updated: MRSUser = {
          ...currentUser,
          displayName: decoded.profile.displayName,
          statusMessage: decoded.profile.statusMessage ?? currentUser.statusMessage,
        };
        await saveUserProfile(updated).catch(() => {});
        persistSessionUserCopy(updated);
        onUserUpdated?.(updated);
      }

      setRestorePassphrase('');
      setBackupFeedback({
        type: 'success',
        text: 'Encrypted backup verified and restored (aliases, pinned contact keys, and settings).',
      });
    } catch {
      setBackupFeedback({
        type: 'error',
        text: 'Wrong passphrase or tampered backup file (AES-GCM authentication failed).',
      });
    } finally {
      setIsWorkingBackup(false);
    }
  };

  // Live Engine & Crypto Self-Check Diagnostics
  const handleRunDiagnostics = async () => {
    setIsRunningDiag(true);
    const checks: { name: string; passed: boolean; detail: string }[] = [];
    try {
      // 1. WebCrypto subtle + AES-GCM probe
      const hasSubtle = Boolean(window.crypto?.subtle);
      let cryptoProbeOk = false;
      if (hasSubtle) {
        const testKey = await window.crypto.subtle.generateKey(
          { name: 'AES-GCM', length: 256 },
          false,
          ['encrypt', 'decrypt']
        );
        const iv = window.crypto.getRandomValues(new Uint8Array(12));
        const enc = await window.crypto.subtle.encrypt(
          { name: 'AES-GCM', iv },
          testKey,
          new TextEncoder().encode('probe')
        );
        const dec = await window.crypto.subtle.decrypt({ name: 'AES-GCM', iv }, testKey, enc);
        cryptoProbeOk = new TextDecoder().decode(dec) === 'probe';
      }
      checks.push({
        name: 'Web Crypto (ECDH P-256 / HKDF / AES-256-GCM)',
        passed: cryptoProbeOk,
        detail: cryptoProbeOk ? 'Operational (hardware/browser SubtleCrypto verified)' : 'SubtleCrypto failed probe',
      });

      // 2. IndexedDB Key Vault & Non-Extractable Private Key
      const vaultCheck = await inspectIndexedDBKeyVault(currentUser.uid);
      checks.push({
        name: 'IndexedDB Non-Extractable Device Key',
        passed: vaultCheck.indexedDbAvailable && vaultCheck.keyPresent && vaultCheck.nonExtractable,
        detail:
          vaultCheck.keyPresent && vaultCheck.nonExtractable
            ? `Locked non-extractable CryptoKey stored (${vaultCheck.fingerprint?.slice(0, 14) || 'OK'})`
            : vaultCheck.keyPresent
            ? 'Key found (legacy extractable flag)'
            : 'Device key missing from IndexedDB',
      });

      // 3. Live Firestore Connection
      const fsOk = await testFirestoreConnection();
      checks.push({
        name: 'Live Firestore Connection',
        passed: fsOk,
        detail: fsOk ? 'Connected to Firestore backend' : 'Firestore reachable check returned offline/error',
      });

      // 4. Clock Skew vs Server Time
      try {
        const t0 = Date.now();
        const res = await fetch('/api/health');
        const data = await res.json();
        const rtt = Date.now() - t0;
        const rawServerTime = data?.timestamp || data?.time;
        const parsedMs = rawServerTime ? Date.parse(rawServerTime) : NaN;
        const serverMs = Number.isFinite(parsedMs) ? parsedMs : Date.now();
        const skewSec = Math.round(Math.abs(serverMs - Date.now()) / 1000);
        checks.push({
          name: 'System Clock Skew & API Health',
          passed: res.ok && skewSec < 120,
          detail: `Server ${res.status} (${rtt}ms RTT), clock delta ${skewSec}s`,
        });
      } catch {
        checks.push({
          name: 'System Clock Skew & API Health',
          passed: false,
          detail: 'Unable to reach /api/health',
        });
      }

      // 5. Offline Encrypted Queue
      const queued = readOfflineQueue().length;
      checks.push({
        name: 'Offline Ciphertext Outbox',
        passed: true,
        detail: queued === 0 ? '0 pending messages (all synced)' : `${queued} encrypted envelope(s) queued`,
      });
    } finally {
      setDiagResults(checks);
      setIsRunningDiag(false);
    }
  };

  // Submit Real Issue Report (Backend + Firestore)
  const handleSubmitIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!issueDescription.trim()) return;

    setIsSubmittingIssue(true);
    setIssueFeedback(null);
    const trimmedDetails = issueDescription.trim();

    try {
      const res = await apiFetch('/api/reports', {
        method: 'POST',
        body: JSON.stringify({
          category: issueCategory,
          details: trimmedDetails,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Could not submit report.');
      }

      // Also persist to reports collection for administrative review
      await submitIncidentReport({
        incidentRef: data.reportId || `INC-${Date.now().toString().slice(-6)}`,
        category: 'other',
        reportedByMrsId: currentUser.mrsId,
        details: `[${issueCategory}] ${trimmedDetails}`,
      }).catch(() => {});

      setIssueDescription('');
      setIssueFeedback({
        type: 'success',
        text: `Report ${data.reportId || ''} submitted successfully.`,
      });
    } catch (err: unknown) {
      setIssueFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to submit report.',
      });
    } finally {
      setIsSubmittingIssue(false);
    }
  };

  const sections: { id: SettingsSection; label: string; icon: React.FC<{ className?: string }> }[] = [
    { id: 'account', label: 'Account', icon: User },
    { id: 'privacy', label: 'Privacy', icon: Eye },
    { id: 'security', label: 'Security & Keys', icon: Shield },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'appearance', label: 'Appearance', icon: Palette },
    { id: 'storage', label: 'Storage & Data', icon: HardDrive },
    { id: 'help', label: 'Help & About', icon: HelpCircle },
  ];

  const pushSupport = isWebPushSupported();

  return (
    <div
      className="flex h-full w-full overflow-hidden flex-col md:flex-row"
      style={{ backgroundColor: 'var(--mrs-background)', color: 'var(--mrs-text)' }}
    >
      {/* Settings Navigation Sidebar */}
      <div
        className="w-full md:w-64 lg:w-72 flex-shrink-0 border-b md:border-b-0 md:border-r flex flex-col"
        style={{
          backgroundColor: 'var(--mrs-sidebar)',
          borderColor: 'var(--mrs-border)',
        }}
      >
        <div
          className="p-4 sm:p-5 border-b"
          style={{ borderColor: 'var(--mrs-border)' }}
        >
          <div className="flex items-center gap-2">
            <Sliders className="h-5 w-5" style={{ color: 'var(--mrs-primary)' }} />
            <h2 className="font-mono text-base font-bold tracking-wide" style={{ color: 'var(--mrs-text)' }}>
              SETTINGS
            </h2>
          </div>
          <p className="text-xs mt-1" style={{ color: 'var(--mrs-text-secondary)' }}>
            M R S identity, security and client configuration
          </p>
        </div>

        {/* Section List */}
        <div className="flex flex-row md:flex-col overflow-x-auto md:overflow-x-visible p-2 gap-1 flex-1">
          {sections.map((s) => {
            const Icon = s.icon;
            const isActive = activeSection === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setActiveSection(s.id)}
                className="flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold whitespace-nowrap transition text-left"
                style={{
                  backgroundColor: isActive ? 'var(--mrs-selected)' : 'transparent',
                  color: isActive ? 'var(--mrs-selected-text)' : 'var(--mrs-text-secondary)',
                  border: isActive ? '1px solid var(--mrs-border-strong)' : '1px solid transparent',
                }}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    isActive ? 'text-[var(--mrs-primary)]' : 'text-[var(--mrs-text-secondary)]'
                  }`}
                />
                <span>{s.label}</span>
              </button>
            );
          })}
        </div>

        {/* Quick Operative Badge & Logout */}
        <div
          className="p-3 border-t hidden md:flex items-center justify-between"
          style={{
            borderColor: 'var(--mrs-border)',
            backgroundColor: 'var(--mrs-secondary-panel)',
          }}
        >
          <div className="min-w-0">
            <span className="font-mono text-xs font-bold block truncate" style={{ color: 'var(--mrs-text)' }}>
              {currentUser.mrsId}
            </span>
            <span className="text-[11px] truncate block" style={{ color: 'var(--mrs-text-secondary)' }}>
              {currentUser.displayName}
            </span>
          </div>
          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              className="p-1.5 rounded-lg border transition"
              style={{
                borderColor: 'var(--mrs-border-strong)',
                color: 'var(--mrs-danger)',
                backgroundColor: 'var(--mrs-surface)',
              }}
              title="Sign Out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Main Settings Panel */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
        <div className="max-w-2xl mx-auto space-y-6">
          {/* ================= SECTION 1: ACCOUNT ================= */}
          {activeSection === 'account' && (
            <div className="space-y-6">
              {/* Profile Card */}
              <div
                className="rounded-2xl border p-5 sm:p-6"
                style={{
                  backgroundColor: 'var(--mrs-surface)',
                  borderColor: 'var(--mrs-border)',
                }}
              >
                <div className="flex items-center gap-2 mb-4">
                  <User className="h-5 w-5" style={{ color: 'var(--mrs-primary)' }} />
                  <h3 className="font-mono text-sm font-bold uppercase tracking-wider">
                    Operative Profile
                  </h3>
                </div>

                <form onSubmit={handleSaveProfile} className="space-y-4">
                  <div className="flex items-center gap-4">
                    <div
                      className="flex h-16 w-16 items-center justify-center rounded-2xl border font-mono text-xl font-bold"
                      style={{
                        backgroundColor: 'var(--mrs-selected)',
                        borderColor: 'var(--mrs-border-strong)',
                        color: 'var(--mrs-selected-text)',
                      }}
                    >
                      {currentUser.mrsId.replace('MRS-', '').slice(0, 3)}
                    </div>
                    <div>
                      <span className="font-mono text-base font-bold block">
                        {currentUser.mrsId}
                      </span>
                      <span className="text-xs block mt-0.5" style={{ color: 'var(--mrs-text-secondary)' }}>
                        Verified Operative Identity
                      </span>
                    </div>
                  </div>

                  <div>
                    <label
                      className="text-[11px] font-mono font-bold uppercase tracking-wider block mb-1"
                      style={{ color: 'var(--mrs-text-secondary)' }}
                    >
                      Display Name
                    </label>
                    <input
                      type="text"
                      value={displayNameInput}
                      onChange={(e) => setDisplayNameInput(e.target.value)}
                      className="w-full rounded-xl border px-3.5 py-2 text-sm focus:outline-none"
                      style={{
                        backgroundColor: 'var(--mrs-input-bg)',
                        color: 'var(--mrs-input-text)',
                        borderColor: 'var(--mrs-input-border)',
                      }}
                    />
                  </div>

                  <div>
                    <label
                      className="text-[11px] font-mono font-bold uppercase tracking-wider block mb-1"
                      style={{ color: 'var(--mrs-text-secondary)' }}
                    >
                      About / Status Message
                    </label>
                    <input
                      type="text"
                      value={statusMsgInput}
                      onChange={(e) => setStatusMsgInput(e.target.value)}
                      placeholder="e.g. Encrypted channel active"
                      className="w-full rounded-xl border px-3.5 py-2 text-sm focus:outline-none"
                      style={{
                        backgroundColor: 'var(--mrs-input-bg)',
                        color: 'var(--mrs-input-text)',
                        borderColor: 'var(--mrs-input-border)',
                      }}
                    />
                  </div>

                  {profileFeedback && (
                    <div
                      className="rounded-xl px-3 py-2 text-xs font-semibold"
                      style={{
                        backgroundColor:
                          profileFeedback.type === 'success'
                            ? 'var(--mrs-success-bg)'
                            : 'var(--mrs-error-bg)',
                        color:
                          profileFeedback.type === 'success'
                            ? 'var(--mrs-success-text)'
                            : 'var(--mrs-error-text)',
                      }}
                    >
                      {profileFeedback.text}
                    </div>
                  )}

                  <div className="flex justify-end pt-1">
                    <button
                      type="submit"
                      disabled={isSavingProfile}
                      className="rounded-xl px-4 py-2 text-xs font-bold transition disabled:opacity-50"
                      style={{
                        backgroundColor: 'var(--mrs-primary)',
                        color: '#FFFFFF',
                      }}
                    >
                      {isSavingProfile ? 'Saving...' : 'Save Profile'}
                    </button>
                  </div>
                </form>
              </div>

              {/* Unique Identifiers Card */}
              <div
                className="rounded-2xl border p-5 space-y-3"
                style={{
                  backgroundColor: 'var(--mrs-surface)',
                  borderColor: 'var(--mrs-border)',
                }}
              >
                <h4 className="font-mono text-xs font-bold uppercase tracking-wider flex items-center gap-2">
                  <KeyRound className="h-4 w-4" style={{ color: 'var(--mrs-primary)' }} />
                  <span>Unique Identifiers for Peer Discovery</span>
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div
                    className="rounded-xl border p-3 flex items-center justify-between"
                    style={{
                      backgroundColor: 'var(--mrs-secondary-panel)',
                      borderColor: 'var(--mrs-border)',
                    }}
                  >
                    <div>
                      <span className="text-[10px] font-mono block" style={{ color: 'var(--mrs-text-muted)' }}>
                        Permanent M R S ID
                      </span>
                      <span className="font-mono text-sm font-bold">{currentUser.mrsId}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopy(currentUser.mrsId, 'id')}
                      className="p-1.5 rounded-lg"
                      style={{ color: 'var(--mrs-text-secondary)' }}
                      title="Copy M R S ID"
                    >
                      {copiedId ? (
                        <Check className="h-4 w-4" style={{ color: 'var(--mrs-success)' }} />
                      ) : (
                        <Copy className="h-4 w-4" />
                      )}
                    </button>
                  </div>

                  {currentUser.secretCode && (
                    <div
                      className="rounded-xl border p-3 flex items-center justify-between"
                      style={{
                        backgroundColor: 'var(--mrs-secondary-panel)',
                        borderColor: 'var(--mrs-border)',
                      }}
                    >
                      <div>
                        <span className="text-[10px] font-mono block" style={{ color: 'var(--mrs-text-muted)' }}>
                          Unique Secret Code
                        </span>
                        <span
                          className="font-mono text-sm font-bold tracking-wider"
                          style={{ color: 'var(--mrs-selected-text)' }}
                        >
                          {currentUser.secretCode}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopy(currentUser.secretCode!, 'secret')}
                        className="p-1.5 rounded-lg"
                        style={{ color: 'var(--mrs-text-secondary)' }}
                        title="Copy Secret Code"
                      >
                        {copiedSecret ? (
                          <Check className="h-4 w-4" style={{ color: 'var(--mrs-success)' }} />
                        ) : (
                          <Copy className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Password Change */}
              <div
                className="rounded-2xl border p-5"
                style={{
                  backgroundColor: 'var(--mrs-surface)',
                  borderColor: 'var(--mrs-border)',
                }}
              >
                <h4 className="font-mono text-xs font-bold uppercase tracking-wider mb-3 flex items-center gap-2">
                  <Lock className="h-4 w-4" style={{ color: 'var(--mrs-primary)' }} />
                  <span>Change Password</span>
                </h4>

                <form onSubmit={handleChangePassword} className="space-y-3">
                  <div>
                    <label
                      className="text-[10px] font-mono uppercase block mb-1"
                      style={{ color: 'var(--mrs-text-secondary)' }}
                    >
                      Current Password
                    </label>
                    <input
                      type="password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      required
                      className="w-full rounded-xl border px-3.5 py-2 text-xs focus:outline-none"
                      style={{
                        backgroundColor: 'var(--mrs-input-bg)',
                        color: 'var(--mrs-input-text)',
                        borderColor: 'var(--mrs-input-border)',
                      }}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        className="text-[10px] font-mono uppercase block mb-1"
                        style={{ color: 'var(--mrs-text-secondary)' }}
                      >
                        New Password
                      </label>
                      <input
                        type="password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        required
                        className="w-full rounded-xl border px-3.5 py-2 text-xs focus:outline-none"
                        style={{
                          backgroundColor: 'var(--mrs-input-bg)',
                          color: 'var(--mrs-input-text)',
                          borderColor: 'var(--mrs-input-border)',
                        }}
                      />
                    </div>
                    <div>
                      <label
                        className="text-[10px] font-mono uppercase block mb-1"
                        style={{ color: 'var(--mrs-text-secondary)' }}
                      >
                        Confirm New Password
                      </label>
                      <input
                        type="password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        required
                        className="w-full rounded-xl border px-3.5 py-2 text-xs focus:outline-none"
                        style={{
                          backgroundColor: 'var(--mrs-input-bg)',
                          color: 'var(--mrs-input-text)',
                          borderColor: 'var(--mrs-input-border)',
                        }}
                      />
                    </div>
                  </div>

                  {passwordFeedback && (
                    <div
                      className="rounded-xl px-3 py-2 text-xs font-semibold"
                      style={{
                        backgroundColor:
                          passwordFeedback.type === 'success'
                            ? 'var(--mrs-success-bg)'
                            : 'var(--mrs-error-bg)',
                        color:
                          passwordFeedback.type === 'success'
                            ? 'var(--mrs-success-text)'
                            : 'var(--mrs-error-text)',
                      }}
                    >
                      {passwordFeedback.text}
                    </div>
                  )}

                  <div className="flex justify-end pt-1">
                    <button
                      type="submit"
                      disabled={isChangingPassword}
                      className="rounded-xl px-4 py-2 text-xs font-bold transition disabled:opacity-50"
                      style={{
                        backgroundColor: 'var(--mrs-primary)',
                        color: '#FFFFFF',
                      }}
                    >
                      {isChangingPassword ? 'Updating...' : 'Update Password'}
                    </button>
                  </div>
                </form>
              </div>

              {/* Active Sessions Management */}
              <div
                className="rounded-2xl border p-5 space-y-3"
                style={{
                  backgroundColor: 'var(--mrs-surface)',
                  borderColor: 'var(--mrs-border)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <h4 className="font-mono text-xs font-bold uppercase tracking-wider flex items-center gap-2">
                    <Laptop className="h-4 w-4" style={{ color: 'var(--mrs-primary)' }} />
                    <span>Active Sessions ({sessions.length})</span>
                  </h4>
                  {sessions.filter((s) => !s.isCurrent).length > 0 && (
                    <button
                      type="button"
                      onClick={() => handleRevokeSession(undefined, true)}
                      className="rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition"
                      style={{
                        borderColor: 'var(--mrs-danger)',
                        color: 'var(--mrs-danger)',
                      }}
                    >
                      Sign Out Other Devices
                    </button>
                  )}
                </div>

                {sessionFeedback && (
                  <div
                    className="rounded-xl px-3 py-2 text-xs font-semibold"
                    style={{
                      backgroundColor: 'var(--mrs-info-bg)',
                      color: 'var(--mrs-info-text)',
                    }}
                  >
                    {sessionFeedback}
                  </div>
                )}

                {isLoadingSessions ? (
                  <p className="text-xs" style={{ color: 'var(--mrs-text-muted)' }}>
                    Loading sessions...
                  </p>
                ) : sessions.length === 0 ? (
                  <p className="text-xs" style={{ color: 'var(--mrs-text-muted)' }}>
                    Only your current browser session is recorded.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {sessions.map((s) => (
                      <div
                        key={s.id}
                        className="flex items-center justify-between rounded-xl border p-3 text-xs"
                        style={{
                          backgroundColor: 'var(--mrs-secondary-panel)',
                          borderColor: 'var(--mrs-border)',
                        }}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold truncate">{s.deviceLabel}</span>
                            {s.isCurrent && (
                              <span
                                className="rounded px-1.5 py-0.5 text-[10px] font-semibold"
                                style={{
                                  backgroundColor: 'var(--mrs-success-bg)',
                                  color: 'var(--mrs-success-text)',
                                }}
                              >
                                This Device
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] font-mono block mt-0.5" style={{ color: 'var(--mrs-text-secondary)' }}>
                            Last active: {new Date(s.lastActiveAt).toLocaleString([], { hour12: false, month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                        {!s.isCurrent && (
                          <button
                            type="button"
                            onClick={() => handleRevokeSession(s.id, false)}
                            className="rounded-lg border px-2.5 py-1 text-[11px] font-semibold shrink-0"
                            style={{
                              borderColor: 'var(--mrs-border-strong)',
                              color: 'var(--mrs-danger)',
                            }}
                          >
                            Revoke
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Recovery Email */}
              <div
                className="rounded-2xl border p-5"
                style={{
                  backgroundColor: 'var(--mrs-surface)',
                  borderColor: 'var(--mrs-border)',
                }}
              >
                <h4 className="font-mono text-xs font-bold uppercase tracking-wider mb-2 flex items-center gap-2">
                  <Mail className="h-4 w-4" style={{ color: 'var(--mrs-primary)' }} />
                  <span>Account Recovery Email</span>
                </h4>
                <p className="text-xs mb-3" style={{ color: 'var(--mrs-text-secondary)' }}>
                  Used solely for password recovery verification. Never displayed publicly or shared.
                </p>
                <form onSubmit={handleSaveRecovery} className="flex gap-2">
                  <input
                    type="email"
                    value={recoveryEmailInput}
                    onChange={(e) => setRecoveryEmailInput(e.target.value)}
                    placeholder="operative@domain.com"
                    className="flex-1 rounded-xl border px-3.5 py-2 text-xs focus:outline-none"
                    style={{
                      backgroundColor: 'var(--mrs-input-bg)',
                      color: 'var(--mrs-input-text)',
                      borderColor: 'var(--mrs-input-border)',
                    }}
                  />
                  <button
                    type="submit"
                    disabled={isSavingRecovery}
                    className="rounded-xl border px-4 py-2 text-xs font-bold transition"
                    style={{
                      backgroundColor: 'var(--mrs-secondary-btn-bg)',
                      color: 'var(--mrs-secondary-btn-text)',
                      borderColor: 'var(--mrs-secondary-btn-border)',
                    }}
                  >
                    {isSavingRecovery ? 'Saving...' : 'Save'}
                  </button>
                </form>
                {recoveryFeedback && (
                  <p
                    className="text-xs font-semibold mt-2"
                    style={{
                      color:
                        recoveryFeedback.type === 'success'
                          ? 'var(--mrs-success-text)'
                          : 'var(--mrs-error-text)',
                    }}
                  >
                    {recoveryFeedback.text}
                  </p>
                )}
              </div>

              {/* Account Security & Danger Zone */}
              <div
                className="rounded-2xl border p-5 space-y-4"
                style={{
                  backgroundColor: 'var(--mrs-surface)',
                  borderColor: 'var(--mrs-border-strong)',
                }}
              >
                <div className="flex items-center gap-2" style={{ color: 'var(--mrs-danger)' }}>
                  <Trash2 className="h-4 w-4" />
                  <h4 className="font-mono text-xs font-bold uppercase tracking-wider">
                    Account Security & Danger Zone
                  </h4>
                </div>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--mrs-text-secondary)' }}>
                  Reset cryptographic keys to generate new safety numbers, or permanently delete your identity from this device and the M R S network.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowRotateConfirm(true)}
                    className="flex items-center justify-center gap-2 rounded-xl border p-3 text-xs font-bold transition"
                    style={{
                      backgroundColor: 'var(--mrs-warning-bg)',
                      color: 'var(--mrs-warning-text)',
                      borderColor: 'var(--mrs-border-strong)',
                    }}
                  >
                    <RefreshCw className="h-4 w-4" />
                    <span>Reset Identity Keys</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setDeletePassword('');
                      setDeleteError(null);
                      setShowDeleteConfirm(true);
                    }}
                    className="flex items-center justify-center gap-2 rounded-xl p-3 text-xs font-bold transition"
                    style={{
                      backgroundColor: 'var(--mrs-danger)',
                      color: '#FFFFFF',
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                    <span>Delete Account</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ================= SECTION 2: PRIVACY ================= */}
          {activeSection === 'privacy' && (
            <div className="space-y-6">
              <div
                className="rounded-2xl border p-5 sm:p-6"
                style={{
                  backgroundColor: 'var(--mrs-surface)',
                  borderColor: 'var(--mrs-border)',
                }}
              >
                <div className="flex items-center gap-2 mb-4">
                  <Eye className="h-5 w-5" style={{ color: 'var(--mrs-primary)' }} />
                  <h3 className="font-mono text-sm font-bold uppercase tracking-wider">
                    Privacy Controls
                  </h3>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="text-xs font-semibold block mb-1">
                      Who can see my Last Seen & Online Status
                    </label>
                    <select
                      value={privacy.lastSeenVisibility}
                      onChange={(e) =>
                        setPrivacy({
                          ...privacy,
                          lastSeenVisibility: e.target.value as PrivacySettings['lastSeenVisibility'],
                          onlineVisibility: e.target.value as PrivacySettings['onlineVisibility'],
                        })
                      }
                      className="w-full rounded-xl border px-3.5 py-2 text-xs focus:outline-none"
                      style={{
                        backgroundColor: 'var(--mrs-input-bg)',
                        color: 'var(--mrs-input-text)',
                        borderColor: 'var(--mrs-input-border)',
                      }}
                    >
                      <option value="everyone">Everyone</option>
                      <option value="contacts">Approved Contacts Only</option>
                      <option value="nobody">Nobody (Maximum Stealth)</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-xs font-semibold block mb-1">
                      Who can see my Profile Details & About
                    </label>
                    <select
                      value={privacy.profileVisibility}
                      onChange={(e) =>
                        setPrivacy({
                          ...privacy,
                          profileVisibility: e.target.value as PrivacySettings['profileVisibility'],
                        })
                      }
                      className="w-full rounded-xl border px-3.5 py-2 text-xs focus:outline-none"
                      style={{
                        backgroundColor: 'var(--mrs-input-bg)',
                        color: 'var(--mrs-input-text)',
                        borderColor: 'var(--mrs-input-border)',
                      }}
                    >
                      <option value="everyone">Everyone</option>
                      <option value="contacts">Approved Contacts Only</option>
                      <option value="nobody">Nobody</option>
                    </select>
                  </div>

                  <div
                    className="flex items-center justify-between pt-3 border-t"
                    style={{ borderColor: 'var(--mrs-border)' }}
                  >
                    <div>
                      <span className="text-xs font-semibold block">Read Receipts</span>
                      <span className="text-[11px] block" style={{ color: 'var(--mrs-text-secondary)' }}>
                        When off, read confirmations are neither sent nor requested.
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={privacy.readReceipts}
                      onChange={(e) => setPrivacy({ ...privacy, readReceipts: e.target.checked })}
                      className="h-4 w-4 rounded accent-[#2563EB]"
                    />
                  </div>

                  <div
                    className="pt-3 border-t"
                    style={{ borderColor: 'var(--mrs-border)' }}
                  >
                    <label className="text-xs font-semibold block mb-1">
                      Default Disappearing Messages Timer for New Chats
                    </label>
                    <select
                      value={privacy.defaultDisappearingDurationSeconds}
                      onChange={(e) =>
                        setPrivacy({
                          ...privacy,
                          defaultDisappearingDurationSeconds: Number(e.target.value),
                        })
                      }
                      className="w-full rounded-xl border px-3.5 py-2 text-xs focus:outline-none"
                      style={{
                        backgroundColor: 'var(--mrs-input-bg)',
                        color: 'var(--mrs-input-text)',
                        borderColor: 'var(--mrs-input-border)',
                      }}
                    >
                      <option value={0}>Off</option>
                      <option value={86400}>24 Hours</option>
                      <option value={604800}>7 Days</option>
                      <option value={7776000}>90 Days</option>
                    </select>
                  </div>

                  {/* Blocked Contacts Management */}
                  <div
                    className="pt-3 border-t"
                    style={{ borderColor: 'var(--mrs-border)' }}
                  >
                    <span className="text-xs font-semibold block mb-1">
                      Blocked Contacts ({privacy.blockedMrsIds?.length || 0})
                    </span>
                    {!privacy.blockedMrsIds || privacy.blockedMrsIds.length === 0 ? (
                      <p className="text-[11px]" style={{ color: 'var(--mrs-text-muted)' }}>
                        No blocked contacts. You can block any peer from Contacts or Conversation Info.
                      </p>
                    ) : (
                      <div className="space-y-1.5 mt-2">
                        {privacy.blockedMrsIds.map((blockedId) => (
                          <div
                            key={blockedId}
                            className="flex items-center justify-between rounded-xl border px-3 py-2 text-xs"
                            style={{
                              backgroundColor: 'var(--mrs-secondary-panel)',
                              borderColor: 'var(--mrs-border)',
                            }}
                          >
                            <span className="font-mono font-semibold">{blockedId}</span>
                            <button
                              type="button"
                              onClick={() => handleUnblockUser(blockedId)}
                              className="text-xs font-semibold hover:underline"
                              style={{ color: 'var(--mrs-primary)' }}
                            >
                              Unblock
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {privacyFeedback && (
                    <div
                      className="rounded-xl px-3 py-2 text-xs font-semibold"
                      style={{
                        backgroundColor:
                          privacyFeedback.type === 'success'
                            ? 'var(--mrs-success-bg)'
                            : 'var(--mrs-error-bg)',
                        color:
                          privacyFeedback.type === 'success'
                            ? 'var(--mrs-success-text)'
                            : 'var(--mrs-error-text)',
                      }}
                    >
                      {privacyFeedback.text}
                    </div>
                  )}

                  <div className="flex justify-end pt-2">
                    <button
                      type="button"
                      onClick={handleSavePrivacy}
                      disabled={isSavingPrivacy}
                      className="rounded-xl px-4 py-2 text-xs font-bold transition disabled:opacity-50"
                      style={{
                        backgroundColor: 'var(--mrs-primary)',
                        color: '#FFFFFF',
                      }}
                    >
                      {isSavingPrivacy ? 'Saving...' : 'Save Privacy Settings'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ================= SECTION 3: SECURITY & KEYS ================= */}
          {activeSection === 'security' && (
            <div className="space-y-6">
              <div
                className="rounded-2xl border p-5 sm:p-6"
                style={{
                  backgroundColor: 'var(--mrs-surface)',
                  borderColor: 'var(--mrs-border)',
                }}
              >
                <div className="flex items-center gap-2 mb-4">
                  <ShieldCheck className="h-5 w-5" style={{ color: 'var(--mrs-primary)' }} />
                  <h3 className="font-mono text-sm font-bold uppercase tracking-wider">
                    End-to-End Cryptography (ECDH P-256)
                  </h3>
                </div>

                <div className="space-y-4">
                  {/* Own Key Fingerprint */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label
                        className="text-[10px] font-mono uppercase"
                        style={{ color: 'var(--mrs-text-secondary)' }}
                      >
                        Public Key Fingerprint (SHA-256)
                      </label>
                      <button
                        type="button"
                        onClick={() => handleCopy(currentUser.keyFingerprint || '', 'fp')}
                        className="text-[11px] hover:underline flex items-center gap-1 font-mono"
                        style={{ color: 'var(--mrs-primary)' }}
                      >
                        {copiedFp ? 'Copied' : 'Copy Fingerprint'}
                      </button>
                    </div>
                    <div
                      className="rounded-xl border p-2.5 font-mono text-[11px] break-all"
                      style={{
                        backgroundColor: 'var(--mrs-secondary-panel)',
                        borderColor: 'var(--mrs-border)',
                        color: 'var(--mrs-text)',
                      }}
                    >
                      {currentUser.keyFingerprint || 'Generating local identity fingerprint...'}
                    </div>
                  </div>

                  {/* Own Public Key (JWK export) */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label
                        className="text-[10px] font-mono uppercase"
                        style={{ color: 'var(--mrs-text-secondary)' }}
                      >
                        Device Public Key (ECDH JWK)
                      </label>
                      <button
                        type="button"
                        onClick={() => handleCopy(currentUser.publicKey || '', 'key')}
                        className="text-[11px] hover:underline flex items-center gap-1 font-mono"
                        style={{ color: 'var(--mrs-primary)' }}
                      >
                        {copiedKey ? 'Copied' : 'Copy Public Key'}
                      </button>
                    </div>
                    <div
                      className="rounded-xl border p-2.5 font-mono text-[10px] break-all max-h-20 overflow-y-auto"
                      style={{
                        backgroundColor: 'var(--mrs-secondary-panel)',
                        borderColor: 'var(--mrs-border)',
                        color: 'var(--mrs-text-secondary)',
                      }}
                    >
                      {currentUser.publicKey || 'Unavailable'}
                    </div>
                  </div>

                  {/* Safety Number Verification against exact contact */}
                  <div
                    className="rounded-xl border p-4"
                    style={{
                      backgroundColor: 'var(--mrs-secondary-panel)',
                      borderColor: 'var(--mrs-border)',
                    }}
                  >
                    <h4 className="text-xs font-bold mb-1 flex items-center gap-2">
                      <Lock className="h-3.5 w-3.5" style={{ color: 'var(--mrs-primary)' }} />
                      <span>Verify Safety Number with Contact</span>
                    </h4>
                    <p className="text-[11px] mb-3" style={{ color: 'var(--mrs-text-secondary)' }}>
                      Enter your contact&apos;s exact M R S ID or Secret Code to compute and compare your mutual 60-digit safety fingerprint.
                    </p>

                    <div className="mb-3">
                      {selectedPeer ? (
                        <div
                          className="flex items-center justify-between rounded-lg border px-3 py-2 text-xs"
                          style={{
                            backgroundColor: 'var(--mrs-surface)',
                            borderColor: 'var(--mrs-border)',
                          }}
                        >
                          <div>
                            <span className="font-bold">{selectedPeer.displayName}</span>
                            <span className="font-mono text-[11px] ml-2" style={{ color: 'var(--mrs-text-secondary)' }}>
                              ({selectedPeer.mrsId})
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedPeer(null);
                              setVerifyError(null);
                            }}
                            className="text-[11px] font-semibold hover:underline"
                            style={{ color: 'var(--mrs-primary)' }}
                          >
                            Change Contact
                          </button>
                        </div>
                      ) : (
                        <form onSubmit={handleVerifyPeerLookup} className="flex items-center gap-2">
                          <input
                            type="text"
                            value={verifyPeerQuery}
                            onChange={(e) => {
                              setVerifyPeerQuery(e.target.value);
                              if (verifyError) setVerifyError(null);
                            }}
                            placeholder="Exact M R S ID or Secret Code"
                            className="flex-1 rounded-lg border px-3 py-2 text-xs focus:outline-none font-mono"
                            style={{
                              backgroundColor: 'var(--mrs-input-bg)',
                              color: 'var(--mrs-input-text)',
                              borderColor: 'var(--mrs-input-border)',
                            }}
                          />
                          <button
                            type="submit"
                            disabled={isLookingUpPeer}
                            className="rounded-lg px-3.5 py-2 text-xs font-semibold transition disabled:opacity-50"
                            style={{
                              backgroundColor: 'var(--mrs-primary)',
                              color: '#FFFFFF',
                            }}
                          >
                            {isLookingUpPeer ? 'Checking...' : 'Verify'}
                          </button>
                        </form>
                      )}
                    </div>

                    {verifyError && (
                      <div
                        className="mb-3 rounded-lg px-3 py-2 text-xs font-medium"
                        style={{
                          backgroundColor: 'var(--mrs-error-bg)',
                          color: 'var(--mrs-error-text)',
                        }}
                      >
                        {verifyError}
                      </div>
                    )}

                    {safetyNumber ? (
                      <div className="space-y-3">
                        <div
                          className="rounded-lg border p-3 text-center font-mono text-xs font-bold tracking-widest"
                          style={{
                            backgroundColor: 'var(--mrs-surface)',
                            borderColor: 'var(--mrs-border-strong)',
                            color: 'var(--mrs-selected-text)',
                          }}
                        >
                          {safetyNumber}
                        </div>
                        <div className="flex flex-col items-center gap-1.5">
                          <div
                            className="grid gap-0.5 rounded-xl border p-2.5 bg-white"
                            style={{
                              gridTemplateColumns: 'repeat(15, minmax(0, 1fr))',
                              borderColor: 'var(--mrs-border-strong)',
                            }}
                            aria-label="Visual Safety Verification Grid"
                          >
                            {buildSafetyQrMatrix(safetyNumber).flatMap((row, rIdx) =>
                              row.map((filled, cIdx) => (
                                <span
                                  key={`${rIdx}-${cIdx}`}
                                  className="h-2 w-2 rounded-[1px]"
                                  style={{ backgroundColor: filled ? '#0B1220' : '#FFFFFF' }}
                                />
                              ))
                            )}
                          </div>
                          <span className="text-[10px] font-mono" style={{ color: 'var(--mrs-text-muted)' }}>
                            Compare both this 15x15 visual matrix and 30-digit code in person
                          </span>
                        </div>
                      </div>
                    ) : selectedPeer ? (
                      <p className="text-[11px] text-center font-mono" style={{ color: 'var(--mrs-warning-text)' }}>
                        This peer has not published a device key fingerprint yet.
                      </p>
                    ) : (
                      <p className="text-[11px] text-center font-mono" style={{ color: 'var(--mrs-text-muted)' }}>
                        Enter an exact contact ID to compute the dual safety number.
                      </p>
                    )}
                  </div>

                  {/* Key Rotation */}
                  <div
                    className="pt-3 border-t flex items-center justify-between gap-3"
                    style={{ borderColor: 'var(--mrs-border)' }}
                  >
                    <div>
                      <span className="text-xs font-semibold block">Rotate Device Keypair</span>
                      <span className="text-[11px] block" style={{ color: 'var(--mrs-text-secondary)' }}>
                        Replaces your current private key and generates fresh ECDH P-256 non-extractable keys.
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowRotateConfirm(true)}
                      disabled={isRotating}
                      className="rounded-xl border px-3.5 py-2 text-xs font-bold transition shrink-0"
                      style={{
                        backgroundColor: 'var(--mrs-warning-bg)',
                        color: 'var(--mrs-warning-text)',
                        borderColor: 'var(--mrs-border-strong)',
                      }}
                    >
                      Rotate Keys
                    </button>
                  </div>
                </div>
              </div>

              {/* Local Security Vault Card: PIN, Auto-Wipe, Biometrics, Focus Blur & Disguise */}
              <div
                className="rounded-2xl border p-5 sm:p-6 space-y-4"
                style={{
                  backgroundColor: 'var(--mrs-surface)',
                  borderColor: 'var(--mrs-border)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Lock className="h-5 w-5" style={{ color: 'var(--mrs-primary)' }} />
                    <h3 className="font-mono text-sm font-bold uppercase tracking-wider">
                      Local Security Vault &amp; App Lock
                    </h3>
                  </div>
                  <span
                    className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-md"
                    style={{
                      backgroundColor: vaultConfig.pinEnabled ? 'var(--mrs-success-bg)' : 'var(--mrs-secondary-panel)',
                      color: vaultConfig.pinEnabled ? 'var(--mrs-success-text)' : 'var(--mrs-text-muted)',
                    }}
                  >
                    {vaultConfig.pinEnabled ? 'PIN ACTIVE' : 'UNLOCKED'}
                  </span>
                </div>

                {/* 6-Digit PIN Setup */}
                <form onSubmit={handleSetSixDigitPin} className="space-y-2.5">
                  <label className="text-xs font-semibold block">
                    {vaultConfig.pinEnabled ? 'Change 6-Digit App PIN' : 'Enable 6-Digit App PIN Lock'}
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      value={pinInput}
                      onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="6-digit PIN"
                      className="w-40 rounded-xl border px-3.5 py-2 text-xs font-mono tracking-widest focus:outline-none"
                      style={{
                        backgroundColor: 'var(--mrs-input-bg)',
                        color: 'var(--mrs-input-text)',
                        borderColor: 'var(--mrs-input-border)',
                      }}
                    />
                    <button
                      type="submit"
                      disabled={isConfiguringPin}
                      className="rounded-xl px-4 py-2 text-xs font-bold transition disabled:opacity-50"
                      style={{ backgroundColor: 'var(--mrs-primary)', color: '#FFFFFF' }}
                    >
                      {isConfiguringPin ? 'Deriving...' : vaultConfig.pinEnabled ? 'Update PIN' : 'Enable PIN'}
                    </button>
                    {vaultConfig.pinEnabled && (
                      <button
                        type="button"
                        onClick={handleDisablePin}
                        className="rounded-xl border px-3.5 py-2 text-xs font-semibold"
                        style={{
                          backgroundColor: 'var(--mrs-secondary-btn-bg)',
                          color: 'var(--mrs-danger)',
                          borderColor: 'var(--mrs-secondary-btn-border)',
                        }}
                      >
                        Disable PIN
                      </button>
                    )}
                  </div>
                  <p className="text-[11px]" style={{ color: 'var(--mrs-text-secondary)' }}>
                    Uses PBKDF2 (310,000 SHA-256 iterations) + AES-GCM verifier. Locks automatically after 1 minute in background; 5 wrong tries trigger exponential lockout.
                  </p>
                </form>

                {/* Auto-Wipe after 10 wrong PIN attempts */}
                <div className="flex items-center justify-between pt-3 border-t" style={{ borderColor: 'var(--mrs-border)' }}>
                  <div>
                    <span className="text-xs font-semibold block">Auto-Wipe After 10 Wrong PIN Attempts</span>
                    <span className="text-[11px] block" style={{ color: 'var(--mrs-text-secondary)' }}>
                      Destroys IndexedDB private keys and local cache if brute-forced 10 times.
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={vaultConfig.wipeOnTenFailures}
                    onChange={(e) => handleToggleVaultField({ wipeOnTenFailures: e.target.checked })}
                    className="h-4 w-4 rounded accent-[#2563EB]"
                  />
                </div>

                {/* Biometric WebAuthn Unlock */}
                <div className="flex items-center justify-between gap-3 pt-3 border-t" style={{ borderColor: 'var(--mrs-border)' }}>
                  <div className="flex items-center gap-2">
                    <Fingerprint className="h-4 w-4 shrink-0" style={{ color: 'var(--mrs-primary)' }} />
                    <div>
                      <span className="text-xs font-semibold block">Biometric Unlock (WebAuthn)</span>
                      <span className="text-[11px] block" style={{ color: 'var(--mrs-text-secondary)' }}>
                        {biometricSupported
                          ? vaultConfig.biometricEnabled
                            ? 'Platform biometrics enrolled for quick unlock'
                            : 'Use Touch ID / Face ID / device passkey when unlocking'
                          : 'Platform authenticator not detected on this device/browser'}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleEnrollBiometric}
                    disabled={!biometricSupported || !vaultConfig.pinEnabled}
                    className="rounded-lg border px-3 py-1.5 text-xs font-semibold transition disabled:opacity-40 shrink-0"
                    style={{
                      backgroundColor: 'var(--mrs-secondary-btn-bg)',
                      color: 'var(--mrs-secondary-btn-text)',
                      borderColor: 'var(--mrs-secondary-btn-border)',
                    }}
                  >
                    {vaultConfig.biometricEnabled ? 'Re-enroll' : 'Enroll'}
                  </button>
                </div>

                {/* Tab Focus Privacy Blur */}
                <div className="flex items-center justify-between pt-3 border-t" style={{ borderColor: 'var(--mrs-border)' }}>
                  <div className="flex items-center gap-2">
                    <EyeOff className="h-4 w-4 shrink-0" style={{ color: 'var(--mrs-primary)' }} />
                    <div>
                      <span className="text-xs font-semibold block">Tab Focus Privacy Blur</span>
                      <span className="text-[11px] block" style={{ color: 'var(--mrs-text-secondary)' }}>
                        Blurs chat contents when window loses focus. (Honest limit: browsers cannot prevent OS screenshots.)
                      </span>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={vaultConfig.focusBlurEnabled}
                    onChange={(e) => handleToggleVaultField({ focusBlurEnabled: e.target.checked })}
                    className="h-4 w-4 rounded accent-[#2563EB]"
                  />
                </div>

                {/* Calculator Disguise Mode */}
                <div className="pt-3 border-t space-y-2" style={{ borderColor: 'var(--mrs-border)' }}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Calculator className="h-4 w-4 shrink-0" style={{ color: 'var(--mrs-primary)' }} />
                      <div>
                        <span className="text-xs font-semibold block">Disguise Lock Screen Mode</span>
                        <span className="text-[11px] block" style={{ color: 'var(--mrs-text-secondary)' }}>
                          Show a working calculator instead of the vault lock prompt; enter secret code + &quot;=&quot; to unlock.
                        </span>
                      </div>
                    </div>
                    <select
                      value={vaultConfig.disguiseMode}
                      onChange={(e) =>
                        handleToggleVaultField({
                          disguiseMode: e.target.value as 'none' | 'calculator',
                        })
                      }
                      className="rounded-lg border px-2.5 py-1.5 text-xs focus:outline-none"
                      style={{
                        backgroundColor: 'var(--mrs-input-bg)',
                        color: 'var(--mrs-input-text)',
                        borderColor: 'var(--mrs-input-border)',
                      }}
                    >
                      <option value="none">Standard Lock Screen</option>
                      <option value="calculator">Calculator Disguise</option>
                    </select>
                  </div>
                  {vaultConfig.disguiseMode === 'calculator' && (
                    <div className="flex items-center gap-2 pl-6">
                      <label className="text-[11px]" style={{ color: 'var(--mrs-text-secondary)' }}>
                        Secret Calculator Code:
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={10}
                        value={vaultConfig.disguiseSecretCode}
                        onChange={(e) =>
                          handleToggleVaultField({
                            disguiseSecretCode: e.target.value.replace(/\D/g, '') || '246810',
                          })
                        }
                        className="w-28 rounded-lg border px-2.5 py-1 font-mono text-xs"
                        style={{
                          backgroundColor: 'var(--mrs-input-bg)',
                          color: 'var(--mrs-input-text)',
                          borderColor: 'var(--mrs-input-border)',
                        }}
                      />
                    </div>
                  )}
                </div>

                {pinFeedback && (
                  <div
                    className="rounded-xl px-3 py-2 text-xs font-semibold"
                    style={{
                      backgroundColor:
                        pinFeedback.type === 'success' ? 'var(--mrs-success-bg)' : 'var(--mrs-error-bg)',
                      color: pinFeedback.type === 'success' ? 'var(--mrs-success-text)' : 'var(--mrs-error-text)',
                    }}
                  >
                    {pinFeedback.text}
                  </div>
                )}

                {/* Instant Panic Wipe */}
                {onPanicWipe && (
                  <div
                    className="pt-3 border-t flex items-center justify-between gap-3"
                    style={{ borderColor: 'var(--mrs-border)' }}
                  >
                    <div className="flex items-center gap-2">
                      <Flame className="h-4 w-4 shrink-0" style={{ color: 'var(--mrs-danger)' }} />
                      <div>
                        <span className="text-xs font-bold block" style={{ color: 'var(--mrs-danger)' }}>
                          {t('panicWipeTitle')}
                        </span>
                        <span className="text-[11px] block" style={{ color: 'var(--mrs-text-secondary)' }}>
                          {t('panicWipeDesc')}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowPanicModal(true)}
                      className="rounded-xl px-3.5 py-2 text-xs font-bold shrink-0"
                      style={{ backgroundColor: 'var(--mrs-danger)', color: '#FFFFFF' }}
                    >
                      Panic Wipe
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================= SECTION 4: NOTIFICATIONS ================= */}
          {activeSection === 'notifications' && (
            <div className="space-y-6">
              <div
                className="rounded-2xl border p-5 sm:p-6"
                style={{
                  backgroundColor: 'var(--mrs-surface)',
                  borderColor: 'var(--mrs-border)',
                }}
              >
                <div className="flex items-center gap-2 mb-4">
                  <Bell className="h-5 w-5" style={{ color: 'var(--mrs-primary)' }} />
                  <h3 className="font-mono text-sm font-bold uppercase tracking-wider">
                    Notification & Call Alert Preferences
                  </h3>
                </div>

                <div className="space-y-4">
                  {/* Message Alerts */}
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="text-xs font-semibold block">Message Notifications</span>
                      <span className="text-[11px] block" style={{ color: 'var(--mrs-text-secondary)' }}>
                        Show system alerts for incoming encrypted messages
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={msgNotifications}
                      onChange={(e) => {
                        setMsgNotifications(e.target.checked);
                        localStorage.setItem('mrs_msg_notifications', String(e.target.checked));
                      }}
                      className="h-4 w-4 rounded accent-[#2563EB]"
                    />
                  </div>

                  {/* Call Alerts */}
                  <div
                    className="flex items-center justify-between pt-3 border-t"
                    style={{ borderColor: 'var(--mrs-border)' }}
                  >
                    <div>
                      <span className="text-xs font-semibold block">Incoming Call Ringtone</span>
                      <span className="text-[11px] block" style={{ color: 'var(--mrs-text-secondary)' }}>
                        Play continuous ringtone during incoming WebRTC calls
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={callNotifications}
                      onChange={(e) => {
                        setCallNotifications(e.target.checked);
                        localStorage.setItem('mrs_call_notifications', String(e.target.checked));
                      }}
                      className="h-4 w-4 rounded accent-[#2563EB]"
                    />
                  </div>

                  {/* Vibrate */}
                  <div
                    className="flex items-center justify-between pt-3 border-t"
                    style={{ borderColor: 'var(--mrs-border)' }}
                  >
                    <div className="flex items-center gap-2">
                      <Vibrate className="h-4 w-4" style={{ color: 'var(--mrs-text-secondary)' }} />
                      <div>
                        <span className="text-xs font-semibold block">Vibrate on Incoming Calls</span>
                        <span className="text-[11px] block" style={{ color: 'var(--mrs-text-secondary)' }}>
                          Trigger device vibration when supported by hardware
                        </span>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={vibrateEnabled}
                      onChange={(e) => {
                        setVibrateEnabled(e.target.checked);
                        localStorage.setItem('mrs_vibrate_enabled', String(e.target.checked));
                      }}
                      className="h-4 w-4 rounded accent-[#2563EB]"
                    />
                  </div>

                  {/* Lock-screen privacy for push calls */}
                  <div
                    className="flex items-center justify-between pt-3 border-t"
                    style={{ borderColor: 'var(--mrs-border)' }}
                  >
                    <div className="flex items-center gap-2">
                      <ShieldAlert className="h-4 w-4" style={{ color: 'var(--mrs-text-secondary)' }} />
                      <div>
                        <span className="text-xs font-semibold block">Hide Caller Display Name in Push Alerts</span>
                        <span className="text-[11px] block" style={{ color: 'var(--mrs-text-secondary)' }}>
                          Show only M R S ID in background push notifications
                        </span>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={hideCallerName}
                      onChange={(e) => {
                        setHideCallerName(e.target.checked);
                        localStorage.setItem('mrs_call_privacy_hide_caller', String(e.target.checked));
                      }}
                      className="h-4 w-4 rounded accent-[#2563EB]"
                    />
                  </div>

                  {/* Ringtone Style */}
                  <div className="pt-3 border-t" style={{ borderColor: 'var(--mrs-border)' }}>
                    <label className="text-xs font-semibold block mb-1.5">
                      Ringtone Melody
                    </label>
                    <div className="flex items-center gap-2">
                      <select
                        value={ringtoneTone}
                        onChange={(e) => {
                          const val = e.target.value as 'cadence' | 'chime' | 'pulse';
                          setRingtoneTone(val);
                          localStorage.setItem('mrs_ringtone_tone', val);
                        }}
                        className="flex-1 rounded-xl border px-3.5 py-2 text-xs focus:outline-none"
                        style={{
                          backgroundColor: 'var(--mrs-input-bg)',
                          color: 'var(--mrs-input-text)',
                          borderColor: 'var(--mrs-input-border)',
                        }}
                      >
                        <option value="cadence">Standard Dual-Tone (440Hz / 480Hz)</option>
                        <option value="chime">Harmonic Chime</option>
                        <option value="pulse">Acoustic Pulse</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => toneGenerator.playPreview(ringtoneTone, soundVolume)}
                        className="flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition"
                        style={{
                          backgroundColor: 'var(--mrs-secondary-btn-bg)',
                          color: 'var(--mrs-secondary-btn-text)',
                          borderColor: 'var(--mrs-secondary-btn-border)',
                        }}
                        title="Preview Ringtone"
                      >
                        <Play className="h-3.5 w-3.5" />
                        <span>Preview</span>
                      </button>
                    </div>
                  </div>

                  {/* Volume Slider */}
                  <div className="pt-3 border-t" style={{ borderColor: 'var(--mrs-border)' }}>
                    <div className="flex items-center justify-between mb-1 text-xs">
                      <span className="font-semibold flex items-center gap-1.5">
                        <Volume2 className="h-3.5 w-3.5" style={{ color: 'var(--mrs-primary)' }} />
                        <span>Ringtone Volume</span>
                      </span>
                      <span className="font-mono" style={{ color: 'var(--mrs-primary)' }}>
                        {soundVolume}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min="10"
                      max="100"
                      value={soundVolume}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setSoundVolume(v);
                        localStorage.setItem('mrs_sound_volume', String(v));
                      }}
                      className="w-full accent-[#2563EB]"
                    />
                  </div>

                  {/* Real Browser Web Push Registration */}
                  <div
                    className="pt-3 border-t rounded-xl border p-4 space-y-3"
                    style={{
                      backgroundColor: 'var(--mrs-secondary-panel)',
                      borderColor: 'var(--mrs-border)',
                    }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-xs font-bold block">System Web Push Delivery</span>
                        <span className="text-[11px] font-mono block" style={{ color: 'var(--mrs-text-secondary)' }}>
                          Permission: {pushStatus.toUpperCase()}
                          {!pushSupport.supported && pushSupport.reason ? ` (${pushSupport.reason})` : ''}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleEnablePush}
                          disabled={isEnablingPush || !pushSupport.supported}
                          className="rounded-lg px-3 py-1.5 text-xs font-bold transition disabled:opacity-50"
                          style={{
                            backgroundColor: 'var(--mrs-primary)',
                            color: '#FFFFFF',
                          }}
                        >
                          {isEnablingPush
                            ? 'Registering...'
                            : pushDevices.length > 0
                            ? 'Refresh Push Token'
                            : 'Enable Push Alerts'}
                        </button>
                        {pushDevices.length > 0 && (
                          <button
                            type="button"
                            onClick={handleSendTestPush}
                            disabled={isSendingTestPush}
                            className="flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-semibold"
                            style={{
                              backgroundColor: 'var(--mrs-surface)',
                              color: 'var(--mrs-text)',
                              borderColor: 'var(--mrs-border-strong)',
                            }}
                          >
                            <Send className="h-3 w-3" />
                            <span>{isSendingTestPush ? 'Sending...' : 'Test Push'}</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {pushFeedback && (
                      <div
                        className="rounded-lg px-3 py-2 text-xs font-medium"
                        style={{
                          backgroundColor:
                            pushFeedback.type === 'success'
                              ? 'var(--mrs-success-bg)'
                              : 'var(--mrs-error-bg)',
                          color:
                            pushFeedback.type === 'success'
                              ? 'var(--mrs-success-text)'
                              : 'var(--mrs-error-text)',
                        }}
                      >
                        {pushFeedback.text}
                      </div>
                    )}

                    {pushDevices.length > 0 && (
                      <div className="space-y-1.5 pt-1">
                        <span className="text-[10px] font-mono uppercase" style={{ color: 'var(--mrs-text-muted)' }}>
                          Registered Push Devices ({pushDevices.length})
                        </span>
                        {pushDevices.map((d) => (
                          <div
                            key={d.id}
                            className="flex items-center justify-between rounded-lg border px-3 py-2 text-xs"
                            style={{
                              backgroundColor: 'var(--mrs-surface)',
                              borderColor: 'var(--mrs-border)',
                            }}
                          >
                            <div className="min-w-0">
                              <span className="font-semibold block truncate">{d.deviceName}</span>
                              <span className="text-[10px] font-mono block truncate" style={{ color: 'var(--mrs-text-muted)' }}>
                                Updated: {new Date(d.updatedAt).toLocaleString([], { hour12: false, month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRemovePushDevice(d.id)}
                              className="text-[11px] font-semibold ml-2"
                              style={{ color: 'var(--mrs-danger)' }}
                            >
                              Remove
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ================= SECTION 5: APPEARANCE ================= */}
          {activeSection === 'appearance' && (
            <div className="space-y-6">
              <div
                className="rounded-2xl border p-5 sm:p-6"
                style={{
                  backgroundColor: 'var(--mrs-surface)',
                  borderColor: 'var(--mrs-border)',
                }}
              >
                <div className="flex items-center gap-2 mb-4">
                  <Palette className="h-5 w-5" style={{ color: 'var(--mrs-primary)' }} />
                  <h3 className="font-mono text-sm font-bold uppercase tracking-wider">
                    Appearance & Theme
                  </h3>
                </div>

                <div className="space-y-5">
                  {/* Language Toggle (English / Bangla) */}
                  <div>
                    <label className="text-xs font-semibold flex items-center gap-1.5 mb-2">
                      <Languages className="h-3.5 w-3.5" style={{ color: 'var(--mrs-primary)' }} />
                      <span>{t('languageLabel')}</span>
                    </label>
                    <div className="grid grid-cols-2 gap-2.5">
                      {[
                        { id: 'en' as SupportedLanguage, label: 'English (EN)', sub: 'Default workspace language' },
                        { id: 'bn' as SupportedLanguage, label: 'বাংলা (Bangla)', sub: 'লোকাল ইন্টারফেস' },
                      ].map((item) => {
                        const active = lang === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setLanguage(item.id)}
                            className="rounded-xl border p-3 text-left transition"
                            style={{
                              backgroundColor: active ? 'var(--mrs-selected)' : 'var(--mrs-secondary-panel)',
                              borderColor: active ? 'var(--mrs-primary)' : 'var(--mrs-border)',
                            }}
                          >
                            <span
                              className="font-bold text-xs block"
                              style={{ color: active ? 'var(--mrs-selected-text)' : 'var(--mrs-text)' }}
                            >
                              {item.label}
                            </span>
                            <span className="text-[10px] block" style={{ color: 'var(--mrs-text-secondary)' }}>
                              {item.sub}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Light / Dark / System Selector */}
                  <div className="pt-3 border-t" style={{ borderColor: 'var(--mrs-border)' }}>
                    <label className="text-xs font-semibold block mb-2">
                      Application Theme
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {[
                        { id: 'light', name: 'Light Theme', desc: '#F4F6FA / #FFFFFF', previewBg: '#FFFFFF', previewBorder: '#D8E0EA' },
                        { id: 'dark', name: 'Dark Theme', desc: '#0B1220 / #111B2E', previewBg: '#111B2E', previewBorder: '#263449' },
                        { id: 'system', name: 'System Default', desc: 'Follows OS preference', previewBg: '#101C35', previewBorder: '#2563EB' },
                      ].map((t) => {
                        const active = selectedTheme === t.id;
                        return (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => handleThemeChange(t.id)}
                            className="rounded-xl border p-3 text-left transition"
                            style={{
                              backgroundColor: active ? 'var(--mrs-selected)' : 'var(--mrs-secondary-panel)',
                              borderColor: active ? 'var(--mrs-primary)' : 'var(--mrs-border)',
                            }}
                          >
                            <div
                              className="h-6 w-full rounded-lg border mb-2"
                              style={{
                                backgroundColor: t.previewBg,
                                borderColor: t.previewBorder,
                              }}
                            />
                            <span
                              className="font-bold text-xs block"
                              style={{ color: active ? 'var(--mrs-selected-text)' : 'var(--mrs-text)' }}
                            >
                              {t.name}
                            </span>
                            <span className="text-[10px] font-mono block" style={{ color: 'var(--mrs-text-secondary)' }}>
                              {t.desc}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Message Font Size */}
                  <div className="pt-3 border-t" style={{ borderColor: 'var(--mrs-border)' }}>
                    <label className="text-xs font-semibold block mb-2">
                      Message Text Font Size
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {[
                        { id: 'compact', label: 'Compact (13px)' },
                        { id: 'normal', label: 'Normal (14px)' },
                        { id: 'large', label: 'Large (16px)' },
                      ].map((f) => {
                        const active = selectedFontSize === f.id;
                        return (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => handleFontSizeChange(f.id)}
                            className="rounded-xl border py-2 text-xs font-semibold text-center transition"
                            style={{
                              backgroundColor: active ? 'var(--mrs-selected)' : 'var(--mrs-secondary-panel)',
                              color: active ? 'var(--mrs-selected-text)' : 'var(--mrs-text-secondary)',
                              borderColor: active ? 'var(--mrs-primary)' : 'var(--mrs-border)',
                            }}
                          >
                            {f.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Conversation Surface */}
                  <div className="pt-3 border-t" style={{ borderColor: 'var(--mrs-border)' }}>
                    <label className="text-xs font-semibold block mb-2">
                      Conversation Canvas Style
                    </label>
                    <div className="grid grid-cols-2 gap-2.5">
                      {[
                        { id: 'clean', label: 'Clean Solid Canvas (Default)' },
                        { id: 'tinted', label: 'Subtle Micro-Grid' },
                      ].map((w) => {
                        const active = selectedWallpaper === w.id;
                        return (
                          <button
                            key={w.id}
                            type="button"
                            onClick={() => handleWallpaperChange(w.id)}
                            className="rounded-xl border py-2.5 px-3 text-xs font-semibold text-center transition"
                            style={{
                              backgroundColor: active ? 'var(--mrs-selected)' : 'var(--mrs-secondary-panel)',
                              color: active ? 'var(--mrs-selected-text)' : 'var(--mrs-text-secondary)',
                              borderColor: active ? 'var(--mrs-primary)' : 'var(--mrs-border)',
                            }}
                          >
                            {w.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Reduced Motion */}
                  <div
                    className="flex items-center justify-between pt-3 border-t"
                    style={{ borderColor: 'var(--mrs-border)' }}
                  >
                    <div>
                      <span className="text-xs font-semibold block">Reduce Interface Motion</span>
                      <span className="text-[11px] block" style={{ color: 'var(--mrs-text-secondary)' }}>
                        Minimize transitions and animation effects across the workspace
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={reducedMotion}
                      onChange={(e) => handleReducedMotionChange(e.target.checked)}
                      className="h-4 w-4 rounded accent-[#2563EB]"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ================= SECTION 6: STORAGE & DATA ================= */}
          {activeSection === 'storage' && (
            <div className="space-y-6">
              <div
                className="rounded-2xl border p-5 sm:p-6"
                style={{
                  backgroundColor: 'var(--mrs-surface)',
                  borderColor: 'var(--mrs-border)',
                }}
              >
                <div className="flex items-center gap-2 mb-4">
                  <HardDrive className="h-5 w-5" style={{ color: 'var(--mrs-primary)' }} />
                  <h3 className="font-mono text-sm font-bold uppercase tracking-wider">
                    Encrypted Storage & Cache
                  </h3>
                </div>

                <div className="space-y-4">
                  <div
                    className="rounded-xl border p-4 flex items-center justify-between gap-3"
                    style={{
                      backgroundColor: 'var(--mrs-secondary-panel)',
                      borderColor: 'var(--mrs-border)',
                    }}
                  >
                    <div>
                      <span className="text-xs font-bold block">Browser Storage & Cache</span>
                      <span className="text-[11px] block mt-0.5" style={{ color: 'var(--mrs-text-secondary)' }}>
                        {storageEstimate
                          ? `Approx. ${storageEstimate.usageKb.toLocaleString()} KB in origin storage · ${storageEstimate.cacheCount} cache store(s)`
                          : 'Measures local origin storage and offline asset caches.'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleClearCache}
                      disabled={isClearingCache}
                      className="rounded-lg border px-3 py-1.5 text-xs font-semibold transition shrink-0"
                      style={{
                        backgroundColor: 'var(--mrs-secondary-btn-bg)',
                        color: 'var(--mrs-secondary-btn-text)',
                        borderColor: 'var(--mrs-secondary-btn-border)',
                      }}
                    >
                      {isClearingCache ? 'Clearing...' : 'Clear Cache'}
                    </button>
                  </div>

                  {storageFeedback && (
                    <div
                      className="rounded-xl px-3 py-2 text-xs font-semibold"
                      style={{
                        backgroundColor: 'var(--mrs-success-bg)',
                        color: 'var(--mrs-success-text)',
                      }}
                    >
                      {storageFeedback}
                    </div>
                  )}

                  <div
                    className="flex items-center justify-between pt-3 border-t"
                    style={{ borderColor: 'var(--mrs-border)' }}
                  >
                    <div>
                      <span className="text-xs font-semibold block">Auto-Download Photos</span>
                      <span className="text-[11px] block" style={{ color: 'var(--mrs-text-secondary)' }}>
                        Automatically decrypt shared photo attachments inside open vaults
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={autoDownloadPhotos}
                      onChange={(e) => {
                        setAutoDownloadPhotos(e.target.checked);
                        localStorage.setItem('mrs_auto_download_photos', String(e.target.checked));
                      }}
                      className="h-4 w-4 rounded accent-[#2563EB]"
                    />
                  </div>

                  <div
                    className="flex items-center justify-between pt-3 border-t"
                    style={{ borderColor: 'var(--mrs-border)' }}
                  >
                    <div>
                      <span className="text-xs font-semibold block">Auto-Download Documents</span>
                      <span className="text-[11px] block" style={{ color: 'var(--mrs-text-secondary)' }}>
                        Automatically decrypt document attachments upon opening vault
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={autoDownloadDocs}
                      onChange={(e) => {
                        setAutoDownloadDocs(e.target.checked);
                        localStorage.setItem('mrs_auto_download_docs', String(e.target.checked));
                      }}
                      className="h-4 w-4 rounded accent-[#2563EB]"
                    />
                  </div>
                </div>
              </div>

              {/* Passphrase-Protected Encrypted Backup Card */}
              <div
                className="rounded-2xl border p-5 sm:p-6 space-y-4"
                style={{
                  backgroundColor: 'var(--mrs-surface)',
                  borderColor: 'var(--mrs-border)',
                }}
              >
                <div className="flex items-center gap-2">
                  <Download className="h-5 w-5" style={{ color: 'var(--mrs-primary)' }} />
                  <h3 className="font-mono text-sm font-bold uppercase tracking-wider">
                    {t('backupTitle')}
                  </h3>
                </div>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--mrs-text-secondary)' }}>
                  Exports encrypted local contact aliases, pinned peer fingerprints, and preferences using PBKDF2 (310,000 iterations, SHA-256) + AES-256-GCM. Non-extractable private keys stay locked on this device.
                </p>

                <form onSubmit={handleExportEncryptedBackup} className="space-y-2">
                  <label className="text-xs font-semibold block">Export Backup Passphrase</label>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="password"
                      value={backupPassphrase}
                      onChange={(e) => setBackupPassphrase(e.target.value)}
                      placeholder="Passphrase (min 6 chars)"
                      className="flex-1 min-w-[200px] rounded-xl border px-3.5 py-2 text-xs focus:outline-none"
                      style={{
                        backgroundColor: 'var(--mrs-input-bg)',
                        color: 'var(--mrs-input-text)',
                        borderColor: 'var(--mrs-input-border)',
                      }}
                    />
                    <button
                      type="submit"
                      disabled={isWorkingBackup}
                      className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition disabled:opacity-50"
                      style={{ backgroundColor: 'var(--mrs-primary)', color: '#FFFFFF' }}
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>{t('exportBackup')}</span>
                    </button>
                  </div>
                </form>

                <div className="pt-3 border-t space-y-2" style={{ borderColor: 'var(--mrs-border)' }}>
                  <label className="text-xs font-semibold block">Restore From Backup File</label>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="password"
                      value={restorePassphrase}
                      onChange={(e) => setRestorePassphrase(e.target.value)}
                      placeholder="Enter backup passphrase"
                      className="flex-1 min-w-[200px] rounded-xl border px-3.5 py-2 text-xs focus:outline-none"
                      style={{
                        backgroundColor: 'var(--mrs-input-bg)',
                        color: 'var(--mrs-input-text)',
                        borderColor: 'var(--mrs-input-border)',
                      }}
                    />
                    <label
                      className="inline-flex items-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-semibold cursor-pointer transition"
                      style={{
                        backgroundColor: 'var(--mrs-secondary-btn-bg)',
                        color: 'var(--mrs-secondary-btn-text)',
                        borderColor: 'var(--mrs-secondary-btn-border)',
                      }}
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>{t('importBackup')}</span>
                      <input
                        type="file"
                        accept=".mrsbackup,.json"
                        onChange={handleImportEncryptedBackup}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                {backupFeedback && (
                  <div
                    className="rounded-xl px-3 py-2 text-xs font-semibold"
                    style={{
                      backgroundColor:
                        backupFeedback.type === 'success' ? 'var(--mrs-success-bg)' : 'var(--mrs-error-bg)',
                      color:
                        backupFeedback.type === 'success' ? 'var(--mrs-success-text)' : 'var(--mrs-error-text)',
                    }}
                  >
                    {backupFeedback.text}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================= SECTION 7: HELP & ABOUT ================= */}
          {activeSection === 'help' && (
            <div className="space-y-6">
              <div
                className="rounded-2xl border p-5 sm:p-6"
                style={{
                  backgroundColor: 'var(--mrs-surface)',
                  borderColor: 'var(--mrs-border)',
                }}
              >
                <div className="flex items-center gap-2 mb-4">
                  <HelpCircle className="h-5 w-5" style={{ color: 'var(--mrs-primary)' }} />
                  <h3 className="font-mono text-sm font-bold uppercase tracking-wider">
                    Help & Technical Disclosures
                  </h3>
                </div>

                <div className="space-y-4 text-xs">
                  <div
                    className="rounded-xl border p-4 font-mono space-y-2"
                    style={{
                      backgroundColor: 'var(--mrs-secondary-panel)',
                      borderColor: 'var(--mrs-border)',
                    }}
                  >
                    <div className="flex justify-between gap-2">
                      <span style={{ color: 'var(--mrs-text-secondary)' }}>Product Name:</span>
                      <span className="font-bold">M R S</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span style={{ color: 'var(--mrs-text-secondary)' }}>Version:</span>
                      <span className="font-bold" style={{ color: 'var(--mrs-primary)' }}>
                        v2.4.0
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span style={{ color: 'var(--mrs-text-secondary)' }}>Cipher Specification:</span>
                      <span style={{ color: 'var(--mrs-success-text)' }}>ECDH P-256 + AES-256-GCM</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span style={{ color: 'var(--mrs-text-secondary)' }}>Calling Protocol:</span>
                      <span>WebRTC DTLS-SRTP (Direct Peer Media)</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span style={{ color: 'var(--mrs-text-secondary)' }}>Privacy Guarantee:</span>
                      <span>Exact Peer Lookup · Encrypted Payload Storage</span>
                    </div>
                  </div>

                  {/* Live Engine Health & Crypto Diagnostics Self-Check */}
                  <div
                    className="rounded-xl border p-4 space-y-3"
                    style={{
                      backgroundColor: 'var(--mrs-secondary-panel)',
                      borderColor: 'var(--mrs-border)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Activity className="h-4 w-4" style={{ color: 'var(--mrs-primary)' }} />
                        <span className="font-mono font-bold text-xs uppercase">{t('diagnosticsTitle')}</span>
                      </div>
                      <button
                        type="button"
                        onClick={handleRunDiagnostics}
                        disabled={isRunningDiag}
                        className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition disabled:opacity-50"
                        style={{ backgroundColor: 'var(--mrs-primary)', color: '#FFFFFF' }}
                      >
                        {isRunningDiag && <Loader2 className="h-3 w-3 animate-spin" />}
                        <span>{t('runDiagnostics')}</span>
                      </button>
                    </div>
                    {diagResults.length > 0 && (
                      <div className="space-y-1.5">
                        {diagResults.map((item) => (
                          <div
                            key={item.name}
                            className="flex items-start justify-between gap-2 rounded-lg border px-3 py-2"
                            style={{
                              backgroundColor: 'var(--mrs-surface)',
                              borderColor: 'var(--mrs-border)',
                            }}
                          >
                            <div className="min-w-0">
                              <span className="font-semibold block">{item.name}</span>
                              <span className="text-[11px] block" style={{ color: 'var(--mrs-text-secondary)' }}>
                                {item.detail}
                              </span>
                            </div>
                            {item.passed ? (
                              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500 mt-0.5" />
                            ) : (
                              <XCircle className="h-4 w-4 shrink-0 text-rose-500 mt-0.5" />
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Honest Security Limits Disclosure */}
                  <div
                    className="rounded-xl border p-4 space-y-1.5"
                    style={{
                      backgroundColor: 'var(--mrs-secondary-panel)',
                      borderColor: 'var(--mrs-border)',
                    }}
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <ShieldAlert className="h-4 w-4" style={{ color: 'var(--mrs-warning)' }} />
                      <span className="font-mono font-bold text-xs uppercase">{t('honestLimitsTitle')}</span>
                    </div>
                    <ul className="list-disc pl-4 space-y-1 text-[11px]" style={{ color: 'var(--mrs-text-secondary)' }}>
                      <li>The server and database can still see who talks to whom and timestamps (routing metadata), even though message bodies and attachments are E2EE encrypted.</li>
                      <li>If an unlocked phone or browser profile is stolen before auto-lock engages, active local keys can read open chats.</li>
                      <li>Web browsers cannot block OS-level screenshots, screen recording, or someone copying decrypted text after reading it (even for View-Once media).</li>
                      <li>Direct P2P WebRTC calls behind strict symmetric mobile CGNAT networks may fail without a dedicated paid TURN relay server.</li>
                      <li>Security audit status: internal test suite verified; no external third-party cryptographic audit has been conducted yet.</li>
                    </ul>
                  </div>

                  {/* Report Issue Form */}
                  <form
                    onSubmit={handleSubmitIssue}
                    className="pt-3 border-t space-y-2.5"
                    style={{ borderColor: 'var(--mrs-border)' }}
                  >
                    <label className="font-semibold block">Submit Technical Report</label>
                    <select
                      value={issueCategory}
                      onChange={(e) => setIssueCategory(e.target.value)}
                      className="w-full rounded-xl border px-3.5 py-2 text-xs focus:outline-none"
                      style={{
                        backgroundColor: 'var(--mrs-input-bg)',
                        color: 'var(--mrs-input-text)',
                        borderColor: 'var(--mrs-input-border)',
                      }}
                    >
                      <option value="connectivity">WebRTC Peer Connection Issue</option>
                      <option value="audio">Voice Note / Audio Hardware</option>
                      <option value="attachment">Attachment Encryption / Decryption</option>
                      <option value="ui">Layout & Interface Feedback</option>
                    </select>
                    <textarea
                      rows={3}
                      value={issueDescription}
                      onChange={(e) => setIssueDescription(e.target.value)}
                      placeholder="Describe the issue observed..."
                      required
                      className="w-full rounded-xl border px-3.5 py-2 text-xs focus:outline-none"
                      style={{
                        backgroundColor: 'var(--mrs-input-bg)',
                        color: 'var(--mrs-input-text)',
                        borderColor: 'var(--mrs-input-border)',
                      }}
                    />
                    {issueFeedback && (
                      <div
                        className="rounded-xl px-3 py-2 text-xs font-semibold"
                        style={{
                          backgroundColor:
                            issueFeedback.type === 'success'
                              ? 'var(--mrs-success-bg)'
                              : 'var(--mrs-error-bg)',
                          color:
                            issueFeedback.type === 'success'
                              ? 'var(--mrs-success-text)'
                              : 'var(--mrs-error-text)',
                        }}
                      >
                        {issueFeedback.text}
                      </div>
                    )}
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={isSubmittingIssue}
                        className="rounded-xl px-4 py-2 text-xs font-bold transition disabled:opacity-50 inline-flex items-center gap-1.5"
                        style={{
                          backgroundColor: 'var(--mrs-primary)',
                          color: '#FFFFFF',
                        }}
                      >
                        {isSubmittingIssue && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        <span>{isSubmittingIssue ? 'Submitting...' : 'Submit Report'}</span>
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Confirmation Modal: Rotate Keypair */}
      {showRotateConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div
            className="w-full max-w-sm rounded-2xl border p-5 shadow-xl"
            style={{
              backgroundColor: 'var(--mrs-surface)',
              borderColor: 'var(--mrs-border-strong)',
              color: 'var(--mrs-text)',
            }}
          >
            <div className="flex items-center gap-2 mb-2" style={{ color: 'var(--mrs-warning)' }}>
              <AlertTriangle className="h-5 w-5" />
              <h3 className="font-mono text-sm font-bold uppercase">Confirm Key Rotation</h3>
            </div>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--mrs-text-secondary)' }}>
              Rotating your keypair replaces your device cryptographic keys. Prior messages encrypted with the previous key may require fallback channel decryption.
            </p>
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowRotateConfirm(false)}
                className="rounded-lg border px-3 py-1.5 text-xs font-semibold"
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
                onClick={handleRotateKeys}
                disabled={isRotating}
                className="rounded-lg px-3.5 py-1.5 text-xs font-bold"
                style={{
                  backgroundColor: 'var(--mrs-primary)',
                  color: '#FFFFFF',
                }}
              >
                {isRotating ? 'Rotating...' : 'Confirm Rotation'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal: Delete Account with Password */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <form
            onSubmit={handleDeleteAccount}
            className="w-full max-w-sm rounded-2xl border p-5 shadow-xl space-y-3"
            style={{
              backgroundColor: 'var(--mrs-surface)',
              borderColor: 'var(--mrs-danger)',
              color: 'var(--mrs-text)',
            }}
          >
            <div className="flex items-center gap-2" style={{ color: 'var(--mrs-danger)' }}>
              <Trash2 className="h-5 w-5" />
              <h3 className="font-mono text-sm font-bold uppercase">Delete Account</h3>
            </div>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--mrs-text-secondary)' }}>
              This permanently removes identity{' '}
              <span className="font-mono font-bold" style={{ color: 'var(--mrs-text)' }}>
                {currentUser.mrsId}
              </span>{' '}
              and invalidates all sessions. Enter your current security password to confirm.
            </p>
            <div>
              <input
                type="password"
                value={deletePassword}
                onChange={(e) => setDeletePassword(e.target.value)}
                placeholder="Current security password"
                required
                className="w-full rounded-xl border px-3.5 py-2 text-xs focus:outline-none"
                style={{
                  backgroundColor: 'var(--mrs-input-bg)',
                  color: 'var(--mrs-input-text)',
                  borderColor: 'var(--mrs-input-border)',
                }}
                autoFocus
              />
            </div>
            {deleteError && (
              <div
                className="rounded-lg px-3 py-2 text-xs font-medium"
                style={{
                  backgroundColor: 'var(--mrs-error-bg)',
                  color: 'var(--mrs-error-text)',
                }}
              >
                {deleteError}
              </div>
            )}
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(false)}
                className="rounded-lg border px-3 py-1.5 text-xs font-semibold"
                style={{
                  backgroundColor: 'var(--mrs-secondary-btn-bg)',
                  color: 'var(--mrs-secondary-btn-text)',
                  borderColor: 'var(--mrs-secondary-btn-border)',
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isDeletingAccount}
                className="rounded-lg px-3.5 py-1.5 text-xs font-bold transition disabled:opacity-50"
                style={{
                  backgroundColor: 'var(--mrs-danger)',
                  color: '#FFFFFF',
                }}
              >
                {isDeletingAccount ? 'Deleting...' : 'Permanently Delete'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirmation Modal: Instant Panic Wipe */}
      {showPanicModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div
            className="w-full max-w-sm rounded-2xl border p-5 shadow-xl space-y-3"
            style={{
              backgroundColor: 'var(--mrs-surface)',
              borderColor: 'var(--mrs-danger)',
              color: 'var(--mrs-text)',
            }}
          >
            <div className="flex items-center gap-2" style={{ color: 'var(--mrs-danger)' }}>
              <Flame className="h-5 w-5" />
              <h3 className="font-mono text-sm font-bold uppercase">{t('panicWipeTitle')}</h3>
            </div>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--mrs-text-secondary)' }}>
              {t('panicWipeDesc')}
            </p>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowPanicModal(false)}
                className="rounded-lg border px-3 py-1.5 text-xs font-semibold"
                style={{
                  backgroundColor: 'var(--mrs-secondary-btn-bg)',
                  color: 'var(--mrs-secondary-btn-text)',
                  borderColor: 'var(--mrs-secondary-btn-border)',
                }}
              >
                {t('cancel')}
              </button>
              <button
                type="button"
                onClick={handleConfirmPanicWipe}
                disabled={isPanicking}
                className="rounded-lg px-3.5 py-1.5 text-xs font-bold transition disabled:opacity-50"
                style={{ backgroundColor: 'var(--mrs-danger)', color: '#FFFFFF' }}
              >
                {isPanicking ? 'Wiping...' : t('panicWipeConfirm')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
