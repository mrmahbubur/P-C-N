import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import crypto from 'crypto';
import * as webpush from 'web-push';
import { runSystemHealthChecks, getRecentErrors } from './server/maintenance/monitor';
import { runAiDiagnostics } from './server/maintenance/ai-diagnostics';
import { runAutomatedTestSuite } from './server/maintenance/test-suite';
import { executeOperationalRecovery, getRepairHistory } from './server/maintenance/repair-engine';
import { getOwnerNotifications } from './server/maintenance/owner-notifications';
import { startMaintenanceScheduler, getSchedulerState } from './server/maintenance/scheduler';
import { initializeVapid, checkVapidContract } from './server/vapid';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT =
  process.env.PORT && process.env.PORT !== process.env.NGINX_PORT
    ? Number(process.env.PORT)
    : Number(process.env.DEFAULT_APP_PORT) || 3000;

// Body parsing with safe limits for encrypted payload chunks
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Security Headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'geolocation=(), payment=(), usb=()');
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://apis.google.com https://*.gstatic.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "img-src 'self' data: blob: https:",
      "media-src 'self' data: blob:",
      "connect-src 'self' ws: wss: https://*.googleapis.com https://*.firebaseio.com wss://*.firebaseio.com https://*.firebaseapp.com https://*.gstatic.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://*.cloudfunctions.net",
      "frame-src 'self' https://*.firebaseapp.com https://accounts.google.com",
      "worker-src 'self' blob:",
      "manifest-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
    ].join('; ')
  );
  next();
});

// ================= DATA PERSISTENCE LAYER =================
const DATA_DIR = path.resolve(__dirname, 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const ACCOUNTS_FILE = path.join(DATA_DIR, 'accounts.json');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
const VAPID_FILE = path.join(DATA_DIR, 'vapid.json');
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');
const PUSH_SUBS_FILE = path.join(DATA_DIR, 'push-subscriptions.json');
const CALLS_FILE = path.join(DATA_DIR, 'calls.json');
const REPORTS_FILE = path.join(DATA_DIR, 'reports.json');

interface StoredAccount {
  uid: string;
  fbUid?: string;
  mrsId: string;
  displayName: string;
  secretCode?: string;
  role: 'super_admin' | 'security_admin' | 'account_admin' | 'officer' | 'operative';
  isSuspended: boolean;
  isApproved: boolean;
  recoveryEmail?: string;
  isRecoveryEmailVerified?: boolean;
  passwordSalt: string;
  passwordHash: string;
  firebaseEmail?: string;
  firebasePassword?: string;
  publicKey?: string;
  keyFingerprint?: string;
  avatarUrl?: string;
  statusMessage?: string;
  status?: 'online' | 'away' | 'offline';
  lastSeen?: string;
  privacySettings?: Record<string, unknown>;
  createdAt: string;
}

interface ServerSettings {
  registrationMode: 'open' | 'approval_required';
  maxAttachmentSizeBytes: number;
}

interface StoredSession {
  token: string;
  uid: string;
  mrsId: string;
  deviceLabel: string;
  createdAt: number;
  lastActiveAt: number;
}

interface StoredPushSubscription {
  id: string;
  uid: string;
  fbUid?: string;
  mrsId: string;
  endpoint: string;
  deviceName: string;
  subscription: webpush.PushSubscription;
  createdAt: string;
  updatedAt: string;
}

interface StoredCallRecord {
  callId: string;
  callerUid: string;
  callerMrsId: string;
  callerName: string;
  calleeUid: string;
  calleeMrsId: string;
  calleeName: string;
  type: 'audio' | 'video';
  status: 'initiating' | 'ringing' | 'accepted' | 'rejected' | 'ended' | 'missed' | 'cancelled' | 'failed';
  createdAt: string;
  expiresAt: number;
  acceptedAt?: string;
  acceptedByDevice?: string;
  endedAt?: string;
}

interface StoredReport {
  id: string;
  reporterUid: string;
  reporterMrsId: string;
  category: string;
  details: string;
  createdAt: string;
  status: 'open' | 'reviewed';
}

interface AuthedRequest extends Request {
  authAccount?: StoredAccount;
  sessionToken?: string;
}

function readJsonFile<T>(filePath: string, fallback: T): T {
  try {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
    }
  } catch (err) {
    console.error(`[Server] Failed reading ${path.basename(filePath)}:`, err);
  }
  return fallback;
}

function writeJsonFile(filePath: string, data: unknown) {
  try {
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
  } catch (err) {
    console.error(`[Server] Failed writing ${path.basename(filePath)}:`, err);
  }
}

// Generate unique high-entropy secret code in format SEC-XXXX-XXXX (Base32 unambiguous characters)
function generateSecretCode(existingAccounts: StoredAccount[] = []): string {
  const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  while (true) {
    let result = 'SEC-';
    const bytes = crypto.randomBytes(8);
    for (let i = 0; i < 8; i++) {
      if (i === 4) result += '-';
      result += chars[bytes[i] % chars.length];
    }
    if (!existingAccounts.some((a) => a.secretCode === result)) return result;
  }
}

function loadAccounts(): StoredAccount[] {
  const accounts = readJsonFile<StoredAccount[]>(ACCOUNTS_FILE, []);
  let modified = false;
  for (const acc of accounts) {
    if (!acc.secretCode) {
      if (acc.mrsId === 'MRS-ADMIN-01') acc.secretCode = 'SEC-ADMIN-9901';
      else if (acc.mrsId === 'MRS-1001') acc.secretCode = 'SEC-ALPHA-1001';
      else if (acc.mrsId === 'MRS-1002') acc.secretCode = 'SEC-BRAVO-1002';
      else acc.secretCode = generateSecretCode(accounts);
      modified = true;
    }
  }
  if (modified) {
    writeJsonFile(ACCOUNTS_FILE, accounts);
  }
  return accounts;
}

function saveAccounts(accounts: StoredAccount[]) {
  writeJsonFile(ACCOUNTS_FILE, accounts);
}

function loadSettings(): ServerSettings {
  return readJsonFile<ServerSettings>(SETTINGS_FILE, {
    registrationMode: 'open',
    maxAttachmentSizeBytes: 25 * 1024 * 1024,
  });
}

function saveSettings(settings: ServerSettings) {
  writeJsonFile(SETTINGS_FILE, settings);
}

function hashPassword(password: string, salt: string): string {
  return crypto.pbkdf2Sync(password, salt, 100000, 64, 'sha512').toString('hex');
}

function verifyPasswordStrict(rawPassword: string, account: StoredAccount): boolean {
  if (!rawPassword || !account.passwordSalt || !account.passwordHash) return false;
  const check = (candidate: string) => {
    try {
      const computedHex = hashPassword(candidate, account.passwordSalt);
      const a = Buffer.from(computedHex, 'hex');
      const b = Buffer.from(account.passwordHash, 'hex');
      return a.length === b.length && crypto.timingSafeEqual(a, b);
    } catch {
      return false;
    }
  };
  return check(rawPassword) || (rawPassword.trim() !== rawPassword && check(rawPassword.trim()));
}

const vapidKeys = initializeVapid(VAPID_FILE);

// Persistent sessions map
const activeSessions = new Map<string, StoredSession>();
for (const s of readJsonFile<StoredSession[]>(SESSIONS_FILE, [])) {
  if (s?.token && s?.uid) {
    activeSessions.set(s.token, s);
  }
}

