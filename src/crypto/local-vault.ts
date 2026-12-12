/**
 * M R S Local Security Vault
 * - 6-digit PIN authentication via PBKDF2 (310,000 iterations, SHA-256) + AES-256-GCM verifier
 * - Brute-force protection: 5 failures -> 30s lockout, doubling on each subsequent failure
 * - Optional auto-wipe after 10 consecutive wrong PIN attempts
 * - WebAuthn biometric local unlock enrollment & verification
 * - Tab Focus Privacy Blur preference & Calculator Disguise Mode
 * - Emergency Panic Wipe (IndexedDB keys + offline queue + localStorage/sessionStorage + CacheStorage)
 */

import { base64ToUint8Array, bufferToBase64, wipeCryptoIndexedDB } from './e2ee';

const VAULT_META_KEY = 'mrs_security_vault_v1';
const LOCK_LAST_ACTIVE_KEY = 'mrs_vault_last_active_at';
export const VAULT_PBKDF2_ITERATIONS = 310000;
export const BACKGROUND_LOCK_TIMEOUT_MS = 60 * 1000; // 1 minute in background

export interface VaultConfigState {
  pinEnabled: boolean;
  pinSalt?: string;
  pinVerifierIv?: string;
  pinVerifierCiphertext?: string;
  failedAttempts: number;
  lockoutUntil: number; // epoch ms
  wipeOnTenFailures: boolean;
  biometricEnabled: boolean;
  biometricCredentialId?: string;
  focusBlurEnabled: boolean;
  disguiseMode: 'none' | 'calculator';
  disguiseSecretCode: string; // digits entered into disguised calculator + "=" to reveal PIN or unlock
  lockedChatIds: string[]; // chat-specific PIN lock
  updatedAt: string;
}

const DEFAULT_VAULT: VaultConfigState = {
  pinEnabled: false,
  failedAttempts: 0,
  lockoutUntil: 0,
  wipeOnTenFailures: false,
  biometricEnabled: false,
  focusBlurEnabled: true,
  disguiseMode: 'none',
  disguiseSecretCode: '246810',
  lockedChatIds: [],
  updatedAt: new Date(0).toISOString(),
};

function getSubtle(): SubtleCrypto {
  const cryptoObj = typeof window !== 'undefined' ? window.crypto : globalThis.crypto;
  if (!cryptoObj?.subtle) {
    throw new Error('SubtleCrypto is unavailable');
  }
  return cryptoObj.subtle;
}

function getRandomValues(len: number): Uint8Array {
  const cryptoObj = typeof window !== 'undefined' ? window.crypto : globalThis.crypto;
  return cryptoObj.getRandomValues(new Uint8Array(len));
}

export function loadVaultConfig(): VaultConfigState {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_VAULT };
  try {
    const raw = localStorage.getItem(VAULT_META_KEY);
    if (!raw) return { ...DEFAULT_VAULT };
    const parsed = JSON.parse(raw) as Partial<VaultConfigState>;
    return {
      ...DEFAULT_VAULT,
      ...parsed,
      lockedChatIds: Array.isArray(parsed.lockedChatIds) ? parsed.lockedChatIds : [],
    };
  } catch {
    return { ...DEFAULT_VAULT };
  }
}

export function saveVaultConfig(next: VaultConfigState): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(
      VAULT_META_KEY,
      JSON.stringify({ ...next, updatedAt: new Date().toISOString() })
    );
  } catch {
    // ignore storage errors
  }
}

async function derivePinKey(pin: string, salt: Uint8Array, usages: KeyUsage[]): Promise<CryptoKey> {
  const subtle = getSubtle();
  const baseKey = await subtle.importKey(
    'raw',
    new TextEncoder().encode(pin),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  return await subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations: VAULT_PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    usages
  );
}

