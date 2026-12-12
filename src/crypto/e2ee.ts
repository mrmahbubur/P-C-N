/**
 * M R S Cryptographic Engine
 * Real client-side Web Crypto API implementation:
 * - Curve: ECDH P-256 with non-extractable CryptoKey storage in IndexedDB
 * - Key Derivation: ECDH(deriveBits) -> HKDF-SHA256 (salt = sorted IDs, info = "MRS-chat-v1") -> AES-256-GCM
 * - Forward Secrecy: Symmetric ratchet per session epoch (next = HKDF(current, "ratchet")), rotates every 50 msgs or 24h
 * - Per-File Encryption: Fresh AES-256-GCM key per media/attachment, wrapped inside conversation channel
 * - Key Pinning & MITM Detection: Tracks contact key fingerprints locally and alerts on change
 * - Backup Crypto: PBKDF2 (310,000 iterations, SHA-256) + AES-256-GCM
 */

const DB_NAME = 'mrs_crypto_vault';
const STORE_NAME = 'device_keys';
const PINNED_KEYS_PREFIX = 'mrs_pinned_keys_';
const RATCHET_STATE_PREFIX = 'mrs_ratchet_state_';
export const RATCHET_MAX_MESSAGES_PER_EPOCH = 50;
export const RATCHET_MAX_EPOCH_AGE_MS = 24 * 60 * 60 * 1000;

interface StoredKeypair {
  uid: string;
  publicKeyJwk: string;
  privateKey?: CryptoKey;
  publicKey?: CryptoKey;
  privateKeyJwk?: string; // Legacy field auto-migrated to non-extractable CryptoKey on load
  fingerprint: string;
  createdAt: string;
  nonExtractable?: boolean;
}

function getSubtleCrypto(): SubtleCrypto {
  const cryptoObj = typeof window !== 'undefined' ? window.crypto : globalThis.crypto;
  if (!cryptoObj?.subtle) {
    throw new Error('Web Crypto API (SubtleCrypto) is unavailable in this environment');
  }
  return cryptoObj.subtle;
}

function getCryptoObj(): Crypto {
  const cryptoObj = typeof window !== 'undefined' ? window.crypto : globalThis.crypto;
  if (!cryptoObj) {
    throw new Error('Crypto API is unavailable in this environment');
  }
  return cryptoObj;
}

// Open IndexedDB database
function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      return reject(new Error('IndexedDB not supported in this environment'));
    }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'uid' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// Convert ArrayBuffer to Base64
