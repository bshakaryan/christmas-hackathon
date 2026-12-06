export interface TelegramWebApp {
  initData: string;
  initDataUnsafe?: {
    start_param?: string;
    user?: {
      id: number;
      first_name?: string;
      last_name?: string;
      username?: string;
      photo_url?: string;
    };
  };
  colorScheme?: 'light' | 'dark';
  platform?: string;
  isFullscreen?: boolean;
  ready(): void;
  expand(): void;
  requestFullscreen?(): void;
  disableVerticalSwipes?(): void;
  setHeaderColor?(color: string): void;
  setBackgroundColor?(color: string): void;
  close(): void;
  HapticFeedback?: {
    impactOccurred(style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft'): void;
    notificationOccurred(type: 'error' | 'success' | 'warning'): void;
    selectionChanged(): void;
  };
  openTelegramLink?(url: string): void;
  isVersionAtLeast?(version: string): boolean;
  shareMessage?(msgId: string, callback?: (sent: boolean) => void): void;
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebApp;
    };
  }
}

export function getTelegramWebApp(): TelegramWebApp | null {
  if (typeof window === 'undefined') return null;
  return window.Telegram?.WebApp ?? null;
}

export function initTelegramMiniApp(): { startParam: string | null } {
  const tg = getTelegramWebApp();
  if (tg) {
    tg.ready();
    tg.expand();
    if (typeof tg.disableVerticalSwipes === 'function') {
      try {
        tg.disableVerticalSwipes();
      } catch {
        // Ignore if unsupported by client version
      }
    }
    if (typeof tg.setHeaderColor === 'function') {
      try {
        tg.setHeaderColor('#ffffff');
      } catch {
        // Ignore if unsupported
      }
    }
    if (typeof tg.setBackgroundColor === 'function') {
      try {
        tg.setBackgroundColor('#f4f4f7');
      } catch {
        // Ignore if unsupported
      }
    }
    const isMobile =
      !tg.platform ||
      tg.platform === 'ios' ||
      tg.platform === 'android' ||
      tg.platform === 'android_x';
    if (isMobile && typeof tg.requestFullscreen === 'function' && !tg.isFullscreen) {
      try {
        tg.requestFullscreen();
      } catch {
        // Ignore if unsupported by client version
      }
    }
  }

  const urlParams = new URLSearchParams(window.location.search);
  const startParam =
    tg?.initDataUnsafe?.start_param ||
    urlParams.get('tgWebAppStartParam') ||
    urlParams.get('startapp') ||
    urlParams.get('join') ||
    null;

  return { startParam };
}

export function triggerHaptic(type: 'light' | 'medium' | 'success' | 'error' | 'select' = 'light') {
  const haptic = getTelegramWebApp()?.HapticFeedback;
  if (!haptic) return;
  if (type === 'success' || type === 'error') {
    haptic.notificationOccurred(type);
  } else if (type === 'select') {
    haptic.selectionChanged();
  } else {
    haptic.impactOccurred(type);
  }
}
