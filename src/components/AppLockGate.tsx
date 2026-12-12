import React, { useEffect, useState } from 'react';
import {
  Lock,
  Fingerprint,
  Delete,
  AlertTriangle,
  ShieldAlert,
  Calculator as CalcIcon,
} from 'lucide-react';
import {
  loadVaultConfig,
  verifySixDigitPin,
  verifyBiometricUnlock,
  VaultConfigState,
} from '../crypto/local-vault';
import { useI18n } from '../i18n/translations';

interface AppLockGateProps {
  onUnlocked: () => void;
  onPanicWipe: () => Promise<void>;
}

function evaluateSafeArithmetic(expr: string): string {
  const sanitized = expr.replace(/[^0-9+\-*/.]/g, '');
  if (!sanitized) return '0';
  const match = sanitized.match(/^(-?\d+(?:\.\d+)?)\s*([+\-*/])\s*(-?\d+(?:\.\d+)?)$/);
  if (!match) {
    const num = Number(sanitized);
    return Number.isFinite(num) ? String(num) : '0';
  }
  const a = parseFloat(match[1]);
  const op = match[2];
  const b = parseFloat(match[3]);
  let res = 0;
  if (op === '+') res = a + b;
  else if (op === '-') res = a - b;
  else if (op === '*') res = a * b;
  else if (op === '/') res = b === 0 ? 0 : a / b;
  return Number.isFinite(res) ? String(Number(res.toFixed(6))) : '0';
}