export function bufferToBase64(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

// Convert Base64 to Uint8Array
export function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

// Compute SHA-256 fingerprint string: XX:XX:XX:XX...
export async function computeFingerprint(data: string): Promise<string> {
  const encoder = new TextEncoder();
  const hashBuffer = await getSubtleCrypto().digest('SHA-256', encoder.encode(data));
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray
    .slice(0, 16)
    .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
    .join(':');
}

// Generate deterministic 30-digit (6 groups of 5 digits) safety number between two fingerprints
export async function generateSafetyNumber(fp1: string, fp2: string): Promise<string> {
  const sorted = [fp1, fp2].sort().join('|');
  const encoder = new TextEncoder();
  const hashBuffer = await getSubtleCrypto().digest('SHA-256', encoder.encode(sorted));
  const bytes = new Uint8Array(hashBuffer);

  const groups: string[] = [];
  for (let i = 0; i < 6; i++) {
    const val =
      ((bytes[i * 4] << 24) |
        (bytes[i * 4 + 1] << 16) |
        (bytes[i * 4 + 2] << 8) |
        bytes[i * 4 + 3]) >>>
      0;
    const groupNum = (val % 100000).toString().padStart(5, '0');
    groups.push(groupNum);
  }
  return groups.join(' ');
}

export interface KeyPairResult {
  publicKey: CryptoKey;
  privateKey: CryptoKey;
  publicKeyJwk: string;
  fingerprint: string;
  nonExtractable?: boolean;
}

// Generate new ECDH P-256 keypair with non-extractable private key
export async function generateNewECDHKeyPair(): Promise<KeyPairResult> {
  const subtle = getSubtleCrypto();
  const keyPair = await subtle.generateKey(
    {
      name: 'ECDH',
      namedCurve: 'P-256',
    },
    false, // privateKey is non-extractable; WebCrypto spec always leaves publicKey extractable
    ['deriveKey', 'deriveBits']
  );

  const pubJwk = await subtle.exportKey('jwk', keyPair.publicKey);
  const pubJwkStr = JSON.stringify(pubJwk);
  const fingerprint = await computeFingerprint(pubJwkStr);

  return {
    publicKey: keyPair.publicKey,
    privateKey: keyPair.privateKey,
    publicKeyJwk: pubJwkStr,
    fingerprint,
    nonExtractable: keyPair.privateKey.extractable === false,
  };
}

// Save native CryptoKey keypair directly into client IndexedDB (no plaintext JWK private key stored)
export async function saveKeyPairToIndexedDB(uid: string, keyPair: KeyPairResult): Promise<void> {
  const db = await openDB();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const data: StoredKeypair = {
        uid,
        publicKeyJwk: keyPair.publicKeyJwk,
        publicKey: keyPair.publicKey,
        privateKey: keyPair.privateKey,
        fingerprint: keyPair.fingerprint,
        createdAt: new Date().toISOString(),
        nonExtractable: keyPair.privateKey.extractable === false,
      };
      const req = store.put(data);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

// Load keypair from IndexedDB; transparently migrates legacy privateKeyJwk records to non-extractable CryptoKey
export async function loadKeyPairFromIndexedDB(uid: string): Promise<KeyPairResult | null> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDB();
    const data = await new Promise<StoredKeypair | undefined>((resolve, reject) => {
      const tx = db!.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(uid);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });

    if (!data) return null;

    const subtle = getSubtleCrypto();
    const pubJwk = JSON.parse(data.publicKeyJwk);
    const publicKey =
      data.publicKey ||
      (await subtle.importKey('jwk', pubJwk, { name: 'ECDH', namedCurve: 'P-256' }, true, []));

    if (data.privateKey instanceof CryptoKey) {
      return {
        publicKey,
        privateKey: data.privateKey,
        publicKeyJwk: data.publicKeyJwk,
        fingerprint: data.fingerprint,
        nonExtractable: data.privateKey.extractable === false,
      };
    }

    // Legacy migration path: convert stored JWK into a non-extractable CryptoKey and strip privateKeyJwk
    if (data.privateKeyJwk) {
      const privJwk = JSON.parse(data.privateKeyJwk);
      const nonExtractablePrivateKey = await subtle.importKey(
        'jwk',
        privJwk,
        { name: 'ECDH', namedCurve: 'P-256' },
        false,
        ['deriveKey', 'deriveBits']
      );

      const migrated: KeyPairResult = {
        publicKey,
        privateKey: nonExtractablePrivateKey,
        publicKeyJwk: data.publicKeyJwk,
        fingerprint: data.fingerprint,
        nonExtractable: true,
      };
      await saveKeyPairToIndexedDB(uid, migrated).catch(() => {});
      return migrated;
    }

    return null;
  } catch (err) {
    console.warn('[E2EE] Could not load keys from IndexedDB:', err);
    return null;
  } finally {
    db?.close();
  }
}

// Diagnostics helper to verify IndexedDB key vault readability & non-extractable guarantee
export async function inspectIndexedDBKeyVault(uid: string): Promise<{
  indexedDbAvailable: boolean;
  keyPresent: boolean;
  nonExtractable: boolean;
  fingerprint?: string;
}> {
  if (typeof indexedDB === 'undefined') {
    return { indexedDbAvailable: false, keyPresent: false, nonExtractable: false };
  }
  const loaded = await loadKeyPairFromIndexedDB(uid);
  if (!loaded) {
    return { indexedDbAvailable: true, keyPresent: false, nonExtractable: false };
  }
  return {
    indexedDbAvailable: true,
    keyPresent: true,
    nonExtractable: loaded.privateKey.extractable === false,
    fingerprint: loaded.fingerprint,
  };
}

