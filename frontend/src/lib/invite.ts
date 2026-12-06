import { apiRequest } from './api';

interface AppConfig {
  botUsername: string | null;
  miniAppShortName: string | null;
  demoLogin: boolean;
}

let cached: Promise<AppConfig> | null = null;

function loadConfig() {
  cached ??= apiRequest<AppConfig>('/config').catch(() => ({ botUsername: null, miniAppShortName: null, demoLogin: false }));
  return cached;
}

// Ссылка-приглашение в группу. Если у бота есть Mini App с коротким именем —
// открываем его сразу, иначе через /start у бота, а без бота — просто сайт с ?join=
export async function inviteLink(code: string) {
  const { botUsername, miniAppShortName } = await loadConfig();
  if (botUsername && miniAppShortName) return `https://t.me/${botUsername}/${miniAppShortName}?startapp=join_${code}`;
  if (botUsername) return `https://t.me/${botUsername}?start=join_${code}`;
  return `${window.location.origin}/?join=${code}`;
}

export function appConfig() {
  return loadConfig();
}

export async function botLink() {
  const { botUsername } = await loadConfig();
  return botUsername ? `https://t.me/${botUsername}` : window.location.origin;
}
