import React, { useState } from 'react';
import { MRSUser } from '../types';
import {
  generateNewECDHKeyPair,
  saveKeyPairToIndexedDB,
  loadKeyPairFromIndexedDB,
} from '../crypto/e2ee';
import { saveUserProfile, logAuditEvent } from '../lib/firestore-service';
import { apiFetch } from '../lib/api-client';
import {
  auth,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
} from '../lib/firebase';
import {
  Key,
  Eye,
  EyeOff,
  UserPlus,
  LogIn,
  AlertTriangle,
  CheckCircle,
  ShieldCheck,
} from 'lucide-react';

interface AuthModalProps {
  onAuthenticated: (user: MRSUser, privateKey: CryptoKey) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({ onAuthenticated }) => {
  const [activeTab, setActiveTab] = useState<'login' | 'register' | 'recovery'>('login');

  // Login form state
  const [loginMrsId, setLoginMrsId] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);

  // Register form state
  const [regMrsId, setRegMrsId] = useState('');
  const [regDisplayName, setRegDisplayName] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [regRecoveryEmail, setRegRecoveryEmail] = useState('');
  const [regAcceptTerms, setRegAcceptTerms] = useState(true);
  const [idAvailable, setIdAvailable] = useState<boolean | null>(null);
  const [idCheckReason, setIdCheckReason] = useState<string | null>(null);
  const [idSuggestions, setIdSuggestions] = useState<string[]>([]);

