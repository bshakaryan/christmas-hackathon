import { useEffect, useRef, useState } from 'react';
import { apiRequest } from '../lib/api';
import { useI18n, type TranslationKeys } from '../lib/i18n';
import { triggerHaptic } from '../lib/telegram';
import { CHARACTER_KINDS, drawCharacter, type CharacterKind } from '../scene/characters';
import type { User } from '../types';

function CharacterThumb({ kind }: { kind: CharacterKind }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, 120, 140);
    drawCharacter(ctx, kind, 60, 132, 0.72);
  }, [kind]);
  return <canvas ref={ref} width={120} height={140} style={{ width: 60, height: 70 }} />;
}

interface CharacterPickerProps {
  user: User;
  onUserUpdated: (user: User) => void;
}

export function CharacterPicker({ user, onUserUpdated }: CharacterPickerProps) {
  const { t } = useI18n();
  const [saving, setSaving] = useState<CharacterKind | null>(null);
  const [error, setError] = useState('');

  async function choose(kind: CharacterKind) {
    if (kind === user.character) return;
    triggerHaptic('select');
    setSaving(kind);
    setError('');
    try {
      const res = await apiRequest<{ user: User }>('/auth/me', {
        method: 'PATCH',
        body: JSON.stringify({ character: kind }),
      });
      onUserUpdated(res.user);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(null);
    }
  }

  return (
    <div className="tg-card-ios" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div>
        <span className="poster-kicker">Santa Wrapped</span>
        <strong style={{ display: 'block', fontSize: 16, marginTop: 2 }}>{t('charTitle')}</strong>
        <p className="section-hint">{t('charHint')}</p>
      </div>
      <div className="character-grid">
        {CHARACTER_KINDS.map((kind) => (
          <button
            key={kind}
            type="button"
            className={`character-option ${user.character === kind ? 'selected' : ''}`}
            disabled={saving !== null}
            onClick={() => void choose(kind)}
          >
            <CharacterThumb kind={kind} />
            <span>{t(`char_${kind}` as TranslationKeys)}</span>
          </button>
        ))}
      </div>
      {error && <p style={{ margin: 0, color: 'var(--festive-red)', fontSize: 13 }}>{error}</p>}
    </div>
  );
}
