import { useEffect, useState } from 'react';

export type SupportedLanguage = 'en' | 'bn';

const LANG_STORAGE_KEY = 'mrs_ui_language_v1';
const LANG_CHANGE_EVENT = 'mrs-language-changed';

export const translations: Record<SupportedLanguage, Record<string, string>> = {
  en: {
    appName: 'M R S',
    tagline: 'Only you and your friend can read this.',
    chats: 'Chats',
    status: 'Status',
    calls: 'Calls',
    settings: 'Settings',
    admin: 'Admin',
    help: 'Help',
    lockApp: 'Lock App',
    panicWipeTitle: 'Emergency Panic Wipe',
    panicWipeDesc: 'Instantly destroys all local E2EE keys in IndexedDB, clears encrypted queues, and resets local data on this device.',
    panicWipeConfirm: 'Wipe Everything Now',
    cancel: 'Cancel',
    unlockTitle: 'Vault Locked',
    unlockSubtitle: 'Enter your 6-digit security PIN to decrypt local session access',
    biometricUnlock: 'Unlock with Biometrics',
    calculatorTitle: 'Calculator',
    calculatorHint: 'Enter secret code and press = to unlock',
    focusBlurHint: 'Protected — Window lost focus. Click anywhere to resume. (Note: browsers cannot fully block OS screenshots.)',
    keyChangedBanner: 'Security Warning: This contact’s encryption key changed!',
    keyChangedSub: 'Verify their Safety Number in person before sharing sensitive info.',
    verifySafetyNumber: 'Verify Safety Number',
    trustNewKey: 'Trust New Key',
    viewOnceLabel: 'View-Once Media',
    viewOnceOpened: 'Opened — content cleared from view',
    offlineQueueBanner: 'queued encrypted message(s) — will send automatically when back online',
    diagnosticsTitle: 'Engine Health & Crypto Diagnostics',
    runDiagnostics: 'Run Live Self-Check',
    honestLimitsTitle: 'Honest Security Limits',
    backupTitle: 'Encrypted Local Backup',
    exportBackup: 'Export Encrypted Backup (.mrsbackup)',
    importBackup: 'Restore From Encrypted Backup',
    languageLabel: 'Language',
  },
  bn: {
    appName: 'এম আর এস',
    tagline: 'শুধু আপনি এবং আপনার বন্ধু এটি পড়তে পারবেন।',
    chats: 'চ্যাট',
    status: 'স্ট্যাটাস',
    calls: 'কল',
    settings: 'সেটিংস',
    admin: 'অ্যাডমিন',
    help: 'সাহায্য',
    lockApp: 'অ্যাপ লক',
    panicWipeTitle: 'জরুরি প্যানিক ওয়াইপ',
    panicWipeDesc: 'এই ডিভাইসের IndexedDB থেকে সমস্ত E2EE কী, অফলাইন কিউ এবং লোকাল ডেটা তৎক্ষণাৎ মুছে ফেলা হবে।',
    panicWipeConfirm: 'সব কিছু মুছে ফেলুন',
    cancel: 'বাতিল',
    unlockTitle: 'ভল্ট লক করা আছে',
    unlockSubtitle: 'সেশন আনলক করতে আপনার ৬ সংখ্যার সিকিউরিটি পিন লিখুন',
    biometricUnlock: 'বায়োমেট্রিক দিয়ে আনলক করুন',
    calculatorTitle: 'ক্যালকুলেটর',
    calculatorHint: 'আনলক করতে গোপন কোড লিখে = চাপুন',
    focusBlurHint: 'সুরক্ষিত — ট্যাব ফোকাস হারিয়েছে। ফিরে আসতে ক্লিক করুন। (মনে রাখবেন: ব্রাউজার পুরোপুরি স্ক্রিনশট ব্লক করতে পারে না।)',
    keyChangedBanner: 'নিরাপত্তা সতর্কতা: এই কন্টাক্টের এনক্রিপশন কী পরিবর্তিত হয়েছে!',
    keyChangedSub: 'গুরুত্বপূর্ণ তথ্য পাঠানোর আগে তাদের সেফটি নম্বর যাচাই করুন।',
    verifySafetyNumber: 'সেফটি নম্বর যাচাই করুন',
    trustNewKey: 'নতুন কী বিশ্বাস করুন',
    viewOnceLabel: 'একবার দেখার মিডিয়া',
    viewOnceOpened: 'খোলা হয়েছে — কনটেন্ট লুকানো হয়েছে',
    offlineQueueBanner: 'টি এনক্রিপ্টেড মেসেজ কিউতে আছে — অনলাইনে ফিরলেই পাঠানো হবে',
    diagnosticsTitle: 'ইঞ্জিন স্বাস্থ্য ও ক্রিপ্টো ডায়াগনস্টিকস',
    runDiagnostics: 'লাইভ সেলফ-চেক চালান',
    honestLimitsTitle: 'সৎ নিরাপত্তা সীমাবদ্ধতা',
    backupTitle: 'এনক্রিপ্টেড লোকাল ব্যাকআপ',
    exportBackup: 'এনক্রিপ্টেড ব্যাকআপ এক্সপোর্ট করুন',
    importBackup: 'ব্যাকআপ থেকে পুনরুদ্ধার করুন',
    languageLabel: 'ভাষা (Language)',
  },
};

export function getLanguage(): SupportedLanguage {
  if (typeof localStorage === 'undefined') return 'en';
  const stored = localStorage.getItem(LANG_STORAGE_KEY);
  return stored === 'bn' ? 'bn' : 'en';
}

export function setLanguage(lang: SupportedLanguage): void {
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(LANG_STORAGE_KEY, lang);
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(LANG_CHANGE_EVENT, { detail: lang }));
  }
}

export function useI18n() {
  const [lang, setLangState] = useState<SupportedLanguage>(getLanguage);

  useEffect(() => {
    const handler = () => setLangState(getLanguage());
    window.addEventListener(LANG_CHANGE_EVENT, handler);
    return () => window.removeEventListener(LANG_CHANGE_EVENT, handler);
  }, []);

  const t = (key: string): string => {
    return translations[lang]?.[key] || translations.en[key] || key;
  };

  return {
    lang,
    setLanguage,
    t,
  };
}
