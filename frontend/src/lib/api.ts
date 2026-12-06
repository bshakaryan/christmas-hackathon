const TOKEN_KEY = 'secret_santa_token';
const LANG_KEY = 'secret_santa_lang';

function currentLang(): 'ru' | 'en' | 'kk' {
  try {
    const v = localStorage.getItem(LANG_KEY);
    if (v === 'en' || v === 'kk') return v;
  } catch {
    // ignore storage errors
  }
  return 'ru';
}

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const lang = currentLang();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Lang': lang,
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`/api${path}`, { ...options, headers });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    const fallback =
      lang === 'en'
        ? `Request error (${res.status})`
        : lang === 'kk'
          ? `Сұрау қатесі (${res.status})`
          : `Ошибка запроса (${res.status})`;
    throw new Error(data.error || fallback);
  }
  return data;
}
