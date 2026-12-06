import React, { useEffect, useState } from 'react';
import { HandCoins, Plus, Trash2 } from 'lucide-react';
import { DraggableBottomSheet, OutlinedInput } from '../../components/UiKit';
import { apiRequest } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { triggerHaptic } from '../../lib/telegram';
import type { GiftPool, GroupMember } from '../../types';

interface PoolsCardProps {
  groupId: string;
  members: GroupMember[];
  currentUserId: string;
  currency: string;
}

const money = (n: number, currency: string) => `${n.toLocaleString('ru-RU')} ${currency}`;

export function PoolsCard({ groupId, members, currentUserId, currency }: PoolsCardProps) {
  const { t, tf } = useI18n();
  const [pools, setPools] = useState<GiftPool[]>([]);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [target, setTarget] = useState('');
  const [forUserId, setForUserId] = useState('');
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function applyPools(next: GiftPool[]) {
    setPools(next);
    setAmounts(Object.fromEntries(next.map((p) => [p.id, p.myContribution ? String(p.myContribution.amount) : ''])));
  }

  useEffect(() => {
    apiRequest<{ pools: GiftPool[] }>(`/groups/${groupId}/pools`)
      .then((res) => applyPools(res.pools))
      .catch(() => {});
  }, [groupId]);

  async function run(path: string, init: RequestInit) {
    setBusy(true);
    setError('');
    try {
      const res = await apiRequest<{ pools: GiftPool[] }>(path, init);
      applyPools(res.pools);
      triggerHaptic('success');
      return true;
    } catch (err) {
      setError((err as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function createPool(e: React.FormEvent) {
    e.preventDefault();
    const ok = await run(`/groups/${groupId}/pools`, {
      method: 'POST',
      body: JSON.stringify({
        title,
        targetAmount: Number(target.replace(/\s/g, '')),
        forUserId: forUserId || undefined,
      }),
    });
    if (ok) {
      setSheetOpen(false);
      setTitle('');
      setTarget('');
      setForUserId('');
    }
  }

  function saveContribution(pool: GiftPool, paid: boolean) {
    const amount = Number((amounts[pool.id] || '0').replace(/\s/g, ''));
    void run(`/groups/${groupId}/pools/${pool.id}/contribution`, {
      method: 'PUT',
      body: JSON.stringify({ amount: Number.isFinite(amount) ? amount : 0, paid }),
    });
  }

  return (
    <>
      <div className="tg-card-ios" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
          <div>
            <strong style={{ fontSize: 16 }}>{t('poolsTitle')}</strong>
            <p className="section-hint">{t('poolsHint')}</p>
          </div>
          <button
            type="button"
            className="tg-pill-btn"
            style={{ minWidth: 38, height: 36, padding: '0 10px' }}
            onClick={() => {
              triggerHaptic('light');
              setSheetOpen(true);
            }}
          >
            <Plus size={16} />
          </button>
        </div>

      {pools.length === 0 && <p className="section-hint" style={{ margin: 0 }}>{t('poolEmpty')}</p>}

      {pools.map((pool) => {
        const pct = Math.min(100, (pool.pledged / pool.targetAmount) * 100);
        const paidPct = Math.min(100, (pool.paid / pool.targetAmount) * 100);
        return (
          <div
            key={pool.id}
            style={{
              background: 'var(--custom-tertiary_bg_color)',
              borderRadius: 14,
              padding: 12,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <div>
                <strong style={{ fontSize: 15 }}>{pool.title}</strong>
                {pool.forName && (
                  <span style={{ fontSize: 13, color: 'var(--hint_color)' }}> · {tf('poolFor', { name: pool.forName })}</span>
                )}
              </div>
              {pool.isMine && (
                <button
                  type="button"
                  className="tg-icon-btn"
                  aria-label={t('poolDelete')}
                  style={{ color: 'var(--festive-red)' }}
                  onClick={() => void run(`/groups/${groupId}/pools/${pool.id}`, { method: 'DELETE' })}
                >
                  <Trash2 size={16} />
                </button>
              )}
            </div>

            <div className="progress-track" style={{ position: 'relative' }}>
              <div className="progress-fill" style={{ width: `${pct}%`, background: '#fcd34d', position: 'absolute' }} />
              <div
                className="progress-fill"
                style={{ width: `${paidPct}%`, background: 'var(--festive-green)', position: 'absolute' }}
              />
            </div>
            <span style={{ fontSize: 12, color: 'var(--subtitle_text_color)' }}>
              {tf('poolProgress', {
                pledged: money(pool.pledged, currency),
                paid: money(pool.paid, currency),
                target: money(pool.targetAmount, currency),
              })}{' '}
              · {tf('poolContributors', { n: pool.contributors })}
            </span>

            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                className="tg-input-field"
                style={{ height: 40, fontSize: 14, flex: 1, minWidth: 0 }}
                inputMode="numeric"
                placeholder={t('poolMyAmount')}
                value={amounts[pool.id] ?? ''}
                onChange={(e) => setAmounts((prev) => ({ ...prev, [pool.id]: e.target.value.replace(/[^\d\s]/g, '') }))}
              />
              <button
                type="button"
                className="tg-button-ios secondary"
                style={{ height: 40, fontSize: 13, width: 'auto', padding: '0 12px' }}
                disabled={busy}
                onClick={() => saveContribution(pool, pool.myContribution?.paid ?? false)}
              >
                {t('poolSave')}
              </button>
            </div>
            {pool.myContribution && (
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 }}>
                <input
                  type="checkbox"
                  checked={pool.myContribution.paid}
                  disabled={busy}
                  onChange={(e) => saveContribution(pool, e.target.checked)}
                />
                {t('poolPaid')}
              </label>
            )}
          </div>
        );
      })}

      {error && <p style={{ margin: 0, color: 'var(--festive-red)', fontSize: 13 }}>{error}</p>}
    </div>

    <DraggableBottomSheet open={sheetOpen} onClose={() => setSheetOpen(false)} title={t('poolNew')}>
      <form
        onSubmit={createPool}
        style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 16, paddingTop: 8 }}
      >
        <OutlinedInput
          label={t('poolTitleLabel')}
          inputBg="#ffffff"
          placeholder="AirPods"
          value={title}
          maxLength={120}
          required
          onChange={(e) => setTitle(e.target.value)}
        />
        <OutlinedInput
          label={`${t('poolTargetLabel')}, ${currency}`}
          inputBg="#ffffff"
          inputMode="numeric"
          placeholder="60 000"
          value={target}
          required
          onChange={(e) => setTarget(e.target.value.replace(/[^\d\s]/g, ''))}
        />
        <div className="tg-input-group" style={{ '--input-bg': '#ffffff' } as React.CSSProperties}>
          <label className="tg-input-label">{t('poolForLabel')}</label>
          <select className="tg-input-field" value={forUserId} onChange={(e) => setForUserId(e.target.value)}>
            <option value="">{t('poolForNobody')}</option>
            {members
              .filter((m) => m.id !== currentUserId)
              .map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
          </select>
        </div>
        <button type="submit" className="tg-button-ios" disabled={busy || !title.trim() || !target}>
          <HandCoins size={18} />
          <span>{t('poolCreate')}</span>
        </button>
      </form>
    </DraggableBottomSheet>
    </>
  );
}
