import React, { useRef, useState } from 'react';
import { AppHeader, OutlinedInput, resizeImageToDataUrl } from '../components/UiKit';
import { apiRequest, setStoredToken } from '../lib/api';
import { getTelegramWebApp, triggerHaptic } from '../lib/telegram';
import type { User } from '../types';

interface SignInScreenProps {
  onAuthenticated: (user: User) => void;
}

const DEMO_USERS = [
  { email: 'alina@santa.test', label: 'Алина (Орг)' },
  { email: 'kirill@santa.test', label: 'Кирилл' },
  { email: 'diana@santa.test', label: 'Диана' },
  { email: 'timur@santa.test', label: 'Тимур' },
];

export function SignInScreen({ onAuthenticated }: SignInScreenProps) {
  const [mode, setMode] = useState<'welcome' | 'credentials'>('welcome');
  const [isRegister, setIsRegister] = useState(true);
  const [name, setName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const tg = getTelegramWebApp();
  const hasTelegramInitData = Boolean(tg?.initData);

  async function handlePrimarySignIn() {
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

    // Outside Telegram client: open Email/Phone/Quick login smoothly
    setMode('credentials');
  }

  async function handleQuickTelegramDevSignIn() {
    triggerHaptic('medium');
    setError('');
    setLoading(true);
    try {
      const randomId = String(Math.floor(100000 + Math.random() * 900000));
      const res = await apiRequest<{ token: string; user: User }>('/auth/telegram', {
        method: 'POST',
        body: JSON.stringify({
          devUser: {
            telegramId: randomId,
            name: 'Santa Guest',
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
  }

  async function handleDemoAccountLogin(email: string) {
    triggerHaptic('medium');
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: User }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier: email, password: 'password123' }),
      });
      setStoredToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function handleCredentialsSubmit(e: React.FormEvent) {
    e.preventDefault();
    triggerHaptic('medium');
    setError('');
    setLoading(true);
    try {
      const endpoint = isRegister ? '/auth/register' : '/auth/login';
      const body = isRegister ? { identifier, password, name } : { identifier, password };
      const res = await apiRequest<{ token: string; user: User }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setStoredToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="tg-app-shell">
      <AppHeader title="Secret Santa" subtitle="bot" leftLabel="Cancel" />

      {mode === 'welcome' ? (
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px 32px 48px',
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
              Oops, first time?
            </p>
          </div>

          {error && (
            <p style={{ margin: 0, color: 'var(--festive-red)', fontSize: 14 }}>{error}</p>
          )}

          <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <button
              type="button"
              className="tg-button-ios"
              disabled={loading}
              onClick={handlePrimarySignIn}
            >
              {loading ? 'Signing In...' : 'Sign In'}
            </button>

            {!hasTelegramInitData && (
              <button
                type="button"
                className="tg-button-ios secondary"
                disabled={loading}
                onClick={handleQuickTelegramDevSignIn}
              >
                Быстрый вход (Demo Telegram)
              </button>
            )}

            {hasTelegramInitData && (
              <button
                type="button"
                className="tg-text-btn"
                style={{ justifyContent: 'center', fontSize: 15, marginTop: 4 }}
                onClick={() => setMode('credentials')}
              >
                Войти по почте или телефону
              </button>
            )}
          </div>
        </div>
      ) : (
        <form
          onSubmit={handleCredentialsSubmit}
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            padding: '24px 24px 36px',
            gap: 18,
          }}
        >
          <div style={{ textAlign: 'center', marginBottom: 6 }}>
            <img
              src="/assets/figma/fstik_santa.png"
              alt="Secret Santa"
              style={{ width: 92, height: 92, objectFit: 'contain' }}
            />
            <h2 style={{ margin: '8px 0 4px', fontSize: 20, fontWeight: 600 }}>
              {isRegister ? 'Регистрация' : 'Вход в аккаунт'}
            </h2>
            <p style={{ margin: 0, fontSize: 14, color: 'var(--hint_color)' }}>
              По номеру телефона или электронной почте
            </p>
          </div>

          {isRegister && (
            <OutlinedInput
              label="Имя"
              placeholder="Kirill Streltsov"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          )}

          <OutlinedInput
            label="Телефон или Email"
            placeholder="+7 777 123 45 67 или name@mail.com"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            required
          />

          <OutlinedInput
            label="Пароль"
            type="password"
            placeholder="Минимум 6 символов"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />

          {error && (
            <p style={{ margin: 0, color: 'var(--festive-red)', fontSize: 14, textAlign: 'center' }}>
              {error}
            </p>
          )}

          <button type="submit" className="tg-button-ios" disabled={loading}>
            {loading ? 'Загрузка...' : isRegister ? 'Sign In' : 'Войти'}
          </button>

          <button
            type="button"
            className="tg-text-btn"
            style={{ justifyContent: 'center', fontSize: 15 }}
            onClick={() => {
              setError('');
              setIsRegister((prev) => !prev);
            }}
          >
            {isRegister ? 'Уже есть аккаунт? Войти' : 'Нет аккаунта? Создать'}
          </button>

          <button
            type="button"
            className="tg-text-btn"
            style={{ justifyContent: 'center', fontSize: 14, color: 'var(--hint_color)' }}
            onClick={() => setMode('welcome')}
          >
            ← Назад
          </button>

          <div
            style={{
              marginTop: 6,
              paddingTop: 14,
              borderTop: '1px solid rgba(0, 0, 0, 0.08)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <span style={{ fontSize: 12, color: 'var(--hint_color)', textAlign: 'center' }}>
              Тестовая группа «Astana IT University» (код <strong>AITU26</strong>):
            </span>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              {DEMO_USERS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  className="tg-pill-btn ghost"
                  disabled={loading}
                  onClick={() => handleDemoAccountLogin(acc.email)}
                  style={{ fontSize: 13, padding: '8px 10px' }}
                >
                  {acc.label}
                </button>
              ))}
            </div>
          </div>
        </form>
      )}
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
  const [name, setName] = useState(user.name === 'Santa Guest' ? '' : user.name);
  const [avatarUrl, setAvatarUrl] = useState(user.avatarUrl || '/assets/figma/dino_avatar.png');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await resizeImageToDataUrl(file, 360);
      setAvatarUrl(dataUrl);
      triggerHaptic('success');
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleContinue(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Введите ваше имя, чтобы друзья узнали вас');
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
      <AppHeader title="Secret Santa" subtitle="bot" leftLabel="Cancel" />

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
          title="Нажмите, чтобы загрузить своё фото"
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
            Upload Your Image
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
            Click on the Dino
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
            label="Name"
            placeholder="Kirill Streltsov"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </div>

        {error && <p style={{ margin: 0, color: 'var(--festive-red)', fontSize: 14 }}>{error}</p>}

        <button type="submit" className="tg-button-ios" disabled={loading}>
          {loading ? 'Saving...' : 'Sign In'}
        </button>
      </form>
    </div>
  );
}
