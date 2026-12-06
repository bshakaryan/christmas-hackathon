import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  CalendarDays,
  Camera,
  CheckCircle2,
  Copy,
  ExternalLink,
  Gift,
  LogOut,
  Mail,
  MessageCircle,
  PartyPopper,
  RotateCcw,
  Search,
  Share2,
  Shuffle,
  Sparkles,
  Trash2,
  Trophy,
  UserPlus,
} from 'lucide-react';
import {
  AppHeader,
  ConfirmSheet,
  DraggableBottomSheet,
  OutlinedInput,
  OutlinedTextarea,
  formatRuDate,
  resizeImageToDataUrl,
} from '../components/UiKit';
import { apiRequest } from '../lib/api';
import { inviteLink, inviteLinkSync } from '../lib/invite';
import { useI18n } from '../lib/i18n';
import { getTelegramWebApp, triggerHaptic } from '../lib/telegram';
import type { GroupDetailResponse, MyAssignment, MySantaStatus, RevealPair, WrappedState } from '../types';
import { CorporateCard } from './group/CorporateCard';
import { GroupWishlistCard } from './group/GroupWishlistCard';
import { GroupWrapped } from './group/GroupWrapped';
import { MembersCard } from './group/MembersCard';
import { PoolsCard } from './group/PoolsCard';
import { ElfAiSheet, GiftPickSheet, LetterSheet } from './group/SantaHelpers';
import { SantaWrapped } from './group/SantaWrapped';
import { SecretFactsCard } from './group/SecretFactsCard';

interface GroupDetailScreenProps {
  groupId: string;
  currentUserId: string;
  onBack: () => void;
  onGroupRemoved: () => void;
  onOpenChat: (groupId: string, role: 'to-recipient' | 'from-santa') => void;
}

// дата вручения хранится как 18:00 локального времени — см. backend/src/access.ts
function isGiftDayNow(giftDate: string) {
  return Date.now() >= new Date(giftDate).getTime() - 18 * 60 * 60 * 1000;
}

function toDateInput(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function ProgressRow({ label, value, total, color }: { label: string; value: number; total: number; color: string }) {
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
        <span>{label}</span>
        <strong>
          {value} / {total}
        </strong>
      </div>
      <div className="progress-track">
        <div className="progress-fill" style={{ width: `${total ? (value / total) * 100 : 0}%`, background: color }} />
      </div>
    </div>
  );
}

