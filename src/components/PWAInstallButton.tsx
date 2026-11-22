import React, { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { Download, Smartphone, X, ShieldCheck } from 'lucide-react';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="flex items-center gap-1.5 rounded-xl border border-[var(--mrs-border-strong)] bg-[var(--mrs-selected)] px-3 py-1.5 text-xs font-semibold text-[var(--mrs-selected-text)] transition hover:opacity-90"
        title="Install M R S Encrypted Network App to device"
      >
        <Download className="h-3.5 w-3.5" />
        <span>Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="flex items-center gap-1.5 rounded-xl border border-[var(--mrs-border)] bg-[var(--mrs-secondary-panel)] px-3 py-1.5 text-xs font-semibold text-[var(--mrs-text)] hover:bg-[var(--mrs-hover)] transition"
        >
          <Smartphone className="h-3.5 w-3.5 text-[#2563EB]" />
          <span>Install</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
            <div className="w-full max-w-sm rounded-2xl border border-[var(--mrs-border-strong)] bg-[var(--mrs-surface)] p-6 shadow-2xl text-[var(--mrs-text)]">
              <div className="flex items-center justify-between pb-3 border-b border-[var(--mrs-border)]">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-[#2563EB]" />
                  <h3 className="text-base font-bold text-[var(--mrs-text)]">Install M R S on iOS</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close installation guide"
                  className="rounded p-1 text-[var(--mrs-text-muted)] hover:bg-[var(--mrs-hover)] hover:text-[var(--mrs-text)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-4 text-xs text-[var(--mrs-text-secondary)] leading-relaxed">
                1. Tap the <strong className="text-[#2563EB]">Share</strong> icon in the Safari toolbar.<br />
                2. Scroll down and select <strong className="text-[#2563EB]">Add to Home Screen</strong>.<br />
                3. Open M R S from your home screen for full standalone private calling and messaging.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-xl bg-[#2563EB] py-2 text-xs font-bold text-white hover:bg-[#1D4ED8] transition"
              >
                Got It
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
