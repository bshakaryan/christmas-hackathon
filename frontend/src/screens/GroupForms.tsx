import React, { useEffect, useRef, useState } from 'react';
import { Camera, ImagePlus, Sparkles } from 'lucide-react';
import { ImageCropSheet } from '../components/ImageCropSheet';
import { AppHeader, OutlinedInput } from '../components/UiKit';
import { apiRequest } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { triggerHaptic } from '../lib/telegram';
import type { GroupSummary } from '../types';

interface JoinGroupScreenProps {
  initialCode?: string;
  onCancel: () => void;
  onJoined: (groupId: string) => void;
}

const CODE_LENGTH = 6;

function extractInviteChars(raw: string): string {
  const trimmed = raw.trim();
  const linkMatch = trimmed.match(/(?:join[_=])([A-Za-z0-9]{4,12})/i);
  const source = linkMatch ? linkMatch[1] : trimmed;
  return source.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, CODE_LENGTH);
}

export function JoinGroupScreen({ initialCode = '', onCancel, onJoined }: JoinGroupScreenProps) {
  const { t } = useI18n();
  const initialClean = extractInviteChars(initialCode);
  const [digits, setDigits] = useState<string[]>(() =>
    Array.from({ length: CODE_LENGTH }, (_, i) => initialClean[i] || ''),
  );
  const [activeIndex, setActiveIndex] = useState(0);
  const [status, setStatus] = useState<'idle' | 'submitting' | 'error' | 'success'>('idle');
  const [errorMessage, setErrorMessage] = useState('');
  const [shakeKey, setShakeKey] = useState(0);

  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const lastAttemptedRef = useRef<string>('');

  async function submitJoinCode(fullCode: string) {
    if (status === 'submitting' || fullCode.length !== CODE_LENGTH) return;
    if (lastAttemptedRef.current === fullCode && status === 'error') return;

    lastAttemptedRef.current = fullCode;
    setStatus('submitting');
    setErrorMessage('');
    triggerHaptic('medium');

    try {
      const res = await apiRequest<{ groupId: string }>('/groups/join', {
        method: 'POST',
        body: JSON.stringify({ inviteCode: fullCode }),
      });
      setStatus('success');
      triggerHaptic('success');
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      setTimeout(() => {
        onJoined(res.groupId);
      }, 220);
    } catch (err) {
      setStatus('error');
      setErrorMessage((err as Error).message || 'Неверный код группы');
      setShakeKey((k) => k + 1);
      triggerHaptic('error');
    }
  }

  useEffect(() => {
    if (initialClean.length < CODE_LENGTH) {
      inputRefs.current[0]?.focus();
    }
  }, []);

  useEffect(() => {
    const joined = digits.join('');
    if (joined.length === CODE_LENGTH && digits.every((d) => d.length === 1)) {
      void submitJoinCode(joined);
    } else if (status === 'error') {
      setStatus('idle');
      setErrorMessage('');
      lastAttemptedRef.current = '';
    }
  }, [digits]);

  function handleChange(index: number, rawValue: string) {
    const cleaned = extractInviteChars(rawValue);

    // Handle paste or autofill of multiple characters inside onChange
    if (cleaned.length > 1) {
      const next = Array.from({ length: CODE_LENGTH }, (_, i) => cleaned[i] || '');
      lastAttemptedRef.current = '';
      setStatus('idle');
      setErrorMessage('');
      setDigits(next);
      const nextFocus = Math.min(cleaned.length, CODE_LENGTH - 1);
      setActiveIndex(nextFocus);
      inputRefs.current[nextFocus]?.focus();
      return;
    }

    const char = cleaned.slice(-1);
    const next = [...digits];
    next[index] = char;
    lastAttemptedRef.current = '';
    setStatus('idle');
    setErrorMessage('');
    setDigits(next);

    if (char && index < CODE_LENGTH - 1) {
      setActiveIndex(index + 1);
      inputRefs.current[index + 1]?.focus();
    }
  }

  function handleKeyDown(index: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Backspace') {
      e.preventDefault();
      lastAttemptedRef.current = '';
      setStatus('idle');
      setErrorMessage('');
      const next = [...digits];
      if (next[index]) {
        next[index] = '';
        setDigits(next);
      } else if (index > 0) {
        next[index - 1] = '';
        setDigits(next);
        setActiveIndex(index - 1);
        inputRefs.current[index - 1]?.focus();
      }
      return;
    }

    if (e.key === 'ArrowLeft' && index > 0) {
      e.preventDefault();
      setActiveIndex(index - 1);
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < CODE_LENGTH - 1) {
      e.preventDefault();
      setActiveIndex(index + 1);
      inputRefs.current[index + 1]?.focus();
    }
  }

  function handlePaste(e: React.ClipboardEvent<HTMLInputElement>) {
    const pasted = extractInviteChars(e.clipboardData.getData('text'));
    if (!pasted) return;
    e.preventDefault();
    const next = Array.from({ length: CODE_LENGTH }, (_, i) => pasted[i] || '');
    lastAttemptedRef.current = '';
    setStatus('idle');
    setErrorMessage('');
    setDigits(next);
    const focusIdx = Math.min(pasted.length, CODE_LENGTH - 1);
    setActiveIndex(focusIdx);
    inputRefs.current[focusIdx]?.focus();
  }

  return (
    <>
      <AppHeader
        title={t('joinGroupTitle')}
        left={
          <button
            type="button"
            className="tg-pill-btn"
            onClick={() => {
              triggerHaptic('light');
              onCancel();
            }}
          >
            {t('back')}
          </button>
        }
      />

      <div
        className="tg-content"
        style={{
          alignItems: 'center',
          justifyContent: 'center',
          paddingBottom: 140,
          gap: 18,
        }}
      >
        <h3
          style={{
            margin: 0,
            fontSize: 19,
            fontWeight: 600,
            lineHeight: '24px',
            letterSpacing: '-0.45px',
            color: 'var(--text_color)',
            textAlign: 'center',
          }}
        >
          {t('enterCode')}
        </h3>

        <div
          key={shakeKey}
          className={`tg-pin-row ${status === 'error' ? 'shake' : ''}`}
          role="group"
          aria-label="Код приглашения из 6 символов"
        >
          {digits.map((val, idx) => {
            const isActive = activeIndex === idx && status !== 'error' && status !== 'success';
            const stateClass =
              status === 'error'
                ? 'error'
                : status === 'success'
                  ? 'success'
                  : isActive
                    ? 'active'
                    : '';
            return (
              <input
                key={idx}
                ref={(el) => {
                  inputRefs.current[idx] = el;
                }}
                type="text"
                inputMode="text"
                autoCapitalize="characters"
                autoComplete="off"
                maxLength={CODE_LENGTH}
                aria-label={`Символ ${idx + 1}`}
                className={`tg-pin-cell ${stateClass}`}
                value={val}
                onFocus={() => setActiveIndex(idx)}
                onChange={(e) => handleChange(idx, e.target.value)}
                onKeyDown={(e) => handleKeyDown(idx, e)}
                onPaste={handlePaste}
              />
            );
          })}
        </div>

        <div style={{ minHeight: 22, textAlign: 'center', padding: '0 16px' }}>
          {status === 'submitting' && (
            <span style={{ fontSize: 14, color: 'var(--link_color)', fontWeight: 500 }}>
              {t('checkingCode')}
            </span>
          )}
          {status === 'success' && (
            <span style={{ fontSize: 14, color: 'var(--festive-green)', fontWeight: 600 }}>
              {t('joinedOpening')}
            </span>
          )}
          {status === 'error' && errorMessage && (
            <span style={{ fontSize: 14, color: 'var(--festive-red)', fontWeight: 500 }}>
              {errorMessage}
            </span>
          )}
        </div>
      </div>
    </>
  );
}