function persistSessions() {
  writeJsonFile(SESSIONS_FILE, Array.from(activeSessions.values()));
}

// Seed default M R S accounts if none exist
function seedDefaultAccounts() {
  const accounts = loadAccounts();
  if (accounts.length === 0) {
    const saltAdmin = crypto.randomBytes(16).toString('hex');
    const salt1 = crypto.randomBytes(16).toString('hex');
    const salt2 = crypto.randomBytes(16).toString('hex');

    const defaultAccounts: StoredAccount[] = [
      {
        uid: 'uid_admin_root_01',
        mrsId: 'MRS-ADMIN-01',
        displayName: 'Network Administrator',
        secretCode: 'SEC-ADMIN-9901',
        role: 'super_admin',
        isSuspended: false,
        isApproved: true,
        recoveryEmail: 'admin@mrs.internal',
        isRecoveryEmailVerified: true,
        passwordSalt: saltAdmin,
        passwordHash: hashPassword('Mrs@Network#Secure2026!', saltAdmin),
        statusMessage: 'Root Network Operations Active',
        createdAt: new Date().toISOString(),
      },
      {
        uid: 'uid_operative_1001',
        mrsId: 'MRS-1001',
        displayName: 'Operative Alpha',
        secretCode: 'SEC-ALPHA-1001',
        role: 'operative',
        isSuspended: false,
        isApproved: true,
        recoveryEmail: 'alpha@mrs.internal',
        isRecoveryEmailVerified: true,
        passwordSalt: salt1,
        passwordHash: hashPassword('Password123!', salt1),
        statusMessage: 'Encrypted channel online',
        createdAt: new Date().toISOString(),
      },
      {
        uid: 'uid_operative_1002',
        mrsId: 'MRS-1002',
        displayName: 'Operative Bravo',
        secretCode: 'SEC-BRAVO-1002',
        role: 'operative',
        isSuspended: false,
        isApproved: true,
        recoveryEmail: 'bravo@mrs.internal',
        isRecoveryEmailVerified: true,
        passwordSalt: salt2,
        passwordHash: hashPassword('Password123!', salt2),
        statusMessage: 'Available for secure comms',
        createdAt: new Date().toISOString(),
      },
    ];

    saveAccounts(defaultAccounts);
    console.log('[Server] Seeded default M R S accounts cleanly.');
  }
}

seedDefaultAccounts();

// ================= RATE LIMITING =================
const rateLimitBuckets = new Map<string, number[]>();

function checkRateLimit(bucketKey: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const timestamps = (rateLimitBuckets.get(bucketKey) || []).filter((t) => now - t < windowMs);
  if (timestamps.length >= limit) {
    rateLimitBuckets.set(bucketKey, timestamps);
    return false;
  }
  timestamps.push(now);
  rateLimitBuckets.set(bucketKey, timestamps);
  return true;
}

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) return fwd.split(',')[0].trim();
  return req.socket?.remoteAddress || 'unknown';
}

function parseDeviceLabel(req: Request): string {
  const ua = String(req.headers['user-agent'] || 'Web Browser');
  if (ua.includes('Android')) return 'Android Web Client';
  if (ua.includes('iPhone') || ua.includes('iPad')) return 'iOS Web Client';
  if (ua.includes('Edg/')) return 'Microsoft Edge';
  if (ua.includes('Chrome/')) return 'Google Chrome';
  if (ua.includes('Firefox/')) return 'Mozilla Firefox';
  if (ua.includes('Safari/')) return 'Safari Browser';
  return 'M R S Web Client';
}

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    return token || null;
  }
  return null;
}

function sanitizePublicUser(acc: StoredAccount) {
  return {
    uid: acc.fbUid || acc.uid,
    legacyUid: acc.uid,
    mrsId: acc.mrsId,
    displayName: acc.displayName,
    role: acc.role,
    isSuspended: acc.isSuspended,
    isApproved: acc.isApproved,
    publicKey: acc.publicKey || '',
    keyFingerprint: acc.keyFingerprint || '',
    status: acc.status || 'online',
    statusMessage: acc.statusMessage || '',
    avatarUrl: acc.avatarUrl || '',
    lastSeen: acc.lastSeen || acc.createdAt,
    createdAt: acc.createdAt,
  };
}

function sanitizeSelfUser(acc: StoredAccount) {
  return {
    ...sanitizePublicUser(acc),
    uid: acc.fbUid || acc.uid,
    secretCode: acc.secretCode,
    recoveryEmail: acc.recoveryEmail,
    isRecoveryEmailVerified: acc.isRecoveryEmailVerified,
    privacySettings: acc.privacySettings,
  };
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const token = extractBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }
  const session = activeSessions.get(token);
  if (!session) {
    return res.status(401).json({ error: 'Session expired or revoked. Please sign in again.' });
  }
  const accounts = loadAccounts();
  const account = accounts.find((a) => a.uid === session.uid || a.fbUid === session.uid);
  if (!account) {
    activeSessions.delete(token);
    persistSessions();
    return res.status(401).json({ error: 'Account no longer exists.' });
  }
  if (account.isSuspended) {
    return res.status(403).json({ error: 'Account has been suspended.' });
  }
  if (!account.isApproved) {
    return res.status(403).json({ error: 'Account registration is pending approval.' });
  }
  session.lastActiveAt = Date.now();
  req.authAccount = account;
  req.sessionToken = token;
  return next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.authAccount) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  const adminRoles = new Set(['super_admin', 'security_admin', 'account_admin']);
  if (!adminRoles.has(req.authAccount.role)) {
    return res.status(403).json({ error: 'Administrative clearance required.' });
  }
  return next();
}

// Helper to generate smart, privacy-preserving available ID suggestions derived from user's input during SIGNUP only
function generateIdSuggestions(baseInput: string, accounts: StoredAccount[]): string[] {
  const clean = baseInput.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  const reservedPatterns = ['ADMIN', 'ROOT', 'SUPER', 'SYS', 'MOD', 'SYSTEM'];
  const existingSet = new Set(accounts.map((a) => a.mrsId.toUpperCase()));
  const candidates: string[] = [];

  const variants = [
    clean.startsWith('MRS-') ? clean.replace('MRS-', '') : `MRS-${clean}`,
    `${clean}-07`,
    `${clean}-99`,
    `${clean}-OPS`,
    `${clean}-NET`,
    `${clean}-${Math.floor(10 + Math.random() * 89)}`,
  ];

  for (const v of variants) {
    const candidate = v.slice(0, 24);
    if (
      candidate.length >= 3 &&
      !existingSet.has(candidate) &&
      !reservedPatterns.some((r) => candidate.includes(r)) &&
      !candidates.includes(candidate)
    ) {
      candidates.push(candidate);
      if (candidates.length >= 3) break;
    }
  }

  return candidates;
}

// ================= AUTH API ENDPOINTS =================

