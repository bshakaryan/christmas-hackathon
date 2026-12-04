import React from 'react';
import { Calendar, Users } from 'lucide-react';
import { formatRuDate } from '../components/UiKit';
import { triggerHaptic } from '../lib/telegram';
import type { GroupSummary } from '../types';

interface GroupsScreenProps {
  groups: GroupSummary[];
  loading: boolean;
  onJoinClick: () => void;
  onCreateClick: () => void;
  onOpenGroup: (groupId: string) => void;
}

function statusBadge(status: GroupSummary['status']) {
  if (status === 'open') return { label: 'Набор открыт', cls: 'open' };
  if (status === 'drawn') return { label: 'Жеребьёвка прошла', cls: 'drawn' };
  return { label: 'Пары раскрыты ✨', cls: 'revealed' };
}

export function GroupsScreen({
  groups,
  loading,
  onJoinClick,
  onCreateClick,
  onOpenGroup,
}: GroupsScreenProps) {
  return (
    <>
      <div className="tg-subbar">
        <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
          <button
            type="button"
            className="tg-pill-btn"
            onClick={() => {
              triggerHaptic('light');
              onJoinClick();
            }}
          >
            Join
          </button>
        </div>

        <h2 className="tg-subbar-title">Groups</h2>

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button
            type="button"
            className="tg-pill-btn"
            onClick={() => {
              triggerHaptic('light');
              onCreateClick();
            }}
          >
            Create
          </button>
        </div>
      </div>

      <div className="tg-content">
        {loading ? (
          <div className="tg-card-ios" style={{ padding: 24, textAlign: 'center', color: 'var(--hint_color)' }}>
            Загрузка групп...
          </div>
        ) : groups.length === 0 ? (
          <div
            className="tg-card-ios"
            style={{
              padding: '28px 20px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center',
              gap: 14,
            }}
          >
            <img
              src="/assets/figma/fstik_santa.png"
              alt="Нет групп"
              style={{ width: 108, height: 108, objectFit: 'contain' }}
            />
            <div>
              <h3 style={{ margin: '0 0 4px', fontSize: 18, fontWeight: 600 }}>
                Пока нет ни одной группы
              </h3>
              <p style={{ margin: 0, fontSize: 14, color: 'var(--hint_color)', lineHeight: '20px' }}>
                Создайте свою новогоднюю группу или вступите по коду приглашения
              </p>
            </div>
            <div style={{ display: 'flex', gap: 10, width: '100%' }}>
              <button type="button" className="tg-button-ios secondary" onClick={onJoinClick}>
                Вступить
              </button>
              <button type="button" className="tg-button-ios" onClick={onCreateClick}>
                Создать группу
              </button>
            </div>
          </div>
        ) : (
          groups.map((group) => {
            const badge = statusBadge(group.status);
            return (
              <div
                key={group.id}
                role="button"
                tabIndex={0}
                className="tg-card-ios"
                onClick={() => {
                  triggerHaptic('light');
                  onOpenGroup(group.id);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') onOpenGroup(group.id);
                }}
                style={{ cursor: 'pointer' }}
              >
                <div style={{ position: 'relative', height: 142, background: '#e5e7eb' }}>
                  <img
                    src={group.coverUrl || '/assets/figma/card_cover.png'}
                    alt={group.name}
                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                  />
                  <div
                    style={{
                      position: 'absolute',
                      top: 12,
                      right: 12,
                      background: 'rgba(255,255,255,0.92)',
                      backdropFilter: 'blur(8px)',
                      borderRadius: 999,
                      padding: '4px 10px',
                      fontSize: 12,
                      fontWeight: 600,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                    }}
                  >
                    <Users size={13} />
                    <span>{group.memberCount}</span>
                  </div>
                </div>

                <div style={{ padding: '14px 20px 18px', display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                    }}
                  >
                    <h3
                      style={{
                        margin: 0,
                        fontSize: 17,
                        fontWeight: 600,
                        lineHeight: '22px',
                        letterSpacing: '-0.4px',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {group.name}
                    </h3>
                    <span className={`tg-chip ${badge.cls}`}>{badge.label}</span>
                  </div>

                  <p
                    style={{
                      margin: 0,
                      fontSize: 15,
                      lineHeight: '20px',
                      letterSpacing: '-0.23px',
                      color: 'var(--subtitle_text_color)',
                    }}
                  >
                    {group.budget.toLocaleString('en-US')} {group.currency}
                  </p>

                  <p
                    style={{
                      margin: 0,
                      fontSize: 13,
                      lineHeight: '16px',
                      letterSpacing: '-0.08px',
                      color: 'var(--subtitle_text_color)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                    }}
                  >
                    <Calendar size={13} />
                    <span>
                      {formatRuDate(group.drawDate)} — {formatRuDate(group.giftDate)}
                    </span>
                  </p>
                </div>
              </div>
            );
          })
        )}
      </div>
    </>
  );
}
