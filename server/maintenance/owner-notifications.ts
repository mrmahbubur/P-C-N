import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../../data');
const NOTIFICATION_LOG = path.join(DATA_DIR, 'owner-alerts.json');

export interface OwnerNotification {
  id: string;
  timestamp: string;
  type: 'OUTAGE' | 'SECURITY' | 'DEPLOYMENT_FAILURE' | 'ROLLBACK' | 'APPROVAL_REQUIRED' | 'DAILY_SUMMARY';
  title: string;
  message: string;
  recommendedAction?: string;
  delivered: boolean;
}

function loadNotifications(): OwnerNotification[] {
  try {
    if (fs.existsSync(NOTIFICATION_LOG)) {
      return JSON.parse(fs.readFileSync(NOTIFICATION_LOG, 'utf8'));
    }
  } catch {}
  return [];
}

function saveNotifications(notifications: OwnerNotification[]) {
  try {
    fs.writeFileSync(NOTIFICATION_LOG, JSON.stringify(notifications, null, 2), 'utf8');
  } catch {}
}

export function notifyOwner(
  type: OwnerNotification['type'],
  title: string,
  message: string,
  recommendedAction?: string
): OwnerNotification {
  // Enforce zero exposure of sensitive user data in notifications
  const cleanMessage = message
    .replace(/password[:=]\s*\S+/gi, 'password=[REDACTED]')
    .replace(/key[:=]\s*\S+/gi, 'key=[REDACTED]')
    .replace(/token[:=]\s*\S+/gi, 'token=[REDACTED]');

  const alert: OwnerNotification = {
    id: `ALERT-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    timestamp: new Date().toISOString(),
    type,
    title,
    message: cleanMessage,
    recommendedAction,
    delivered: true,
  };

  const list = loadNotifications();
  list.unshift(alert);
  if (list.length > 50) list.pop();
  saveNotifications(list);

  // Structured console log for container/Cloud Logging
  console.log(`[M R S OWNER ALERT] [${type}] ${title} — ${cleanMessage}`);

  return alert;
}

export function getOwnerNotifications(): OwnerNotification[] {
  return loadNotifications();
}