// Check ID Availability (Used exclusively during Registration / Signup)
app.post('/api/auth/check-id', (req, res) => {
  const ip = getClientIp(req);
  if (!checkRateLimit(`checkid:${ip}`, 40, 60_000)) {
    return res.status(429).json({ available: false, error: 'Too many checks. Please wait a moment.' });
  }

  const { mrsId } = req.body || {};
  if (!mrsId || typeof mrsId !== 'string') {
    return res.status(400).json({ available: false, error: 'M R S ID is required' });
  }

  const cleanId = mrsId.trim().toUpperCase();
  if (cleanId.length < 3 || cleanId.length > 24) {
    return res.json({ available: false, reason: 'ID must be between 3 and 24 characters', suggestions: [] });
  }

  if (!/^[A-Z0-9_-]+$/.test(cleanId)) {
    return res.json({ available: false, reason: 'Allowed: A-Z, 0-9, hyphen, underscore', suggestions: [] });
  }

  if (cleanId.includes('ADMIN') || cleanId.includes('ROOT') || cleanId.includes('SUPER') || cleanId.includes('SYS')) {
    return res.json({
      available: false,
      reserved: true,
      reason: 'This username is reserved for system administration',
      suggestions: [`MRS-OPERATIVE-${Math.floor(100 + Math.random() * 899)}`],
    });
  }

  const accounts = loadAccounts();
  const exists = accounts.some((a) => a.mrsId.toUpperCase() === cleanId);
  const suggestions = exists ? generateIdSuggestions(cleanId, accounts) : [];
  return res.json({
    available: !exists,
    reason: exists ? 'This username is already taken' : 'ID is available',
    mrsId: cleanId,
    suggestions,
  });
});

