import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Clock, FileUp } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { triggerHaptic } from '../../lib/telegram';
import type { GroupInvite } from '../../types';

interface InvitesResponse {
  invites: GroupInvite[];
  joinedCount: number;
}

interface ImportResponse extends InvitesResponse {
  added: number;
  duplicates: number;
  errors: Array<{ line: number; reason: string }>;
}

export function CorporateCard({ groupId }: { groupId: string }) {
  const { t, tf } = useI18n();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [data, setData] = useState<InvitesResponse>({ invites: [], joinedCount: 0 });
  const [report, setReport] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    apiRequest<InvitesResponse>(`/groups/${groupId}/invites`)
      .then(setData)
      .catch(() => {});
  }, [groupId]);

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setError('');
    setReport('');
    try {
      const csv = await file.text();
      const res = await apiRequest<ImportResponse>(`/groups/${groupId}/invites/import`, {
        method: 'POST',
        body: JSON.stringify({ csv }),
      });
      setData(res);
      setReport(tf('corpImported', { added: res.added, dup: res.duplicates, err: res.errors.length }));
      triggerHaptic('success');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const visible = showAll ? data.invites : data.invites.slice(0, 6);

  return (
    <div className="tg-card-ios" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div>
        <strong style={{ fontSize: 16 }}>🏢 {t('corpTitle')}</strong>
        <p className="section-hint">{t('corpHint')}</p>
      </div>

      <input ref={fileRef} type="file" accept=".csv,text/csv" hidden onChange={handleFile} />
      <button
        type="button"
        className="tg-button-ios secondary"
        style={{ height: 42, fontSize: 14 }}
        disabled={busy}
        onClick={() => fileRef.current?.click()}
      >
        <FileUp size={16} />
        <span>{busy ? t('fetching') : t('corpUpload')}</span>
      </button>

      {report && <p style={{ margin: 0, fontSize: 13, color: 'var(--festive-green)' }}>{report}</p>}
      {error && <p style={{ margin: 0, fontSize: 13, color: 'var(--festive-red)' }}>{error}</p>}

      {data.invites.length > 0 && (
        <>
          <span style={{ fontSize: 13, fontWeight: 600 }}>
            {tf('corpJoined', { n: data.joinedCount, total: data.invites.length })}
          </span>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {visible.map((inv) => (
              <div key={inv.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 }}>
                {inv.joined ? (
                  <CheckCircle2 size={16} color="var(--festive-green)" />
                ) : (
                  <Clock size={16} color="var(--hint_color)" />
                )}
                <span style={{ flex: 1 }}>{inv.name}</span>
                <span style={{ fontSize: 12, color: 'var(--hint_color)' }}>
                  {inv.joined ? inv.contact : `${inv.contact} · ${t('corpWaiting')}`}
                </span>
              </div>
            ))}
          </div>
          {data.invites.length > 6 && (
            <button type="button" className="tg-text-btn" onClick={() => setShowAll((v) => !v)}>
              {showAll ? '▲' : `+${data.invites.length - 6}`}
            </button>
          )}
        </>
      )}
    </div>
  );
}