export function GroupDetailScreen({
  groupId,
  currentUserId,
  onBack,
  onGroupRemoved,
  onOpenChat,
}: GroupDetailScreenProps) {
  const { t, tf } = useI18n();
  const [detail, setDetail] = useState<GroupDetailResponse | null>(null);
  const [assignment, setAssignment] = useState<MyAssignment | null>(null);
  const [santaStatus, setSantaStatus] = useState<MySantaStatus | null>(null);
  const [revealPairs, setRevealPairs] = useState<RevealPair[] | null>(null);
  const [needsGuess, setNeedsGuess] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [copied, setCopied] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [datesOpen, setDatesOpen] = useState(false);
  const [drawDateInput, setDrawDateInput] = useState('');
  const [giftDateInput, setGiftDateInput] = useState('');

  const [exA, setExA] = useState('');
  const [exB, setExB] = useState('');
  const [actionBusy, setActionBusy] = useState(false);

  const [thankText, setThankText] = useState('');
  const [thankPhoto, setThankPhoto] = useState<string | null>(null);
  const [thankSaved, setThankSaved] = useState(false);
  const photoRef = useRef<HTMLInputElement | null>(null);
  const bannerRef = useRef<HTMLDivElement | null>(null);

  const [letterOpen, setLetterOpen] = useState(false);
  const [giftPickOpen, setGiftPickOpen] = useState(false);
  const [elfOpen, setElfOpen] = useState(false);
  const [wrappedOpen, setWrappedOpen] = useState(false);
  const [groupWrappedOpen, setGroupWrappedOpen] = useState(false);

  async function loadAll() {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<GroupDetailResponse>(`/groups/${groupId}`);
      setDetail(res);

      if (res.members.length >= 2) {
        setExA((prev) => prev || res.members[0].id);
        setExB((prev) => prev || res.members[1].id);
      }

      if (res.group.status !== 'open') {
        const [aRes, sRes] = await Promise.all([
          apiRequest<{ assignment: MyAssignment }>(`/groups/${groupId}/my-assignment`).catch(() => null),
          apiRequest<{ santaStatus: MySantaStatus }>(`/groups/${groupId}/my-santa-status`).catch(() => null),
        ]);
        if (aRes) setAssignment(aRes.assignment);
        if (sRes) {
          setSantaStatus(sRes.santaStatus);
          if (sRes.santaStatus.thankYouText) setThankText(sRes.santaStatus.thankYouText);
          if (sRes.santaStatus.thankYouPhoto) setThankPhoto(sRes.santaStatus.thankYouPhoto);
        }
      }

      if (res.group.status === 'revealed') {
        // пока получатель не угадал своего Санту, общий список пар ему не показываем
        const game = await apiRequest<WrappedState>(`/groups/${groupId}/wrapped`).catch(() => null);
        if (game && !game.finished) {
          setNeedsGuess(true);
          setRevealPairs(null);
        } else {
          setNeedsGuess(false);
          const revRes = await apiRequest<{ pairs: RevealPair[] }>(`/groups/${groupId}/reveal`).catch(() => null);
          if (revRes) setRevealPairs(revRes.pairs);
        }
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, [groupId]);

  // кнопки внизу экрана, а сообщение сверху — прокручиваем к нему, иначе его не видно
  useEffect(() => {
    if (error || notice) bannerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [error, notice]);

  const backButton = (
    <button
      type="button"
      className="tg-pill-btn"
      style={{ minWidth: 74, height: 38, padding: '0 14px' }}
      onClick={() => {
        triggerHaptic('light');
        onBack();
      }}
    >
      {t('back')}
    </button>
  );

  if (!detail) {
    return (
      <>
        <AppHeader title="" left={backButton} />
        <div className="tg-content">
          <div
            className="tg-card-ios"
            style={{ padding: 24, textAlign: 'center', color: loading ? 'var(--hint_color)' : 'var(--festive-red)' }}
          >
            {loading ? t('loadingGroup') : error || t('groupLoadError')}
          </div>
        </div>
      </>
    );
  }

  const { group, members, exclusions, progress } = detail;
  const isOrganizer = group.myRole === 'organizer';

  async function runAction(action: () => Promise<unknown>, reload = true) {
    setActionBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
      triggerHaptic('success');
      if (reload) await loadAll();
    } catch (err) {
      triggerHaptic('error');
      setError((err as Error).message);
    } finally {
      setActionBusy(false);
    }
  }

  function handleCopyCode() {
    navigator.clipboard?.writeText(group.inviteCode).catch(() => {});
    triggerHaptic('success');
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  function openShareDialog(inviteUrl: string) {
    const text = tf('inviteShareText', { name: group.name, code: group.inviteCode });
    const shareLink = `https://t.me/share/url?url=${encodeURIComponent(inviteUrl)}&text=${encodeURIComponent(text)}`;
    const tg = getTelegramWebApp();
    if (tg?.openTelegramLink) tg.openTelegramLink(shareLink);
    else window.open(shareLink, '_blank');
  }

  function handleShareInvite() {
    triggerHaptic('light');
    const syncUrl = inviteLinkSync(group.inviteCode);
    if (syncUrl) {
      openShareDialog(syncUrl);
      return;
    }
    void inviteLink(group.inviteCode).then(openShareDialog);
  }

  function handleAddExclusion() {
    if (!exA || !exB || exA === exB) {
      setError(t('pickTwoMembers'));
      return;
    }
    void runAction(() =>
      apiRequest(`/groups/${groupId}/exclusions`, {
        method: 'POST',
        body: JSON.stringify({ userAId: exA, userBId: exB }),
      }),
    );
  }

  function sendReminder() {
    void runAction(async () => {
      const res = await apiRequest<{ notBought: number; notReceived: number }>(
        `/groups/${groupId}/send-reminder`,
        { method: 'POST' },
      );
      setNotice(
        res.notBought + res.notReceived === 0
          ? t('reminderNobody')
          : tf('reminderSent', { a: res.notBought, b: res.notReceived }),
      );
    }, false);
  }

  function cancelDraw() {
    setCancelOpen(false);
    void runAction(async () => {
      await apiRequest(`/groups/${groupId}/draw/cancel`, { method: 'POST' });
      // после отмены пар больше нет — loadAll их сам не сбросит
      setAssignment(null);
      setSantaStatus(null);
    });
  }

  async function leaveGroup() {
    setActionBusy(true);
    setError('');
    try {
      await apiRequest(`/groups/${groupId}/leave`, { method: 'POST' });
      triggerHaptic('success');
      setLeaveOpen(false);
      onGroupRemoved();
    } catch (err) {
      triggerHaptic('error');
      setError((err as Error).message);
      setLeaveOpen(false);
    } finally {
      setActionBusy(false);
    }
  }

  async function deleteGroupAction() {
    setActionBusy(true);
    setError('');
    try {
      await apiRequest(`/groups/${groupId}`, { method: 'DELETE' });
      triggerHaptic('success');
      setDeleteOpen(false);
      onGroupRemoved();
    } catch (err) {
      triggerHaptic('error');
      setError((err as Error).message);
      setDeleteOpen(false);
    } finally {
      setActionBusy(false);
    }
  }

  function openDates() {
    setDrawDateInput(toDateInput(group.drawDate));
    setGiftDateInput(toDateInput(group.giftDate));
    setDatesOpen(true);
  }

  function saveDates(e: React.FormEvent) {
    e.preventDefault();
    if (group.status === 'open' && giftDateInput < drawDateInput) {
      setError(t('giftBeforeDraw'));
      return;
    }
    void runAction(async () => {
      // как при создании группы: жеребьёвка в 12:00, вручение в 18:00 по местному времени
      await apiRequest(`/groups/${groupId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          drawDate: new Date(`${drawDateInput}T12:00:00`).toISOString(),
          giftDate: new Date(`${giftDateInput}T18:00:00`).toISOString(),
        }),
      });
      setDatesOpen(false);
      setNotice(t('datesSaved'));
    });
  }

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setThankPhoto(await resizeImageToDataUrl(file, 640));
      setThankSaved(false);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  function handleSendThankYou(e: React.FormEvent) {
    e.preventDefault();
    if (!thankText.trim()) return;
    void runAction(async () => {
      await apiRequest(`/groups/${groupId}/thank-you`, {
        method: 'POST',
        body: JSON.stringify({ text: thankText.trim(), photo: thankPhoto || undefined }),
      });
      setThankSaved(true);
    });
  }

  const memberOptions = members.map((m) => (
    <option key={m.id} value={m.id}>
      {m.name}
    </option>
  ));
  const myRevealedSanta = revealPairs?.find((p) => p.receiverId === currentUserId);
  const giftDayReached = isGiftDayNow(group.giftDate);

  return (
    <>
      <AppHeader
        title={group.name}
        left={backButton}
        right={
          <button
            type="button"
            className="tg-pill-btn"
            aria-label={t('share')}
            style={{ minWidth: 74, height: 38, padding: '0 14px' }}
            onClick={() => void handleShareInvite()}
          >
            <Share2 size={17} />
          </button>
        }
      />

      <div className="tg-content">
        <div className="tg-card-ios">
          <img
            src={group.coverUrl || '/assets/figma/card_cover.png'}
            alt={group.name}
            style={{ width: '100%', height: 132, objectFit: 'cover', display: 'block' }}
          />
          <div style={{ padding: '14px 18px 18px', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <h3 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>{group.name}</h3>
            <p style={{ margin: 0, fontSize: 14, color: 'var(--subtitle_text_color)' }}>
              {t('budgetShort')}: {group.budget.toLocaleString('ru-RU')} {group.currency} •{' '}
              {formatRuDate(group.drawDate)} — {formatRuDate(group.giftDate)}
            </p>
            {isOrganizer && group.status !== 'revealed' && (
              <button
                type="button"
                className="tg-text-btn"
                style={{ alignSelf: 'flex-start', display: 'inline-flex', alignItems: 'center', gap: 6, padding: 0 }}
                onClick={openDates}
              >
                <CalendarDays size={15} />
                {t('editDates')}
              </button>
            )}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                background: 'var(--custom-tertiary_bg_color)',
                borderRadius: 12,
                padding: '10px 12px',
                marginTop: 4,
              }}
            >
              <div>
                <span style={{ fontSize: 12, color: 'var(--hint_color)', display: 'block' }}>{t('inviteCode')}</span>
                <strong style={{ fontSize: 16, letterSpacing: '1.5px' }}>{group.inviteCode}</strong>
              </div>
              <button type="button" className="tg-pill-btn ghost" onClick={handleCopyCode}>
                <Copy size={14} />
                <span>{copied ? t('copied') : t('copy')}</span>
              </button>
            </div>
          </div>
        </div>

        {(error || notice) && (
          <div ref={bannerRef} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {error && (
              <div className="tg-card-ios" style={{ padding: '12px 16px', background: '#fef2f2', color: '#b91c1c', fontSize: 14 }}>
                {error}
              </div>
            )}
            {notice && (
              <div className="tg-card-ios" style={{ padding: '12px 16px', background: '#f0fdf4', color: '#15803d', fontSize: 14 }}>
                {notice}
              </div>
            )}
          </div>
        )}

        {/* день вручения: сначала игра «угадай Санту», потом все пары */}
        {group.status === 'revealed' && needsGuess && (
          <div
            className="tg-card-ios gift-pop"
            style={{
              padding: 20,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              color: '#fff',
              background: 'var(--xmas-red)',
            }}
          >
            <span style={{ fontSize: 13, letterSpacing: 2, textTransform: 'uppercase', color: '#fde68a' }}>
              Santa Wrapped
            </span>
            <h3 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: 24, fontWeight: 800, textTransform: 'uppercase', lineHeight: 1.05 }}>
              {t('revealReady')}
            </h3>
            <p style={{ margin: 0, fontSize: 15, opacity: 0.9 }}>{t('revealReadyText')}</p>
            <button
              type="button"
              className="wrapped-btn"
              onClick={() => {
                triggerHaptic('medium');
                setWrappedOpen(true);
              }}
            >
              <Search size={18} style={{ verticalAlign: 'middle', marginRight: 6 }} />
              {t('startInvestigation')}
            </button>
          </div>
        )}

        {group.status === 'revealed' && revealPairs && (
          <div
            className="tg-card-ios gift-pop"
            style={{
              padding: 18,
              background: 'linear-gradient(180deg, #fffbeb 0%, #ffffff 42%)',
              border: '1.5px solid #fde68a',
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <PartyPopper size={22} color="var(--xmas-green)" />
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>{t('secretsRevealed')}</h3>
            </div>

            {myRevealedSanta && (
              <div
                style={{
                  background: '#ffffff',
                  borderRadius: 16,
                  padding: 14,
                  border: '1px solid rgba(0,0,0,0.06)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                }}
              >
                <img
                  src={myRevealedSanta.giverAvatar}
                  alt={myRevealedSanta.giverName}
                  style={{ width: 52, height: 52, borderRadius: '999px', objectFit: 'cover' }}
                />
                <div style={{ flex: 1 }}>
                  <span style={{ fontSize: 12, color: 'var(--hint_color)' }}>{t('yourSantaWas')}</span>
                  <div style={{ fontSize: 17, fontWeight: 700 }}>{myRevealedSanta.giverName} 🎅</div>
                </div>
                <button
                  type="button"
                  className="tg-icon-btn"
                  aria-label={t('replayWrapped')}
                  onClick={() => setWrappedOpen(true)}
                >
                  <Sparkles size={20} color="var(--xmas-green)" />
                </button>
              </div>
            )}

            <button
              type="button"
              className="tg-button-ios"
              style={{ background: 'var(--xmas-green)', height: 44, fontSize: 15 }}
              onClick={() => {
                triggerHaptic('medium');
                setGroupWrappedOpen(true);
              }}
            >
              <Trophy size={17} />
              <span>{t('groupWrappedBtn')}</span>
            </button>

            {santaStatus && (
              <form onSubmit={handleSendThankYou} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <input ref={photoRef} type="file" accept="image/*" hidden onChange={handlePhotoUpload} />
                <OutlinedTextarea
                  label={t('thankLabel')}
                  inputBg="#ffffff"
                  placeholder={t('thankPlaceholder')}
                  value={thankText}
                  onChange={(e) => {
                    setThankText(e.target.value);
                    setThankSaved(false);
                  }}
                />
                {thankPhoto && (
                  <img
                    src={thankPhoto}
                    alt={t('giftPhoto')}
                    style={{ width: '100%', maxHeight: 200, objectFit: 'cover', borderRadius: 14 }}
                  />
                )}
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="tg-button-ios secondary"
                    style={{ flex: 1, height: 42, fontSize: 14 }}
                    onClick={() => photoRef.current?.click()}
                  >
                    <Camera size={16} />
                    <span>{thankPhoto ? t('otherPhoto') : t('giftPhoto')}</span>
                  </button>
                  <button
                    type="submit"
                    className="tg-button-ios"
                    disabled={actionBusy || !thankText.trim()}
                    style={{ flex: 1, height: 42, fontSize: 14 }}
                  >
                    {thankSaved ? t('thanksSent') : t('sayThanks')}
                  </button>
                </div>
              </form>
            )}

            <div>
              <strong style={{ fontSize: 14, display: 'block', marginBottom: 8 }}>{t('allPairs')}</strong>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {revealPairs.map((pair) => (
                  <div
                    key={pair.id}
                    style={{
                      background: '#fff',
                      borderRadius: 14,
                      padding: '10px 12px',
                      border: '1px solid rgba(0,0,0,0.06)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                    }}
                  >
                    <div style={{ fontSize: 14, fontWeight: 600 }}>
                      {pair.giverName} 🎁→ {pair.receiverName}
                    </div>
                    {pair.thankYouText && (
                      <div style={{ fontSize: 13, color: 'var(--subtitle_text_color)' }}>💬 «{pair.thankYouText}»</div>
                    )}
                    {pair.thankYouPhoto && (
                      <img
                        src={pair.thankYouPhoto}
                        alt={t('giftPhoto')}
                        style={{ width: '100%', maxHeight: 150, objectFit: 'cover', borderRadius: 10 }}
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {assignment && (
          <div className="tg-card-ios gift-pop" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>{t('youGiftTo')}</h3>
              {assignment.boughtAt && <span className="tg-chip open">{t('giftBoughtChip')}</span>}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <img
                src={assignment.recipient.avatarUrl}
                alt={assignment.recipient.name}
                style={{ width: 56, height: 56, borderRadius: '999px', objectFit: 'cover' }}
              />
              <div>
                <h3 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>{assignment.recipient.name}</h3>
                <p style={{ margin: '2px 0 0', fontSize: 13, color: 'var(--hint_color)' }}>{t('keepSecret')}</p>
              </div>
            </div>

            {assignment.recipient.avoidNote && (
              <div className="tg-input-group" style={{ '--input-bg': '#ffffff', marginTop: 4 } as React.CSSProperties}>
                <span className="tg-input-label danger">{t('avoidTitle')}</span>
                <div className="tg-textarea-field danger" style={{ minHeight: 'auto', resize: 'none', whiteSpace: 'pre-wrap' }}>
                  {assignment.recipient.avoidNote}
                </div>
              </div>
            )}

            <div>
              <strong style={{ fontSize: 14, display: 'block', marginBottom: 8 }}>
                {t('recipientWishlist')} ({assignment.recipient.wishlist.length})
              </strong>
              {assignment.recipient.wishlist.length === 0 ? (
                <p style={{ margin: 0, fontSize: 13, color: 'var(--hint_color)' }}>{t('recipientWishlistEmpty')}</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {assignment.recipient.wishlist.map((w) => (
                    <div
                      key={w.id}
                      style={{
                        background: 'var(--custom-tertiary_bg_color)',
                        borderRadius: 14,
                        padding: '10px 12px',
                        display: 'flex',
                        gap: 10,
                      }}
                    >
                      {w.imageUrl && (
                        <img className="wish-pick-thumb" src={w.imageUrl} alt="" referrerPolicy="no-referrer" />
                      )}
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: 14 }}>
                          {w.title} {w.sizeNote ? `(${w.sizeNote})` : ''}
                        </div>
                        {w.price && <div style={{ fontSize: 13, color: 'var(--festive-green)' }}>{w.price}</div>}
                        {w.comment && (
                          <div style={{ fontSize: 13, color: 'var(--subtitle_text_color)', marginTop: 2 }}>{w.comment}</div>
                        )}
                        {w.link && (
                          <a
                            href={w.link.startsWith('http') ? w.link : `https://${w.link}`}
                            target="_blank"
                            rel="noreferrer"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              fontSize: 12,
                              fontWeight: 600,
                              color: 'var(--link_color)',
                              marginTop: 4,
                              textDecoration: 'none',
                            }}
                          >
                            <ExternalLink size={12} /> {t('giftLink')}
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button
                type="button"
                className="tg-button-ios"
                disabled={actionBusy}
                onClick={() => {
                  // снимаем отметку сразу, а при покупке спрашиваем, что именно подарил
                  if (assignment.boughtAt) {
                    void runAction(() => apiRequest(`/groups/${groupId}/mark-bought`, { method: 'POST' }));
                  } else {
                    setGiftPickOpen(true);
                  }
                }}
                style={{ background: assignment.boughtAt ? 'var(--festive-green)' : 'var(--button_color)' }}
              >
                <CheckCircle2 size={18} />
                <span>{assignment.boughtAt ? t('giftBoughtChip') : t('markBought')}</span>
              </button>

              {group.status === 'drawn' && (
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="tg-button-ios secondary"
                    style={{ flex: 1, height: 44, fontSize: 14 }}
                    onClick={() => setElfOpen(true)}
                  >
                    <Sparkles size={16} />
                    <span>{t('askElf')}</span>
                  </button>
                  <button
                    type="button"
                    className="tg-button-ios secondary"
                    style={{ flex: 1, height: 44, fontSize: 14 }}
                    onClick={() => setLetterOpen(true)}
                  >
                    <Mail size={16} />
                    <span>{assignment.letter ? t('editLetter') : t('writeLetter')}</span>
                  </button>
                </div>
              )}

              <button
                type="button"
                className="tg-button-ios secondary"
                onClick={() => onOpenChat(groupId, 'to-recipient')}
              >
                <MessageCircle size={18} />
                <span>{t('writeRecipient')}</span>
              </button>
            </div>
          </div>
        )}

        {assignment && group.status !== 'revealed' && (
          <SecretFactsCard groupId={groupId} recipientName={assignment.recipient.name} />
        )}

        {santaStatus && (
          <div className="tg-card-ios" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>{t('yourSanta')}</h3>
              <span
                style={{
                  fontSize: 13,
                  fontWeight: 600,
                  color: santaStatus.boughtAt ? 'var(--festive-green)' : 'var(--hint_color)',
                }}
              >
                {santaStatus.boughtAt ? t('santaBought') : t('santaChoosing')}
              </span>
            </div>

            <div style={{ display: 'flex', gap: 10 }}>
              <button
                type="button"
                className="tg-button-ios"
                disabled={actionBusy}
                onClick={() =>
                  void runAction(() => apiRequest(`/groups/${groupId}/mark-received`, { method: 'POST' }))
                }
                style={{
                  flex: 1,
                  height: 44,
                  fontSize: 15,
                  background: santaStatus.receivedAt ? 'var(--festive-green)' : 'var(--button_color)',
                }}
              >
                <Gift size={17} />
                <span>{santaStatus.receivedAt ? t('receivedDone') : t('markReceived')}</span>
              </button>
              <button
                type="button"
                className="tg-button-ios secondary"
                style={{ flex: 1, height: 44, fontSize: 15 }}
                onClick={() => onOpenChat(groupId, 'from-santa')}
              >
                <MessageCircle size={17} />
                <span>{t('chatWithSanta')}</span>
              </button>
            </div>
          </div>
        )}

        {group.status !== 'open' && (
          <div className="tg-card-ios" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <strong style={{ fontSize: 16 }}>{t('groupProgress')}</strong>
            <ProgressRow
              label={t('progressBought')}
              value={progress.boughtCount}
              total={progress.total}
              color="var(--link_color)"
            />
            <ProgressRow
              label={t('progressReceived')}
              value={progress.receivedCount}
              total={progress.total}
              color="var(--festive-green)"
            />

            {isOrganizer && group.status === 'drawn' && (
              <>
                <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                  <button
                    type="button"
                    className="tg-button-ios secondary"
                    style={{ flex: 1, height: 42, fontSize: 14 }}
                    disabled={actionBusy}
                    onClick={sendReminder}
                  >
                    <Bell size={16} />
                    <span>{t('remind')}</span>
                  </button>
                  <button
                    type="button"
                    className="tg-button-ios"
                    style={{ flex: 1, height: 42, fontSize: 14, background: 'var(--xmas-green)' }}
                    disabled={actionBusy}
                    onClick={() => void runAction(() => apiRequest(`/groups/${groupId}/reveal`, { method: 'POST' }))}
                  >
                    <PartyPopper size={16} />
                    <span>{t('revealPairs')}</span>
                  </button>
                </div>
                {!giftDayReached && (
                  <p style={{ margin: 0, fontSize: 12, color: 'var(--hint_color)', textAlign: 'center' }}>
                    {tf('revealOnGiftDay', { date: formatRuDate(group.giftDate) })}
                  </p>
                )}
                <button
                  type="button"
                  className="tg-button-ios danger"
                  style={{ height: 40, fontSize: 14 }}
                  disabled={actionBusy}
                  onClick={() => setCancelOpen(true)}
                >
                  <RotateCcw size={15} />
                  <span>{t('cancelDraw')}</span>
                </button>
              </>
            )}
          </div>
        )}

        {isOrganizer && group.status === 'open' && (
          <div className="tg-card-ios" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <strong style={{ fontSize: 16 }}>{t('organizerPanel')}</strong>
              <p className="section-hint">{t('organizerHint')}</p>
            </div>

            {members.length >= 2 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <select
                    className="tg-input-field"
                    style={{ height: 42, fontSize: 14 }}
                    value={exA}
                    onChange={(e) => setExA(e.target.value)}
                  >
                    {memberOptions}
                  </select>
                  <select
                    className="tg-input-field"
                    style={{ height: 42, fontSize: 14 }}
                    value={exB}
                    onChange={(e) => setExB(e.target.value)}
                  >
                    {memberOptions}
                  </select>
                </div>
                <button
                  type="button"
                  className="tg-button-ios secondary"
                  style={{ height: 40, fontSize: 14 }}
                  disabled={actionBusy}
                  onClick={handleAddExclusion}
                >
                  <UserPlus size={16} />
                  <span>{t('addExclusion')}</span>
                </button>
              </div>
            )}

            {exclusions.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {exclusions.map((ex) => (
                  <div
                    key={ex.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      background: 'var(--custom-tertiary_bg_color)',
                      padding: '8px 12px',
                      borderRadius: 12,
                      fontSize: 13,
                    }}
                  >
                    <span>
                      {ex.userAName} ⇄ {ex.userBName}
                    </span>
                    <button
                      type="button"
                      className="tg-icon-btn"
                      style={{ color: 'var(--festive-red)' }}
                      onClick={() =>
                        void runAction(() =>
                          apiRequest(`/groups/${groupId}/exclusions/${ex.id}`, { method: 'DELETE' }),
                        )
                      }
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <button
              type="button"
              className="tg-button-ios"
              disabled={actionBusy}
              onClick={() => void runAction(() => apiRequest(`/groups/${groupId}/draw`, { method: 'POST' }))}
            >
              <Shuffle size={18} />
              <span>{actionBusy ? t('drawing') : t('runDraw')}</span>
            </button>
            {members.length < 3 && (
              <p style={{ margin: 0, fontSize: 12, color: 'var(--hint_color)', textAlign: 'center' }}>
                {tf('minMembers', { n: members.length })}
              </p>
            )}
          </div>
        )}

        {isOrganizer && group.status === 'open' && <CorporateCard groupId={groupId} />}

        <GroupWishlistCard groupId={groupId} />


        <PoolsCard groupId={groupId} members={members} currentUserId={currentUserId} currency={group.currency} />

        <MembersCard
          groupId={groupId}
          members={members}
          currentUserId={currentUserId}
          canRemove={isOrganizer && group.status === 'open'}
          onRemoved={() => void loadAll()}
        />

        {(group.status === 'open' || isOrganizer) && (
          <div className="tg-card-ios" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
            {group.status === 'open' && (
              <button
                type="button"
                className="tg-button-ios secondary"
                style={{ color: 'var(--festive-red)' }}
                disabled={actionBusy}
                onClick={() => {
                  triggerHaptic('light');
                  setLeaveOpen(true);
                }}
              >
                <LogOut size={17} />
                <span>{t('leaveGroup')}</span>
              </button>
            )}
            {isOrganizer && (
              <button
                type="button"
                className="tg-button-ios danger"
                disabled={actionBusy}
                onClick={() => {
                  triggerHaptic('light');
                  setDeleteOpen(true);
                }}
              >
                <Trash2 size={17} />
                <span>{t('deleteGroup')}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {assignment && (
        <>
          <LetterSheet
            groupId={groupId}
            open={letterOpen}
            initialText={assignment.letter}
            onClose={() => setLetterOpen(false)}
            onSaved={(text) => setAssignment((prev) => (prev ? { ...prev, letter: text } : prev))}
          />
          <ElfAiSheet groupId={groupId} open={elfOpen} onClose={() => setElfOpen(false)} />
          <GiftPickSheet
            open={giftPickOpen}
            options={assignment.recipient.wishlist.map((w) => w.title)}
            busy={actionBusy}
            onClose={() => setGiftPickOpen(false)}
            onConfirm={(giftTitle) => {
              setGiftPickOpen(false);
              void runAction(() =>
                apiRequest(`/groups/${groupId}/mark-bought`, {
                  method: 'POST',
                  body: JSON.stringify(giftTitle ? { giftTitle } : {}),
                }),
              );
            }}
          />
        </>
      )}

      <ConfirmSheet
        open={cancelOpen}
        title={t('cancelDrawTitle')}
        text={t('cancelDrawText')}
        confirmLabel={t('cancelDraw')}
        busy={actionBusy}
        onConfirm={cancelDraw}
        onClose={() => setCancelOpen(false)}
      />

      <ConfirmSheet
        open={leaveOpen}
        title={t('leaveGroupTitle')}
        text={t('leaveGroupText')}
        confirmLabel={t('leaveGroup')}
        busy={actionBusy}
        onConfirm={() => void leaveGroup()}
        onClose={() => setLeaveOpen(false)}
      />

      <ConfirmSheet
        open={deleteOpen}
        title={t('deleteGroupTitle')}
        text={t('deleteGroupText')}
        confirmLabel={t('deleteGroup')}
        busy={actionBusy}
        onConfirm={() => void deleteGroupAction()}
        onClose={() => setDeleteOpen(false)}
      />

      <DraggableBottomSheet open={datesOpen} onClose={() => setDatesOpen(false)} title={t('editDates')}>
        <form onSubmit={saveDates} style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 16, paddingTop: 8 }}>
          <OutlinedInput
            label={t('drawDateLabel')}
            inputBg="#ffffff"
            type="date"
            value={drawDateInput}
            min={toDateInput(new Date().toISOString())}
            disabled={group.status !== 'open'}
            onChange={(e) => setDrawDateInput(e.target.value)}
          />
          {group.status !== 'open' && (
            <p className="section-hint" style={{ marginTop: -8 }}>
              {t('drawDateLocked')}
            </p>
          )}
          <OutlinedInput
            label={t('giftDateLabel')}
            inputBg="#ffffff"
            type="date"
            value={giftDateInput}
            min={group.status === 'open' ? drawDateInput : toDateInput(new Date().toISOString())}
            required
            onChange={(e) => setGiftDateInput(e.target.value)}
          />
          {error && <p style={{ margin: 0, color: 'var(--festive-red)', fontSize: 13, textAlign: 'center' }}>{error}</p>}
          <button type="submit" className="tg-button-ios" disabled={actionBusy || !giftDateInput}>
            {actionBusy ? t('saving') : t('save')}
          </button>
        </form>
      </DraggableBottomSheet>

      {wrappedOpen && (
        <SantaWrapped
          groupId={groupId}
          onClose={(finished) => {
            setWrappedOpen(false);
            if (finished) void loadAll();
          }}
        />
      )}

      {groupWrappedOpen && (
        <GroupWrapped groupId={groupId} groupName={group.name} onClose={() => setGroupWrappedOpen(false)} />
      )}
    </>
  );
}