// Manual Registration (Signup)
app.post('/api/auth/register', (req, res) => {
  const ip = getClientIp(req);
  if (!checkRateLimit(`register:${ip}`, 10, 15 * 60_000)) {
    return res.status(429).json({ error: 'Too many registration attempts. Please try again later.' });
  }

  const { mrsId, displayName, password, confirmPassword, recoveryEmail, avatarUrl } = req.body || {};

  if (!password || typeof password !== 'string') {
    return res.status(400).json({ error: 'Security password is required.' });
  }

  let cleanId = mrsId ? String(mrsId).trim().toUpperCase() : '';
  if (!cleanId && displayName) {
    cleanId = String(displayName).trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  }

  if (!cleanId) {
    cleanId = `MRS-${Math.floor(1000 + Math.random() * 9000)}`;
  } else {
    if (cleanId.length < 3 || cleanId.length > 24) {
      return res.status(400).json({ error: 'Username / M R S ID must be between 3 and 24 characters.' });
    }
    if (!/^[A-Z0-9_-]+$/.test(cleanId)) {
      return res.status(400).json({ error: 'Username can only contain letters, numbers, hyphens, and underscores.' });
    }
  }

  const effectiveDisplayName = (displayName && String(displayName).trim().slice(0, 64)) || cleanId;

  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
  }

  const trimmedRecoveryEmail = typeof recoveryEmail === 'string' ? recoveryEmail.trim() : '';
  if (trimmedRecoveryEmail && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedRecoveryEmail) || trimmedRecoveryEmail.length > 254)) {
    return res.status(400).json({ error: 'Please provide a valid recovery email address (max 254 characters).' });
  }

  if (confirmPassword && password !== confirmPassword) {
    return res.status(400).json({ error: 'Password confirmation does not match.' });
  }

  const accounts = loadAccounts();

  if (accounts.some((a) => a.mrsId.toUpperCase() === cleanId)) {
    const suggestions = generateIdSuggestions(cleanId, accounts);
    return res.status(400).json({
      error: 'This username is already taken. Please choose another or tap a suggestion.',
      suggestions,
    });
  }

  if (cleanId.includes('ADMIN') || cleanId.includes('ROOT') || cleanId.includes('SUPER') || cleanId.includes('SYS')) {
    return res.status(400).json({
      error: 'This username is reserved for system administration. Please choose another username.',
      suggestions: [`MRS-OPERATIVE-${Math.floor(100 + Math.random() * 899)}`],
    });
  }

  const settings = loadSettings();
  const salt = crypto.randomBytes(16).toString('hex');
  const passwordHash = hashPassword(password, salt);
  const uid = `mrs_uid_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const isApproved = settings.registrationMode !== 'approval_required';
  const secretCode = generateSecretCode(accounts);

  const cleanMrsPrefix = cleanId.toLowerCase().replace(/[^a-z0-9]/g, '');
  const firebaseEmail = `${cleanMrsPrefix}_${crypto.randomBytes(3).toString('hex')}@mrs.internal`;
  const firebasePassword = crypto.randomBytes(20).toString('base64url');

  const newAccount: StoredAccount = {
    uid,
    mrsId: cleanId,
    displayName: effectiveDisplayName,
    secretCode,
    role: 'operative',
    isSuspended: false,
    isApproved,
    recoveryEmail: recoveryEmail ? String(recoveryEmail).trim() : undefined,
    isRecoveryEmailVerified: !!recoveryEmail,
    passwordSalt: salt,
    passwordHash,
    firebaseEmail,
    firebasePassword,
    avatarUrl: typeof avatarUrl === 'string' ? avatarUrl : undefined,
    status: 'online',
    createdAt: new Date().toISOString(),
  };

  accounts.push(newAccount);
  saveAccounts(accounts);

  if (!isApproved) {
    return res.json({
      pendingApproval: true,
      message: 'Account registered successfully. Your registration is awaiting verification before private messaging can be accessed.',
    });
  }

  const sessionToken = `mrs_token_${crypto.randomBytes(24).toString('hex')}`;
  const now = Date.now();
  activeSessions.set(sessionToken, {
    token: sessionToken,
    uid,
    mrsId: cleanId,
    deviceLabel: parseDeviceLabel(req),
    createdAt: now,
    lastActiveAt: now,
  });
  persistSessions();

  return res.json({
    user: sanitizeSelfUser(newAccount),
    sessionToken,
    firebaseEmail,
    firebasePassword,
    message: 'Account registered and authenticated successfully.',
  });
});

// Strict Login (No backdoor passwords)
app.post('/api/auth/login', (req, res) => {
  const ip = getClientIp(req);
  if (!checkRateLimit(`login:${ip}`, 20, 15 * 60_000)) {
    return res.status(429).json({ error: 'Too many login attempts. Please wait before trying again.' });
  }

  const { mrsId, password } = req.body || {};
  if (!mrsId || !password || typeof password !== 'string') {
    return res.status(400).json({ error: 'Please enter both your M R S ID and security password.' });
  }

  const rawQuery = String(mrsId).trim();
  const upperQuery = rawQuery.toUpperCase().replace(/\s+/g, '');
  const alphanumericQuery = upperQuery.replace(/[^A-Z0-9]/g, '');
  const accounts = loadAccounts();

  const account = accounts.find((a) => {
    const accMrsIdNorm = a.mrsId.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const accSecretNorm = (a.secretCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const accNameNorm = a.displayName.toUpperCase().replace(/[^A-Z0-9]/g, '');

    if (accMrsIdNorm === alphanumericQuery || a.mrsId.toUpperCase() === upperQuery) return true;
    if (a.secretCode && (accSecretNorm === alphanumericQuery || a.secretCode.toUpperCase().replace(/\s+/g, '') === upperQuery)) return true;
    if (a.recoveryEmail && a.recoveryEmail.toLowerCase() === rawQuery.toLowerCase()) return true;
    if (accNameNorm === alphanumericQuery || a.displayName.toLowerCase() === rawQuery.toLowerCase()) return true;
    return false;
  });

  if (!account || !verifyPasswordStrict(password, account)) {
    return res.status(401).json({ error: 'Invalid M R S ID or security password.' });
  }

  if (account.isSuspended) {
    return res.status(403).json({ error: 'ACCESS DENIED: Account has been suspended.' });
  }

  if (!account.isApproved) {
    return res.status(403).json({ error: 'ACCESS PENDING: Account registration is awaiting verification.' });
  }

  // Ensure legacy accounts get unique internal Firebase bridge credentials saved once
  let accountsDirty = false;
  if (!account.firebaseEmail || !account.firebasePassword) {
    const uidHash = crypto.createHash('sha256').update(account.uid).digest('hex').slice(0, 12);
    account.firebaseEmail = account.firebaseEmail || `fb_${uidHash}@mrs.internal`;
    account.firebasePassword = account.firebasePassword || crypto.randomBytes(20).toString('base64url');
    accountsDirty = true;
  }
  account.lastSeen = new Date().toISOString();
  account.status = 'online';
  accountsDirty = true;
  if (accountsDirty) {
    saveAccounts(accounts);
  }

  const sessionToken = `mrs_token_${crypto.randomBytes(24).toString('hex')}`;
  const now = Date.now();
  activeSessions.set(sessionToken, {
    token: sessionToken,
    uid: account.uid,
    mrsId: account.mrsId,
    deviceLabel: parseDeviceLabel(req),
    createdAt: now,
    lastActiveAt: now,
  });
  persistSessions();

  return res.json({
    user: sanitizeSelfUser(account),
    sessionToken,
    firebaseEmail: account.firebaseEmail,
    firebasePassword: account.firebasePassword,
    message: 'Authenticated successfully.',
  });
});

// Explicitly block insecure unauthenticated quick-access bypass
app.post('/api/auth/quick-access', (_req, res) => {
  return res.status(403).json({
    error: 'Passwordless quick-access is disabled. Please authenticate with your password.',
  });
});

// Logout current session
app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res) => {
  if (req.sessionToken) {
    activeSessions.delete(req.sessionToken);
    persistSessions();
  }
  return res.json({ success: true });
});

// Sync canonical Firebase UID & public cryptographic metadata after sign-in
app.post('/api/auth/sync-profile', requireAuth, (req: AuthedRequest, res) => {
  const { fbUid, publicKey, keyFingerprint, displayName, statusMessage, recoveryEmail, privacySettings } = req.body || {};
  const accounts = loadAccounts();
  const account = accounts.find((a) => a.uid === req.authAccount!.uid);
  if (!account) return res.status(404).json({ error: 'Account not found.' });

  if (typeof fbUid === 'string' && fbUid.trim().length > 0 && fbUid.length <= 128) {
    account.fbUid = fbUid.trim();
  }
  if (typeof publicKey === 'string' && publicKey.length <= 4096) {
    account.publicKey = publicKey;
  }
  if (typeof keyFingerprint === 'string' && keyFingerprint.length <= 256) {
    account.keyFingerprint = keyFingerprint;
  }
  if (typeof displayName === 'string' && displayName.trim().length > 0) {
    account.displayName = displayName.trim().slice(0, 64);
  }
  if (typeof statusMessage === 'string') {
    account.statusMessage = statusMessage.trim().slice(0, 160);
  }
  if (typeof recoveryEmail === 'string') {
    const trimmedRecovery = recoveryEmail.trim();
    if (trimmedRecovery && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedRecovery) || trimmedRecovery.length > 254)) {
      return res.status(400).json({ error: 'Please provide a valid recovery email address (max 254 characters).' });
    }
    account.recoveryEmail = trimmedRecovery || undefined;
    account.isRecoveryEmailVerified = Boolean(trimmedRecovery);
  }
  if (privacySettings && typeof privacySettings === 'object') {
    account.privacySettings = privacySettings;
  }
  account.lastSeen = new Date().toISOString();
  saveAccounts(accounts);

  return res.json({ success: true, user: sanitizeSelfUser(account) });
});

// List active sessions for authenticated user
app.get('/api/auth/sessions', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.authAccount!.uid;
  const sessions = Array.from(activeSessions.values())
    .filter((s) => s.uid === uid)
    .map((s) => ({
      id: crypto.createHash('sha256').update(s.token).digest('hex').slice(0, 16),
      deviceLabel: s.deviceLabel,
      createdAt: new Date(s.createdAt).toISOString(),
      lastActiveAt: new Date(s.lastActiveAt).toISOString(),
      isCurrent: s.token === req.sessionToken,
    }));
  return res.json({ sessions });
});

// Revoke one or all other sessions
app.post('/api/auth/sessions/revoke', requireAuth, (req: AuthedRequest, res) => {
  const { sessionId, revokeAllOthers } = req.body || {};
  const uid = req.authAccount!.uid;
  let revokedCount = 0;

  for (const [token, s] of activeSessions.entries()) {
    if (s.uid !== uid) continue;
    const sid = crypto.createHash('sha256').update(token).digest('hex').slice(0, 16);
    if (revokeAllOthers && token !== req.sessionToken) {
      activeSessions.delete(token);
      revokedCount++;
    } else if (sessionId && sid === sessionId && token !== req.sessionToken) {
      activeSessions.delete(token);
      revokedCount++;
    }
  }

  persistSessions();
  return res.json({ success: true, revokedCount });
});

// Change Password (Authenticated)
app.post('/api/auth/change-password', requireAuth, (req: AuthedRequest, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (!currentPassword || !newPassword || typeof currentPassword !== 'string' || typeof newPassword !== 'string') {
    return res.status(400).json({ error: 'Current password and new password are required.' });
  }

  if (newPassword.length < 8) {
    return res.status(400).json({ error: 'New password must be at least 8 characters long.' });
  }

  const accounts = loadAccounts();
  const account = accounts.find((a) => a.uid === req.authAccount!.uid);
  if (!account) {
    return res.status(404).json({ error: 'Account not found.' });
  }

  if (!verifyPasswordStrict(currentPassword, account)) {
    return res.status(401).json({ error: 'Current password is incorrect.' });
  }

  const newSalt = crypto.randomBytes(16).toString('hex');
  account.passwordSalt = newSalt;
  account.passwordHash = hashPassword(newPassword, newSalt);
  saveAccounts(accounts);

  // Revoke other active sessions upon password change
  for (const [token, s] of activeSessions.entries()) {
    if (s.uid === account.uid && token !== req.sessionToken) {
      activeSessions.delete(token);
    }
  }
  persistSessions();

  return res.json({ success: true, message: 'Password updated successfully.' });
});

// Delete Own Account (Authenticated + Password Verified)
app.post('/api/auth/delete-account', requireAuth, (req: AuthedRequest, res) => {
  const { password } = req.body || {};
  if (!password || typeof password !== 'string') {
    return res.status(400).json({ error: 'Current password confirmation is required to delete your account.' });
  }

  const accounts = loadAccounts();
  const index = accounts.findIndex((a) => a.uid === req.authAccount!.uid);
  if (index === -1) {
    return res.status(404).json({ error: 'Account not found.' });
  }

  const account = accounts[index];
  if (account.role === 'super_admin' || account.mrsId === 'MRS-ADMIN-01') {
    return res.status(403).json({ error: 'System administrator accounts cannot be deleted.' });
  }

  if (!verifyPasswordStrict(password, account)) {
    return res.status(401).json({ error: 'Incorrect security password.' });
  }

  accounts.splice(index, 1);
  saveAccounts(accounts);

  // Remove user's push subscriptions & active sessions
  const subs = readJsonFile<StoredPushSubscription[]>(PUSH_SUBS_FILE, []).filter(
    (s) => s.uid !== account.uid && s.fbUid !== account.fbUid
  );
  writeJsonFile(PUSH_SUBS_FILE, subs);

  for (const [token, session] of activeSessions.entries()) {
    if (session.uid === account.uid) {
      activeSessions.delete(token);
    }
  }
  persistSessions();

  return res.json({ success: true, message: 'Account securely deleted from M R S network.' });
});

// Password Recovery Request
app.post('/api/auth/forgot-password', (req, res) => {
  const ip = getClientIp(req);
  if (!checkRateLimit(`forgot:${ip}`, 10, 15 * 60_000)) {
    return res.status(429).json({ error: 'Too many requests.' });
  }
  res.json({
    message: 'If an account exists with a verified recovery email, recovery instructions have been prepared.',
  });
});

// Reset Password with Recovery Email Verification
app.post('/api/auth/reset-password', (req, res) => {
  const ip = getClientIp(req);
  if (!checkRateLimit(`reset:${ip}`, 10, 15 * 60_000)) {
    return res.status(429).json({ error: 'Too many reset attempts.' });
  }

  const { mrsId, recoveryEmail, newPassword } = req.body || {};

  if (!mrsId || !recoveryEmail || !newPassword) {
    return res.status(400).json({ error: 'All fields are required.' });
  }

  if (String(newPassword).length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters long.' });
  }

  const cleanId = String(mrsId).trim().toUpperCase();
  const accounts = loadAccounts();
  const account = accounts.find((a) => a.mrsId.toUpperCase() === cleanId);

  if (!account || !account.recoveryEmail || account.recoveryEmail.toLowerCase() !== String(recoveryEmail).trim().toLowerCase()) {
    return res.status(400).json({ error: 'Recovery verification failed. M R S ID and recovery email do not match.' });
  }

  const newSalt = crypto.randomBytes(16).toString('hex');
  account.passwordSalt = newSalt;
  account.passwordHash = hashPassword(String(newPassword), newSalt);
  saveAccounts(accounts);

  res.json({ success: true, message: 'Password reset successfully. You may now log in with your new password.' });
});

// ================= CONTACTS & EXACT LOOKUP (NO BULK DIRECTORY, NO SUGGESTIONS) =================

// Disable bulk public directory dumping
app.get('/api/directory', requireAuth, requireAdmin, (_req, res) => {
  const accounts = loadAccounts();
  const safeList = accounts.filter((a) => !a.isSuspended).map(sanitizePublicUser);
  return res.json({ accounts: safeList });
});

// Shared strict exact-lookup handler (M R S ID or Unique Secret Code ONLY — zero suggestions, zero email matching)
function handleExactPeerLookup(req: AuthedRequest, res: Response) {
  const uid = req.authAccount!.uid;
  if (!checkRateLimit(`lookup:${uid}`, 30, 60_000)) {
    return res.status(429).json({ error: 'Rate limit exceeded for contact lookup. Please wait a moment.' });
  }

  const { query } = req.body || {};
  if (!query || typeof query !== 'string' || query.trim().length < 3) {
    return res.status(400).json({ error: 'Enter an exact M R S ID or Secret Code (minimum 3 characters).' });
  }

  const clean = query.trim().toUpperCase().replace(/\s+/g, '');
  const alphanumeric = clean.replace(/[^A-Z0-9]/g, '');
  const accounts = loadAccounts();

  const account = accounts.find((a) => {
    if (a.role === 'super_admin' || a.role === 'security_admin' || a.role === 'account_admin') {
      return false;
    }
    const accMrsIdNorm = a.mrsId.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const accSecretNorm = (a.secretCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const idMatch = a.mrsId.toUpperCase() === clean || accMrsIdNorm === alphanumeric;
    const secretMatch = Boolean(
      a.secretCode && (a.secretCode.toUpperCase().replace(/\s+/g, '') === clean || accSecretNorm === alphanumeric)
    );
    return idMatch || secretMatch;
  });

  if (!account) {
    return res.status(404).json({ error: 'No contact found matching this exact M R S ID or Secret Code.' });
  }

  if (account.uid === req.authAccount!.uid || account.mrsId === req.authAccount!.mrsId) {
    return res.status(400).json({ error: 'You cannot connect with yourself.' });
  }

  if (account.isSuspended) {
    return res.status(403).json({ error: 'This account is currently unavailable.' });
  }

  return res.json({
    found: true,
    user: sanitizePublicUser(account),
  });
}

app.post('/api/contacts/lookup', requireAuth, handleExactPeerLookup);
app.post('/api/contacts/find-peer', requireAuth, handleExactPeerLookup);

// Resolve public profile info for known connected UIDs / M R S IDs
app.post('/api/contacts/peers', requireAuth, (req: AuthedRequest, res) => {
  const { uids = [], mrsIds = [] } = req.body || {};
  const uidSet = new Set<string>(Array.isArray(uids) ? uids.slice(0, 50).map(String) : []);
  const mrsIdSet = new Set<string>(
    Array.isArray(mrsIds) ? mrsIds.slice(0, 50).map((id) => String(id).trim().toUpperCase()) : []
  );

  if (uidSet.size === 0 && mrsIdSet.size === 0) {
    return res.json({ peers: [] });
  }

  const accounts = loadAccounts();
  const peers = accounts
    .filter((a) => !a.isSuspended && (uidSet.has(a.uid) || (a.fbUid && uidSet.has(a.fbUid)) || mrsIdSet.has(a.mrsId.toUpperCase())))
    .map(sanitizePublicUser);

  return res.json({ peers });
});

// ================= WEB PUSH NOTIFICATIONS & REAL DEVICE SUBSCRIPTIONS =================

app.get('/api/push/vapid-public-key', requireAuth, (_req, res) => {
  return res.json({ publicKey: vapidKeys.publicKey });
});

app.get('/api/push/devices', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.authAccount!.uid;
  const fbUid = req.authAccount!.fbUid;
  const subs = readJsonFile<StoredPushSubscription[]>(PUSH_SUBS_FILE, [])
    .filter((s) => s.uid === uid || (fbUid && s.fbUid === fbUid))
    .map((s) => ({
      id: s.id,
      deviceName: s.deviceName,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
      endpointPreview: `${s.endpoint.slice(0, 38)}...`,
    }));
  return res.json({ devices: subs });
});

app.post('/api/push/subscribe', requireAuth, (req: AuthedRequest, res) => {
  const { subscription, deviceName } = req.body || {};
  if (!subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
    return res.status(400).json({ error: 'Valid browser PushSubscription with p256dh and auth keys is required.' });
  }

  const acc = req.authAccount!;
  const allSubs = readJsonFile<StoredPushSubscription[]>(PUSH_SUBS_FILE, []);
  const existingIdx = allSubs.findIndex((s) => s.endpoint === subscription.endpoint);
  const now = new Date().toISOString();

  const record: StoredPushSubscription = {
    id: existingIdx >= 0 ? allSubs[existingIdx].id : `push_${crypto.randomBytes(6).toString('hex')}`,
    uid: acc.uid,
    fbUid: acc.fbUid,
    mrsId: acc.mrsId,
    endpoint: subscription.endpoint,
    deviceName: typeof deviceName === 'string' && deviceName.trim() ? deviceName.trim().slice(0, 60) : parseDeviceLabel(req),
    subscription,
    createdAt: existingIdx >= 0 ? allSubs[existingIdx].createdAt : now,
    updatedAt: now,
  };

  if (existingIdx >= 0) {
    allSubs[existingIdx] = record;
  } else {
    allSubs.push(record);
  }
  writeJsonFile(PUSH_SUBS_FILE, allSubs);

  return res.json({
    success: true,
    device: {
      id: record.id,
      deviceName: record.deviceName,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    },
  });
});

app.post('/api/push/unsubscribe', requireAuth, (req: AuthedRequest, res) => {
  const { endpoint, deviceId } = req.body || {};
  const acc = req.authAccount!;
  const allSubs = readJsonFile<StoredPushSubscription[]>(PUSH_SUBS_FILE, []);
  const filtered = allSubs.filter((s) => {
    const isOwner = s.uid === acc.uid || (acc.fbUid && s.fbUid === acc.fbUid);
    if (!isOwner) return true;
    if (endpoint && s.endpoint === endpoint) return false;
    if (deviceId && s.id === deviceId) return false;
    return true;
  });
  writeJsonFile(PUSH_SUBS_FILE, filtered);
  return res.json({ success: true });
});

async function sendWebPushToUser(
  targetUid: string,
  targetMrsId: string,
  payload: Record<string, unknown>
): Promise<{ attempted: number; delivered: number }> {
  const allSubs = readJsonFile<StoredPushSubscription[]>(PUSH_SUBS_FILE, []);
  const matching = allSubs.filter(
    (s) =>
      s.uid === targetUid ||
      s.fbUid === targetUid ||
      (targetMrsId && s.mrsId.toUpperCase() === targetMrsId.toUpperCase())
  );

  if (matching.length === 0) {
    return { attempted: 0, delivered: 0 };
  }

  const expiredEndpoints = new Set<string>();
  let delivered = 0;

  await Promise.all(
    matching.map(async (sub) => {
      try {
        await webpush.sendNotification(sub.subscription, JSON.stringify(payload), {
          TTL: 45,
          urgency: 'high',
        });
        delivered++;
      } catch (err: any) {
        if (err?.statusCode === 404 || err?.statusCode === 410) {
          expiredEndpoints.add(sub.endpoint);
        } else {
          console.warn('[WebPush Dispatch Warning]', err?.statusCode || err?.message);
        }
      }
    })
  );

  if (expiredEndpoints.size > 0) {
    const cleaned = allSubs.filter((s) => !expiredEndpoints.has(s.endpoint));
    writeJsonFile(PUSH_SUBS_FILE, cleaned);
  }

  return { attempted: matching.length, delivered };
}

app.post('/api/push/test', requireAuth, async (req: AuthedRequest, res) => {
  const acc = req.authAccount!;
  const result = await sendWebPushToUser(acc.uid, acc.mrsId, {
    type: 'test_notification',
    title: 'M R S Private Network',
    body: 'Incoming call & alert push delivery verified for this device.',
    tag: 'mrs-push-test',
    url: '/',
  });
  return res.json({
    success: true,
    attempted: result.attempted,
    delivered: result.delivered,
  });
});

app.post('/api/push/notify-message', requireAuth, async (req: AuthedRequest, res) => {
  const sender = req.authAccount!;
  const { recipientUid, recipientMrsId, conversationId, showPreviewLabel = true } = req.body || {};
  if (!recipientUid && !recipientMrsId) {
    return res.status(400).json({ error: 'Recipient identifier is required.' });
  }
  const label = showPreviewLabel ? `${sender.displayName} (${sender.mrsId})` : sender.mrsId;
  const result = await sendWebPushToUser(String(recipientUid || ''), String(recipientMrsId || ''), {
    type: 'new_message',
    title: 'M R S Encrypted Message',
    body: `New encrypted message from ${label}`,
    tag: conversationId ? `mrs-msg-${conversationId}` : 'mrs-msg',
    conversationId,
    url: '/',
  });
  return res.json({ success: true, ...result });
});

// ================= AUTHORITATIVE CALL INVITATION & SIGNALING LIFECYCLE =================

const activeCallTimers = new Map<string, NodeJS.Timeout>();

function clearCallExpiryTimer(callId: string) {
  const t = activeCallTimers.get(callId);
  if (t) {
    clearTimeout(t);
    activeCallTimers.delete(callId);
  }
}

app.post('/api/calls/invite', requireAuth, async (req: AuthedRequest, res) => {
  const caller = req.authAccount!;
  const { callId, calleeUid, calleeMrsId, type = 'audio', showCallerName = true } = req.body || {};

  if (!callId || (!calleeUid && !calleeMrsId)) {
    return res.status(400).json({ error: 'callId and target callee identifier are required.' });
  }

  const accounts = loadAccounts();
  const callee = accounts.find(
    (a) =>
      (calleeUid && (a.uid === calleeUid || a.fbUid === calleeUid)) ||
      (calleeMrsId && a.mrsId.toUpperCase() === String(calleeMrsId).trim().toUpperCase())
  );

  if (!callee) {
    return res.status(404).json({ error: 'Recipient not found on the network.' });
  }
  if (callee.uid === caller.uid) {
    return res.status(400).json({ error: 'Cannot initiate call to yourself.' });
  }
  if (callee.isSuspended) {
    return res.status(403).json({ error: 'Recipient account is currently unavailable.' });
  }

  const now = Date.now();
  const expiresAt = now + 40_000; // 40-second authoritative ring timeout
  const calls = readJsonFile<StoredCallRecord[]>(CALLS_FILE, []).filter((c) => c.callId !== callId);

  const record: StoredCallRecord = {
    callId: String(callId),
    callerUid: caller.fbUid || caller.uid,
    callerMrsId: caller.mrsId,
    callerName: caller.displayName,
    calleeUid: callee.fbUid || callee.uid,
    calleeMrsId: callee.mrsId,
    calleeName: callee.displayName,
    type: type === 'video' ? 'video' : 'audio',
    status: 'ringing',
    createdAt: new Date(now).toISOString(),
    expiresAt,
  };

  calls.push(record);
  writeJsonFile(CALLS_FILE, calls.slice(-200));

  clearCallExpiryTimer(record.callId);
  const timeoutHandle = setTimeout(async () => {
    activeCallTimers.delete(record.callId);
    const latestCalls = readJsonFile<StoredCallRecord[]>(CALLS_FILE, []);
    const idx = latestCalls.findIndex((c) => c.callId === record.callId);
    if (idx >= 0 && latestCalls[idx].status === 'ringing') {
      latestCalls[idx].status = 'missed';
      latestCalls[idx].endedAt = new Date().toISOString();
      writeJsonFile(CALLS_FILE, latestCalls);
      await sendWebPushToUser(callee.uid, callee.mrsId, {
        type: 'call_cancelled',
        callId: record.callId,
      });
    }
  }, 40_000);
  activeCallTimers.set(record.callId, timeoutHandle);

  const callerLabel = showCallerName ? `${caller.displayName} (${caller.mrsId})` : caller.mrsId;
  const pushResult = await sendWebPushToUser(callee.uid, callee.mrsId, {
    type: 'incoming_call',
    callId: record.callId,
    callType: record.type,
    callerLabel,
    expiresAt,
  });

  return res.json({
    success: true,
    call: record,
    callee: sanitizePublicUser(callee),
    pushDispatched: pushResult,
  });
});

app.get('/api/calls/:callId', requireAuth, (req: AuthedRequest, res) => {
  const actor = req.authAccount!;
  const calls = readJsonFile<StoredCallRecord[]>(CALLS_FILE, []);
  const call = calls.find((c) => c.callId === req.params.callId);
  if (!call) {
    return res.status(404).json({ error: 'Call invitation not found or expired.' });
  }

  const isParticipant =
    call.callerMrsId === actor.mrsId ||
    call.calleeMrsId === actor.mrsId ||
    call.callerUid === actor.uid ||
    call.callerUid === actor.fbUid ||
    call.calleeUid === actor.uid ||
    call.calleeUid === actor.fbUid;

  if (!isParticipant) {
    return res.status(403).json({ error: 'Unauthorized access to call session.' });
  }

  if (call.status === 'ringing' && Date.now() > call.expiresAt) {
    call.status = 'missed';
    call.endedAt = new Date().toISOString();
    writeJsonFile(CALLS_FILE, calls);
  }

  return res.json({ call });
});

app.post('/api/calls/:callId/action', requireAuth, async (req: AuthedRequest, res) => {
  const actor = req.authAccount!;
  const { action } = req.body || {};
  const validActions = new Set(['accept', 'reject', 'cancel', 'end']);
  if (!validActions.has(action)) {
    return res.status(400).json({ error: 'Invalid call action.' });
  }

  const calls = readJsonFile<StoredCallRecord[]>(CALLS_FILE, []);
  const idx = calls.findIndex((c) => c.callId === req.params.callId);
  if (idx === -1) {
    return res.status(404).json({ error: 'Call session not found.' });
  }

  const call = calls[idx];
  const isCaller =
    call.callerMrsId === actor.mrsId || call.callerUid === actor.uid || call.callerUid === actor.fbUid;
  const isCallee =
    call.calleeMrsId === actor.mrsId || call.calleeUid === actor.uid || call.calleeUid === actor.fbUid;

  if (!isCaller && !isCallee) {
    return res.status(403).json({ error: 'Only call participants may perform this action.' });
  }

  if (action === 'accept') {
    if (!isCallee) {
      return res.status(403).json({ error: 'Only callee can accept an incoming call.' });
    }
    if (call.status !== 'ringing') {
      return res.status(409).json({
        error: `Call is already ${call.status} and cannot be answered on this device.`,
        call,
      });
    }
    if (Date.now() > call.expiresAt) {
      call.status = 'missed';
      call.endedAt = new Date().toISOString();
      writeJsonFile(CALLS_FILE, calls);
      return res.status(410).json({ error: 'Incoming call timed out.', call });
    }
    call.status = 'accepted';
    call.acceptedAt = new Date().toISOString();
    call.acceptedByDevice = parseDeviceLabel(req);
    clearCallExpiryTimer(call.callId);
    writeJsonFile(CALLS_FILE, calls);

    // Dismiss ringing push notification on callee's other devices
    await sendWebPushToUser(call.calleeUid, call.calleeMrsId, {
      type: 'call_accepted_elsewhere',
      callId: call.callId,
    });

    return res.json({ success: true, call });
  }

  if (action === 'reject') {
    if (!isCallee) {
      return res.status(403).json({ error: 'Only callee can decline an incoming call.' });
    }
    call.status = 'rejected';
    call.endedAt = new Date().toISOString();
    clearCallExpiryTimer(call.callId);
    writeJsonFile(CALLS_FILE, calls);
    await sendWebPushToUser(call.calleeUid, call.calleeMrsId, {
      type: 'call_cancelled',
      callId: call.callId,
    });
    return res.json({ success: true, call });
  }

  if (action === 'cancel') {
    if (!isCaller) {
      return res.status(403).json({ error: 'Only caller can cancel an outgoing call.' });
    }
    call.status = 'cancelled';
    call.endedAt = new Date().toISOString();
    clearCallExpiryTimer(call.callId);
    writeJsonFile(CALLS_FILE, calls);
    await sendWebPushToUser(call.calleeUid, call.calleeMrsId, {
      type: 'call_cancelled',
      callId: call.callId,
    });
    return res.json({ success: true, call });
  }

  // 'end'
  call.status = 'ended';
  call.endedAt = new Date().toISOString();
  clearCallExpiryTimer(call.callId);
  writeJsonFile(CALLS_FILE, calls);
  await sendWebPushToUser(call.calleeUid, call.calleeMrsId, {
    type: 'call_ended',
    callId: call.callId,
  });
  return res.json({ success: true, call });
});

// ================= INCIDENT / TECHNICAL FEEDBACK REPORTS =================

app.post('/api/reports', requireAuth, (req: AuthedRequest, res) => {
  const { category, details } = req.body || {};
  if (!details || typeof details !== 'string' || !details.trim()) {
    return res.status(400).json({ error: 'Report details are required.' });
  }

  const acc = req.authAccount!;
  const reports = readJsonFile<StoredReport[]>(REPORTS_FILE, []);
  const report: StoredReport = {
    id: `rep_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
    reporterUid: acc.fbUid || acc.uid,
    reporterMrsId: acc.mrsId,
    category: typeof category === 'string' ? category.slice(0, 48) : 'other',
    details: details.trim().slice(0, 2000),
    createdAt: new Date().toISOString(),
    status: 'open',
  };

  reports.push(report);
  writeJsonFile(REPORTS_FILE, reports.slice(-500));

  return res.json({ success: true, reportId: report.id });
});