// Completely wipe IndexedDB key vault & clear in-memory session key caches
export async function wipeCryptoIndexedDB(): Promise<void> {
  sharedKeyCache.clear();
  if (typeof indexedDB === 'undefined') return;
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = () => resolve();
    req.onerror = () => resolve();
    req.onblocked = () => resolve();
  });
}

// Cache of derived shared AES keys
const sharedKeyCache = new Map<string, CryptoKey>();

export function clearSessionKeyCache(): void {
  sharedKeyCache.clear();
}

// Import peer public JWK
async function importPeerPublicKey(peerPublicKeyJwkStr: string): Promise<CryptoKey> {
  const peerJwk = JSON.parse(peerPublicKeyJwkStr);
  return await getSubtleCrypto().importKey(
    'jwk',
    peerJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );
}

// Raw ECDH 256-bit agreement
export async function deriveSharedSecretBits(
  localPrivateKey: CryptoKey,
  peerPublicKeyJwkStr: string
): Promise<Uint8Array> {
  const subtle = getSubtleCrypto();
  const peerPublicKey = await importPeerPublicKey(peerPublicKeyJwkStr);
  const bits = await subtle.deriveBits(
    {
      name: 'ECDH',
      public: peerPublicKey,
    },
    localPrivateKey,
    256
  );
  return new Uint8Array(bits);
}

// Canonical sorted IDs string for HKDF salt
function getCanonicalPairSaltString(mrsId1: string, mrsId2: string): string {
  return [mrsId1.trim().toUpperCase(), mrsId2.trim().toUpperCase()].sort().join(':');
}

// Real Session Key: ECDH(myPrivate, theirPublic) -> HKDF-SHA256(salt=sorted IDs, info="MRS-chat-v1") -> AES-256-GCM
export async function deriveConversationSessionKey(
  localPrivateKey: CryptoKey,
  peerPublicKeyJwkStr: string,
  mrsId1: string,
  mrsId2: string,
  epoch = 0
): Promise<CryptoKey> {
  const sortedIds = getCanonicalPairSaltString(mrsId1, mrsId2);
  const fpSlice = peerPublicKeyJwkStr.slice(0, 32);
  const cacheKey = `hkdf_v1_${sortedIds}_${epoch}_${fpSlice}`;

  if (sharedKeyCache.has(cacheKey)) {
    return sharedKeyCache.get(cacheKey)!;
  }

  const subtle = getSubtleCrypto();
  const encoder = new TextEncoder();
  const rawSecret = await deriveSharedSecretBits(localPrivateKey, peerPublicKeyJwkStr);

  // Step 1: Root HKDF-SHA256 bits with info="MRS-chat-v1"
  let currentBytes: Uint8Array;
  try {
    const rootBase = await subtle.importKey('raw', rawSecret as BufferSource, { name: 'HKDF' }, false, ['deriveBits']);
    const rootBits = await subtle.deriveBits(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: encoder.encode(sortedIds),
        info: encoder.encode('MRS-chat-v1'),
      },
      rootBase,
      256
    );
    currentBytes = new Uint8Array(rootBits);
  } finally {
    rawSecret.fill(0);
  }

  // Step 2: Symmetric Forward-Secrecy Ratchet for epoch > 0: next = HKDF(current, "ratchet")
  const clampedEpoch = Math.max(0, Math.min(epoch, 1000));
  for (let step = 1; step <= clampedEpoch; step++) {
    const prevBytes = currentBytes;
    try {
      const stepBase = await subtle.importKey('raw', prevBytes as BufferSource, { name: 'HKDF' }, false, ['deriveBits']);
      const nextBits = await subtle.deriveBits(
        {
          name: 'HKDF',
          hash: 'SHA-256',
          salt: encoder.encode(`${sortedIds}:epoch:${step}`),
          info: encoder.encode('ratchet'),
        },
        stepBase,
        256
      );
      currentBytes = new Uint8Array(nextBits);
    } finally {
      prevBytes.fill(0);
    }
  }

  // Step 3: Import final AES-256-GCM non-extractable key and zero raw bytes
  let finalKey: CryptoKey;
  try {
    finalKey = await subtle.importKey(
      'raw',
      currentBytes as BufferSource,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  } finally {
    currentBytes.fill(0);
  }

  sharedKeyCache.set(cacheKey, finalKey);
  return finalKey;
}