export const AppLockGate: React.FC<AppLockGateProps> = ({ onUnlocked, onPanicWipe }) => {
  const { t } = useI18n();
  const [config, setConfig] = useState<VaultConfigState>(() => loadVaultConfig());
  const [pin, setPin] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lockoutSec, setLockoutSec] = useState<number>(0);
  const [isVerifying, setIsVerifying] = useState(false);

  // Calculator disguise state
  const [calcDisplay, setCalcDisplay] = useState('0');
  const [disguiseRevealed, setDisguiseRevealed] = useState(false);
  const [showPanicModal, setShowPanicModal] = useState(false);
  const [tapTimestamps, setTapTimestamps] = useState<number[]>([]);

  useEffect(() => {
    const refreshLockout = () => {
      const cfg = loadVaultConfig();
      setConfig(cfg);
      const remaining = Math.max(0, Math.ceil((cfg.lockoutUntil - Date.now()) / 1000));
      setLockoutSec(remaining);
    };
    refreshLockout();
    const timer = window.setInterval(refreshLockout, 500);
    return () => window.clearInterval(timer);
  }, []);

  const submitPin = async (candidate: string) => {
    if (candidate.length !== 6 || isVerifying || lockoutSec > 0) return;
    setIsVerifying(true);
    setErrorMsg(null);
    try {
      const result = await verifySixDigitPin(candidate);
      if (result.shouldWipe) {
        await onPanicWipe();
        return;
      }
      if (result.success) {
        setPin('');
        onUnlocked();
        return;
      }
      setPin('');
      setConfig(loadVaultConfig());
      if (result.lockoutRemainingMs > 0) {
        const secs = Math.ceil(result.lockoutRemainingMs / 1000);
        setLockoutSec(secs);
        setErrorMsg(`Too many incorrect attempts. Locked for ${secs}s.`);
      } else {
        setErrorMsg(
          result.failedAttempts >= 8 && config.wipeOnTenFailures
            ? `Incorrect PIN (${result.failedAttempts}/10 before automatic wipe)`
            : `Incorrect PIN (attempt ${result.failedAttempts})`
        );
      }
    } finally {
      setIsVerifying(false);
    }
  };

  const appendDigit = (digit: string) => {
    if (lockoutSec > 0 || isVerifying) return;
    if (pin.length >= 6) return;
    const next = pin + digit;
    setPin(next);
    if (next.length === 6) {
      void submitPin(next);
    }
  };

  const handleBiometric = async () => {
    setErrorMsg(null);
    try {
      const ok = await verifyBiometricUnlock();
      if (ok) {
        onUnlocked();
      } else {
        setErrorMsg('Biometric verification did not succeed.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Biometric prompt was cancelled.');
    }
  };

  const handleLogoTap = () => {
    const now = Date.now();
    const recent = [...tapTimestamps.filter((ts) => now - ts < 1200), now];
    if (recent.length >= 3) {
      setTapTimestamps([]);
      setShowPanicModal(true);
    } else {
      setTapTimestamps(recent);
    }
  };

  const handleCalcPress = async (val: string) => {
    if (val === 'C') {
      setCalcDisplay('0');
      return;
    }
    if (val === '=') {
      const clean = calcDisplay.trim();
      if (clean === config.disguiseSecretCode) {
        if (config.pinEnabled) {
          const res = await verifySixDigitPin(clean);
          if (res.success) {
            onUnlocked();
            return;
          }
          setDisguiseRevealed(true);
          setCalcDisplay('0');
          return;
        }
        onUnlocked();
        return;
      }
      setCalcDisplay(evaluateSafeArithmetic(clean));
      return;
    }
    setCalcDisplay((prev) => (prev === '0' && /[0-9.]/.test(val) ? val : prev + val));
  };

  if (config.disguiseMode === 'calculator' && !disguiseRevealed) {
    const calcButtons = ['7', '8', '9', '/', '4', '5', '6', '*', '1', '2', '3', '-', 'C', '0', '.', '+', '='];
    return (
      <div
        className="fixed inset-0 z-50 flex flex-col items-center justify-center p-4"
        style={{ backgroundColor: 'var(--mrs-background)', color: 'var(--mrs-text)' }}
      >
        <div
          className="w-full max-w-xs rounded-2xl border p-5 shadow-2xl space-y-4"
          style={{ backgroundColor: 'var(--mrs-surface)', borderColor: 'var(--mrs-border-strong)' }}
        >
          <button
            type="button"
            onClick={handleLogoTap}
            className="flex w-full items-center justify-between text-left"
          >
            <span className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--mrs-text-secondary)]">
              <CalcIcon className="h-4 w-4 text-[var(--mrs-primary)]" />
              {t('calculatorTitle')}
            </span>
            <span className="text-[10px] text-[var(--mrs-text-muted)]">STD</span>
          </button>

          <div
            className="rounded-xl border px-4 py-4 text-right font-mono text-2xl font-bold tracking-wider overflow-x-auto"
            style={{ backgroundColor: 'var(--mrs-secondary-panel)', borderColor: 'var(--mrs-border)' }}
          >
            {calcDisplay}
          </div>

          <div className="grid grid-cols-4 gap-2">
            {calcButtons.map((btn) => (
              <button
                key={btn}
                type="button"
                onClick={() => void handleCalcPress(btn)}
                className={`h-12 rounded-xl font-mono text-base font-bold transition ${
                  btn === '='
                    ? 'col-span-4 bg-[var(--mrs-primary)] text-white hover:opacity-90'
                    : btn === 'C'
                    ? 'bg-[var(--mrs-error-bg)] text-[var(--mrs-error-text)] hover:opacity-90'
                    : 'border border-[var(--mrs-border)] bg-[var(--mrs-secondary-panel)] text-[var(--mrs-text)] hover:bg-[var(--mrs-hover)]'
                }`}
              >
                {btn === '*' ? '×' : btn === '/' ? '÷' : btn}
              </button>
            ))}
          </div>

          <p className="text-center text-[10px] text-[var(--mrs-text-muted)]">
            {t('calculatorHint')}
          </p>
        </div>

        {showPanicModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
            <div className="w-full max-w-sm rounded-2xl border border-[var(--mrs-danger)]/50 bg-[var(--mrs-surface)] p-5 space-y-3">
              <div className="flex items-center gap-2 text-[var(--mrs-danger)] font-bold text-sm">
                <ShieldAlert className="h-5 w-5" />
                <span>{t('panicWipeTitle')}</span>
              </div>
              <p className="text-xs text-[var(--mrs-text-secondary)]">{t('panicWipeDesc')}</p>
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPanicModal(false)}
                  className="flex-1 rounded-xl border border-[var(--mrs-border)] py-2 text-xs font-semibold"
                >
                  {t('cancel')}
                </button>
                <button
                  type="button"
                  onClick={() => void onPanicWipe()}
                  className="flex-1 rounded-xl bg-[var(--mrs-danger)] py-2 text-xs font-bold text-white"
                >
                  {t('panicWipeConfirm')}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center p-4"
      style={{ backgroundColor: 'var(--mrs-background)', color: 'var(--mrs-text)' }}
    >
      <div
        className="w-full max-w-sm rounded-2xl border p-6 shadow-2xl space-y-5"
        style={{ backgroundColor: 'var(--mrs-surface)', borderColor: 'var(--mrs-border-strong)' }}
      >
        <div className="flex flex-col items-center text-center space-y-2">
          <button
            type="button"
            onClick={handleLogoTap}
            title="M R S Vault"
            className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--mrs-border-strong)] bg-[var(--mrs-selected)] text-[var(--mrs-primary)]"
          >
            <Lock className="h-7 w-7" />
          </button>
          <h2 className="font-mono text-base font-extrabold tracking-widest uppercase">
            {t('unlockTitle')}
          </h2>
          <p className="text-xs text-[var(--mrs-text-secondary)]">{t('unlockSubtitle')}</p>
        </div>

        {/* 6-digit indicator dots */}
        <div className="flex justify-center gap-3 py-1">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className={`h-3.5 w-3.5 rounded-full border transition ${
                i < pin.length
                  ? 'border-[var(--mrs-primary)] bg-[var(--mrs-primary)] scale-110'
                  : 'border-[var(--mrs-border-strong)] bg-transparent'
              }`}
            />
          ))}
        </div>

        {lockoutSec > 0 && (
          <div className="flex items-center gap-2 rounded-xl border border-[var(--mrs-danger)]/40 bg-[var(--mrs-error-bg)] px-3 py-2 text-xs font-semibold text-[var(--mrs-error-text)]">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>PIN brute-force lockout active: wait {lockoutSec}s</span>
          </div>
        )}

        {errorMsg && lockoutSec === 0 && (
          <div className="flex items-center gap-2 rounded-xl border border-[var(--mrs-warning)]/40 bg-[var(--mrs-warning-bg)] px-3 py-2 text-xs font-semibold text-[var(--mrs-warning-text)]">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Numeric keypad */}
        <div className="grid grid-cols-3 gap-2.5">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
            <button
              key={digit}
              type="button"
              disabled={lockoutSec > 0 || isVerifying}
              onClick={() => appendDigit(digit)}
              className="h-12 rounded-xl border border-[var(--mrs-border)] bg-[var(--mrs-secondary-panel)] font-mono text-lg font-bold hover:bg-[var(--mrs-hover)] disabled:opacity-40 transition"
            >
              {digit}
            </button>
          ))}

          {config.biometricEnabled ? (
            <button
              type="button"
              onClick={() => void handleBiometric()}
              title={t('biometricUnlock')}
              className="h-12 flex items-center justify-center rounded-xl border border-[var(--mrs-border)] bg-[var(--mrs-selected)] text-[var(--mrs-primary)] hover:opacity-90 transition"
            >
              <Fingerprint className="h-5 w-5" />
            </button>
          ) : (
            <div />
          )}

          <button
            type="button"
            disabled={lockoutSec > 0 || isVerifying}
            onClick={() => appendDigit('0')}
            className="h-12 rounded-xl border border-[var(--mrs-border)] bg-[var(--mrs-secondary-panel)] font-mono text-lg font-bold hover:bg-[var(--mrs-hover)] disabled:opacity-40 transition"
          >
            0
          </button>

          <button
            type="button"
            disabled={pin.length === 0 || isVerifying}
            onClick={() => setPin((prev) => prev.slice(0, -1))}
            aria-label="Backspace"
            className="h-12 flex items-center justify-center rounded-xl border border-[var(--mrs-border)] bg-[var(--mrs-secondary-panel)] text-[var(--mrs-text-secondary)] hover:bg-[var(--mrs-hover)] disabled:opacity-40 transition"
          >
            <Delete className="h-5 w-5" />
          </button>
        </div>

        <p className="text-center text-[10px] text-[var(--mrs-text-muted)]">
          Triple-tap the lock icon for emergency local Panic Wipe.
        </p>
      </div>

      {showPanicModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-[var(--mrs-danger)]/50 bg-[var(--mrs-surface)] p-5 space-y-3">
            <div className="flex items-center gap-2 text-[var(--mrs-danger)] font-bold text-sm">
              <ShieldAlert className="h-5 w-5" />
              <span>{t('panicWipeTitle')}</span>
            </div>
            <p className="text-xs text-[var(--mrs-text-secondary)]">{t('panicWipeDesc')}</p>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowPanicModal(false)}
                className="flex-1 rounded-xl border border-[var(--mrs-border)] py-2 text-xs font-semibold"
              >
                {t('cancel')}
              </button>
              <button
                type="button"
                onClick={() => void onPanicWipe()}
                className="flex-1 rounded-xl bg-[var(--mrs-danger)] py-2 text-xs font-bold text-white"
              >
                {t('panicWipeConfirm')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