  // Recovery form state
  const [recMrsId, setRecMrsId] = useState('');
  const [recRecoveryEmail, setRecRecoveryEmail] = useState('');
  const [recNewPassword, setRecNewPassword] = useState('');

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Real-time ID check ONLY during signup username creation
  const checkIdAvailability = async (id: string) => {
    const clean = id.trim().toUpperCase();
    if (!clean || clean.length < 3) {
      setIdAvailable(null);
      setIdCheckReason(null);
      setIdSuggestions([]);
      return;
    }
    try {
      const res = await fetch('/api/auth/check-id', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mrsId: clean }),
      });
      const data = await res.json();
      setIdAvailable(data.available);
      setIdCheckReason(data.reason || null);
      setIdSuggestions(data.suggestions || []);
    } catch {
      setIdAvailable(null);
      setIdCheckReason(null);
      setIdSuggestions([]);
    }
  };

  // Process Authentication Session with Firebase Auth Mapping
  const completeSession = async (
    user: MRSUser,
    token: string,
    firebaseEmail?: string,
    firebasePassword?: string
  ) => {
    let activeUid = user.uid;

    // Securely bridge to Firebase Auth identity
    if (firebaseEmail && firebasePassword) {
      try {
        const cred = await signInWithEmailAndPassword(auth, firebaseEmail, firebasePassword);
        activeUid = cred.user.uid;
      } catch (fbErr: unknown) {
        const code = (fbErr as { code?: string })?.code;
        if (
          code === 'auth/user-not-found' ||
          code === 'auth/invalid-credential' ||
          code === 'auth/wrong-password' ||
          code === 'auth/user-disabled'
        ) {
          try {
            const createCred = await createUserWithEmailAndPassword(auth, firebaseEmail, firebasePassword);
            activeUid = createCred.user.uid;
          } catch (createErr: unknown) {
            const createCode = (createErr as { code?: string })?.code;
            if (createCode === 'auth/email-already-in-use') {
              try {
                const retryCred = await signInWithEmailAndPassword(auth, firebaseEmail, firebasePassword);
                activeUid = retryCred.user.uid;
              } catch (reErr) {
                console.warn('[Firebase Auth Retry]', reErr);
              }
            }
          }
        }
      }
    }

    const sessionUser: MRSUser = {
      ...user,
      uid: activeUid,
    };

    const storage = rememberMe ? localStorage : sessionStorage;
    storage.setItem('mrs_session_token', token);
    storage.setItem('mrs_session_user', JSON.stringify(sessionUser));
    if (rememberMe) {
      if (firebaseEmail) localStorage.setItem('mrs_session_fb_email', firebaseEmail);
      if (firebasePassword) localStorage.setItem('mrs_session_fb_pass', firebasePassword);
    }

    // Initialize or load client ECDH P-256 keypair
    let localKeys = await loadKeyPairFromIndexedDB(activeUid);
    if (!localKeys) {
      localKeys = await loadKeyPairFromIndexedDB(user.uid);
    }
    if (!localKeys) {
      localKeys = await generateNewECDHKeyPair();
      try {
        await saveKeyPairToIndexedDB(activeUid, localKeys);
      } catch (dbErr) {
        console.warn('[E2EE] Could not persist keypair to IndexedDB (in-memory keys active):', dbErr);
      }
    }

    const updatedUser: MRSUser = {
      ...sessionUser,
      publicKey: localKeys.publicKeyJwk,
      keyFingerprint: localKeys.fingerprint,
      status: 'online',
      lastSeen: new Date().toISOString(),
    };

    // Sync Firebase UID and public keys with server for Push & Call ACLs
    try {
      await apiFetch('/api/auth/sync-profile', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          fbUid: activeUid,
          publicKey: localKeys.publicKeyJwk,
          keyFingerprint: localKeys.fingerprint,
        }),
      });
    } catch (syncErr) {
      console.warn('[Server Sync]', syncErr);
    }

    // Sync to Firestore strictly under the authenticated Firebase Auth UID
    try {
      await saveUserProfile(updatedUser);
    } catch (fErr) {
      console.warn('[Firestore] Could not sync user profile:', fErr);
    }

    try {
      await logAuditEvent({
        eventType: 'AUTH_SUCCESS',
        actorUid: updatedUser.uid,
        details: `User ${updatedUser.mrsId} (${updatedUser.displayName}) authenticated session.`,
      });
    } catch (logErr) {
      console.warn('[Audit] Could not log auth event:', logErr);
    }

    onAuthenticated(updatedUser, localKeys.privateKey);
  };

  // Handle Manual Login
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginMrsId.trim() || !loginPassword.trim()) {
      setErrorMsg('Please enter both your M R S ID and security password.');
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mrsId: loginMrsId.trim(),
          password: loginPassword.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Authentication failed');
      }

      await completeSession(
        data.user,
        data.sessionToken,
        data.firebaseEmail,
        data.firebasePassword
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  // Handle Manual Registration (Signup)
  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!regDisplayName.trim() || !regPassword.trim()) {
      setErrorMsg('Please enter both your Name/Username and Password.');
      return;
    }

    if (!regMrsId.trim()) {
      setErrorMsg('Please choose your username / M R S ID.');
      return;
    }

    if (regPassword.length < 6) {
      setErrorMsg('Password must be at least 6 characters long.');
      return;
    }

    if (regPassword !== regConfirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    const trimmedRecovery = regRecoveryEmail.trim();
    if (trimmedRecovery && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedRecovery) || trimmedRecovery.length > 254)) {
      setErrorMsg('Please enter a valid recovery email address (max 254 characters).');
      return;
    }

    if (!regAcceptTerms) {
      setErrorMsg('You must accept the private communication network policy.');
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mrsId: regMrsId.trim(),
          displayName: regDisplayName.trim() || regMrsId.trim(),
          password: regPassword,
          confirmPassword: regConfirmPassword,
          recoveryEmail: regRecoveryEmail.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        if (data.suggestions && data.suggestions.length > 0) {
          setIdSuggestions(data.suggestions);
          setIdAvailable(false);
          setIdCheckReason(data.error);
        }
        throw new Error(data.error || 'Registration failed');
      }

      if (data.pendingApproval) {
        setSuccessMsg(data.message);
        setActiveTab('login');
        return;
      }

      await completeSession(
        data.user,
        data.sessionToken,
        data.firebaseEmail,
        data.firebasePassword
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  // Handle Password Reset
  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recMrsId.trim() || !recRecoveryEmail.trim() || !recNewPassword.trim()) {
      setErrorMsg('Please fill in all recovery fields.');
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mrsId: recMrsId.trim(),
          recoveryEmail: recRecoveryEmail.trim(),
          newPassword: recNewPassword,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Reset failed');

      setSuccessMsg(data.message);
      setActiveTab('login');
      setLoginMrsId(recMrsId.trim().toUpperCase());
      setLoginPassword(recNewPassword);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--mrs-background)] p-3 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-md my-auto overflow-hidden rounded-2xl border border-[var(--mrs-border-strong)] bg-[var(--mrs-surface)] shadow-xl">
        {/* Solid Brand Header */}
        <div className="border-b border-[var(--mrs-border)] bg-[#101C35] px-6 py-5 text-center">
          {activeTab === 'recovery' ? (
            <div className="flex flex-col items-center">
              <img
                src="/mrs-logo/mrs-logo-compact.png"
                alt="M R S — Private Communication Network"
                className="h-20 w-20 object-contain mb-1"
              />
              <p className="text-[11px] font-bold tracking-[0.2em] text-[#22D3EE] uppercase mt-1">
                Account Recovery
              </p>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center">
              <img
                src="/mrs-logo/mrs-logo-primary.png"
                alt="M R S — Private Communication Network"
                className="w-[240px] min-w-[180px] max-w-full h-auto object-contain"
              />
            </div>
          )}
        </div>

        {/* Tab Selector */}
        <div className="flex border-b border-[var(--mrs-border)] bg-[var(--mrs-secondary-panel)] p-1.5 gap-1">
          <button
            type="button"
            onClick={() => {
              setActiveTab('login');
              setErrorMsg(null);
            }}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${
              activeTab === 'login'
                ? 'bg-[var(--mrs-selected)] text-[var(--mrs-selected-text)] border border-[var(--mrs-border-strong)]'
                : 'text-[var(--mrs-text-secondary)] hover:bg-[var(--mrs-hover)] hover:text-[var(--mrs-text)]'
            }`}
          >
            <LogIn className="h-3.5 w-3.5" />
            <span>Sign In</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('register');
              setErrorMsg(null);
            }}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${
              activeTab === 'register'
                ? 'bg-[var(--mrs-selected)] text-[var(--mrs-selected-text)] border border-[var(--mrs-border-strong)]'
                : 'text-[var(--mrs-text-secondary)] hover:bg-[var(--mrs-hover)] hover:text-[var(--mrs-text)]'
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>Create Account</span>
          </button>
        </div>

        {/* Notifications / Errors */}
        {(errorMsg || successMsg) && (
          <div className="px-6 pt-4">
            {errorMsg && (
              <div className="mb-2 flex items-start gap-2.5 rounded-lg border border-[var(--mrs-error)]/40 bg-[var(--mrs-error-bg)] p-2.5 text-xs text-[var(--mrs-error-text)]">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <div className="flex-1">{errorMsg}</div>
              </div>
            )}

            {successMsg && (
              <div className="mb-2 flex items-start gap-2.5 rounded-lg border border-[var(--mrs-success)]/40 bg-[var(--mrs-success-bg)] p-2.5 text-xs text-[var(--mrs-success-text)]">
                <CheckCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <div className="flex-1">{successMsg}</div>
              </div>
            )}
          </div>
        )}

        {/* Form Body */}
        <div className="p-6 pt-4">
          {activeTab === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-[11px] font-bold text-[var(--mrs-text-secondary)] uppercase tracking-wider mb-1.5">
                  M R S ID, Username, or Secret Code
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={loginMrsId}
                    onChange={(e) => setLoginMrsId(e.target.value)}
                    placeholder="e.g. MRS-1001 or Secret Code"
                    required
                    className="w-full rounded-xl border border-[var(--mrs-input-border)] bg-[var(--mrs-input-bg)] px-3.5 py-2.5 pr-9 font-mono text-xs text-[var(--mrs-input-text)] placeholder-[var(--mrs-input-placeholder)] focus:border-[var(--mrs-input-focus)] focus:outline-none"
                  />
                  <Key className="absolute right-3 top-2.5 h-4 w-4 text-[var(--mrs-text-muted)]" />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[11px] font-bold text-[var(--mrs-text-secondary)] uppercase tracking-wider">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => setActiveTab('recovery')}
                    className="text-[11px] font-medium text-[#2563EB] hover:text-[#1D4ED8] hover:underline"
                  >
                    Forgot Password?
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Enter password"
                    required
                    className="w-full rounded-xl border border-[var(--mrs-input-border)] bg-[var(--mrs-input-bg)] px-3.5 py-2.5 pr-9 font-mono text-xs text-[var(--mrs-input-text)] placeholder-[var(--mrs-input-placeholder)] focus:border-[var(--mrs-input-focus)] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-2.5 text-[var(--mrs-text-muted)] hover:text-[var(--mrs-text)]"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-0.5">
                <input
                  type="checkbox"
                  id="rememberMe"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="rounded border-[var(--mrs-input-border)] accent-[#2563EB]"
                />
                <label htmlFor="rememberMe" className="text-xs text-[var(--mrs-text-secondary)] cursor-pointer">
                  Keep me signed in on this device
                </label>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] py-2.5 text-xs font-bold tracking-wider text-white uppercase hover:bg-[#1D4ED8] active:bg-[#1E40AF] disabled:bg-[var(--mrs-primary-disabled)] disabled:cursor-not-allowed transition"
              >
                {loading ? <span>Authenticating...</span> : <span>Sign In</span>}
              </button>

              <div className="pt-1 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('register');
                    setErrorMsg(null);
                  }}
                  className="text-xs text-[var(--mrs-text-secondary)] hover:text-[var(--mrs-text)] transition"
                >
                  New to M R S? <span className="text-[#2563EB] font-semibold underline">Create an account</span>
                </button>
              </div>
            </form>
          )}

          {activeTab === 'register' && (
            <form onSubmit={handleRegister} className="space-y-3.5">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-bold text-[var(--mrs-text-secondary)] uppercase">
                    Username / M R S ID
                  </label>
                  <span className="text-[10px] text-[var(--mrs-text-muted)]">Unique identifier</span>
                </div>
                <div className="relative">
                  <input
                    type="text"
                    value={regMrsId}
                    onChange={(e) => {
                      const sanitized = e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '');
                      setRegMrsId(sanitized);
                      if (!regDisplayName || regDisplayName === regMrsId) {
                        setRegDisplayName(sanitized);
                      }
                      if (sanitized) checkIdAvailability(sanitized);
                      else {
                        setIdAvailable(null);
                        setIdSuggestions([]);
                      }
                    }}
                    placeholder="e.g. ALEX_01"
                    maxLength={24}
                    required
                    className={`w-full rounded-xl border bg-[var(--mrs-input-bg)] px-3.5 py-2.5 font-mono text-xs text-[var(--mrs-input-text)] placeholder-[var(--mrs-input-placeholder)] focus:outline-none ${
                      idAvailable === false
                        ? 'border-[var(--mrs-input-error)] focus:border-[var(--mrs-input-error)]'
                        : 'border-[var(--mrs-input-border)] focus:border-[var(--mrs-input-focus)]'
                    }`}
                  />
                  {idAvailable === true && (
                    <span className="absolute right-3.5 top-2.5 text-[11px] font-bold text-[var(--mrs-success-text)]">
                      Available
                    </span>
                  )}
                  {idAvailable === false && (
                    <span className="absolute right-3.5 top-2.5 text-[11px] font-bold text-[var(--mrs-error-text)]">
                      {idCheckReason || 'Unavailable'}
                    </span>
                  )}
                </div>

                {/* Signup-only username availability alternatives */}
                {idAvailable === false && idSuggestions.length > 0 && (
                  <div className="mt-2 rounded-xl bg-[var(--mrs-secondary-panel)] border border-[var(--mrs-border)] p-2.5">
                    <span className="text-[10px] text-[var(--mrs-text-secondary)] block mb-1.5 font-medium">
                      Available alternative IDs:
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {idSuggestions.map((sug) => (
                        <button
                          key={sug}
                          type="button"
                          onClick={() => {
                            setRegMrsId(sug);
                            setRegDisplayName(sug);
                            checkIdAvailability(sug);
                          }}
                          className="rounded-lg bg-[var(--mrs-selected)] border border-[var(--mrs-border-strong)] px-2.5 py-1 text-[11px] font-mono font-bold text-[var(--mrs-selected-text)] hover:opacity-90 transition"
                        >
                          {sug}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[var(--mrs-text-secondary)] uppercase mb-1">
                  Display Name <span className="text-[var(--mrs-text-muted)] font-normal lowercase">(optional)</span>
                </label>
                <input
                  type="text"
                  value={regDisplayName}
                  onChange={(e) => setRegDisplayName(e.target.value)}
                  placeholder="Defaults to your username"
                  className="w-full rounded-xl border border-[var(--mrs-input-border)] bg-[var(--mrs-input-bg)] px-3.5 py-2.5 text-xs text-[var(--mrs-input-text)] placeholder-[var(--mrs-input-placeholder)] focus:border-[var(--mrs-input-focus)] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-[var(--mrs-text-secondary)] uppercase mb-1">
                    Password
                  </label>
                  <input
                    type="password"
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="Min 6 chars"
                    required
                    className="w-full rounded-xl border border-[var(--mrs-input-border)] bg-[var(--mrs-input-bg)] px-3.5 py-2.5 font-mono text-xs text-[var(--mrs-input-text)] placeholder-[var(--mrs-input-placeholder)] focus:border-[var(--mrs-input-focus)] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[var(--mrs-text-secondary)] uppercase mb-1">
                    Confirm Password
                  </label>
                  <input
                    type="password"
                    value={regConfirmPassword}
                    onChange={(e) => setRegConfirmPassword(e.target.value)}
                    placeholder="Repeat password"
                    required
                    className="w-full rounded-xl border border-[var(--mrs-input-border)] bg-[var(--mrs-input-bg)] px-3.5 py-2.5 font-mono text-xs text-[var(--mrs-input-text)] placeholder-[var(--mrs-input-placeholder)] focus:border-[var(--mrs-input-focus)] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[var(--mrs-text-secondary)] uppercase mb-1">
                  Recovery Email <span className="text-[var(--mrs-text-muted)] font-normal lowercase">(optional)</span>
                </label>
                <input
                  type="email"
                  value={regRecoveryEmail}
                  onChange={(e) => setRegRecoveryEmail(e.target.value)}
                  placeholder="For password recovery"
                  className="w-full rounded-xl border border-[var(--mrs-input-border)] bg-[var(--mrs-input-bg)] px-3.5 py-2 text-xs text-[var(--mrs-input-text)] placeholder-[var(--mrs-input-placeholder)] focus:border-[var(--mrs-input-focus)] focus:outline-none"
                />
              </div>

              <div className="flex items-start gap-2 pt-1">
                <input
                  type="checkbox"
                  id="regTerms"
                  checked={regAcceptTerms}
                  onChange={(e) => setRegAcceptTerms(e.target.checked)}
                  className="mt-0.5 rounded border-[var(--mrs-input-border)] accent-[#2563EB]"
                />
                <label htmlFor="regTerms" className="text-[11px] text-[var(--mrs-text-secondary)] leading-tight cursor-pointer">
                  I accept private communications with end-to-end encryption.
                </label>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] py-2.5 text-xs font-bold text-white uppercase hover:bg-[#1D4ED8] active:bg-[#1E40AF] disabled:bg-[var(--mrs-primary-disabled)] disabled:cursor-not-allowed transition"
              >
                {loading ? <span>Generating Keys...</span> : <span>Create Account</span>}
              </button>

              <div className="pt-1 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('login');
                    setErrorMsg(null);
                  }}
                  className="text-xs text-[var(--mrs-text-secondary)] hover:text-[var(--mrs-text)] transition"
                >
                  Already have an account? <span className="text-[#2563EB] font-semibold underline">Sign In</span>
                </button>
              </div>
            </form>
          )}

          {activeTab === 'recovery' && (
            <form onSubmit={handleResetPassword} className="space-y-3.5">
              <div className="flex items-center gap-2 text-xs text-[var(--mrs-text)] font-bold mb-1">
                <ShieldCheck className="h-4 w-4 text-[#2563EB]" />
                <span>Account Password Recovery</span>
              </div>
              <p className="text-[11px] text-[var(--mrs-text-secondary)] leading-relaxed">
                Enter your M R S ID and registered recovery email address to set a new password.
              </p>

              <div>
                <label className="block text-[11px] font-bold text-[var(--mrs-text-secondary)] uppercase mb-1">
                  M R S ID
                </label>
                <input
                  type="text"
                  value={recMrsId}
                  onChange={(e) => setRecMrsId(e.target.value.toUpperCase())}
                  placeholder="e.g. MRS-1001"
                  required
                  className="w-full rounded-xl border border-[var(--mrs-input-border)] bg-[var(--mrs-input-bg)] px-3 py-2 font-mono text-xs text-[var(--mrs-input-text)] placeholder-[var(--mrs-input-placeholder)] focus:border-[var(--mrs-input-focus)] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[var(--mrs-text-secondary)] uppercase mb-1">
                  Verified Recovery Email
                </label>
                <input
                  type="email"
                  value={recRecoveryEmail}
                  onChange={(e) => setRecRecoveryEmail(e.target.value)}
                  placeholder="name@domain.com"
                  required
                  className="w-full rounded-xl border border-[var(--mrs-input-border)] bg-[var(--mrs-input-bg)] px-3 py-2 text-xs text-[var(--mrs-input-text)] placeholder-[var(--mrs-input-placeholder)] focus:border-[var(--mrs-input-focus)] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[var(--mrs-text-secondary)] uppercase mb-1">
                  New Password
                </label>
                <input
                  type="password"
                  value={recNewPassword}
                  onChange={(e) => setRecNewPassword(e.target.value)}
                  placeholder="Min 6 characters"
                  required
                  className="w-full rounded-xl border border-[var(--mrs-input-border)] bg-[var(--mrs-input-bg)] px-3 py-2 font-mono text-xs text-[var(--mrs-input-text)] placeholder-[var(--mrs-input-placeholder)] focus:border-[var(--mrs-input-focus)] focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('login')}
                  className="flex-1 rounded-xl border border-[var(--mrs-secondary-btn-border)] bg-[var(--mrs-secondary-btn-bg)] py-2 text-xs font-semibold text-[var(--mrs-secondary-btn-text)] hover:bg-[var(--mrs-hover)] transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 rounded-xl bg-[#2563EB] py-2 text-xs font-bold text-white uppercase hover:bg-[#1D4ED8] active:bg-[#1E40AF] disabled:bg-[var(--mrs-primary-disabled)] transition"
                >
                  {loading ? 'Updating...' : 'Update Password'}
                </button>
              </div>
            </form>
          )}

          {/* Privacy Note */}
          <div className="mt-4 rounded-xl border border-[var(--mrs-border)] bg-[var(--mrs-secondary-panel)] p-2.5 text-[11px] text-[var(--mrs-text-secondary)] leading-relaxed">
            <strong className="text-[var(--mrs-text)]">Private Discovery &amp; E2EE:</strong> Contacts connect strictly by exact M R S ID or Secret Code. ECDH P-256 keys stay exclusively on your device.
          </div>
        </div>
      </div>
    </div>
  );
};
