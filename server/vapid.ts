import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import * as webpush from 'web-push';

export const DEFAULT_VAPID_SUBJECT = 'mailto:security@mrs.internal';

export interface VapidSubjectValidationResult {
  valid: boolean;
  normalized?: string;
  scheme?: 'mailto' | 'https';
  reason?: string;
}

export interface VapidSubjectResolution {
  subject: string;
  source: 'env' | 'app-url-fallback' | 'default-fallback';
  warning?: string;
}

export interface VapidConfigState {
  publicKey: string;
  privateKey: string;
  subject: string;
  subjectSource: 'env' | 'app-url-fallback' | 'default-fallback';
  keySource: 'env' | 'local-file' | 'generated-local' | 'ephemeral-fallback';
  warnings: string[];
  configuredAt: string;
}

export interface VapidHealthContractReport {
  status: 'healthy' | 'degraded' | 'unhealthy';
  valid: boolean;
  subject: string;
  subjectType: 'mailto' | 'https';
  subjectSource: VapidConfigState['subjectSource'];
  keySource: VapidConfigState['keySource'];
  publicKeyPrefix: string;
  warnings: string[];
  error?: string;
}

let activeVapidState: VapidConfigState | null = null;

function stripSurroundingQuotes(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function isValidEmailAddress(value: string): boolean {
  if (!value || value.length > 254) return false;
  if (/[\s<>()[\]\\,;:]/.test(value)) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value);
}

/**
 * Validates and normalizes a VAPID subject according to RFC 8292 & web-push requirements.
 * Accepts:
 *  - mailto:<valid-email> (case-insensitive scheme normalized to lowercase)
 *  - <valid-email> (automatically normalized to mailto:<valid-email>)
 *  - https://<valid-host> (no embedded credentials, valid hostname)
 */
export function validateAndNormalizeVapidSubject(rawSubject?: string): VapidSubjectValidationResult {
  const candidate = stripSurroundingQuotes(rawSubject || '');
  if (!candidate) {
    return { valid: false, reason: 'VAPID subject is empty.' };
  }

  if (/[\r\n\0]/.test(candidate)) {
    return { valid: false, reason: 'VAPID subject contains invalid control characters.' };
  }

  const lower = candidate.toLowerCase();

  if (lower.startsWith('mailto:')) {
    const emailPart = candidate.slice('mailto:'.length).trim();
    if (!isValidEmailAddress(emailPart)) {
      return {
        valid: false,
        reason: `Invalid mailto address in VAPID_SUBJECT ("${candidate}").`,
      };
    }
    return {
      valid: true,
      normalized: `mailto:${emailPart}`,
      scheme: 'mailto',
    };
  }

  if (!candidate.includes('://') && isValidEmailAddress(candidate)) {
    return {
      valid: true,
      normalized: `mailto:${candidate}`,
      scheme: 'mailto',
    };
  }

  if (lower.startsWith('https://')) {
    try {
      const parsed = new URL(`https://${candidate.slice('https://'.length)}`);
      if (parsed.protocol !== 'https:') {
        return { valid: false, reason: 'VAPID_SUBJECT URL must use https://.' };
      }
      if (parsed.username || parsed.password) {
        return { valid: false, reason: 'VAPID_SUBJECT URL must not contain credentials.' };
      }
      if (!parsed.hostname || (!parsed.hostname.includes('.') && parsed.hostname !== 'localhost')) {
        return { valid: false, reason: `VAPID_SUBJECT URL has an invalid hostname ("${parsed.hostname}").` };
      }
      return {
        valid: true,
        normalized: parsed.toString(),
        scheme: 'https',
      };
    } catch {
      return { valid: false, reason: `Malformed HTTPS URL in VAPID_SUBJECT ("${candidate}").` };
    }
  }

  return {
    valid: false,
    reason: `VAPID_SUBJECT must be a valid mailto: email or https:// URL (received "${candidate}").`,
  };
}

export function resolveVapidSubject(
  rawSubject?: string,
  appUrl?: string
): VapidSubjectResolution {
  const cleanedRaw = stripSurroundingQuotes(rawSubject || '');
  let warning: string | undefined;

  if (cleanedRaw) {
    const checked = validateAndNormalizeVapidSubject(cleanedRaw);
    if (checked.valid && checked.normalized) {
      return { subject: checked.normalized, source: 'env' };
    }
    warning = checked.reason || `Invalid VAPID_SUBJECT "${cleanedRaw}".`;
  }

  const cleanedAppUrl = stripSurroundingQuotes(appUrl || '');
  if (cleanedAppUrl) {
    const checkedUrl = validateAndNormalizeVapidSubject(cleanedAppUrl);
    if (checkedUrl.valid && checkedUrl.scheme === 'https' && checkedUrl.normalized) {
      return {
        subject: checkedUrl.normalized,
        source: 'app-url-fallback',
        warning,
      };
    }
  }

  return {
    subject: DEFAULT_VAPID_SUBJECT,
    source: 'default-fallback',
    warning,
  };
}

