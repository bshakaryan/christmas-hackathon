import { useState } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { ConfirmSheet } from '../../components/UiKit';
import { apiRequest } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { triggerHaptic } from '../../lib/telegram';
import type { GroupMember } from '../../types';

interface MembersCardProps {
  groupId: string;
  members: GroupMember[];
  currentUserId: string;
  canRemove: boolean;
  onRemoved: () => void;
}

export function MembersCard({ groupId, members, currentUserId, canRemove, onRemoved }: MembersCardProps) {
  const { t, tf } = useI18n();
  const [target, setTarget] = useState<GroupMember | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function removeMember() {
    if (!target) return;
    setBusy(true);
    setError('');
    try {
      await apiRequest(`/groups/${groupId}/members/${target.id}`, { method: 'DELETE' });
      triggerHaptic('success');
      setTarget(null);
      onRemoved();
    } catch (err) {
      triggerHaptic('error');
      setError((err as Error).message);
      setTarget(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="tg-card-ios" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <strong style={{ fontSize: 16 }}>
        {t('members')} ({members.length})
      </strong>

      {error && <p style={{ margin: 0, color: 'var(--festive-red)', fontSize: 13 }}>{error}</p>}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {members.map((m) => (
          <div key={m.id} className="member-row">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
              <img
                src={m.avatarUrl}
                alt={m.name}
                style={{ width: 38, height: 38, borderRadius: '999px', objectFit: 'cover' }}
              />
              <span style={{ fontSize: 15, fontWeight: 500 }}>
                {m.name} {m.id === currentUserId ? t('you') : ''}
              </span>
            </div>

            {m.role === 'organizer' ? (
              <span className="tg-chip open">{t('organizer')}</span>
            ) : (
              canRemove &&
              m.id !== currentUserId && (
                <button
                  type="button"
                  className="tg-icon-btn"
                  aria-label={t('removeMember')}
                  onClick={() => {
                    triggerHaptic('light');
                    setTarget(m);
                  }}
                >
                  <MoreHorizontal size={20} color="var(--hint_color)" />
                </button>
              )
            )}
          </div>
        ))}
      </div>

      <ConfirmSheet
        open={Boolean(target)}
        title={target ? tf('removeMemberTitle', { name: target.name }) : ''}
        text={t('removeMemberText')}
        confirmLabel={t('removeMember')}
        busy={busy}
        onConfirm={removeMember}
        onClose={() => setTarget(null)}
      />
    </div>
  );
}