interface CreateGroupScreenProps {
  onCancel: () => void;
  onCreated: (groupId: string) => void;
}

const COVER_PRESETS = [
  { label: 'Праздник', url: '/assets/figma/card_cover.png' },
  {
    label: 'Ёлка',
    url:
      'data:image/svg+xml;utf8,' +
      encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="320" viewBox="0 0 800 320"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#1f663f"/><stop offset="100%" stop-color="#0f3d26"/></linearGradient></defs><rect width="800" height="320" fill="url(#g)"/><g fill="rgba(255,255,255,0.55)"><circle cx="80" cy="60" r="4"/><circle cx="220" cy="250" r="5"/><circle cx="330" cy="90" r="3"/><circle cx="520" cy="40" r="4"/><circle cx="640" cy="210" r="5"/><circle cx="740" cy="110" r="3"/><circle cx="150" cy="170" r="3"/><circle cx="460" cy="270" r="4"/></g><path d="M0 270 Q200 230 400 262 T800 250 V320 H0Z" fill="#fbf3e4"/><text x="50%" y="48%" dominant-baseline="middle" text-anchor="middle" font-size="96">🎄</text></svg>',
      ),
  },
  {
    label: 'Ночь',
    url:
      'data:image/svg+xml;utf8,' +
      encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="320" viewBox="0 0 800 320"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#1d3a5c"/><stop offset="100%" stop-color="#0f1f38"/></linearGradient></defs><rect width="800" height="320" fill="url(#g)"/><g fill="rgba(255,255,255,0.55)"><circle cx="80" cy="60" r="4"/><circle cx="220" cy="250" r="5"/><circle cx="330" cy="90" r="3"/><circle cx="520" cy="40" r="4"/><circle cx="640" cy="210" r="5"/><circle cx="740" cy="110" r="3"/><circle cx="150" cy="170" r="3"/><circle cx="460" cy="270" r="4"/></g><path d="M0 270 Q200 230 400 262 T800 250 V320 H0Z" fill="#fbf3e4"/><text x="50%" y="48%" dominant-baseline="middle" text-anchor="middle" font-size="96">⭐</text></svg>',
      ),
  },
];