export async function configureSixDigitPin(pin: string): Promise<VaultConfigState> {
  if (!/^\d{6}$/.test(pin)) {
    throw new Error('PIN must be exactly 6 digits.');
  }
  const salt = getRandomValues(16);
  const iv = getRandomValues(12);
  const key = await derivePinKey(pin, salt, ['encrypt']);
  const marker = new TextEncoder().encode('MRS_VAULT_VERIFIER_V1');
  const encrypted = await getSubtle().encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, marker);

  const current = loadVaultConfig();
  const next: VaultConfigState = {
    ...current,
    pinEnabled: true,
    pinSalt: bufferToBase64(salt),
    pinVerifierIv: bufferToBase64(iv),
    pinVerifierCiphertext: bufferToBase64(encrypted),
    failedAttempts: 0,
    lockoutUntil: 0,
    disguiseSecretCode: pin, // Synchronize calculator unlock code with PIN by default
    updatedAt: new Date().toISOString(),
  };
  saveVaultConfig(next);
  return next;
}

export function disableSixDigitPin(): VaultConfigState {
  const current = loadVaultConfig();
  const next: VaultConfigState = {
    ...current,
    pinEnabled: false,
    pinSalt: undefined,
    pinVerifierIv: undefined,
    pinVerifierCiphertext: undefined,
    failedAttempts: 0,
    lockoutUntil: 0,
    biometricEnabled: false,
    biometricCredentialId: undefined,
    disguiseMode: 'none',
    updatedAt: new Date().toISOString(),
  };
  saveVaultConfig(next);
  return next;
}

export interface PinVerifyResult {
  success: boolean;
  shouldWipe?: boolean;
  lockoutRemainingMs: number;
  failedAttempts: number;
}

export async function verifySixDigitPin(pin: string): Promise<PinVerifyResult> {
  const current = loadVaultConfig();
  const now = Date.now();

  if (!current.pinEnabled || !current.pinSalt || !current.pinVerifierIv || !current.pinVerifierCiphertext) {
    return { success: true, lockoutRemainingMs: 0, failedAttempts: 0 };
  }

  if (current.lockoutUntil > now) {
    return {
      success: false,
      lockoutRemainingMs: current.lockoutUntil - now,
      failedAttempts: current.failedAttempts,
    };
  }

  try {
    const salt = base64ToUint8Array(current.pinSalt);
    const iv = base64ToUint8Array(current.pinVerifierIv);
    const ct = base64ToUint8Array(current.pinVerifierCiphertext);
    const key = await derivePinKey(pin, salt, ['decrypt']);
    const decrypted = await getSubtle().decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      ct as BufferSource
    );
    const decoded = new TextDecoder().decode(decrypted);
    if (decoded === 'MRS_VAULT_VERIFIER_V1') {
      saveVaultConfig({ ...current, failedAttempts: 0, lockoutUntil: 0 });
      return { success: true, lockoutRemainingMs: 0, failedAttempts: 0 };
    }
  } catch {
    // Authentication tag failure falls through to backoff logic
  }

  const nextFailures = current.failedAttempts + 1;
  // Auto-wipe at 10 failures if enabled
  if (current.wipeOnTenFailures && nextFailures >= 10) {
    return {
      success: false,
      shouldWipe: true,
      lockoutRemainingMs: 0,
      failedAttempts: nextFailures,
    };
  }

  // Wrong PIN >= 5 times -> 30s lockout, doubling on each extra failure
  let lockoutDurationMs = 0;
  if (nextFailures >= 5) {
    const exponent = nextFailures - 5;
    lockoutDurationMs = 30_000 * Math.pow(2, Math.min(exponent, 6));
  }

  const nextLockoutUntil = lockoutDurationMs > 0 ? now + lockoutDurationMs : 0;
  saveVaultConfig({
    ...current,
    failedAttempts: nextFailures,
    lockoutUntil: nextLockoutUntil,
  });

  return {
    success: false,
    shouldWipe: false,
    lockoutRemainingMs: lockoutDurationMs,
    failedAttempts: nextFailures,
  };
}

export async function isBiometricAvailable(): Promise<boolean> {
  if (typeof window === 'undefined' || !window.PublicKeyCredential) return false;
  try {
    if (typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
      return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    }
    return true;
  } catch {
    return false;
  }
}