// ================= ADMIN & MAINTENANCE ENDPOINTS (STRICT ROLE PROTECTION) =================

app.get('/api/admin/settings', requireAuth, requireAdmin, (_req, res) => {
  res.json(loadSettings());
});

app.post('/api/admin/settings', requireAuth, requireAdmin, (req, res) => {
  const { registrationMode } = req.body || {};
  const settings = loadSettings();
  if (registrationMode === 'open' || registrationMode === 'approval_required') {
    settings.registrationMode = registrationMode;
    saveSettings(settings);
  }
  res.json(settings);
});

app.get('/api/health', (_req, res) => {
  const vapidContract = checkVapidContract(VAPID_FILE, vapidKeys);
  const nowIso = new Date().toISOString();
  res.json({
    status: 'online',
    system: 'M R S Private Communication Network',
    tagline: 'PRIVATE COMMUNICATION NETWORK',
    vapid: {
      ready: vapidContract.valid,
      status: vapidContract.status,
      subjectType: vapidContract.subjectType,
      keySource: vapidContract.keySource,
    },
    time: nowIso,
    timestamp: nowIso,
  });
});

app.get('/api/health/deep', requireAuth, requireAdmin, async (_req, res) => {
  try {
    const report = await runSystemHealthChecks();
    res.json(report);
  } catch (err: any) {
    res.status(500).json({ status: 'unhealthy', error: err.message });
  }
});