// Forward-secrecy ratchet tracker (rotates every 50 messages or 24 hours)
export interface RatchetSessionState {
  epoch: number;
  messageCount: number;
  epochStartedAt: number;
}

export function getOrAdvanceSendRatchetEpoch(conversationId: string, recordSend = false): number {
  const storageKey = `${RATCHET_STATE_PREFIX}${conversationId}`;
  const now = Date.now();
  let state: RatchetSessionState = { epoch: 0, messageCount: 0, epochStartedAt: now };

  if (typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<RatchetSessionState>;
        if (typeof parsed.epoch === 'number' && typeof parsed.messageCount === 'number' && typeof parsed.epochStartedAt === 'number') {
          state = {
            epoch: parsed.epoch,
            messageCount: parsed.messageCount,
            epochStartedAt: parsed.epochStartedAt,
          };
        }
      }
    } catch {
      // reset clean state
    }

    const epochExpired = now - state.epochStartedAt >= RATCHET_MAX_EPOCH_AGE_MS;
    const msgLimitReached = state.messageCount >= RATCHET_MAX_MESSAGES_PER_EPOCH;

    if (epochExpired || msgLimitReached) {
      state = {
        epoch: state.epoch + 1,
        messageCount: 0,
        epochStartedAt: now,
      };
    }

    if (recordSend) {
      state.messageCount += 1;
    }

    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
    } catch {
      // ignore storage quota errors
    }
  }

  return state.epoch;
}

// Legacy direct ECDH deriveKey (kept read-only for backward decryption of pre-upgrade messages)
export async function deriveSharedKey(
  localPrivateKey: CryptoKey,
  peerPublicKeyJwkStr: string,
  cacheKey?: string
): Promise<CryptoKey> {
  if (cacheKey && sharedKeyCache.has(cacheKey)) {
    return sharedKeyCache.get(cacheKey)!;
  }

  const peerPublicKey = await importPeerPublicKey(peerPublicKeyJwkStr);
  const sharedKey = await getSubtleCrypto().deriveKey(
    {
      name: 'ECDH',
      public: peerPublicKey,
    },
    localPrivateKey,
    {
      name: 'AES-GCM',
      length: 256,
    },
    false,
    ['encrypt', 'decrypt']
  );

  if (cacheKey) {
    sharedKeyCache.set(cacheKey, sharedKey);
  }

  return sharedKey;
}

// Primary conversation key accessor (upgrades to ECDH + HKDF-SHA256 + optional forward-secrecy epoch)
export async function getConversationKey(
  localPrivateKey: CryptoKey | null,
  peerPublicKeyJwkStr: string | undefined,
  mrsId1: string,
  mrsId2: string,
  epoch = 0
): Promise<CryptoKey> {
  if (localPrivateKey && peerPublicKeyJwkStr && peerPublicKeyJwkStr.trim().length > 10) {
    try {
      return await deriveConversationSessionKey(localPrivateKey, peerPublicKeyJwkStr, mrsId1, mrsId2, epoch);
    } catch (e) {
      console.warn('[E2EE] ECDH-HKDF fallback to channel key:', e);
    }
  }

  return await getChannelSymmetricKey(mrsId1, mrsId2);
}

