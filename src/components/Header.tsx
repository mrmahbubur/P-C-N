import React, { useRef, useState } from 'react';
import { MRSUser } from '../types';
import { PWAInstallButton } from './PWAInstallButton';
import { useI18n } from '../i18n/translations';
import {
  Shield,
  ShieldAlert,
  Phone,
  PhoneCall,
  Sliders,
  MessageSquare,
  Radio,
  UserCheck,
  LogOut,
  Bell,
  BellRing,
  CheckCircle2,
  X,
  Sun,
  Moon,
  Lock,
} from 'lucide-react';

export type MainNavTab =
  | 'chats'
  | 'calls'
  | 'status'
  | 'contacts'
  | 'settings';

interface HeaderProps {
  currentUser: MRSUser;
  activeTab: MainNavTab;
  setActiveTab: (tab: MainNavTab) => void;
  onLogout: () => void;
  activeCallId?: string | null;
  onReopenCall?: () => void;
  unreadTotal?: number;
  missedCallsTotal?: number;
  theme?: string;
  setTheme?: (theme: string) => void;
  canLockApp?: boolean;
  onLockApp?: () => void;
  onPanicWipe?: () => Promise<void>;
}

export const Header: React.FC<HeaderProps> = ({
  currentUser,
  activeTab,
  setActiveTab,
  onLogout,
  activeCallId,
  onReopenCall,
  unreadTotal = 0,
  missedCallsTotal = 0,
  theme = 'system',
  setTheme,
  canLockApp = false,
  onLockApp,
  onPanicWipe,
}) => {
  const { lang, setLanguage, t } = useI18n();
  const [showNotifications, setShowNotifications] = useState(false);
  const [showPanicModal, setShowPanicModal] = useState(false);
  const [isWiping, setIsWiping] = useState(false);
  const logoTapsRef = useRef<number[]>([]);
  const totalAlerts = unreadTotal + missedCallsTotal;

  const handleBrandClick = () => {
    const now = Date.now();
    const recent = [...logoTapsRef.current.filter((ts) => now - ts < 1200), now];
    logoTapsRef.current = recent;
    if (recent.length >= 3 && onPanicWipe) {
      logoTapsRef.current = [];
      setShowPanicModal(true);
      return;
    }
    setActiveTab('chats');
  };

  const isDarkEffective =
    theme === 'dark' ||
    (theme === 'system' &&
      typeof document !== 'undefined' &&
      document.documentElement.getAttribute('data-theme') === 'dark');

  const navItems: {
    id: MainNavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
    badgeTone?: 'primary' | 'danger';
  }[] = [
    {
      id: 'chats',
      label: t('chats'),
      icon: MessageSquare,
      badge: unreadTotal > 0 ? unreadTotal : undefined,
      badgeTone: 'primary',
    },
    {
      id: 'calls',
      label: t('calls'),
      icon: Phone,
      badge: missedCallsTotal > 0 ? missedCallsTotal : undefined,
      badgeTone: 'danger',
    },
    { id: 'status', label: t('status'), icon: Radio },
    { id: 'contacts', label: 'Contacts', icon: UserCheck },
    { id: 'settings', label: t('settings'), icon: Sliders },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--mrs-border)] bg-[var(--mrs-surface)]">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-3 py-2 sm:px-6">
        {/* Brand - Single click returns to Chats, triple-tap opens Emergency Panic Wipe */}
        <button
          type="button"
          onClick={handleBrandClick}
          className="group flex items-center gap-3 text-left transition hover:opacity-90"
          title="M R S — Return to Chats (Triple-tap for Emergency Panic Wipe)"
        >
          <div className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--mrs-border-strong)] bg-[#101C35]">
            <img
              src="/mrs-logo/mrs-logo-symbol.png"
              alt="M R S"
              className="h-6 w-6 object-contain"
            />
            <span
              className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[var(--mrs-surface)] bg-[#22D3EE]"
              aria-hidden="true"
            />
          </div>

          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-base font-extrabold tracking-[0.2em] text-[var(--mrs-text)]">
                M R S
              </span>
              <span className="hidden rounded border border-[var(--mrs-border-strong)] bg-[var(--mrs-selected)] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-[var(--mrs-selected-text)] sm:inline-block">
                E2EE
              </span>
            </div>
            <p className="text-[9.5px] font-semibold tracking-wider text-[var(--mrs-text-secondary)] uppercase">
              Private Communication Network
            </p>
          </div>
        </button>

        {/* Desktop Navigation Tabs */}
        <nav className="hidden md:flex items-center gap-1" aria-label="Primary Navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isSelected = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`relative flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  isSelected
                    ? 'bg-[var(--mrs-selected)] text-[var(--mrs-selected-text)] border border-[var(--mrs-border-strong)]'
                    : 'text-[var(--mrs-text-secondary)] hover:bg-[var(--mrs-hover)] hover:text-[var(--mrs-text)]'
                }`}
              >
                <Icon
                  className={`h-4 w-4 ${
                    isSelected ? 'text-[#2563EB]' : 'text-[var(--mrs-text-secondary)]'
                  }`}
                />
                <span>{item.label}</span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span
                    className={`flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold text-white ${
                      item.badgeTone === 'danger' ? 'bg-[#DC2626]' : 'bg-[#2563EB]'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Right Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {activeCallId && (
            <button
              type="button"
              onClick={onReopenCall}
              className="flex items-center gap-1.5 rounded-full border border-[var(--mrs-success)]/40 bg-[var(--mrs-success-bg)] px-2.5 py-1 text-xs font-bold text-[var(--mrs-success-text)] hover:opacity-90 transition"
            >
              <PhoneCall className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Call in Progress</span>
            </button>
          )}

          {/* Language toggle (EN / বাংলা) */}
          <button
            type="button"
            onClick={() => setLanguage(lang === 'en' ? 'bn' : 'en')}
            className="flex h-9 items-center justify-center rounded-xl border border-[var(--mrs-border)] bg-[var(--mrs-secondary-panel)] px-2.5 text-[11px] font-bold text-[var(--mrs-text-secondary)] hover:bg-[var(--mrs-hover)] hover:text-[var(--mrs-text)] transition"
            title="Switch Language (English / বাংলা)"
          >
            {lang === 'en' ? 'বাং' : 'EN'}
          </button>

          {/* Manual Lock Button when PIN or Disguise Mode configured */}
          {canLockApp && onLockApp && (
            <button
              type="button"
              onClick={onLockApp}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--mrs-border)] bg-[var(--mrs-secondary-panel)] text-[var(--mrs-text-secondary)] hover:bg-[var(--mrs-hover)] hover:text-[var(--mrs-primary)] transition"
              title={t('lockApp')}
              aria-label={t('lockApp')}
            >
              <Lock className="h-4 w-4" />
            </button>
          )}

          {/* Notifications */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowNotifications(!showNotifications)}
              className={`relative flex h-9 w-9 items-center justify-center rounded-xl border transition ${
                showNotifications
                  ? 'border-[var(--mrs-focus)] bg-[var(--mrs-selected)] text-[var(--mrs-selected-text)]'
                  : 'border-[var(--mrs-border)] bg-[var(--mrs-secondary-panel)] text-[var(--mrs-text-secondary)] hover:bg-[var(--mrs-hover)] hover:text-[var(--mrs-text)]'
              }`}
              title="Notifications"
              aria-label="Notifications"
            >
              {totalAlerts > 0 ? (
                <BellRing className="h-4 w-4 text-[#2563EB]" />
              ) : (
                <Bell className="h-4 w-4" />
              )}
              {totalAlerts > 0 && (
                <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#2563EB] px-1 text-[9px] font-bold text-white">
                  {totalAlerts}
                </span>
              )}
            </button>

            {showNotifications && (
              <div className="absolute right-0 top-11 z-50 w-72 sm:w-80 rounded-2xl border border-[var(--mrs-border-strong)] bg-[var(--mrs-surface)] p-3 shadow-xl space-y-2.5">
                <div className="flex items-center justify-between border-b border-[var(--mrs-border)] pb-2">
                  <div className="flex items-center gap-1.5">
                    <Bell className="h-4 w-4 text-[#2563EB]" />
                    <span className="text-xs font-bold text-[var(--mrs-text)]">Notifications</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowNotifications(false)}
                    aria-label="Close notifications"
                    className="rounded p-1 text-[var(--mrs-text-muted)] hover:bg-[var(--mrs-hover)] hover:text-[var(--mrs-text)]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="space-y-1.5 text-xs">
                  {unreadTotal > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowNotifications(false);
                        setActiveTab('chats');
                      }}
                      className="w-full flex items-center justify-between p-2.5 rounded-xl bg-[var(--mrs-info-bg)] text-[var(--mrs-info-text)] hover:opacity-90 transition"
                    >
                      <div className="flex items-center gap-2">
                        <MessageSquare className="h-4 w-4" />
                        <span className="font-medium">
                          {unreadTotal} unread {unreadTotal === 1 ? 'message' : 'messages'}
                        </span>
                      </div>
                      <span className="text-[11px] font-bold">Open</span>
                    </button>
                  )}

                  {missedCallsTotal > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowNotifications(false);
                        setActiveTab('calls');
                      }}
                      className="w-full flex items-center justify-between p-2.5 rounded-xl bg-[var(--mrs-error-bg)] text-[var(--mrs-error-text)] hover:opacity-90 transition"
                    >
                      <div className="flex items-center gap-2">
                        <Phone className="h-4 w-4" />
                        <span className="font-medium">
                          {missedCallsTotal} missed {missedCallsTotal === 1 ? 'call' : 'calls'}
                        </span>
                      </div>
                      <span className="text-[11px] font-bold">View</span>
                    </button>
                  )}

                  {totalAlerts === 0 && (
                    <div className="p-3 text-center rounded-xl bg-[var(--mrs-secondary-panel)] border border-[var(--mrs-border)]">
                      <CheckCircle2 className="h-5 w-5 text-[var(--mrs-success)] mx-auto mb-1" />
                      <p className="font-semibold text-[var(--mrs-text)]">All caught up</p>
                      <p className="text-[11px] text-[var(--mrs-text-secondary)] mt-0.5">
                        No unread messages or missed calls.
                      </p>
                    </div>
                  )}

                  <div className="p-2.5 rounded-xl bg-[var(--mrs-secondary-panel)] border border-[var(--mrs-border)] space-y-1">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--mrs-text)]">
                      <Shield className="h-3.5 w-3.5 text-[#2563EB]" />
                      <span>Device Key Protection</span>
                    </div>
                    <p className="text-[10px] text-[var(--mrs-text-secondary)] leading-tight">
                      ECDH P-256 + AES-256-GCM encryption keys remain stored locally on this device.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>

          <PWAInstallButton />

          {/* Light / Dark Mode Toggle */}
          {setTheme && (
            <button
              type="button"
              onClick={() => setTheme(isDarkEffective ? 'light' : 'dark')}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--mrs-border)] bg-[var(--mrs-secondary-panel)] text-[var(--mrs-text-secondary)] hover:bg-[var(--mrs-hover)] hover:text-[var(--mrs-text)] transition"
              title={`Switch to ${isDarkEffective ? 'Light' : 'Dark'} Mode`}
              aria-label={`Switch to ${isDarkEffective ? 'Light' : 'Dark'} Mode`}
            >
              {isDarkEffective ? (
                <Sun className="h-4 w-4 text-[var(--mrs-warning)]" />
              ) : (
                <Moon className="h-4 w-4 text-[#2563EB]" />
              )}
            </button>
          )}

          {/* Current Identity Pill */}
          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className="hidden items-center gap-2 rounded-xl border border-[var(--mrs-border)] bg-[var(--mrs-secondary-panel)] px-2.5 py-1 lg:flex hover:border-[var(--mrs-border-strong)] hover:bg-[var(--mrs-hover)] transition text-left"
            title="Open Account & Security Settings"
          >
            <div className="h-2 w-2 rounded-full bg-[var(--mrs-online)]" />
            <div className="text-left">
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-xs font-bold text-[var(--mrs-text)]">
                  {currentUser.mrsId}
                </span>
                {currentUser.secretCode && (
                  <span
                    className="rounded border border-[var(--mrs-border-strong)] bg-[var(--mrs-selected)] px-1.5 py-0.5 text-[9px] font-mono font-bold text-[var(--mrs-selected-text)]"
                    title={`Your Unique Secret Code: ${currentUser.secretCode}`}
                  >
                    {currentUser.secretCode}
                  </span>
                )}
              </div>
              <p className="font-mono text-[9px] text-[var(--mrs-text-muted)]">
                FP: {currentUser.keyFingerprint?.slice(0, 11)}...
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--mrs-border)] bg-[var(--mrs-secondary-panel)] text-[var(--mrs-text-secondary)] hover:border-[var(--mrs-danger)]/40 hover:bg-[var(--mrs-error-bg)] hover:text-[var(--mrs-error-text)] transition"
            title="Sign Out"
            aria-label="Sign Out"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>

      {showPanicModal && onPanicWipe && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-[var(--mrs-danger)]/50 bg-[var(--mrs-surface)] p-5 shadow-2xl space-y-3">
            <div className="flex items-center gap-2 text-[var(--mrs-danger)] font-bold text-sm">
              <ShieldAlert className="h-5 w-5 shrink-0" />
              <span>{t('panicWipeTitle')}</span>
            </div>
            <p className="text-xs text-[var(--mrs-text-secondary)] leading-relaxed">
              {t('panicWipeDesc')}
            </p>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                disabled={isWiping}
                onClick={() => setShowPanicModal(false)}
                className="flex-1 rounded-xl border border-[var(--mrs-border)] py-2 text-xs font-semibold text-[var(--mrs-text)] hover:bg-[var(--mrs-hover)] transition"
              >
                {t('cancel')}
              </button>
              <button
                type="button"
                disabled={isWiping}
                onClick={async () => {
                  setIsWiping(true);
                  try {
                    await onPanicWipe();
                  } finally {
                    setIsWiping(false);
                    setShowPanicModal(false);
                  }
                }}
                className="flex-1 rounded-xl bg-[var(--mrs-danger)] py-2 text-xs font-bold text-white hover:opacity-90 transition disabled:opacity-50"
              >
                {isWiping ? 'Wiping...' : t('panicWipeConfirm')}
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
};
