import React, { useRef, useState } from 'react';
import { Bell, LogOut, Snowflake, Trash2 } from 'lucide-react';
import { AppHeader, OutlinedInput, resizeImageToDataUrl } from '../components/UiKit';
import { apiRequest } from '../lib/api';
import { triggerHaptic } from '../lib/telegram';
import type { AppNotification, User } from '../types';

interface ProfileScreenProps {
  user: User;
  notifications: AppNotification[];
  snowEnabled: boolean;
  onToggleSnow: () => void;
  onUserUpdated: (user: User) => void;
  onReadAllNotifications: () => void;
  onSignOut: () => void;
}

export function ProfileScreen({
  user,
  notifications,
  snowEnabled,
  onToggleSnow,
  onUserUpdated,
  onReadAllNotifications,
  onSignOut,
}: ProfileScreenProps) {
  const [name, setName] = useState(user.name);
  const [avatarUrl, setAvatarUrl] = useState(user.avatarUrl);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  async function handleAvatarPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await resizeImageToDataUrl(file, 360);
      setAvatarUrl(dataUrl);
      const res = await apiRequest<{ user: User }>('/auth/me', {
        method: 'PATCH',
        body: JSON.stringify({ avatarUrl: dataUrl }),
      });
      onUserUpdated(res.user);
      triggerHaptic('success');
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    triggerHaptic('medium');
    setSaving(true);
    setSavedMsg('');
    try {
      const res = await apiRequest<{ user: User }>('/auth/me', {
        method: 'PATCH',
        body: JSON.stringify({ name: name.trim(), avatarUrl }),
      });
      onUserUpdated(res.user);
      setSavedMsg('Профиль обновлён');
      triggerHaptic('success');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteAccount() {
    triggerHaptic('error');
    setSaving(true);
    try {
      await apiRequest('/auth/me', { method: 'DELETE' });
      onSignOut();
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  return (
    <>
      <AppHeader
        title="Profile"
        right={
          <button
            type="button"
            className="tg-icon-btn"
            onClick={() => {
              triggerHaptic('select');
              onToggleSnow();
            }}
            title={snowEnabled ? 'Выключить снег' : 'Включить снег'}
            style={{ opacity: snowEnabled ? 1 : 0.45 }}
          >
            <Snowflake size={20} />
          </button>
        }
      />

      <div className="tg-content">
        <form
          onSubmit={handleSaveProfile}
          className="tg-card-ios"
          style={{ padding: 20, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}
        >
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={handleAvatarPick} />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            style={{
              width: 108,
              height: 108,
              borderRadius: '999px',
              border: '3px solid rgba(0, 122, 255, 0.2)',
              padding: 0,
              overflow: 'hidden',
              cursor: 'pointer',
              background: '#fff',
            }}
            title="Изменить фото"
          >
            <img
              src={avatarUrl}
              alt={user.name}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          </button>

          <span style={{ fontSize: 13, color: 'var(--hint_color)' }}>
            {user.telegramId
              ? `Telegram ID: ${user.telegramId}`
              : user.email || user.phone || 'Локальный профиль'}
          </span>

          <OutlinedInput
            label="Имя"
            inputBg="#ffffff"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setSavedMsg('');
            }}
            required
          />

          {savedMsg && <span style={{ fontSize: 13, color: 'var(--festive-green)' }}>{savedMsg}</span>}
          {error && <span style={{ fontSize: 13, color: 'var(--festive-red)' }}>{error}</span>}

          <button type="submit" className="tg-button-ios" style={{ height: 44, fontSize: 15 }} disabled={saving}>
            {saving ? 'Сохраняем...' : 'Сохранить изменения'}
          </button>
        </form>

        {/* Festive setting */}
        <div className="tg-card-ios" style={{ padding: '14px 18px' }}>
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              cursor: 'pointer',
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 15, fontWeight: 500 }}>
              <Snowflake size={18} color="var(--link_color)" />
              Новогодний снегопад
            </span>
            <input
              type="checkbox"
              checked={snowEnabled}
              onChange={onToggleSnow}
              style={{ width: 20, height: 20, accentColor: 'var(--link_color)' }}
            />
          </label>
        </div>

        {/* Notifications center */}
        <div className="tg-card-ios" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 16 }}>
              <Bell size={18} color="var(--link_color)" />
              Уведомления ({notifications.length})
            </span>
            {notifications.some((n) => !n.isRead) && (
              <button
                type="button"
                className="tg-text-btn"
                style={{ fontSize: 13 }}
                onClick={onReadAllNotifications}
              >
                Прочитать все
              </button>
            )}
          </div>

          {notifications.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13, color: 'var(--hint_color)' }}>
              Здесь будут приходить уведомления о жеребьёвке, сообщениях и дате вручения.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {notifications.slice(0, 12).map((n) => (
                <div
                  key={n.id}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 14,
                    background: n.isRead ? 'var(--custom-tertiary_bg_color)' : 'rgba(0, 122, 255, 0.08)',
                  }}
                >
                  <div style={{ fontSize: 14, fontWeight: 600 }}>{n.title}</div>
                  <div style={{ fontSize: 13, color: 'var(--subtitle_text_color)', marginTop: 2 }}>
                    {n.body}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Account actions (Sign Out & Delete Account per TZ Section 5) */}
        <div className="tg-card-ios" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <button
            type="button"
            className="tg-button-ios secondary"
            style={{ height: 44, fontSize: 15 }}
            onClick={onSignOut}
          >
            <LogOut size={17} />
            <span>Выйти из аккаунта</span>
          </button>

          {!confirmDelete ? (
            <button
              type="button"
              className="tg-button-ios danger"
              style={{ height: 44, fontSize: 15 }}
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 size={17} />
              <span>Удалить аккаунт</span>
            </button>
          ) : (
            <div
              style={{
                background: '#fef2f2',
                borderRadius: 14,
                padding: 12,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <p style={{ margin: 0, fontSize: 13, color: '#991b1b' }}>
                Все личные данные, профиль и вишлист будут удалены безвозвратно. Подтвердить?
              </p>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="tg-button-ios secondary"
                  style={{ flex: 1, height: 38, fontSize: 14 }}
                  onClick={() => setConfirmDelete(false)}
                >
                  Отмена
                </button>
                <button
                  type="button"
                  className="tg-button-ios danger"
                  style={{ flex: 1, height: 38, fontSize: 14, background: '#dc2626', color: '#fff' }}
                  disabled={saving}
                  onClick={handleDeleteAccount}
                >
                  Удалить навсегда
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