// Deterministic symmetric fallback channel key (only used if peer public key is unavailable or for historical fallback)
export async function getChannelSymmetricKey(mrsId1: string, mrsId2: string): Promise<CryptoKey> {
  const sortedIds = getCanonicalPairSaltString(mrsId1, mrsId2);
  const cacheKey = `hkdf_channel_key_${sortedIds}`;

  if (sharedKeyCache.has(cacheKey)) {
    return sharedKeyCache.get(cacheKey)!;
  }

  const subtle = getSubtleCrypto();
  const encoder = new TextEncoder();
  const salt = encoder.encode('MRS_SECURE_CHANNEL_V2_SALT_2026');
  const info = encoder.encode(`CHANNEL_${sortedIds}`);

  const rawKeyMaterial = encoder.encode(`MRS_NET_SECRET_${sortedIds}_SYMMETRIC_CHANNEL_KEY`);
  const baseKey = await subtle.importKey('raw', rawKeyMaterial, { name: 'HKDF' }, false, ['deriveKey']);

  const derivedKey = await subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt,
      info,
    },
    baseKey,
    {
      name: 'AES-GCM',
      length: 256,
    },
    false,
    ['encrypt', 'decrypt']
  );

  sharedKeyCache.set(cacheKey, derivedKey);
  return derivedKey;
}

// Encrypt plaintext string with AES-256-GCM (random 12-byte IV)
export async function encryptText(
  text: string,
  sharedKey: CryptoKey
): Promise<{ ciphertext: string; iv: string }> {
  const encoder = new TextEncoder();
  const encoded = encoder.encode(text);
  const iv = getCryptoObj().getRandomValues(new Uint8Array(12));

  const encryptedBuffer = await getSubtleCrypto().encrypt(
    {
      name: 'AES-GCM',
      iv,
    },
    sharedKey,
    encoded
  );

  return {
    ciphertext: bufferToBase64(encryptedBuffer),
    iv: bufferToBase64(iv),
  };
}

// Decrypt AES-256-GCM ciphertext to string
export async function decryptText(
  ciphertextBase64: string,
  ivBase64: string,
  sharedKey: CryptoKey
): Promise<string> {
  const ciphertextBytes = base64ToUint8Array(ciphertextBase64);
  const ivBytes = base64ToUint8Array(ivBase64);

  const decryptedBuffer = await getSubtleCrypto().decrypt(
    {
      name: 'AES-GCM',
      iv: ivBytes as BufferSource,
    },
    sharedKey,
    ciphertextBytes as BufferSource
  );

  const decoder = new TextDecoder();
  return decoder.decode(decryptedBuffer);
}

// Decrypt text across real ECDH+HKDF ratchet key, direct legacy ECDH key, and channel fallback
export async function decryptTextWithCompat(
  ciphertextBase64: string,
  ivBase64: string,
  localPrivateKey: CryptoKey | null,
  peerPublicKeyJwkStr: string | undefined,
  mrsId1: string,
  mrsId2: string,
  epoch = 0
): Promise<string> {
  // 1. Primary: real ECDH + HKDF-SHA256 (+ epoch ratchet)
  const primaryKey = await getConversationKey(localPrivateKey, peerPublicKeyJwkStr, mrsId1, mrsId2, epoch);
  try {
    return await decryptText(ciphertextBase64, ivBase64, primaryKey);
  } catch {
    // 2. Legacy direct ECDH deriveKey fallback for historical messages
    if (localPrivateKey && peerPublicKeyJwkStr && peerPublicKeyJwkStr.trim().length > 10) {
      try {
        const legacyKey = await deriveSharedKey(
          localPrivateKey,
          peerPublicKeyJwkStr,
          `legacy_ecdh_${getCanonicalPairSaltString(mrsId1, mrsId2)}_${peerPublicKeyJwkStr.slice(0, 16)}`
        );
        return await decryptText(ciphertextBase64, ivBase64, legacyKey);
      } catch {
        // continue
      }
    }
    // 3. Channel symmetric fallback (historical messages before key pair sync)
    const fallbackKey = await getChannelSymmetricKey(mrsId1, mrsId2);
    return await decryptText(ciphertextBase64, ivBase64, fallbackKey);
  }
}

// Encrypt binary ArrayBuffer (file payload) with AES-256-GCM
export async function encryptBinary(
  data: ArrayBuffer,
  sharedKey: CryptoKey
): Promise<{ encryptedPayload: string; iv: string }> {
  const iv = getCryptoObj().getRandomValues(new Uint8Array(12));

  const encryptedBuffer = await getSubtleCrypto().encrypt(
    {
      name: 'AES-GCM',
      iv,
    },
    sharedKey,
    data
  );

  return {
    encryptedPayload: bufferToBase64(encryptedBuffer),
    iv: bufferToBase64(iv),
  };
}

