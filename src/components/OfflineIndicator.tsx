import React, { useEffect, useState } from 'react';
import { WifiOff, UploadCloud } from 'lucide-react';
import { QueuedEncryptedMessage, subscribeOfflineQueue, flushOfflineQueue } from '../lib/offline-queue';
import { useI18n } from '../i18n/translations';

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      void flushOfflineQueue();
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  const { t } = useI18n();
  const [queuedItems, setQueuedItems] = useState<QueuedEncryptedMessage[]>([]);

  useEffect(() => {
    return subscribeOfflineQueue(setQueuedItems);
  }, []);

  useEffect(() => {
    if (isOnline && queuedItems.length > 0) {
      const timer = window.setInterval(() => {
        void flushOfflineQueue();
      }, 5000);
      return () => window.clearInterval(timer);
    }
  }, [isOnline, queuedItems.length]);

  if (isOnline && queuedItems.length === 0) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl border border-[var(--mrs-warning)]/40 bg-[var(--mrs-warning-bg)] px-3.5 py-2 text-xs font-semibold text-[var(--mrs-warning-text)] shadow-lg"
    >
      {isOnline ? (
        <>
          <UploadCloud className="h-4 w-4 shrink-0 animate-pulse" />
          <span>
            {queuedItems.length} {t('offlineQueueBanner')}
          </span>
        </>
      ) : (
        <>
          <WifiOff className="h-4 w-4 shrink-0" />
          <span>
            Offline — Encrypted local cache active
            {queuedItems.length > 0 ? ` (${queuedItems.length} queued)` : ''}
          </span>
        </>
      )}
    </div>
  );
};
