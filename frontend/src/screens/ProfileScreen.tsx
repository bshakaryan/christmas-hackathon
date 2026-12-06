import React, { useEffect, useRef, useState } from 'react';
import { Check, LogOut, Snowflake } from 'lucide-react';
import { ImageCropSheet } from '../components/ImageCropSheet';
import {
  AppHeader,
  DraggableBottomSheet,
  OutlinedInput,
} from '../components/UiKit';
import { apiRequest } from '../lib/api';
import { LANGUAGE_OPTIONS, useI18n, type Language } from '../lib/i18n';
import { triggerHaptic } from '../lib/telegram';
import { CharacterPicker } from '../components/CharacterPicker';
import type { User } from '../types';

interface ProfileScreenProps {
  user: User;
  snowEnabled: boolean;
  onToggleSnow: () => void;
  onUserUpdated: (user: User) => void;
  onSignOut: () => void;
}

export function ProfileScreen({
  user,
  snowEnabled,
  onToggleSnow,
  onUserUpdated,
  onSignOut,
}: ProfileScreenProps) {
  const { lang, setLang, t } = useI18n();
  const [name, setName] = useState(user.name);
  const [avatarUrl, setAvatarUrl] = useState(user.avatarUrl);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [pendingAvatarFile, setPendingAvatarFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);
  const selectWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (selectWrapRef.current && !selectWrapRef.current.contains(e.target as Node)) {
        setLangMenuOpen(false);
      }
    }
    if (langMenuOpen) {
      document.addEventListener('mousedown', handleOutsideClick);
      return () => document.removeEventListener('mousedown', handleOutsideClick);
    }
  }, [langMenuOpen]);

  function handleAvatarPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setPendingAvatarFile(file);
  }

  async function handleAvatarCropConfirm(dataUrl: string) {
    setPendingAvatarFile(null);
    setAvatarUrl(dataUrl);
    try {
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

  function handleSelectLanguage(next: Language) {
    triggerHaptic('select');
    setLang(next);
    setLangMenuOpen(false);
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    triggerHaptic('medium');
    setSaving(true);
    setSavedMsg('');
    setError('');
    try {
      const res = await apiRequest<{ user: User }>('/auth/me', {
        method: 'PATCH',
        body: JSON.stringify({ name: name.trim(), avatarUrl }),
      });
      onUserUpdated(res.user);
      setSavedMsg(t('profileSaved'));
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

  const currentLangLabel =
    LANGUAGE_OPTIONS.find((opt) => opt.code === lang)?.label || t('selectLanguage');

  return (
    <>
      <AppHeader
        title={t('tabProfile')}
        right={
          <button
            type="button"
            className="tg-icon-btn"
            aria-label={t('deleteModalTitle')}
            onClick={() => {
              triggerHaptic('light');
              setDeleteModalOpen(true);
            }}
          >
            <img
              src="/assets/figma/bin_24.svg"
              alt="Delete account"
              style={{ width: 24, height: 24, display: 'block' }}
            />
          </button>
        }
      />

      <div className="tg-content" style={{ background: '#ffffff', gap: 18 }}>
        <form
          onSubmit={handleSaveProfile}
          style={{
            padding: '18px 16px 6px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 18,
          }}
        >
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={handleAvatarPick} />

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
              boxShadow: '0 0 64px rgba(255, 255, 255, 0.7), 0 8px 24px rgba(0, 0, 0, 0.06)',
            }}
          >
            <img
              src={avatarUrl}
              alt={user.name}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          </button>

          <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 4 }}>
            <h3
              style={{
                margin: 0,
                fontSize: 20,
                fontWeight: 600,
                lineHeight: '25px',
                letterSpacing: '-0.45px',
              }}
            >
              {t('profilePicture')}
            </h3>
            <p
              style={{
                margin: 0,
                fontSize: 17,
                lineHeight: '22px',
                letterSpacing: '-0.4px',
                color: 'var(--hint_color)',
              }}
            >
              {t('clickToChange')}
            </p>
          </div>

          <OutlinedInput
            label={t('nameLabel')}
            inputBg="#ffffff"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setSavedMsg('');
            }}
            required
          />

          {/* Language Select matching Figma Select / Android */}
          <div className="tg-select-wrap" ref={selectWrapRef}>
            <label className="tg-input-label" style={{ background: '#ffffff' }}>
              {t('languageLabel')}
            </label>
            <button
              type="button"
              className="tg-select-trigger"
              onClick={() => {
                triggerHaptic('select');
                setLangMenuOpen((prev) => !prev);
              }}
            >
              <span>{currentLangLabel}</span>
              <img
                src="/assets/figma/chevron_down_20.svg"
                alt=""
                style={{
                  width: 20,
                  height: 20,
                  transform: langMenuOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                  transition: 'transform 0.16s ease',
                }}
              />
            </button>

            {langMenuOpen && (
              <div className="tg-select-menu" role="listbox" aria-label={t('languageLabel')}>
                {LANGUAGE_OPTIONS.map((opt) => {
                  const selected = opt.code === lang;
                  return (
                    <button
                      key={opt.code}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      className={`tg-select-option ${selected ? 'selected' : ''}`}
                      onClick={() => handleSelectLanguage(opt.code)}
                    >
                      <span>{opt.label}</span>
                      {selected && <Check size={17} color="var(--link_color)" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {savedMsg && <span style={{ fontSize: 13, color: 'var(--festive-green)' }}>{savedMsg}</span>}
          {error && <span style={{ fontSize: 13, color: 'var(--festive-red)' }}>{error}</span>}

          <button type="submit" className="tg-button-ios" disabled={saving}>
            {saving ? t('saving') : t('save')}
          </button>
        </form>

        <div style={{ padding: '0 16px' }}>
          <CharacterPicker user={user} onUserUpdated={onUserUpdated} />
        </div>

        {/* Secondary settings & notifications */}
        <div style={{ padding: '0 16px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div
            style={{
              background: 'var(--custom-tertiary_bg_color)',
              borderRadius: 16,
              padding: '14px 16px',
            }}
          >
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
                {t('snowfall')}
              </span>
              <input
                type="checkbox"
                checked={snowEnabled}
                onChange={onToggleSnow}
                style={{ width: 20, height: 20, accentColor: 'var(--link_color)' }}
              />
            </label>
          </div>

          <button
            type="button"
            className="tg-button-ios secondary"
            style={{ height: 46, fontSize: 15 }}
            onClick={onSignOut}
          >
            <LogOut size={17} />
            <span>{t('signOut')}</span>
          </button>
        </div>
      </div>

      {/* Slide-up Profile Delete Bottom Sheet Modal */}
      <ImageCropSheet
        file={pendingAvatarFile}
        title={t('cropAvatarTitle')}
        aspect={1}
        shape="circle"
        outputWidth={400}
        onCancel={() => setPendingAvatarFile(null)}
        onConfirm={handleAvatarCropConfirm}
      />

      <DraggableBottomSheet
        open={deleteModalOpen}
        onClose={() => {
          if (!saving) setDeleteModalOpen(false);
        }}
        ariaLabel={t('deleteModalTitle')}
      >
        <div
          style={{
            textAlign: 'center',
            margin: '16px 0 28px',
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          <h3
            style={{
              margin: 0,
              fontSize: 20,
              fontWeight: 600,
              lineHeight: '25px',
              letterSpacing: '-0.45px',
            }}
          >
            {t('deleteModalTitle')}
          </h3>
          <p
            style={{
              margin: 0,
              fontSize: 17,
              lineHeight: '22px',
              letterSpacing: '-0.4px',
              color: 'var(--hint_color)',
            }}
          >
            {t('deleteModalSubtitle')}
          </p>
        </div>

        <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <button
            type="button"
            className="tg-button-ios"
            disabled={saving}
            onClick={() => {
              triggerHaptic('light');
              setDeleteModalOpen(false);
            }}
          >
            {t('cancel')}
          </button>

          <button
            type="button"
            className="tg-button-ios tg-btn-delete-soft"
            disabled={saving}
            onClick={handleDeleteAccount}
          >
            {saving ? t('deleting') : t('delete')}
          </button>
        </div>
      </DraggableBottomSheet>
    </>
  );
}