export async function enrollBiometricUnlock(userDisplayName: string, uid: string): Promise<string> {
  if (typeof navigator === 'undefined' || !navigator.credentials?.create) {
    throw new Error('WebAuthn biometric authentication is not supported in this browser.');
  }
  const challenge = getRandomValues(32);
  const credential = (await navigator.credentials.create({
    publicKey: {
      challenge: challenge as BufferSource,
      rp: { name: 'M R S Private Communication' },
      user: {
        id: new TextEncoder().encode(uid.slice(0, 32)) as BufferSource,
        name: userDisplayName || 'MRS Operative',
        displayName: userDisplayName || 'MRS Operative',
      },
      pubKeyCredParams: [
        { alg: -7, type: 'public-key' },
        { alg: -257, type: 'public-key' },
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
      },
      timeout: 60000,
    },
  })) as PublicKeyCredential | null;

  if (!credential) {
    throw new Error('Biometric enrollment was cancelled.');
  }

  const credentialId = bufferToBase64(credential.rawId);
  const current = loadVaultConfig();
  saveVaultConfig({
    ...current,
    biometricEnabled: true,
    biometricCredentialId: credentialId,
  });
  return credentialId;
}

export async function verifyBiometricUnlock(): Promise<boolean> {
  const current = loadVaultConfig();
  if (!current.biometricEnabled || !current.biometricCredentialId) return false;
  if (typeof navigator === 'undefined' || !navigator.credentials?.get) return false;

  const challenge = getRandomValues(32);
  const credIdBytes = base64ToUint8Array(current.biometricCredentialId);
  const assertion = await navigator.credentials.get({
    publicKey: {
      challenge: challenge as BufferSource,
      allowCredentials: [
        {
          id: credIdBytes as BufferSource,
          type: 'public-key',
        },
      ],
      userVerification: 'required',
      timeout: 60000,
    },
  });

  if (assertion) {
    saveVaultConfig({ ...current, failedAttempts: 0, lockoutUntil: 0 });
    return true;
  }
  return false;
}

export function markAppBackgrounded(): void {
  if (typeof sessionStorage === 'undefined') return;
  try {
    sessionStorage.setItem(LOCK_LAST_ACTIVE_KEY, String(Date.now()));
  } catch {
    // ignore
  }
}

export function shouldAutoLockAfterBackground(): boolean {
  const cfg = loadVaultConfig();
  if (!cfg.pinEnabled && cfg.disguiseMode === 'none') return false;
  if (typeof sessionStorage === 'undefined') return false;
  try {
    const raw = sessionStorage.getItem(LOCK_LAST_ACTIVE_KEY);
    if (!raw) return false;
    const elapsed = Date.now() - Number(raw);
    return Number.isFinite(elapsed) && elapsed >= BACKGROUND_LOCK_TIMEOUT_MS;
  } catch {
    return false;
  }
}

export function clearBackgroundTimestamp(): void {
  if (typeof sessionStorage === 'undefined') return;
  try {
    sessionStorage.removeItem(LOCK_LAST_ACTIVE_KEY);
  } catch {
    // ignore
  }
}

export function toggleChatPinLock(conversationId: string): VaultConfigState {
  const cfg = loadVaultConfig();
  const exists = cfg.lockedChatIds.includes(conversationId);
  const lockedChatIds = exists
    ? cfg.lockedChatIds.filter((id) => id !== conversationId)
    : [...cfg.lockedChatIds, conversationId];
  const next = { ...cfg, lockedChatIds };
  saveVaultConfig(next);
  return next;
}

// Emergency Panic Wipe: destroys IndexedDB E2EE private keys, offline queue, session & local storage, and caches
export async function executePanicWipe(): Promise<void> {
  try {
    await wipeCryptoIndexedDB();
  } catch (err) {
    console.warn('[PanicWipe] Crypto DB deletion issue:', err);
  }

  if (typeof indexedDB !== 'undefined') {
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('mrs_offline_queue');
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      req.onblocked = () => resolve();
    });
  }

  if (typeof localStorage !== 'undefined') {
    localStorage.clear();
  }
  if (typeof sessionStorage !== 'undefined') {
    sessionStorage.clear();
  }

  if (typeof caches !== 'undefined') {
    try {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    } catch {
      // ignore cache API errors
    }
  }
}
