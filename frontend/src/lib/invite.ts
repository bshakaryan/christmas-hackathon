import { apiRequest } from './api';

interface AppConfig {
  botUsername: string | null;
  miniAppShortName: string | null;
  demoLogin: boolean;
}

let cached: Promise<AppConfig> | null = null;
let snapshot: AppConfig | null = null;

function loadConfig() {
  if (!cached) {
    cached = apiRequest<AppConfig>('/config')
      .then((cfg) => {
        if (cfg.botUsername) {
          snapshot = cfg;
        } else {
          cached = null;
        }
        return cfg;
      })
      .catch(() => {
        cached = null;
        return { botUsername: null, miniAppShortName: null, demoLogin: false };
      });
  }
  return cached;
}

if (typeof window !== 'undefined') {
  void loadConfig();
}

function formatInviteUrl(cfg: AppConfig, code: string) {
  if (cfg.botUsername && cfg.miniAppShortName) {
    return `https://t.me/${cfg.botUsername}/${cfg.miniAppShortName}?startapp=join_${code}`;
  }
  if (cfg.botUsername) {
    return `https://t.me/${cfg.botUsername}?startapp=join_${code}`;
  }
  return `${window.location.origin}/?join=${code}`;
}

export function inviteLinkSync(code: string): string | null {
  return snapshot ? formatInviteUrl(snapshot, code) : null;
}

// Ссылка-приглашение в группу: сразу открывает Telegram Mini App с параметром startapp=join_CODE
export async function inviteLink(code: string) {
  const cfg = await loadConfig();
  return formatInviteUrl(cfg, code);
}

export function appConfig() {
  return loadConfig();
}

export async function botLink() {
  const { botUsername } = await loadConfig();
  return botUsername ? `https://t.me/${botUsername}` : window.location.origin;
}