/**
 * Validates URL-safe Base64 encoding and P-256 uncompressed public (65B) / private (32B) key length.
 */
export function isValidVapidKeyFormat(key: string, kind: 'public' | 'private'): boolean {
  const cleaned = stripSurroundingQuotes(key || '');
  if (!cleaned || !/^[A-Za-z0-9_-]+$/.test(cleaned)) {
    return false;
  }
  try {
    const buf = Buffer.from(cleaned, 'base64url');
    if (kind === 'public') {
      return buf.length === 65 && buf[0] === 0x04;
    }
    return buf.length === 32;
  } catch {
    return false;
  }
}

/**
 * Cryptographically verifies that a VAPID public/private keypair belongs to the same P-256 curve key.
 */
export function verifyVapidKeyPairMatch(publicKey: string, privateKey: string): boolean {
  if (!isValidVapidKeyFormat(publicKey, 'public') || !isValidVapidKeyFormat(privateKey, 'private')) {
    return false;
  }
  try {
    const ecdh = crypto.createECDH('prime256v1');
    ecdh.setPrivateKey(Buffer.from(stripSurroundingQuotes(privateKey), 'base64url'));
    const derivedPublic = ecdh.getPublicKey();
    const expectedPublic = Buffer.from(stripSurroundingQuotes(publicKey), 'base64url');
    return (
      derivedPublic.length === expectedPublic.length &&
      crypto.timingSafeEqual(derivedPublic, expectedPublic)
    );
  } catch {
    return false;
  }
}

function readLocalVapidFile(filePath: string): { publicKey: string; privateKey: string } | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (
      parsed &&
      typeof parsed.publicKey === 'string' &&
      typeof parsed.privateKey === 'string' &&
      isValidVapidKeyFormat(parsed.publicKey, 'public') &&
      isValidVapidKeyFormat(parsed.privateKey, 'private')
    ) {
      return { publicKey: parsed.publicKey, privateKey: parsed.privateKey };
    }
  } catch {
    // Ignore corrupt local file; caller will regenerate
  }
  return null;
}

function writeLocalVapidFile(filePath: string, keys: { publicKey: string; privateKey: string }) {
  try {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(filePath, JSON.stringify(keys, null, 2), 'utf8');
  } catch (err) {
    console.warn(`[WebPush] Unable to persist local VAPID file (${path.basename(filePath)}):`, err);
  }
}

export function initializeVapid(
  vapidFilePath: string,
  env: NodeJS.ProcessEnv = process.env,
  persistStateAsActive = true
): VapidConfigState {
  const warnings: string[] = [];
  const subjectRes = resolveVapidSubject(env.VAPID_SUBJECT, env.APP_URL);
  if (subjectRes.warning) {
    warnings.push(subjectRes.warning);
    console.warn(`[WebPush] ${subjectRes.warning} Falling back to "${subjectRes.subject}".`);
  }

  const envPublic = stripSurroundingQuotes(env.VAPID_PUBLIC_KEY || '');
  const envPrivate = stripSurroundingQuotes(env.VAPID_PRIVATE_KEY || '');

  let publicKey = '';
  let privateKey = '';
  let keySource: VapidConfigState['keySource'] = 'generated-local';

  if (envPublic && envPrivate) {
    if (verifyVapidKeyPairMatch(envPublic, envPrivate)) {
      publicKey = envPublic;
      privateKey = envPrivate;
      keySource = 'env';
    } else {
      const msg = 'Configured VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY failed P-256 keypair verification.';
      warnings.push(msg);
      console.warn(`[WebPush] ${msg} Falling back to local VAPID store.`);
    }
  } else if (envPublic || envPrivate) {
    const msg = 'Both VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY must be set together.';
    warnings.push(msg);
    console.warn(`[WebPush] ${msg} Falling back to local VAPID store.`);
  }

  if (!publicKey || !privateKey) {
    const existing = readLocalVapidFile(vapidFilePath);
    if (existing) {
      publicKey = existing.publicKey;
      privateKey = existing.privateKey;
      keySource = 'local-file';
    } else {
      const generated = webpush.generateVAPIDKeys();
      publicKey = generated.publicKey;
      privateKey = generated.privateKey;
      keySource = 'generated-local';
      writeLocalVapidFile(vapidFilePath, generated);
    }
  }

  let appliedSubject = subjectRes.subject;
  let appliedSubjectSource = subjectRes.source;

  try {
    if (persistStateAsActive) {
      webpush.setVapidDetails(appliedSubject, publicKey, privateKey);
    } else {
      webpush.getVapidHeaders(
        'https://fcm.googleapis.com',
        appliedSubject,
        publicKey,
        privateKey,
        'aes128gcm'
      );
    }
  } catch (err) {
    const msg = `Failed to apply VAPID details (${err instanceof Error ? err.message : String(err)}); regenerating safe fallback keys.`;
    warnings.push(msg);
    console.warn(`[WebPush] ${msg}`);
    const fallbackKeys = webpush.generateVAPIDKeys();
    publicKey = fallbackKeys.publicKey;
    privateKey = fallbackKeys.privateKey;
    keySource = 'ephemeral-fallback';
    appliedSubject = DEFAULT_VAPID_SUBJECT;
    appliedSubjectSource = 'default-fallback';
    writeLocalVapidFile(vapidFilePath, fallbackKeys);
    if (persistStateAsActive) {
      webpush.setVapidDetails(appliedSubject, publicKey, privateKey);
    }
  }

  const state: VapidConfigState = {
    publicKey,
    privateKey,
    subject: appliedSubject,
    subjectSource: appliedSubjectSource,
    keySource,
    warnings,
    configuredAt: new Date().toISOString(),
  };

  if (persistStateAsActive) {
    activeVapidState = state;
  }

  return state;
}