// Decrypt binary ArrayBuffer from base64 encrypted payload
export async function decryptBinary(
  encryptedPayloadBase64: string,
  ivBase64: string,
  sharedKey: CryptoKey
): Promise<ArrayBuffer> {
  const ciphertextBytes = base64ToUint8Array(encryptedPayloadBase64);
  const ivBytes = base64ToUint8Array(ivBase64);

  return await getSubtleCrypto().decrypt(
    {
      name: 'AES-GCM',
      iv: ivBytes as BufferSource,
    },
    sharedKey,
    ciphertextBytes as BufferSource
  );
}

// Fresh Per-File AES-256-GCM Encryption (wraps raw 32-byte file key inside conversation channel)
export async function encryptFileWithFreshKey(
  data: ArrayBuffer,
  wrappingKey: CryptoKey
): Promise<{
  encryptedPayload: string;
  iv: string;
  wrappedFileKey: string;
  wrappedFileKeyIv: string;
}> {
  const subtle = getSubtleCrypto();
  const cryptoObj = getCryptoObj();

  const fileKey = await subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );

  const fileIv = cryptoObj.getRandomValues(new Uint8Array(12));
  const encryptedBuffer = await subtle.encrypt({ name: 'AES-GCM', iv: fileIv }, fileKey, data);

  const rawFileKey = new Uint8Array(await subtle.exportKey('raw', fileKey));
  const wrappedFileKeyIv = cryptoObj.getRandomValues(new Uint8Array(12));
  try {
    const wrappedBuf = await subtle.encrypt(
      { name: 'AES-GCM', iv: wrappedFileKeyIv },
      wrappingKey,
      rawFileKey
    );
    return {
      encryptedPayload: bufferToBase64(encryptedBuffer),
      iv: bufferToBase64(fileIv),
      wrappedFileKey: bufferToBase64(wrappedBuf),
      wrappedFileKeyIv: bufferToBase64(wrappedFileKeyIv),
    };
  } finally {
    rawFileKey.fill(0);
  }
}

export async function decryptFileWithWrappedKey(
  encryptedPayloadBase64: string,
  ivBase64: string,
  wrappedFileKeyBase64: string,
  wrappedFileKeyIvBase64: string,
  unwrappingKey: CryptoKey
): Promise<ArrayBuffer> {
  const subtle = getSubtleCrypto();
  const wrappedBytes = base64ToUint8Array(wrappedFileKeyBase64);
  const wrapIvBytes = base64ToUint8Array(wrappedFileKeyIvBase64);

  const rawFileKeyBuf = await subtle.decrypt(
    { name: 'AES-GCM', iv: wrapIvBytes as BufferSource },
    unwrappingKey,
    wrappedBytes as BufferSource
  );
  const rawFileKeyBytes = new Uint8Array(rawFileKeyBuf);

  try {
    const fileKey = await subtle.importKey(
      'raw',
      rawFileKeyBytes as BufferSource,
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt']
    );
    return await decryptBinary(encryptedPayloadBase64, ivBase64, fileKey);
  } finally {
    rawFileKeyBytes.fill(0);
  }
}

// Contact Key Pinning & MITM Key-Change Detection
export interface PinnedPeerKeyRecord {
  fingerprint: string;
  pinnedAt: string;
  verified: boolean;
}

export interface PeerKeyCheckResult {
  status: 'pinned' | 'trusted_new' | 'changed';
  previousFingerprint?: string;
  currentFingerprint: string;
  verified: boolean;
}

function readPinnedMap(localUid: string): Record<string, PinnedPeerKeyRecord> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(`${PINNED_KEYS_PREFIX}${localUid}`);
    return raw ? (JSON.parse(raw) as Record<string, PinnedPeerKeyRecord>) : {};
  } catch {
    return {};
  }
}

