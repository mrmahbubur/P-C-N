import { apiFetch } from './api-client';
import { CallSession, CallType, MRSUser } from '../types';

export interface PushDeviceInfo {
  id: string;
  deviceName: string;
  createdAt: string;
  updatedAt: string;
  endpointPreview?: string;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function isWebPushSupported(): { supported: boolean; reason?: string } {
  if (typeof window === 'undefined') {
    return { supported: false, reason: 'Browser window unavailable.' };
  }
  if (!window.isSecureContext && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
    return { supported: false, reason: 'Push notifications require HTTPS or localhost.' };
  }
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return { supported: false, reason: 'Push API or Service Worker is not supported in this browser.' };
  }
  return { supported: true };
}

export async function ensureServiceWorkerRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null;
  const existing = await navigator.serviceWorker.getRegistration('/');
  if (existing) return existing;
  try {
    return await navigator.serviceWorker.register('/push-sw.js', { scope: '/' });
  } catch {
    return (await navigator.serviceWorker.ready) || null;
  }
}

export async function subscribeToPushNotifications(): Promise<{
  success: boolean;
  permission: NotificationPermission;
  device?: PushDeviceInfo;
  error?: string;
}> {
  const support = isWebPushSupported();
  if (!support.supported) {
    return {
      success: false,
      permission: typeof Notification !== 'undefined' ? Notification.permission : 'denied',
      error: support.reason,
    };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return {
      success: false,
      permission,
      error: permission === 'denied' ? 'Notifications blocked in browser site settings.' : 'Notification permission dismissed.',
    };
  }

  const reg = await ensureServiceWorkerRegistration();
  if (!reg) {
    return { success: false, permission, error: 'Service worker registration unavailable.' };
  }

  const vapidRes = await apiFetch('/api/push/vapid-public-key');
  if (!vapidRes.ok) {
    const err = await vapidRes.json().catch(() => ({}));
    return { success: false, permission, error: err.error || 'Failed to fetch VAPID public key.' };
  }
  const { publicKey } = await vapidRes.json();

  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const appServerKey = urlBase64ToUint8Array(publicKey);
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: appServerKey.buffer as ArrayBuffer,
    });
  }

  const saveRes = await apiFetch('/api/push/subscribe', {
    method: 'POST',
    body: JSON.stringify({
      subscription: sub.toJSON(),
      deviceName: navigator.platform || 'Web Client',
    }),
  });
  const saveData = await saveRes.json().catch(() => ({}));
  if (!saveRes.ok) {
    return { success: false, permission, error: saveData.error || 'Could not register device subscription.' };
  }

  return {
    success: true,
    permission,
    device: saveData.device,
  };
}

export async function getRegisteredPushDevices(): Promise<PushDeviceInfo[]> {
  try {
    const res = await apiFetch('/api/push/devices');
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data.devices) ? data.devices : [];
  } catch {
    return [];
  }
}

export async function removeRegisteredPushDevice(deviceId?: string): Promise<boolean> {
  try {
    let endpoint: string | undefined;
    if (!deviceId && 'serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration('/');
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        endpoint = sub.endpoint;
        await sub.unsubscribe().catch(() => {});
      }
    }
    const res = await apiFetch('/api/push/unsubscribe', {
      method: 'POST',
      body: JSON.stringify({ deviceId, endpoint }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function sendTestPushNotification(): Promise<{ attempted: number; delivered: number }> {
  const res = await apiFetch('/api/push/test', { method: 'POST' });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to dispatch test push notification.');
  return { attempted: data.attempted || 0, delivered: data.delivered || 0 };
}

export async function requestBackendCallInvite(params: {
  callId: string;
  callee: MRSUser;
  type: CallType;
  showCallerName?: boolean;
}): Promise<{ call?: CallSession; callee?: MRSUser; error?: string }> {
  const res = await apiFetch('/api/calls/invite', {
    method: 'POST',
    body: JSON.stringify({
      callId: params.callId,
      calleeUid: params.callee.uid,
      calleeMrsId: params.callee.mrsId,
      type: params.type,
      showCallerName: params.showCallerName !== false,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return { error: data.error || 'Could not establish call invitation.' };
  }
  return { call: data.call, callee: data.callee };
}

export async function fetchBackendCallState(callId: string): Promise<CallSession | null> {
  try {
    const res = await apiFetch(`/api/calls/${encodeURIComponent(callId)}`);
    if (!res.ok) return null;
    const data = await res.json();
    return (data.call as CallSession) || null;
  } catch {
    return null;
  }
}

export async function dispatchBackendCallAction(
  callId: string,
  action: 'accept' | 'reject' | 'cancel' | 'end'
): Promise<{ ok: boolean; statusCode: number; error?: string; call?: CallSession }> {
  const res = await apiFetch(`/api/calls/${encodeURIComponent(callId)}/action`, {
    method: 'POST',
    body: JSON.stringify({ action }),
  });
  const data = await res.json().catch(() => ({}));
  return {
    ok: res.ok,
    statusCode: res.status,
    error: data.error,
    call: data.call,
  };
}
