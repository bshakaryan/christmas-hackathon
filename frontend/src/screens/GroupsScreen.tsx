import React from 'react';
import { Calendar, Users } from 'lucide-react';
import { AppHeader, formatRuDate } from '../components/UiKit';
import { useI18n } from '../lib/i18n';
import { triggerHaptic } from '../lib/telegram';
import type { GroupSummary } from '../types';

interface GroupsScreenProps {
  groups: GroupSummary[];
  loading: boolean;
  onJoinClick: () => void;
  onCreateClick: () => void;
  onOpenGroup: (groupId: string) => void;
}

export function GroupsScreen({
  groups,
  loading,
  onJoinClick,
  onCreateClick,
  onOpenGroup,
}: GroupsScreenProps) {
  const { t } = useI18n();

  function statusText(status: GroupSummary['status']) {
    if (status === 'open') return { label: t('statusOpen'), cls: 'open' };
    if (status === 'drawn') return { label: t('statusDrawn'), cls: 'drawn' };
    return { label: t('statusRevealed'), cls: 'revealed' };
  }

  return (
    <>
      <AppHeader
        title={t('tabGroups')}
        left={
          <button
            type="button"
            className="tg-pill-btn"
            onClick={() => {
              triggerHaptic('light');
              onJoinClick();
            }}
          >
            {t('join')}
          </button>
        }
        right={
          <button
            type="button"
            className="tg-pill-btn"
            onClick={() => {
              triggerHaptic('light');
              onCreateClick();
            }}
          >
            {t('create')}
          </button>
        }
      />

      <div className="tg-content">
        {loading ? (
          <div className="tg-card-ios" style={{ padding: 24, textAlign: 'center', color: 'var(--hint_color)' }}>
            {t('loadingGroups')}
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
                {t('noGroupsTitle')}
              </h3>
              <p style={{ margin: 0, fontSize: 14, color: 'var(--hint_color)', lineHeight: '20px' }}>
                {t('noGroupsDesc')}
              </p>
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 10,
                width: '100%',
              }}
            >
              <button
                type="button"
                className="tg-button-ios secondary"
                style={{ width: '100%', minWidth: 0, padding: '0 10px', fontSize: 15 }}
                onClick={onJoinClick}
              >
                {t('join')}
              </button>
              <button
                type="button"
                className="tg-button-ios"
                style={{ width: '100%', minWidth: 0, padding: '0 10px', fontSize: 15 }}
                onClick={onCreateClick}
              >
                {t('createGroupBtn')}
              </button>
            </div>
          </div>
        ) : (
          groups.map((group) => {
            const badge = statusText(group.status);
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
