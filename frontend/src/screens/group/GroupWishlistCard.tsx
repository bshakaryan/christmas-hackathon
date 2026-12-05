import { useEffect, useState } from 'react';
import { OutlinedTextarea } from '../../components/UiKit';
import { apiRequest } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { triggerHaptic } from '../../lib/telegram';
import type { GroupWishItem } from '../../types';

// Какие подарки из личного вишлиста увидит Санта именно в этой группе
export function GroupWishlistCard({ groupId }: { groupId: string }) {
  const { t, tf } = useI18n();
  const [items, setItems] = useState<GroupWishItem[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [avoidNote, setAvoidNote] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest<{ items: GroupWishItem[]; avoidNote: string | null }>(`/groups/${groupId}/my-wishlist`)
      .then((res) => {
        setItems(res.items);
        setSelected(new Set(res.items.filter((i) => i.shared).map((i) => i.id)));
        setAvoidNote(res.avoidNote ?? '');
        setLoaded(true);
      })
      .catch((err) => setError((err as Error).message));
  }, [groupId]);

  function toggle(id: string) {
    triggerHaptic('select');
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setDirty(true);
  }

  async function save() {
    setSaving(true);
    setError('');
    try {
      await apiRequest(`/groups/${groupId}/my-wishlist`, {
        method: 'PUT',
        body: JSON.stringify({ itemIds: [...selected], avoidNote: avoidNote.trim() || null }),
      });
      triggerHaptic('success');
      setDirty(false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  if (!loaded && !error) return null;

  return (
    <div className="tg-card-ios" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div>
        <strong style={{ fontSize: 16 }}>{t('myGroupWishlist')}</strong>
        <p className="section-hint">{t('myGroupWishlistHint')}</p>
      </div>

      {items.length === 0 ? (
        <p className="section-hint" style={{ margin: 0 }}>
          {t('noPersonalWishes')}
        </p>
      ) : (
        <>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {items.map((item) => {
              const checked = selected.has(item.id);
              return (
                <label key={item.id} className={`wish-pick-row ${checked ? 'checked' : ''}`}>
                  <input type="checkbox" checked={checked} onChange={() => toggle(item.id)} />
                  {item.imageUrl && (
                    <img className="wish-pick-thumb" src={item.imageUrl} alt="" referrerPolicy="no-referrer" />
                  )}
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 15, fontWeight: 500 }}>{item.title}</div>
                    {(item.sizeNote || item.price) && (
                      <div style={{ fontSize: 12, color: 'var(--hint_color)' }}>
                        {[item.price, item.sizeNote].filter(Boolean).join(' · ')}
                      </div>
                    )}
                  </div>
                </label>
              );
            })}
          </div>
          <span style={{ fontSize: 12, color: 'var(--hint_color)' }}>
            {tf('sharedCount', { n: selected.size, total: items.length })}
          </span>
        </>
      )}

      <OutlinedTextarea
        label={t('groupAvoidLabel')}
        inputBg="#ffffff"
        placeholder={t('groupAvoidHint')}
        value={avoidNote}
        onChange={(e) => {
          setAvoidNote(e.target.value);
          setDirty(true);
        }}
      />

      {error && <p style={{ margin: 0, color: 'var(--festive-red)', fontSize: 13 }}>{error}</p>}

      <button
        type="button"
        className={`tg-button-ios ${dirty ? '' : 'secondary'}`}
        style={{ height: 44, fontSize: 15 }}
        disabled={saving || !dirty}
        onClick={save}
      >
        {saving ? t('saving') : dirty ? t('save') : t('saved')}
      </button>
    </div>
  );
}