export function getActiveVapidState(): VapidConfigState | null {
  return activeVapidState;
}

/**
 * Automated health check verifying the live or configured VAPID contract
 * (valid RFC 8292 subject, P-256 base64url keypair lengths, and JWT signing compatibility).
 * Never returns or logs the private key, and never mutates global web-push state.
 */
export function checkVapidContract(
  vapidFilePath: string,
  stateOverride?: VapidConfigState | null,
  env: NodeJS.ProcessEnv = process.env
): VapidHealthContractReport {
  const targetState =
    stateOverride ?? activeVapidState ?? initializeVapid(vapidFilePath, env, false);

  const warnings = [...targetState.warnings];
  const subjectCheck = validateAndNormalizeVapidSubject(targetState.subject);
  const pubOk = isValidVapidKeyFormat(targetState.publicKey, 'public');
  const privOk = isValidVapidKeyFormat(targetState.privateKey, 'private');
  const pairMatch = pubOk && privOk && verifyVapidKeyPairMatch(targetState.publicKey, targetState.privateKey);

  // Check if environment variables had partial or invalid values even when targetState was already initialized
  const rawEnvSubject = stripSurroundingQuotes(env.VAPID_SUBJECT || '');
  if (rawEnvSubject) {
    const envSubjCheck = validateAndNormalizeVapidSubject(rawEnvSubject);
    if (!envSubjCheck.valid && envSubjCheck.reason && !warnings.includes(envSubjCheck.reason)) {
      warnings.push(envSubjCheck.reason);
    }
  }
  const envPub = stripSurroundingQuotes(env.VAPID_PUBLIC_KEY || '');
  const envPriv = stripSurroundingQuotes(env.VAPID_PRIVATE_KEY || '');
  if ((envPub && !envPriv) || (!envPub && envPriv)) {
    const msg = 'Partial VAPID environment configuration: only one of VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY is set.';
    if (!warnings.includes(msg)) warnings.push(msg);
  }

  if (!subjectCheck.valid || !pubOk || !privOk || !pairMatch) {
    const reason =
      subjectCheck.reason ||
      (!pubOk
        ? 'Invalid VAPID public key format.'
        : !privOk
          ? 'Invalid VAPID private key format.'
          : 'VAPID public and private keys do not form a valid P-256 keypair.');
    return {
      status: 'unhealthy',
      valid: false,
      subject: targetState.subject,
      subjectType: targetState.subject.startsWith('https://') ? 'https' : 'mailto',
      subjectSource: targetState.subjectSource,
      keySource: targetState.keySource,
      publicKeyPrefix: targetState.publicKey.slice(0, 12),
      warnings,
      error: reason,
    };
  }

  try {
    const headers = webpush.getVapidHeaders(
      'https://fcm.googleapis.com',
      targetState.subject,
      targetState.publicKey,
      targetState.privateKey,
      'aes128gcm'
    );
    if (!headers?.Authorization) {
      throw new Error('web-push failed to sign VAPID Authorization header.');
    }
  } catch (err) {
    return {
      status: 'unhealthy',
      valid: false,
      subject: targetState.subject,
      subjectType: subjectCheck.scheme || 'mailto',
      subjectSource: targetState.subjectSource,
      keySource: targetState.keySource,
      publicKeyPrefix: targetState.publicKey.slice(0, 12),
      warnings,
      error: err instanceof Error ? err.message : String(err),
    };
  }

  return {
    status: warnings.length > 0 || targetState.keySource === 'ephemeral-fallback' ? 'degraded' : 'healthy',
    valid: true,
    subject: targetState.subject,
    subjectType: subjectCheck.scheme || 'mailto',
    subjectSource: targetState.subjectSource,
    keySource: targetState.keySource,
    publicKeyPrefix: targetState.publicKey.slice(0, 12),
    warnings,
  };
}