function todayInput() {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function CreateGroupScreen({ onCancel, onCreated }: CreateGroupScreenProps) {
  const { t } = useI18n();
  const [name, setName] = useState('');
  const [budget, setBudget] = useState('5000');
  const [currency, setCurrency] = useState('₸');
  const [drawDate, setDrawDate] = useState('2026-12-23');
  const [giftDate, setGiftDate] = useState('2026-12-31');
  const [coverUrl, setCoverUrl] = useState(COVER_PRESETS[0].url);
  const [customCoverUrl, setCustomCoverUrl] = useState<string | null>(null);
  const [pendingCoverFile, setPendingCoverFile] = useState<File | null>(null);
  const [autoDraw, setAutoDraw] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  function handleCoverFilePick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPendingCoverFile(file);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError('Введите название группы');
      return;
    }
    if (giftDate < drawDate) {
      setError(t('giftBeforeDraw'));
      return;
    }

    triggerHaptic('medium');
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<{ group: GroupSummary }>('/groups', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          budget: Math.max(0, Number(budget) || 0),
          currency,
          drawDate: new Date(`${drawDate}T12:00:00`).toISOString(),
          giftDate: new Date(`${giftDate}T18:00:00`).toISOString(),
          coverUrl,
          autoDraw,
        }),
      });
      triggerHaptic('success');
      onCreated(res.group.id);
    } catch (err) {
      triggerHaptic('error');
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <AppHeader
        title={t('createGroupTitle')}
        left={
          <button
            type="button"
            className="tg-pill-btn"
            onClick={() => {
              triggerHaptic('light');
              onCancel();
            }}
          >
            {t('back')}
          </button>
        }
      />

      <div className="tg-content">
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="tg-card-ios" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div>
              <p style={{ margin: '0 0 8px', fontSize: 13, fontWeight: 600, color: 'var(--link_color)' }}>
                {t('coverLabel')}
              </p>
              <input
                ref={coverInputRef}
                type="file"
                accept="image/*"
                hidden
                onChange={handleCoverFilePick}
              />
              <div style={{ display: 'flex', gap: 8 }}>
                {COVER_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      triggerHaptic('select');
                      setCoverUrl(preset.url);
                    }}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      height: 58,
                      borderRadius: 12,
                      overflow: 'hidden',
                      padding: 0,
                      cursor: 'pointer',
                      border:
                        coverUrl === preset.url
                          ? '2.5px solid var(--link_color)'
                          : '1.5px solid rgba(0,0,0,0.08)',
                    }}
                  >
                    <img
                      src={preset.url}
                      alt={preset.label}
                      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                    />
                  </button>
                ))}

                <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      if (customCoverUrl && coverUrl !== customCoverUrl) {
                        setCoverUrl(customCoverUrl);
                      } else {
                        coverInputRef.current?.click();
                      }
                    }}
                    style={{
                      width: '100%',
                      height: 58,
                      borderRadius: 12,
                      overflow: 'hidden',
                      padding: 0,
                      cursor: 'pointer',
                      background: customCoverUrl ? '#f3f4f6' : 'var(--custom-secondary_fill)',
                      color: 'var(--link_color)',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 3,
                      border:
                        customCoverUrl && coverUrl === customCoverUrl
                          ? '2.5px solid var(--link_color)'
                          : customCoverUrl
                            ? '1.5px solid rgba(0,0,0,0.08)'
                            : '1.5px dashed rgba(0, 122, 255, 0.45)',
                    }}
                  >
                    {customCoverUrl ? (
                      <img
                        src={customCoverUrl}
                        alt={t('uploadCover')}
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                      />
                    ) : (
                      <>
                        <ImagePlus size={18} />
                        <span style={{ fontSize: 11, fontWeight: 600, lineHeight: '13px' }}>
                          {t('uploadCover')}
                        </span>
                      </>
                    )}
                  </button>
                  {customCoverUrl && (
                    <button
                      type="button"
                      aria-label={t('uploadCover')}
                      onClick={() => {
                        triggerHaptic('light');
                        coverInputRef.current?.click();
                      }}
                      style={{
                        position: 'absolute',
                        right: 4,
                        bottom: 4,
                        width: 22,
                        height: 22,
                        border: 'none',
                        padding: 0,
                        borderRadius: '999px',
                        background: 'rgba(0, 0, 0, 0.65)',
                        color: '#fff',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Camera size={12} />
                    </button>
                  )}
                </div>
              </div>
            </div>

            <OutlinedInput
              label={t('groupNameLabel')}
              inputBg="#ffffff"
              placeholder="Astana IT University"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />

            <div className="tg-budget-grid">
              <OutlinedInput
                label={t('budgetLabel')}
                inputBg="#ffffff"
                type="number"
                min={0}
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                required
              />
              <div className="tg-input-group" style={{ '--input-bg': '#ffffff' } as React.CSSProperties}>
                <label className="tg-input-label">{t('currencyLabel')}</label>
                <select
                  className="tg-input-field"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                >
                  <option value="₸">₸</option>
                  <option value="₽">₽</option>
                  <option value="$">$</option>
                  <option value="€">€</option>
                </select>
              </div>
            </div>

            <div className="tg-two-col-grid">
              <OutlinedInput
                label={t('drawDateLabel')}
                inputBg="#ffffff"
                type="date"
                value={drawDate}
                min={todayInput()}
                onChange={(e) => setDrawDate(e.target.value)}
                required
              />
              <OutlinedInput
                label={t('giftDateLabel')}
                inputBg="#ffffff"
                type="date"
                value={giftDate}
                min={drawDate || todayInput()}
                onChange={(e) => setGiftDate(e.target.value)}
                required
              />
            </div>

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                padding: '6px 4px',
                cursor: 'pointer',
              }}
            >
              <span style={{ fontSize: 14, color: 'var(--text_color)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Sparkles size={16} color="var(--link_color)" />
                {t('autoDrawLabel')}
              </span>
              <input
                type="checkbox"
                checked={autoDraw}
                onChange={(e) => setAutoDraw(e.target.checked)}
                style={{ width: 20, height: 20, accentColor: 'var(--link_color)' }}
              />
            </label>
          </div>

          {error && (
            <p style={{ margin: 0, color: 'var(--festive-red)', fontSize: 14, textAlign: 'center' }}>
              {error}
            </p>
          )}

          <button type="submit" className="tg-button-ios" disabled={loading}>
            {loading ? t('saving') : t('createGroupBtn')}
          </button>
        </form>
      </div>

      <ImageCropSheet
        file={pendingCoverFile}
        title={t('cropCoverTitle')}
        aspect={2.2}
        shape="rect"
        outputWidth={990}
        onCancel={() => setPendingCoverFile(null)}
        onConfirm={(croppedUrl) => {
          setCustomCoverUrl(croppedUrl);
          setCoverUrl(croppedUrl);
          setPendingCoverFile(null);
        }}
      />
    </>
  );
}
