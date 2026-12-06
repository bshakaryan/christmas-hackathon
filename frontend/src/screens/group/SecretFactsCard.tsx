import { useEffect, useState } from 'react';
import { OutlinedInput } from '../../components/UiKit';
import { apiRequest } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { triggerHaptic } from '../../lib/telegram';

export function SecretFactsCard({ groupId, recipientName }: { groupId: string; recipientName: string }) {
  const { t, tf } = useI18n();
  const [facts, setFacts] = useState(['', '', '']);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest<{ facts: string[] }>(`/groups/${groupId}/facts`)
      .then((res) => setFacts(res.facts))
      .catch(() => {});
  }, [groupId]);

  const placeholders = [t('factPlaceholder1'), t('factPlaceholder2'), t('factPlaceholder3')];

  async function save() {
    setSaving(true);
    setError('');
    try {
      await apiRequest(`/groups/${groupId}/facts`, { method: 'PUT', body: JSON.stringify({ facts }) });
      triggerHaptic('success');
      setDirty(false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="tg-card-ios"
      style={{
        padding: 18,
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
        background: 'linear-gradient(180deg, #fef2f2 0%, #ffffff 55%)',
      }}
    >
      <div>
        <strong style={{ fontSize: 16 }}>🕵️ {tf('factsTitle', { name: recipientName })}</strong>
        <p className="section-hint">{tf('factsHint', { name: recipientName })}</p>
        <div className="facts-steps">
          <span>1. {t('factsStep1')}</span>
          <span>2. {tf('factsStep2', { name: recipientName })}</span>
          <span>3. {t('factsStep3')}</span>
        </div>
      </div>

      {facts.map((fact, idx) => (
        <OutlinedInput
          key={idx}
          label={`#${idx + 1}`}
          inputBg="#ffffff"
          placeholder={placeholders[idx]}
          value={fact}
          maxLength={200}
          onChange={(e) => {
            const next = [...facts];
            next[idx] = e.target.value;
            setFacts(next);
            setDirty(true);
          }}
        />
      ))}

      {error && <p style={{ margin: 0, color: 'var(--festive-red)', fontSize: 13 }}>{error}</p>}

      <button
        type="button"
        className={`tg-button-ios ${dirty ? '' : 'secondary'}`}
        style={{ height: 44, fontSize: 15 }}
        disabled={saving || !dirty}
        onClick={save}
      >
        {saving ? t('saving') : dirty || !facts.some(Boolean) ? t('save') : t('saved')}
      </button>
    </div>
  );
}
