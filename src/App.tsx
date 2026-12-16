import React, { useState, useEffect, useCallback, useRef } from 'react';
import { MRSUser, CallSession, CallType, ContactRequest, Conversation, CallRecord } from './types';
import {
  auth,
  onAuthStateChanged,
  signOut,
  signInWithEmailAndPassword,
  testFirestoreConnection,
  FirebaseUser,
} from './lib/firebase';
import {
  getUserProfile,
  saveUserProfile,
  fetchPeerProfiles,
  updateUserStatus,
  subscribeToIncomingCalls,
  createCallSession,
  subscribeToContacts,
  subscribeToCallHistory,
  subscribeToConversations,
} from './lib/firestore-service';
import {
  loadKeyPairFromIndexedDB,
  generateNewECDHKeyPair,
  saveKeyPairToIndexedDB,
} from './crypto/e2ee';
import { apiFetch } from './lib/api-client';
import {
  requestBackendCallInvite,
  fetchBackendCallState,
} from './lib/push-service';
import { Header, MainNavTab } from './components/Header';
import { AuthModal } from './components/AuthModal';
import { ChatView } from './components/ChatView';
import { CallsView } from './components/CallsView';
import { StatusView } from './components/StatusView';
import { ContactsView } from './components/ContactsView';
import { IdentitySettings } from './components/IdentitySettings';
import { CallModal } from './components/CallModal';
import { AttachmentModal } from './components/AttachmentModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { AppLockGate } from './components/AppLockGate';
import {
  clearBackgroundTimestamp,
  executePanicWipe,
  loadVaultConfig,
  markAppBackgrounded,
  shouldAutoLockAfterBackground,
  VaultConfigState,
} from './crypto/local-vault';
import { flushOfflineQueue } from './lib/offline-queue';
import { runStartupCleanup } from './lib/auto-cleanup';
import { useI18n } from './i18n/translations';
import {
  MessageSquare,
  Phone,
  Radio,
  UserCheck,
  Sliders,
  AlertCircle,
  X,
  EyeOff,
} from 'lucide-react';

// ================= TOP-LEVEL ERROR BOUNDARY =================
interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

class AppErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, errorMessage: error?.message || 'Unexpected rendering error.' };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[M R S ErrorBoundary]', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          className="flex h-screen w-screen flex-col items-center justify-center p-6 text-center"
          style={{ backgroundColor: 'var(--mrs-background)', color: 'var(--mrs-text)' }}
        >
          <div
            className="max-w-md rounded-2xl border p-6 space-y-4"
            style={{ backgroundColor: 'var(--mrs-surface)', borderColor: 'var(--mrs-border-strong)' }}
          >
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl" style={{ backgroundColor: 'var(--mrs-error-bg)', color: 'var(--mrs-error-text)' }}>
              <AlertCircle className="h-6 w-6" />
            </div>
            <h2 className="font-mono text-base font-bold">Application Recovery Required</h2>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--mrs-text-secondary)' }}>
              {this.state.errorMessage}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-xl px-5 py-2.5 text-xs font-bold"
              style={{ backgroundColor: 'var(--mrs-primary)', color: '#FFFFFF' }}
            >
              Reload M R S Client
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function getStoredValue(key: string): string | null {
  return localStorage.getItem(key) || sessionStorage.getItem(key);
}

function clearAllSessionStorage() {
  ['mrs_session_token', 'mrs_session_user', 'mrs_session_fb_email', 'mrs_session_fb_pass'].forEach(
    (k) => {
      localStorage.removeItem(k);
      sessionStorage.removeItem(k);
    }
  );
}

function resolveEffectiveTheme(preference: string): 'light' | 'dark' {
  if (preference === 'light') return 'light';
  if (preference === 'dark') return 'dark';
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'dark';
}

