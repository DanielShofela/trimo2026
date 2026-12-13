import { useCallback, useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export type PwaDeviceOS = 'ios' | 'android' | 'desktop';
export type PwaBrowserKind = 'safari' | 'chrome' | 'edge' | 'firefox' | 'samsung' | 'other';

interface PwaStoreState {
  deferredPrompt: BeforeInstallPromptEvent | null;
  isInstalled: boolean;
  bannerDismissed: boolean;
}

const BANNER_DISMISS_KEY = 'trimo_pwa_banner_dismissed_until';
const BANNER_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;

function readStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    window.matchMedia('(display-mode: minimal-ui)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function readBannerDismissed(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem(BANNER_DISMISS_KEY);
    if (!raw) return false;
    const until = Number(raw);
    if (Number.isFinite(until) && until > Date.now()) {
      return true;
    }
    window.localStorage.removeItem(BANNER_DISMISS_KEY);
    return false;
  } catch {
    return false;
  }
}

export function detectPwaPlatform(): { os: PwaDeviceOS; browser: PwaBrowserKind } {
  if (typeof window === 'undefined') {
    return { os: 'desktop', browser: 'other' };
  }
  const ua = window.navigator.userAgent.toLowerCase();
  const isIpadTouch =
    /macintosh/.test(ua) &&
    typeof window.navigator.maxTouchPoints === 'number' &&
    window.navigator.maxTouchPoints > 1;
  const os: PwaDeviceOS =
    /iphone|ipad|ipod/.test(ua) || isIpadTouch
      ? 'ios'
      : /android/.test(ua)
        ? 'android'
        : 'desktop';

  let browser: PwaBrowserKind = 'other';
  if (/samsungbrowser/.test(ua)) browser = 'samsung';
  else if (/edg\//.test(ua) || /edgios/.test(ua) || /edga/.test(ua)) browser = 'edge';
  else if (/firefox|fxios/.test(ua)) browser = 'firefox';
  else if (/chrome|crios/.test(ua) && !/edg/.test(ua)) browser = 'chrome';
  else if (/safari/.test(ua) && !/chrome|crios|android/.test(ua)) browser = 'safari';

  return { os, browser };
}

const initialEarlyPrompt =
  typeof window !== 'undefined'
    ? ((window as unknown as { __trimoInstallPrompt?: BeforeInstallPromptEvent | null })
        .__trimoInstallPrompt ?? null)
    : null;

const store: PwaStoreState = {
  deferredPrompt: initialEarlyPrompt,
  isInstalled: readStandaloneMode(),
  bannerDismissed: readBannerDismissed(),
};

const listeners = new Set<() => void>();
let globalListenersAttached = false;

function notify() {
  listeners.forEach((fn) => fn());
}

function attachGlobalPwaListeners() {
  if (globalListenersAttached || typeof window === 'undefined') return;
  globalListenersAttached = true;

  const win = window as unknown as { __trimoInstallPrompt?: BeforeInstallPromptEvent | null };
  if (win.__trimoInstallPrompt && !store.deferredPrompt) {
    store.deferredPrompt = win.__trimoInstallPrompt;
  }

  const handleBeforeInstallPrompt = (e: Event) => {
    e.preventDefault();
    store.deferredPrompt = e as BeforeInstallPromptEvent;
    win.__trimoInstallPrompt = store.deferredPrompt;
    notify();
  };

  const handleAppInstalled = () => {
    store.isInstalled = true;
    store.deferredPrompt = null;
    win.__trimoInstallPrompt = null;
    notify();
  };

  window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
  window.addEventListener('appinstalled', handleAppInstalled);

  const mq = window.matchMedia('(display-mode: standalone)');
  const onDisplayModeChange = () => {
    const standalone = readStandaloneMode();
    if (standalone !== store.isInstalled) {
      store.isInstalled = standalone;
      if (standalone) {
        store.deferredPrompt = null;
      }
      notify();
    }
  };
  if (typeof mq.addEventListener === 'function') {
    mq.addEventListener('change', onDisplayModeChange);
  }
}

attachGlobalPwaListeners();

export function usePWAInstall() {
  const [snapshot, setSnapshot] = useState<PwaStoreState>({ ...store });
  const [{ os, browser }] = useState(() => detectPwaPlatform());

  useEffect(() => {
    attachGlobalPwaListeners();
    const sync = () => setSnapshot({ ...store });
    listeners.add(sync);
    sync();
    return () => {
      listeners.delete(sync);
    };
  }, []);

  const install = useCallback(async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    const promptEvent = store.deferredPrompt;
    if (!promptEvent) return 'unavailable';
    try {
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      const win = window as unknown as { __trimoInstallPrompt?: BeforeInstallPromptEvent | null };
      store.deferredPrompt = null;
      win.__trimoInstallPrompt = null;
      if (outcome === 'accepted') {
        store.isInstalled = true;
        notify();
        return 'accepted';
      }
      notify();
      return 'dismissed';
    } catch {
      return 'unavailable';
    }
  }, []);

  const dismissBanner = useCallback(() => {
    store.bannerDismissed = true;
    try {
      window.localStorage.setItem(BANNER_DISMISS_KEY, String(Date.now() + BANNER_COOLDOWN_MS));
    } catch {
      // Ignore storage failures
    }
    notify();
  }, []);

  return {
    isInstallable: Boolean(snapshot.deferredPrompt),
    isInstalled: snapshot.isInstalled,
    isIOS: os === 'ios',
    deviceOS: os,
    browserKind: browser,
    isBannerDismissed: snapshot.bannerDismissed,
    install,
    dismissBanner,
  };
}
