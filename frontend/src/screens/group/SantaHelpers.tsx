import React, { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { DraggableBottomSheet, OutlinedInput } from '../../components/UiKit';
import { apiRequest } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { triggerHaptic } from '../../lib/telegram';
import type { GiftIdea } from '../../types';

interface LetterSheetProps {
  groupId: string;
  open: boolean;
  initialText: string;
  onClose: () => void;
  onSaved: (text: string) => void;
}

export function LetterSheet({ groupId, open, initialText, onClose, onSaved }: LetterSheetProps) {
  const { t } = useI18n();
  const [text, setText] = useState(initialText);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) setText(initialText);
  }, [open, initialText]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await apiRequest(`/groups/${groupId}/letter`, { method: 'PUT', body: JSON.stringify({ text }) });
      triggerHaptic('success');
      onSaved(text.trim());
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <DraggableBottomSheet open={open} onClose={onClose} title={t('letterTitle')} ariaLabel={t('letterTitle')}>
      <form onSubmit={save} style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 14, paddingTop: 8 }}>
        <p className="section-hint" style={{ margin: 0, textAlign: 'center' }}>
          {t('letterHint')}
        </p>
        <textarea
          className="tg-textarea-field"
          style={{ minHeight: 180, background: '#fffbeb', fontSize: 16, lineHeight: 1.5 }}
          placeholder={t('letterPlaceholder')}
          maxLength={2000}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <span style={{ fontSize: 12, color: 'var(--hint_color)', textAlign: 'right' }}>{text.length} / 2000</span>
        {error && <p style={{ margin: 0, color: 'var(--festive-red)', fontSize: 13 }}>{error}</p>}
        <button type="submit" className="tg-button-ios" disabled={saving}>
          {saving ? t('saving') : t('save')}
        </button>
      </form>
    </DraggableBottomSheet>
  );
}

export function ElfAiSheet({ groupId, open, onClose }: { groupId: string; open: boolean; onClose: () => void }) {
  const { t, lang } = useI18n();
  const [interests, setInterests] = useState('');
  const [ideas, setIdeas] = useState<GiftIdea[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function ask() {
    triggerHaptic('medium');
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<{ ideas: GiftIdea[] }>(`/groups/${groupId}/gift-ideas`, {
        method: 'POST',
        body: JSON.stringify({ interests, lang }),
      });
      setIdeas(res.ideas);
      triggerHaptic('success');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <DraggableBottomSheet open={open} onClose={onClose} title={t('elfTitle')} ariaLabel={t('elfTitle')}>
      <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 14, paddingTop: 8 }}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
          <span style={{ fontSize: 30 }}>🧝</span>
          <p className="section-hint" style={{ margin: 0 }}>
            {t('elfHint')}
          </p>
        </div>

        <OutlinedInput
          label={t('elfInterestsLabel')}
          inputBg="#ffffff"
          placeholder={t('elfInterestsPlaceholder')}
          maxLength={500}
          value={interests}
          onChange={(e) => setInterests(e.target.value)}
        />

        {ideas.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {ideas.map((idea, idx) => (
              <div
                key={`${idea.title}-${idx}`}
                className="gift-pop"
                style={{ background: 'var(--custom-tertiary_bg_color)', borderRadius: 14, padding: '12px 14px' }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <strong style={{ fontSize: 15 }}>{idea.title}</strong>
                  {idea.price && (
                    <span style={{ fontSize: 13, color: 'var(--festive-green)', whiteSpace: 'nowrap' }}>
                      {idea.price}
                    </span>
                  )}
                </div>
                {idea.why && (
                  <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--subtitle_text_color)' }}>{idea.why}</p>
                )}
              </div>
            ))}
            <span style={{ fontSize: 12, color: 'var(--hint_color)' }}>{t('elfDisclaimer')}</span>
          </div>
        )}

        {error && <p style={{ margin: 0, color: 'var(--festive-red)', fontSize: 13 }}>{error}</p>}

        <button type="button" className="tg-button-ios" disabled={loading} onClick={ask}>
          <Sparkles size={18} />
          <span>{loading ? t('elfThinking') : ideas.length ? t('elfMore') : t('elfAsk')}</span>
        </button>
      </div>
    </DraggableBottomSheet>
  );
}

interface GiftPickSheetProps {
  open: boolean;
  options: string[];
  busy: boolean;
  onClose: () => void;
  onConfirm: (giftTitle: string) => void;
}

// при «Подарок куплен» Санта говорит, что именно подарил — для финальной сцены
export function GiftPickSheet({ open, options, busy, onClose, onConfirm }: GiftPickSheetProps) {
  const { t } = useI18n();
  const [picked, setPicked] = useState<string | null>(null);
  const [custom, setCustom] = useState('');

  useEffect(() => {
    if (open) {
      setPicked(options[0] ?? null);
      setCustom('');
    }
    // сбрасываем выбор только при открытии шторки
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const value = picked === null ? custom.trim() : picked;

  return (
    <DraggableBottomSheet open={open} onClose={onClose} title={t('giftPickTitle')} ariaLabel={t('giftPickTitle')}>
      <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 8 }}>
        <p className="section-hint" style={{ margin: 0, textAlign: 'center' }}>
          {t('giftPickHint')}
        </p>
        {options.map((title) => (
          <button
            key={title}
            type="button"
            className={`gift-choice ${picked === title ? 'selected' : ''}`}
            onClick={() => setPicked(title)}
          >
            🎁 {title}
          </button>
        ))}
        <button
          type="button"
          className={`gift-choice ${picked === null ? 'selected' : ''}`}
          onClick={() => setPicked(null)}
        >
          ✏️ {t('giftPickOther')}
        </button>
        {picked === null && (
          <OutlinedInput
            label={t('giftPickOther')}
            inputBg="#ffffff"
            maxLength={80}
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
          />
        )}
        <button type="button" className="tg-button-ios" disabled={busy} onClick={() => onConfirm(value)}>
          {t('markBought')}
        </button>
        <button type="button" className="tg-button-ios secondary" disabled={busy} onClick={() => onConfirm('')}>
          {t('giftPickSkip')}
        </button>
      </div>
    </DraggableBottomSheet>
  );
}
