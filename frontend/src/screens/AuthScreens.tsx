import React, { useEffect, useRef, useState } from 'react';
import { ImageCropSheet } from '../components/ImageCropSheet';
import { AppHeader, OutlinedInput } from '../components/UiKit';
import { apiRequest, setStoredToken } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { appConfig, botLink, inviteLink } from '../lib/invite';
import { getTelegramWebApp, triggerHaptic } from '../lib/telegram';
import type { User } from '../types';

// Демо-участники из backend/src/seed.ts. Кнопки видны, когда сервер разрешает
// тестовый вход (локально всегда, на проде — только с ALLOW_DEV_AUTH=true).
const DEMO_LOGINS = [
  { telegramId: '900001', name: 'Алина (организатор)' },
  { telegramId: '900002', name: 'Кирилл' },
  { telegramId: '900003', name: 'Диана' },
  { telegramId: '900004', name: 'Тимур' },
];

interface SignInScreenProps {
  onAuthenticated: (user: User) => void;
}

export function SignInScreen({ onAuthenticated }: SignInScreenProps) {
  const { t, tf } = useI18n();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const tg = getTelegramWebApp();
  const hasTelegramInitData = Boolean(tg?.initData);
  const isLocalhost =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
  const inBrowser = !hasTelegramInitData;

  const [demoLogin, setDemoLogin] = useState(isLocalhost);
  const [telegramUrl, setTelegramUrl] = useState('');

  // В обычном браузере подписи Telegram нет — ведём человека в бота,
  // а если он пришёл по приглашению, сразу с кодом группы
  useEffect(() => {
    if (!inBrowser) return;
    const joinCode = new URLSearchParams(window.location.search).get('join');
    void (joinCode ? inviteLink(joinCode) : botLink()).then((url) => {
      if (url.startsWith('https://t.me/')) setTelegramUrl(url);
    });
    void appConfig().then((cfg) => {
      if (cfg.demoLogin) setDemoLogin(true);
    });
  }, [inBrowser]);

  async function signInAsDemo(telegramId: string, name: string) {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<{ token: string; user: User }>('/auth/telegram', {
        method: 'POST',
        body: JSON.stringify({ devUser: { telegramId, name } }),
      });
      setStoredToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function handleTelegramSignIn() {
    triggerHaptic('medium');
    setError('');

    if (hasTelegramInitData && tg) {
      setLoading(true);
      try {
        const res = await apiRequest<{ token: string; user: User }>('/auth/telegram', {
          method: 'POST',
          body: JSON.stringify({ initData: tg.initData }),
        });
        setStoredToken(res.token);
        onAuthenticated(res.user);
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setLoading(false);
      }
      return;
    }

    if (demoLogin) {
      setLoading(true);
      try {
        const res = await apiRequest<{ token: string; user: User }>('/auth/telegram', {
          method: 'POST',
          body: JSON.stringify({
            devUser: {
              telegramId: '100001',
              name: 'Telegram User',
            },
          }),
        });
        setStoredToken(res.token);
        onAuthenticated(res.user);
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setLoading(false);
      }
      return;
    }

    setError(t('authOnlyTg'));
  }

  return (
    <div className="tg-app-shell">
      <AppHeader title="Secret Santa" />

      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '24px 32px 48px',
          overflowY: 'auto',
          gap: 24,
          textAlign: 'center',
        }}
      >
        <img
          src="/assets/figma/fstik_santa.png"
          alt="Secret Santa"
          style={{ width: 152, height: 152, objectFit: 'contain' }}
        />

        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <h2
            style={{
              margin: 0,
              fontSize: 20,
              fontWeight: 600,
              lineHeight: '25px',
              letterSpacing: '-0.45px',
            }}
          >
            Secret Santa
          </h2>
          <p
            style={{
              margin: 0,
              fontSize: 17,
              lineHeight: '22px',
              letterSpacing: '-0.4px',
              color: 'var(--hint_color)',
            }}
          >
            {t('authTagline')}
          </p>
          <p style={{ margin: '6px 0 0', fontSize: 14, color: 'var(--xmas-red, #e2342b)', fontWeight: 600 }}>
            {t('authNoSignup')}
          </p>
        </div>

        {error && (
          <p style={{ margin: 0, color: 'var(--festive-red)', fontSize: 14 }}>{error}</p>
        )}

        {inBrowser && !demoLogin ? (
          <div className="open-in-tg">
            <p className="open-in-tg-title">{t('authOpenInTg')}</p>
            <p className="open-in-tg-text">{t('authOpenInTgHint')}</p>
            {telegramUrl ? (
              <a className="tg-button-ios open-in-tg-btn" href={telegramUrl} target="_blank" rel="noreferrer">
                {t('authOpenInTgBtn')}
              </a>
            ) : (
              <p className="open-in-tg-text">{t('authNoBot')}</p>
            )}
          </div>
        ) : (
          <button
            type="button"
            className="tg-button-ios"
            disabled={loading}
            onClick={handleTelegramSignIn}
          >
            {loading ? t('authSigningIn') : t('authSignIn')}
          </button>
        )}

        {demoLogin && inBrowser && (
          <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span style={{ fontSize: 13, color: 'var(--hint_color)' }}>{t('authDemo')}</span>
            {DEMO_LOGINS.map((demo) => (
              <button
                key={demo.telegramId}
                type="button"
                className="tg-button-ios secondary"
                style={{ height: 42, fontSize: 15 }}
                disabled={loading}
                onClick={() => void signInAsDemo(demo.telegramId, demo.name)}
              >
                {tf('authDemoAs', { name: demo.name })}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

interface ProfileSetupScreenProps {
  user: User;
  onComplete: (user: User) => void;
}

const PRESET_AVATARS = [
  '/assets/figma/dino_avatar.png',
  '/assets/figma/fstik_santa.png',
];

export function ProfileSetupScreen({ user, onComplete }: ProfileSetupScreenProps) {
  const { t } = useI18n();
  const [name, setName] = useState(user.name === 'Santa Guest' ? '' : user.name);
  const [avatarUrl, setAvatarUrl] = useState(user.avatarUrl || '/assets/figma/dino_avatar.png');
  const [pendingAvatarFile, setPendingAvatarFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setPendingAvatarFile(file);
  }

  async function handleContinue(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError(t('setupNameRequired'));
      return;
    }
    triggerHaptic('medium');
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<{ user: User }>('/auth/me', {
        method: 'PATCH',
        body: JSON.stringify({
          name: trimmed,
          avatarUrl,
          isOnboarded: true,
        }),
      });
      onComplete(res.user);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="tg-app-shell">
      <AppHeader title={t('setupTitle')} />

      <form
        onSubmit={handleContinue}
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          padding: '36px 32px 40px',
          gap: 24,
        }}
      >
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          hidden
          onChange={handleFileChange}
        />

        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            fileRef.current?.click();
          }}
          style={{
            width: 163,
            height: 163,
            borderRadius: '999px',
            border: 'none',
            padding: 0,
            overflow: 'hidden',
            cursor: 'pointer',
            background: '#fff',
            boxShadow: '0 0 64px rgba(255, 255, 255, 0.7), 0 8px 24px rgba(0, 0, 0, 0.08)',
          }}
          title={t('setupHint')}
        >
          <img
            src={avatarUrl}
            alt="Avatar"
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
        </button>

        <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 4 }}>
          <h2
            style={{
              margin: 0,
              fontSize: 20,
              fontWeight: 600,
              lineHeight: '25px',
              letterSpacing: '-0.45px',
            }}
          >
            {t('setupHeading')}
          </h2>
          <p
            style={{
              margin: 0,
              fontSize: 17,
              lineHeight: '22px',
              letterSpacing: '-0.4px',
              color: 'var(--hint_color)',
            }}
          >
            {t('setupHint')}
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10 }}>
          {PRESET_AVATARS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => {
                triggerHaptic('select');
                setAvatarUrl(preset);
              }}
              style={{
                width: 44,
                height: 44,
                borderRadius: '999px',
                padding: 2,
                border:
                  avatarUrl === preset ? '2px solid var(--link_color)' : '1px solid rgba(0,0,0,0.1)',
                background: '#fff',
                cursor: 'pointer',
                overflow: 'hidden',
              }}
            >
              <img
                src={preset}
                alt="Preset"
                style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '999px' }}
              />
            </button>
          ))}
        </div>

        <div style={{ width: '100%' }}>
          <OutlinedInput
            label={t('setupNameLabel')}
            placeholder={t('setupNamePlaceholder')}
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </div>

        {error && <p style={{ margin: 0, color: 'var(--festive-red)', fontSize: 14 }}>{error}</p>}

        <button type="submit" className="tg-button-ios" disabled={loading}>
          {loading ? t('saving') : t('setupContinue')}
        </button>
      </form>

      <ImageCropSheet
        file={pendingAvatarFile}
        title={t('cropAvatarTitle')}
        aspect={1}
        shape="circle"
        outputWidth={400}
        onCancel={() => setPendingAvatarFile(null)}
        onConfirm={(croppedUrl) => {
          setAvatarUrl(croppedUrl);
          setPendingAvatarFile(null);
        }}
      />
    </div>
  );
}