export default function App() {
  const { t } = useI18n();
  const [currentUser, setCurrentUser] = useState<MRSUser | null>(null);
  const [localPrivateKey, setLocalPrivateKey] = useState<CryptoKey | null>(null);
  const [directory, setDirectory] = useState<MRSUser[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [contactRequests, setContactRequests] = useState<ContactRequest[]>([]);
  const [callHistory, setCallHistory] = useState<CallRecord[]>([]);

  const [activeTab, setActiveTab] = useState<MainNavTab>('chats');
  const [activePeer, setActivePeer] = useState<MRSUser | null>(null);
  const [currentCall, setCurrentCall] = useState<CallSession | null>(null);
  const [attachmentConvId, setAttachmentConvId] = useState<string | null>(null);
  const [attachmentPeer, setAttachmentPeer] = useState<MRSUser | null>(null);
  const [verifyPeer, setVerifyPeer] = useState<MRSUser | null>(null);
  const [missedCallsCount, setMissedCallsCount] = useState<number>(0);
  const [unreadTotalCount, setUnreadTotalCount] = useState<number>(0);
  const [isLoadingAuth, setIsLoadingAuth] = useState(true);
  const [appToast, setAppToast] = useState<{ type: 'error' | 'info'; text: string } | null>(null);

  const [vaultConfig, setVaultConfig] = useState<VaultConfigState>(() => loadVaultConfig());
  const [isVaultLocked, setIsVaultLocked] = useState<boolean>(() => {
    const cfg = loadVaultConfig();
    return cfg.pinEnabled || cfg.disguiseMode !== 'none';
  });
  const [isWindowBlurred, setIsWindowBlurred] = useState<boolean>(false);
  const cleanupRanForUidRef = useRef<string | null>(null);

  const [theme, setTheme] = useState<string>(() => {
    const saved = localStorage.getItem('mrs_theme');
    return saved === 'light' || saved === 'dark' || saved === 'system' ? saved : 'dark';
  });

  const pendingCallFromNotificationRef = useRef<string | null>(null);
  const currentCallRef = useRef<CallSession | null>(null);
  currentCallRef.current = currentCall;
  const dismissedCallIdsRef = useRef<Set<string>>(new Set());

  const showToast = useCallback((text: string, type: 'error' | 'info' = 'error') => {
    setAppToast({ type, text });
    setTimeout(() => {
      setAppToast((prev) => (prev?.text === text ? null : prev));
    }, 5000);
  }, []);

  // Capture ?incomingCall= on first load
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const incomingId = params.get('incomingCall');
    if (incomingId) {
      pendingCallFromNotificationRef.current = incomingId;
      params.delete('incomingCall');
      const nextUrl =
        window.location.pathname + (params.toString() ? `?${params.toString()}` : '');
      window.history.replaceState({}, '', nextUrl);
    }
  }, []);

  // Synchronize data-theme (light/dark/system), data-font-size, and data-reduced-motion
  useEffect(() => {
    const applyThemeAndAppearance = () => {
      const resolved = resolveEffectiveTheme(theme);
      document.documentElement.setAttribute('data-theme', resolved);
      document.documentElement.setAttribute(
        'data-font-size',
        localStorage.getItem('mrs_font_size') || 'normal'
      );
      document.documentElement.setAttribute(
        'data-reduced-motion',
        localStorage.getItem('mrs_reduced_motion') === 'true' ? 'true' : 'false'
      );
      localStorage.setItem('mrs_theme', theme);
    };

    applyThemeAndAppearance();

    const mql = window.matchMedia?.('(prefers-color-scheme: dark)');
    const onSystemChange = () => {
      if (theme === 'system') applyThemeAndAppearance();
    };
    mql?.addEventListener?.('change', onSystemChange);

    return () => {
      mql?.removeEventListener?.('change', onSystemChange);
    };
  }, [theme]);

  useEffect(() => {
    const handleThemeEvent = () => {
      const saved = localStorage.getItem('mrs_theme');
      setTheme(saved === 'light' || saved === 'dark' || saved === 'system' ? saved : 'dark');
    };
    window.addEventListener('mrs_theme_changed', handleThemeEvent);
    return () => window.removeEventListener('mrs_theme_changed', handleThemeEvent);
  }, []);

  // Verify Firestore connection
  useEffect(() => {
    testFirestoreConnection();
  }, []);

  // Merge newly discovered peers into local connected-peer cache
  const handlePeerResolved = useCallback((peer: MRSUser) => {
    setDirectory((prev) => {
      const idx = prev.findIndex((u) => u.mrsId === peer.mrsId || u.uid === peer.uid);
      if (idx === -1) return [...prev, peer];
      const next = [...prev];
      next[idx] = { ...next[idx], ...peer };
      return next;
    });
  }, []);

  // Monitor Auth State (Firebase + Stored Session)
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser: FirebaseUser | null) => {
      if (!fbUser) {
        const storedUserJson = getStoredValue('mrs_session_user');
        const storedToken = getStoredValue('mrs_session_token');
        if (storedUserJson && storedToken) {
          try {
            const user: MRSUser = JSON.parse(storedUserJson);
            const fbEmail =
              getStoredValue('mrs_session_fb_email') || `${user.mrsId.toLowerCase()}@mrs.internal`;
            const fbPass = getStoredValue('mrs_session_fb_pass');

            if (fbPass) {
              try {
                await signInWithEmailAndPassword(auth, fbEmail, fbPass);
                // onAuthStateChanged will immediately re-fire with the authenticated fbUser
                return;
              } catch (restoreAuthErr: unknown) {
                const code =
                  typeof restoreAuthErr === 'object' && restoreAuthErr !== null && 'code' in restoreAuthErr
                    ? String((restoreAuthErr as { code?: unknown }).code)
                    : '';
                console.warn('[Firebase Auth Restore]', code || restoreAuthErr);
                if (code && code !== 'auth/network-request-failed') {
                  clearAllSessionStorage();
                  setCurrentUser(null);
                  setLocalPrivateKey(null);
                  setIsLoadingAuth(false);
                  return;
                }
              }
            }

            let keyPair = await loadKeyPairFromIndexedDB(user.uid);
            if (!keyPair) {
              keyPair = await generateNewECDHKeyPair();
              try {
                await saveKeyPairToIndexedDB(user.uid, keyPair);
              } catch {}
            }
            setLocalPrivateKey(keyPair.privateKey);
            setCurrentUser(user);
            setIsLoadingAuth(false);
            return;
          } catch (restoreErr) {
            console.warn('[Session Restore Error]', restoreErr);
          }
        }

        setCurrentUser(null);
        setLocalPrivateKey(null);
        setIsLoadingAuth(false);
        return;
      }

      try {
        let profile = await getUserProfile(fbUser.uid);
        if (!profile) {
          const storedUserJson = getStoredValue('mrs_session_user');
          if (storedUserJson) {
            try {
              const localUser: MRSUser = JSON.parse(storedUserJson);
              profile = {
                ...localUser,
                uid: fbUser.uid,
              };
              await saveUserProfile(profile);
            } catch {}
          }
        }

        const storedToken = getStoredValue('mrs_session_token');
        if (!profile || profile.isSuspended || !storedToken) {
          await signOut(auth);
          setCurrentUser(null);
          setLocalPrivateKey(null);
          setIsLoadingAuth(false);
          return;
        }

        let keyPair = await loadKeyPairFromIndexedDB(fbUser.uid);
        if (!keyPair) {
          const storedUserJson = getStoredValue('mrs_session_user');
          if (storedUserJson) {
            try {
              const u = JSON.parse(storedUserJson);
              keyPair = await loadKeyPairFromIndexedDB(u.uid);
            } catch {}
          }
        }
        if (!keyPair) {
          keyPair = await generateNewECDHKeyPair();
          try {
            await saveKeyPairToIndexedDB(fbUser.uid, keyPair);
          } catch {}
        }

        setLocalPrivateKey(keyPair.privateKey);
        setCurrentUser(profile);
        updateUserStatus(fbUser.uid, 'online');
      } catch (err) {
        console.error('[Auth Listener Error]', err);
      } finally {
        setIsLoadingAuth(false);
      }
    });

    return () => unsubscribe();
  }, []);

  // Subscribe to conversations
  useEffect(() => {
    if (!currentUser) {
      setConversations([]);
      setUnreadTotalCount(0);
      return;
    }
    const unsubscribe = subscribeToConversations(currentUser, (convs) => {
      setConversations(convs);
      let total = 0;
      convs.forEach((c) => {
        if (!c.archivedBy?.includes(currentUser.uid)) {
          total += c.unreadCounts?.[currentUser.uid] || 0;
        }
      });
      setUnreadTotalCount(total);
    });
    return () => unsubscribe?.();
  }, [currentUser]);

  // Subscribe to contact requests
  useEffect(() => {
    if (!currentUser) {
      setContactRequests([]);
      return;
    }
    const unsubscribe = subscribeToContacts(currentUser, (reqs) => {
      setContactRequests(reqs);
    });
    return () => unsubscribe?.();
  }, [currentUser]);

  // Subscribe to call history
  useEffect(() => {
    if (!currentUser) {
      setCallHistory([]);
      setMissedCallsCount(0);
      return;
    }
    const unsubscribe = subscribeToCallHistory(currentUser, (records) => {
      setCallHistory(records);
      const missed = records.filter(
        (r) =>
          (r.calleeUid === currentUser.uid || r.calleeMrsId === currentUser.mrsId) &&
          r.status === 'missed'
      ).length;
      setMissedCallsCount(missed);
    });
    return () => unsubscribe?.();
  }, [currentUser]);

  // Populate connected-peer cache exclusively from real conversations, contacts, and calls (NO bulk directory)
  useEffect(() => {
    if (!currentUser) {
      setDirectory([]);
      return;
    }

    const uids = new Set<string>();
    const mrsIds = new Set<string>();

    conversations.forEach((c) => {
      c.participantUids?.forEach((u) => {
        if (u && u !== currentUser.uid) uids.add(u);
      });
      c.participantMrsIds?.forEach((m) => {
        if (m && m !== currentUser.mrsId) mrsIds.add(m);
      });
    });

    contactRequests.forEach((r) => {
      if (r.fromUid && r.fromUid !== currentUser.uid) uids.add(r.fromUid);
      if (r.toUid && r.toUid !== currentUser.uid) uids.add(r.toUid);
      if (r.fromMrsId && r.fromMrsId !== currentUser.mrsId) mrsIds.add(r.fromMrsId);
      if (r.toMrsId && r.toMrsId !== currentUser.mrsId) mrsIds.add(r.toMrsId);
    });

    callHistory.forEach((rec) => {
      if (rec.callerUid && rec.callerUid !== currentUser.uid) uids.add(rec.callerUid);
      if (rec.calleeUid && rec.calleeUid !== currentUser.uid) uids.add(rec.calleeUid);
      if (rec.callerMrsId && rec.callerMrsId !== currentUser.mrsId) mrsIds.add(rec.callerMrsId);
      if (rec.calleeMrsId && rec.calleeMrsId !== currentUser.mrsId) mrsIds.add(rec.calleeMrsId);
    });

    if (uids.size === 0 && mrsIds.size === 0) return;

    let cancelled = false;
    fetchPeerProfiles(Array.from(uids), Array.from(mrsIds)).then((peers) => {
      if (cancelled || peers.length === 0) return;
      setDirectory((prev) => {
        const merged = new Map<string, MRSUser>();
        prev.forEach((p) => merged.set(p.mrsId, p));
        peers.forEach((p) => merged.set(p.mrsId, { ...(merged.get(p.mrsId) || {}), ...p }));
        return Array.from(merged.values());
      });
    });

    return () => {
      cancelled = true;
    };
  }, [currentUser, conversations, contactRequests, callHistory]);

  // Listen for incoming WebRTC call signaling sessions
  useEffect(() => {
    if (!currentUser) return;

    const unsubscribe = subscribeToIncomingCalls(currentUser, (session) => {
      if (dismissedCallIdsRef.current.has(session.callId)) return;
      const active = currentCallRef.current;
      if (!active || active.callId !== session.callId) {
        setCurrentCall(session);
      }
    });

    return () => unsubscribe?.();
  }, [currentUser]);

  // Handle deep-linked incoming call from push notification (?incomingCall= or SW postMessage)
  useEffect(() => {
    if (!currentUser) return;

    const openCallIfActive = async (callId: string) => {
      const serverCall = await fetchBackendCallState(callId);
      if (serverCall && (serverCall.status === 'ringing' || serverCall.status === 'initiating')) {
        setCurrentCall(serverCall);
      }
    };

    if (pendingCallFromNotificationRef.current) {
      const id = pendingCallFromNotificationRef.current;
      pendingCallFromNotificationRef.current = null;
      openCallIfActive(id);
    }

    const onSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'MRS_NOTIFICATION_CLICK') {
        if (event.data.incomingCall) {
          openCallIfActive(String(event.data.incomingCall));
        } else {
          setActiveTab('chats');
        }
      }
    };

    navigator.serviceWorker?.addEventListener?.('message', onSwMessage);
    return () => {
      navigator.serviceWorker?.removeEventListener?.('message', onSwMessage);
    };
  }, [currentUser]);

  // Heartbeat online status
  useEffect(() => {
    if (!currentUser) return;

    const interval = setInterval(() => {
      updateUserStatus(currentUser.uid, 'online');
    }, 60000);

    const handleBeforeUnload = () => {
      updateUserStatus(currentUser.uid, 'offline');
    };
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      clearInterval(interval);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [currentUser]);

  const handleLogout = useCallback(async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
      if (currentUser) {
        await updateUserStatus(currentUser.uid, 'offline');
      }
    } finally {
      clearAllSessionStorage();
      await signOut(auth).catch(() => {});
      setCurrentUser(null);
      setLocalPrivateKey(null);
      setCurrentCall(null);
      setActivePeer(null);
      setDirectory([]);
    }
  }, [currentUser]);

  const handlePanicWipe = useCallback(async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    } catch {}
    await executePanicWipe();
    await signOut(auth).catch(() => {});
    setCurrentUser(null);
    setLocalPrivateKey(null);
    setCurrentCall(null);
    setActivePeer(null);
    setDirectory([]);
    setConversations([]);
    setContactRequests([]);
    setCallHistory([]);
    setVaultConfig(loadVaultConfig());
    setIsVaultLocked(false);
    showToast('Panic wipe completed — all local E2EE keys and caches erased.', 'info');
  }, [showToast]);

  // Tab Focus Privacy Blur + 1-Minute Background Auto-Lock + Startup Cleanup + Offline Queue Flush
  useEffect(() => {
    const onBlur = () => {
      const cfg = loadVaultConfig();
      if (cfg.focusBlurEnabled) {
        setIsWindowBlurred(true);
      }
    };
    const onFocus = () => {
      setIsWindowBlurred(false);
    };
    const onVisibility = () => {
      const cfg = loadVaultConfig();
      setVaultConfig(cfg);
      if (document.visibilityState === 'hidden') {
        markAppBackgrounded();
        if (cfg.focusBlurEnabled) setIsWindowBlurred(true);
      } else {
        setIsWindowBlurred(false);
        if (shouldAutoLockAfterBackground()) {
          setIsVaultLocked(true);
        }
        clearBackgroundTimestamp();
      }
    };

    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  useEffect(() => {
    if (!currentUser) {
      cleanupRanForUidRef.current = null;
      return;
    }
    if (cleanupRanForUidRef.current !== currentUser.uid) {
      cleanupRanForUidRef.current = currentUser.uid;
      void runStartupCleanup(currentUser.uid);
      void flushOfflineQueue();
    }
  }, [currentUser]);

  // Handle global 401 session expiry from apiFetch
  useEffect(() => {
    const onExpired = () => {
      clearAllSessionStorage();
      setCurrentUser(null);
      setLocalPrivateKey(null);
      setCurrentCall(null);
      setActivePeer(null);
      setDirectory([]);
      showToast('Your session expired or was revoked on another device. Please sign in again.', 'info');
    };
    window.addEventListener('mrs_session_expired', onExpired);
    return () => window.removeEventListener('mrs_session_expired', onExpired);
  }, [showToast]);

  // Start outgoing call (authoritative backend invite + Web Push + Firestore signaling)
  const handleInitiateCall = async (peer: MRSUser, type: CallType) => {
    if (!currentUser) return;

    if (currentUser.privacySettings?.blockedMrsIds?.includes(peer.mrsId)) {
      showToast(`Unblock ${peer.mrsId} before initiating a call.`, 'error');
      return;
    }

    const callId = `call_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const showCallerName = localStorage.getItem('mrs_call_privacy_hide_caller') !== 'true';

    try {
      const inviteRes = await requestBackendCallInvite({
        callId,
        callee: peer,
        type,
        showCallerName,
      });

      if (inviteRes.error || !inviteRes.call) {
        showToast(inviteRes.error || 'Could not initiate call invitation.', 'error');
        return;
      }

      if (inviteRes.callee) {
        handlePeerResolved(inviteRes.callee);
      }

      const newSession: CallSession = {
        callId: inviteRes.call.callId,
        callerUid: inviteRes.call.callerUid,
        callerMrsId: inviteRes.call.callerMrsId,
        ...(inviteRes.call.callerName ? { callerName: inviteRes.call.callerName } : {}),
        calleeUid: inviteRes.call.calleeUid,
        calleeMrsId: inviteRes.call.calleeMrsId,
        ...(inviteRes.call.calleeName ? { calleeName: inviteRes.call.calleeName } : {}),
        type: inviteRes.call.type,
        status: 'initiating',
        createdAt: inviteRes.call.createdAt,
      };

      await createCallSession(newSession);
      setCurrentCall(newSession);
    } catch (err) {
      console.error('[Call Creation Error]', err);
      showToast('Could not establish call signaling session.', 'error');
    }
  };

  const handleKeysRotated = (newProfile: MRSUser, newPrivKey: CryptoKey) => {
    setCurrentUser(newProfile);
    setLocalPrivateKey(newPrivKey);
  };

  if (isLoadingAuth) {
    return (
      <div
        className="flex h-screen w-screen flex-col items-center justify-center"
        style={{ backgroundColor: 'var(--mrs-background)', color: 'var(--mrs-text)' }}
      >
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
        <p className="font-mono text-base font-bold tracking-[0.28em] uppercase">
          M R S
        </p>
        <p
          className="font-sans text-[11px] font-bold tracking-[0.2em] uppercase mt-1"
          style={{ color: 'var(--mrs-primary)' }}
        >
          Private Communication Network
        </p>
        <p className="mt-5 font-mono text-[11px]" style={{ color: 'var(--mrs-text-secondary)' }}>
          Restoring encrypted session...
        </p>
      </div>
    );
  }

  const pendingContactReqCount = contactRequests.filter(
    (r) =>
      (r.toUid === currentUser?.uid || r.toMrsId === currentUser?.mrsId) &&
      r.status === 'pending'
  ).length;

  return (
    <AppErrorBoundary>
      <div
        className="flex h-screen w-screen flex-col overflow-hidden font-sans transition-colors duration-200"
        style={{ backgroundColor: 'var(--mrs-background)', color: 'var(--mrs-text)' }}
      >
        {/* Non-blocking Top App Alert Toast */}
        {appToast && (
          <div className="fixed top-14 left-1/2 -translate-x-1/2 z-50 w-full max-w-md px-4">
            <div
              className="flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs font-semibold shadow-lg"
              style={{
                backgroundColor:
                  appToast.type === 'error' ? 'var(--mrs-error-bg)' : 'var(--mrs-info-bg)',
                color:
                  appToast.type === 'error' ? 'var(--mrs-error-text)' : 'var(--mrs-info-text)',
                borderColor: 'var(--mrs-border-strong)',
              }}
            >
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{appToast.text}</span>
              </div>
              <button type="button" onClick={() => setAppToast(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {!currentUser || !localPrivateKey ? (
          <AuthModal
            onAuthenticated={(user, privateKey) => {
              setCurrentUser(user);
              setLocalPrivateKey(privateKey);
              setVaultConfig(loadVaultConfig());
            }}
          />
        ) : (
          <>
            {isVaultLocked && (vaultConfig.pinEnabled || vaultConfig.disguiseMode !== 'none') && (
              <AppLockGate
                onUnlocked={() => {
                  clearBackgroundTimestamp();
                  setVaultConfig(loadVaultConfig());
                  setIsVaultLocked(false);
                }}
                onPanicWipe={handlePanicWipe}
              />
            )}

            {!isVaultLocked && isWindowBlurred && vaultConfig.focusBlurEnabled && (
              <div
                onClick={() => setIsWindowBlurred(false)}
                className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[var(--mrs-background)]/95 backdrop-blur-xl p-6 text-center cursor-pointer"
              >
                <div className="max-w-sm rounded-2xl border border-[var(--mrs-border-strong)] bg-[var(--mrs-surface)] p-6 shadow-2xl space-y-3">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--mrs-selected)] text-[var(--mrs-primary)]">
                    <EyeOff className="h-6 w-6" />
                  </div>
                  <p className="font-mono text-sm font-bold tracking-wider uppercase text-[var(--mrs-text)]">
                    Privacy Screen Active
                  </p>
                  <p className="text-xs leading-relaxed text-[var(--mrs-text-secondary)]">
                    {t('focusBlurHint')}
                  </p>
                </div>
              </div>
            )}

            <Header
              currentUser={currentUser}
              activeTab={activeTab}
              setActiveTab={setActiveTab}
              onLogout={handleLogout}
              activeCallId={currentCall?.callId}
              onReopenCall={() => {
                if (currentCall) setCurrentCall({ ...currentCall });
              }}
              unreadTotal={unreadTotalCount}
              missedCallsTotal={missedCallsCount}
              theme={theme}
              setTheme={setTheme}
              canLockApp={vaultConfig.pinEnabled || vaultConfig.disguiseMode !== 'none'}
              onLockApp={() => setIsVaultLocked(true)}
              onPanicWipe={handlePanicWipe}
            />

            <main className="flex-1 overflow-hidden relative">
              {activeTab === 'chats' && (
                <ChatView
                  currentUser={currentUser}
                  localPrivateKey={localPrivateKey}
                  directory={directory}
                  activePeer={activePeer}
                  onSelectPeer={(peer) => setActivePeer(peer)}
                  onInitiateCall={(peer, type) => handleInitiateCall(peer, type)}
                  onOpenAttachmentModal={(convId, peer) => {
                    setAttachmentConvId(convId);
                    setAttachmentPeer(peer);
                  }}
                  onVerifySafetyNumber={(peer) => {
                    setVerifyPeer(peer);
                    setActiveTab('settings');
                  }}
                  onPeerResolved={handlePeerResolved}
                  onUserUpdated={(updated) => setCurrentUser(updated)}
                />
              )}

              {activeTab === 'calls' && (
                <CallsView
                  currentUser={currentUser}
                  directory={directory}
                  onInitiateCall={(peer, type) => handleInitiateCall(peer, type)}
                  activeCallId={currentCall?.callId}
                  onReopenCall={() => {
                    if (currentCall) setCurrentCall({ ...currentCall });
                  }}
                  onPeerResolved={handlePeerResolved}
                />
              )}

              {activeTab === 'status' && (
                <StatusView
                  currentUser={currentUser}
                  directory={directory}
                  localPrivateKey={localPrivateKey}
                  onOpenDirectChat={(user) => {
                    setActivePeer(user);
                    setActiveTab('chats');
                  }}
                  onPeerResolved={handlePeerResolved}
                />
              )}

              {activeTab === 'contacts' && (
                <ContactsView
                  currentUser={currentUser}
                  directory={directory}
                  contactRequests={contactRequests}
                  onSelectUserForChat={(user) => {
                    setActivePeer(user);
                    setActiveTab('chats');
                  }}
                  onInitiateCall={(user, type) => handleInitiateCall(user, type)}
                  onVerifySafetyNumber={(user) => {
                    setVerifyPeer(user);
                    setActiveTab('settings');
                  }}
                  onPeerResolved={handlePeerResolved}
                />
              )}

              {activeTab === 'settings' && (
                <IdentitySettings
                  currentUser={currentUser}
                  directory={directory}
                  onKeysRotated={handleKeysRotated}
                  selectedVerifyPeer={verifyPeer}
                  onLogout={handleLogout}
                  onUserUpdated={(updated) => setCurrentUser(updated)}
                  onPeerResolved={handlePeerResolved}
                  onPanicWipe={handlePanicWipe}
                  onVaultConfigChanged={() => setVaultConfig(loadVaultConfig())}
                />
              )}
            </main>

            {/* Active / Incoming Call Modal */}
            {currentCall && (
              <CallModal
                currentCall={currentCall}
                currentUser={currentUser}
                directory={directory}
                onClose={() => {
                  dismissedCallIdsRef.current.add(currentCall.callId);
                  setCurrentCall(null);
                }}
              />
            )}

            {/* Encrypted Attachment Vault Modal */}
            {attachmentConvId && attachmentPeer && (
              <AttachmentModal
                conversationId={attachmentConvId}
                currentUser={currentUser}
                peerUser={attachmentPeer}
                localPrivateKey={localPrivateKey}
                onClose={() => {
                  setAttachmentConvId(null);
                  setAttachmentPeer(null);
                }}
              />
            )}

            {/* Mobile Bottom Navigation Bar */}
            {!(activeTab === 'chats' && activePeer) && (
              <nav
                className="md:hidden flex items-center justify-around border-t py-2 px-1 z-30"
                style={{
                  backgroundColor: 'var(--mrs-surface)',
                  borderColor: 'var(--mrs-border)',
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('chats');
                    setActivePeer(null);
                  }}
                  className="relative flex flex-col items-center gap-1 px-3 py-1 text-[11px] font-semibold transition"
                  style={{
                    color: activeTab === 'chats' ? 'var(--mrs-primary)' : 'var(--mrs-text-secondary)',
                  }}
                >
                  <div className="relative">
                    <MessageSquare className="h-5 w-5" />
                    {unreadTotalCount > 0 && (
                      <span
                        className="absolute -top-1 -right-2 flex h-3.5 min-w-3.5 items-center justify-center rounded-full px-0.5 text-[8px] font-bold"
                        style={{ backgroundColor: 'var(--mrs-primary)', color: '#FFFFFF' }}
                      >
                        {unreadTotalCount}
                      </span>
                    )}
                  </div>
                  <span>Chats</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('calls')}
                  className="relative flex flex-col items-center gap-1 px-3 py-1 text-[11px] font-semibold transition"
                  style={{
                    color: activeTab === 'calls' ? 'var(--mrs-primary)' : 'var(--mrs-text-secondary)',
                  }}
                >
                  <div className="relative">
                    <Phone className="h-5 w-5" />
                    {missedCallsCount > 0 && (
                      <span
                        className="absolute -top-1 -right-2 flex h-3.5 min-w-3.5 items-center justify-center rounded-full px-0.5 text-[8px] font-bold"
                        style={{ backgroundColor: 'var(--mrs-danger)', color: '#FFFFFF' }}
                      >
                        {missedCallsCount}
                      </span>
                    )}
                  </div>
                  <span>Calls</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('status')}
                  className="flex flex-col items-center gap-1 px-3 py-1 text-[11px] font-semibold transition"
                  style={{
                    color: activeTab === 'status' ? 'var(--mrs-primary)' : 'var(--mrs-text-secondary)',
                  }}
                >
                  <Radio className="h-5 w-5" />
                  <span>Status</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('contacts')}
                  className="relative flex flex-col items-center gap-1 px-3 py-1 text-[11px] font-semibold transition"
                  style={{
                    color: activeTab === 'contacts' ? 'var(--mrs-primary)' : 'var(--mrs-text-secondary)',
                  }}
                >
                  <div className="relative">
                    <UserCheck className="h-5 w-5" />
                    {pendingContactReqCount > 0 && (
                      <span
                        className="absolute -top-1 -right-2 flex h-3.5 min-w-3.5 items-center justify-center rounded-full px-0.5 text-[8px] font-bold"
                        style={{ backgroundColor: 'var(--mrs-primary)', color: '#FFFFFF' }}
                      >
                        {pendingContactReqCount}
                      </span>
                    )}
                  </div>
                  <span>Contacts</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('settings')}
                  className="flex flex-col items-center gap-1 px-3 py-1 text-[11px] font-semibold transition"
                  style={{
                    color: activeTab === 'settings' ? 'var(--mrs-primary)' : 'var(--mrs-text-secondary)',
                  }}
                >
                  <Sliders className="h-5 w-5" />
                  <span>Settings</span>
                </button>
              </nav>
            )}

            <OfflineIndicator />
          </>
        )}
      </div>
    </AppErrorBoundary>
  );
}