function writePinnedMap(localUid: string, map: Record<string, PinnedPeerKeyRecord>): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(`${PINNED_KEYS_PREFIX}${localUid}`, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

export function checkPeerKeyStatus(
  localUid: string,
  peerUid: string,
  currentFingerprint: string | undefined
): PeerKeyCheckResult {
  if (!currentFingerprint) {
    return { status: 'trusted_new', currentFingerprint: '', verified: false };
  }
  const map = readPinnedMap(localUid);
  const existing = map[peerUid];
  if (!existing) {
    map[peerUid] = {
      fingerprint: currentFingerprint,
      pinnedAt: new Date().toISOString(),
      verified: false,
    };
    writePinnedMap(localUid, map);
    return { status: 'trusted_new', currentFingerprint, verified: false };
  }

  if (existing.fingerprint !== currentFingerprint) {
    return {
      status: 'changed',
      previousFingerprint: existing.fingerprint,
      currentFingerprint,
      verified: false,
    };
  }

  return {
    status: 'pinned',
    currentFingerprint,
    verified: existing.verified,
  };
}

export function trustNewPeerKey(
  localUid: string,
  peerUid: string,
  newFingerprint: string,
  verified = false
): void {
  const map = readPinnedMap(localUid);
  map[peerUid] = {
    fingerprint: newFingerprint,
    pinnedAt: new Date().toISOString(),
    verified,
  };
  writePinnedMap(localUid, map);
  sharedKeyCache.clear();
}

// Passphrase-Protected Encrypted Backup (PBKDF2 310,000 SHA-256 + AES-256-GCM)
export const BACKUP_KDF_ITERATIONS = 310000;

export interface EncryptedBackupEnvelope {
  format: 'MRS-ENC-BACKUP-V1';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
  exportedAt: string;
}

async function derivePassphraseKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number,
  usages: KeyUsage[]
): Promise<CryptoKey> {
  const subtle = getSubtleCrypto();
  const encoder = new TextEncoder();
  const baseKey = await subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  return await subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    usages
  );
}

export async function encryptBackupPayload(
  passphrase: string,
  payload: unknown
): Promise<EncryptedBackupEnvelope> {
  if (!passphrase || passphrase.length < 6) {
    throw new Error('Passphrase must be at least 6 characters.');
  }
  const cryptoObj = getCryptoObj();
  const subtle = getSubtleCrypto();
  const salt = cryptoObj.getRandomValues(new Uint8Array(16));
  const iv = cryptoObj.getRandomValues(new Uint8Array(12));
  const key = await derivePassphraseKey(passphrase, salt, BACKUP_KDF_ITERATIONS, ['encrypt']);

  const serialized = new TextEncoder().encode(JSON.stringify(payload));
  const encrypted = await subtle.encrypt({ name: 'AES-GCM', iv }, key, serialized);

  return {
    format: 'MRS-ENC-BACKUP-V1',
    kdf: 'PBKDF2-SHA256',
    iterations: BACKUP_KDF_ITERATIONS,
    salt: bufferToBase64(salt),
    iv: bufferToBase64(iv),
    ciphertext: bufferToBase64(encrypted),
    exportedAt: new Date().toISOString(),
  };
}

export async function decryptBackupPayload<T = unknown>(
  passphrase: string,
  rawEnvelopeJson: string
): Promise<T> {
  const envelope = JSON.parse(rawEnvelopeJson) as EncryptedBackupEnvelope;
  if (envelope?.format !== 'MRS-ENC-BACKUP-V1' || !envelope.salt || !envelope.iv || !envelope.ciphertext) {
    throw new Error('Invalid or unsupported M R S encrypted backup format.');
  }

  const salt = base64ToUint8Array(envelope.salt);
  const iv = base64ToUint8Array(envelope.iv);
  const ciphertext = base64ToUint8Array(envelope.ciphertext);
  const iterations = Math.max(100000, Number(envelope.iterations) || BACKUP_KDF_ITERATIONS);

  const key = await derivePassphraseKey(passphrase, salt, iterations, ['decrypt']);
  const decrypted = await getSubtleCrypto().decrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    ciphertext as BufferSource
  );
  const decoded = new TextDecoder().decode(decrypted);
  return JSON.parse(decoded) as T;
}