app.get('/api/maintenance/status', requireAuth, requireAdmin, async (_req, res) => {
  try {
    const health = await runSystemHealthChecks();
    const scheduler = getSchedulerState();
    const recentErrors = getRecentErrors(true);
    res.json({
      status: 'operational',
      scheduler,
      health,
      unresolvedErrorsCount: recentErrors.length,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/maintenance/run-tests', requireAuth, requireAdmin, async (_req, res) => {
  try {
    const summary = await runAutomatedTestSuite();
    res.json(summary);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/maintenance/diagnose', requireAuth, requireAdmin, async (req, res) => {
  try {
    const force = Boolean(req.body?.force);
    const health = await runSystemHealthChecks();
    const errors = getRecentErrors();
    const diagnosis = await runAiDiagnostics(health, errors, force);
    res.json(diagnosis);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/maintenance/recover', requireAuth, requireAdmin, async (req, res) => {
  try {
    const action = req.body?.action || 'reconnect_persistence_listeners';
    const result = await executeOperationalRecovery(action);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/maintenance/history', requireAuth, requireAdmin, (_req, res) => {
  res.json({
    repairs: getRepairHistory(),
    ownerAlerts: getOwnerNotifications(),
  });
});

// ================= WEBRTC & ENCRYPTED ATTACHMENTS =================

app.get('/api/webrtc/config', (_req, res) => {
  res.json({
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun2.l.google.com:19302' },
      { urls: 'stun:stun3.l.google.com:19302' },
      { urls: 'stun:stun4.l.google.com:19302' },
    ],
    callDurationPolicy: 'Unrestricted — no artificial application time limits.',
    infrastructureDisclosure: {
      type: 'STUN-Primary with Continuous Peer Connection',
      turnRelayRequirement: 'Standard peer connections function directly across home/mobile NATs. Symmetric enterprise firewalls require TURN relay infrastructure.',
    },
  });
});

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
  'application/zip',
  'application/x-zip-compressed',
  'image/jpeg',
  'image/png',
  'image/webp',
  'audio/mpeg',
  'audio/wav',
  'audio/webm',
  'audio/ogg',
  'video/mp4',
  'video/webm',
]);

const MAX_ATTACHMENT_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB

app.post('/api/attachments/validate', requireAuth, (req, res) => {
  const { fileName, fileType, fileSizeBytes } = req.body || {};

  if (!fileName || typeof fileName !== 'string') {
    return res.status(400).json({ error: 'Invalid or missing file name' });
  }

  if (!fileType || !ALLOWED_MIME_TYPES.has(String(fileType).toLowerCase())) {
    return res.status(400).json({
      error: `Unsupported file type: ${fileType}. Allowed types: PDF, DOC, DOCX, XLS, XLSX, PPT, PPTX, TXT, ZIP, JPG, PNG, WEBP, MP3, WAV, WEBM, MP4.`,
    });
  }

  if (!fileSizeBytes || fileSizeBytes > MAX_ATTACHMENT_SIZE_BYTES) {
    return res.status(400).json({
      error: `File exceeds maximum allowed size of 25 MB (attempted: ${(Number(fileSizeBytes) / (1024 * 1024)).toFixed(2)} MB)`,
    });
  }

  return res.json({
    valid: true,
    maxSizeBytes: MAX_ATTACHMENT_SIZE_BYTES,
    serverValidationTimestamp: new Date().toISOString(),
  });
});

const ATTACHMENTS_DIR = path.join(__dirname, 'data', 'attachments');
if (!fs.existsSync(ATTACHMENTS_DIR)) {
  fs.mkdirSync(ATTACHMENTS_DIR, { recursive: true });
}

app.post('/api/attachments/upload', requireAuth, (req: AuthedRequest, res) => {
  const { attachmentId, encryptedPayload, allowedUids, recipientUid } = req.body || {};
  if (!attachmentId || !encryptedPayload || typeof encryptedPayload !== 'string') {
    return res.status(400).json({ error: 'Missing attachmentId or encryptedPayload' });
  }
  const safeId = String(attachmentId).replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeId) {
    return res.status(400).json({ error: 'Invalid attachment identifier' });
  }

  const rawRequestedOwners = [
    ...(Array.isArray(allowedUids) ? allowedUids.map(String) : []),
    ...(typeof recipientUid === 'string' && recipientUid.trim() ? [recipientUid.trim()] : []),
  ];
  const accounts = loadAccounts();
  const expandedRecipients = new Set<string>(rawRequestedOwners);
  for (const candidateId of rawRequestedOwners) {
    const match = accounts.find((a) => a.uid === candidateId || a.fbUid === candidateId);
    if (match) {
      expandedRecipients.add(match.uid);
      if (match.fbUid) expandedRecipients.add(match.fbUid);
    }
  }

  const acc = req.authAccount!;
  const owners = Array.from(
    new Set([
      acc.uid,
      ...(acc.fbUid ? [acc.fbUid] : []),
      ...expandedRecipients,
    ])
  );

  const filePath = path.join(ATTACHMENTS_DIR, `${safeId}.json`);
  fs.writeFileSync(
    filePath,
    JSON.stringify({
      attachmentId: safeId,
      encryptedPayload,
      owners,
      uploadedAt: new Date().toISOString(),
    }),
    'utf-8'
  );
  return res.json({ success: true, attachmentId: safeId });
});

app.get('/api/attachments/:id', requireAuth, (req: AuthedRequest, res) => {
  const safeId = String(req.params.id).replace(/[^a-zA-Z0-9_-]/g, '');
  const filePath = path.join(ATTACHMENTS_DIR, `${safeId}.json`);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Attachment not found' });
  }
  try {
    const data = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    if (Array.isArray(data.owners) && data.owners.length > 0) {
      const acc = req.authAccount!;
      const allowed = data.owners.includes(acc.uid) || (acc.fbUid && data.owners.includes(acc.fbUid));
      if (!allowed) {
        return res.status(403).json({ error: 'You are not authorized to access this attachment.' });
      }
    }
    return res.json({ attachmentId: data.attachmentId, encryptedPayload: data.encryptedPayload });
  } catch {
    return res.status(500).json({ error: 'Could not read encrypted payload' });
  }
});

// ================= SERVER STARTUP =================

async function startServer() {
  const isProduction = process.env.NODE_ENV === 'production';
  const httpServer = http.createServer(app);
  httpServer.on('upgrade', (_req, socket) => {
    socket.write('HTTP/1.1 426 Upgrade Required\r\nConnection: close\r\n\r\n');
    socket.destroy();
  });

  if (!isProduction) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });

    // Prevent @vite/client from opening a failing WebSocket connection when HMR is disabled
    app.get(['/@vite/client', '/@vite/client.mjs', '/node_modules/vite/dist/client/client.mjs'], (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style && style.parentNode) {
    style.parentNode.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) {
  return url;
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    app.get('/@vite/env', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send('export {};\n');
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`[M R S Network] Full-stack server running on http://0.0.0.0:${PORT}`);
    startMaintenanceScheduler();
  });
}

startServer().catch((err) => {
  console.error('[M R S Network] Fatal server start failure:', err);
  process.exit(1);
});
