import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Camera,
  CheckCircle2,
  Copy,
  ExternalLink,
  Gift,
  MessageCircle,
  PartyPopper,
  MoreVertical,
  Share2,
  Shuffle,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { AppHeader, OutlinedTextarea, formatRuDate, resizeImageToDataUrl } from '../components/UiKit';
import { apiRequest } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { getTelegramWebApp, triggerHaptic } from '../lib/telegram';
import type {
  GroupDetailResponse,
  MyAssignment,
  MySantaStatus,
  RevealPair,
  WishlistItem,
} from '../types';

type GroupWishlistItem = WishlistItem & { shared: number };

interface GroupDetailScreenProps {
  groupId: string;
  currentUserId: string;
  onBack: () => void;
  onOpenChat: (groupId: string, role: 'to-recipient' | 'from-santa') => void;
}

export function GroupDetailScreen({
  groupId,
  currentUserId,
  onBack,
  onOpenChat,
}: GroupDetailScreenProps) {
  const { t } = useI18n();
  const [detail, setDetail] = useState<GroupDetailResponse | null>(null);
  const [assignment, setAssignment] = useState<MyAssignment | null>(null);
  const [santaStatus, setSantaStatus] = useState<MySantaStatus | null>(null);
  const [revealPairs, setRevealPairs] = useState<RevealPair[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [myWishlist, setMyWishlist] = useState<GroupWishlistItem[]>([]);
  const [groupAvoid, setGroupAvoid] = useState('');
  const [memberMenuId, setMemberMenuId] = useState<string | null>(null);

  // Exclusion builder
  const [exA, setExA] = useState('');
  const [exB, setExB] = useState('');
  const [actionBusy, setActionBusy] = useState(false);

  // Thank-you form after reveal
  const [thankText, setThankText] = useState('');
  const [thankPhoto, setThankPhoto] = useState<string | null>(null);
  const [thankSaved, setThankSaved] = useState(false);
  const photoRef = useRef<HTMLInputElement | null>(null);

  async function loadAll() {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<GroupDetailResponse>(`/groups/${groupId}`);
      setDetail(res);
      const myWish = await apiRequest<{ items: GroupWishlistItem[]; avoidNote: string }>(
        `/groups/${groupId}/my-wishlist`,
      );
      setMyWishlist(myWish.items);
      setGroupAvoid(myWish.avoidNote);

      if (res.members.length >= 2) {
        setExA((prev) => prev || res.members[0].id);
        setExB((prev) => prev || res.members[1].id);
      }

      if (res.group.status !== 'open') {
        const [aRes, sRes] = await Promise.all([
          apiRequest<{ assignment: MyAssignment }>(`/groups/${groupId}/my-assignment`).catch(
            () => null,
          ),
          apiRequest<{ santaStatus: MySantaStatus }>(`/groups/${groupId}/my-santa-status`).catch(
            () => null,
          ),
        ]);
        if (aRes) setAssignment(aRes.assignment);
        if (sRes) {
          setSantaStatus(sRes.santaStatus);
          if (sRes.santaStatus.thankYouText) setThankText(sRes.santaStatus.thankYouText);
          if (sRes.santaStatus.thankYouPhoto) setThankPhoto(sRes.santaStatus.thankYouPhoto);
        }
      }

      if (res.group.status === 'revealed') {
        const revRes = await apiRequest<{ pairs: RevealPair[] }>(`/groups/${groupId}/reveal`).catch(
          () => null,
        );
        if (revRes) setRevealPairs(revRes.pairs);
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

  if (loading && !detail) {
    return (
      <div className="tg-content" style={{ paddingTop: 18 }}>
        <button type="button" className="tg-text-btn" onClick={onBack}>
          ← Назад
        </button>
        <div className="tg-card-ios" style={{ padding: 24, textAlign: 'center', color: 'var(--hint_color)' }}>
          Загрузка группы...
        </div>
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="tg-content" style={{ paddingTop: 18 }}>
        <button type="button" className="tg-text-btn" onClick={onBack}>
          ← Назад
        </button>
        <div className="tg-card-ios" style={{ padding: 24, color: 'var(--festive-red)' }}>
          {error || 'Не удалось загрузить группу'}
        </div>
      </div>
    );
  }

  const { group, members, exclusions, progress } = detail;
  const isOrganizer = group.myRole === 'organizer';

  async function toggleWish(item: GroupWishlistItem) {
    setActionBusy(true);
    setError('');
    try {
      await apiRequest(`/groups/${groupId}/my-wishlist/${item.id}`, {
        method: item.shared ? 'DELETE' : 'PUT',
      });
      setMyWishlist((previous) => previous.map((wish) => (
        wish.id === item.id ? { ...wish, shared: item.shared ? 0 : 1 } : wish
      )));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setActionBusy(false);
    }
  }

  async function saveGroupAvoid() {
    setActionBusy(true);
    setError('');
    try {
      await apiRequest(`/groups/${groupId}/my-avoid`, {
        method: 'PUT',
        body: JSON.stringify({ avoidNote: groupAvoid }),
      });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setActionBusy(false);
    }
  }

  async function removeMember(userId: string, name: string) {
    setMemberMenuId(null);
    if (!window.confirm(`${t('removeParticipantConfirm')} ${name}?`)) return;
    setActionBusy(true);
    setError('');
    try {
      await apiRequest(`/groups/${groupId}/members/${userId}`, { method: 'DELETE' });
      await loadAll();
    } catch (err) {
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

  function handleShareInvite() {
    triggerHaptic('light');
    const inviteUrl = `https://t.me/terricon_secret_santa_bot/tssb?startapp=join_${group.inviteCode}`;
    const text = `🎄 Приглашаю в «Тайный Санта» — группа «${group.name}»! Код входа: ${group.inviteCode}`;
    const shareLink = `https://t.me/share/url?url=${encodeURIComponent(inviteUrl)}&text=${encodeURIComponent(text)}`;
    const tg = getTelegramWebApp();
    if (tg?.openTelegramLink) {
      tg.openTelegramLink(shareLink);
    } else {
      window.open(shareLink, '_blank');
    }
  }

  async function handleAddExclusion() {
    if (!exA || !exB || exA === exB) {
      setError('Выберите двух разных участников для исключения');
      return;
    }
    triggerHaptic('light');
    setActionBusy(true);
    setError('');
    try {
      await apiRequest(`/groups/${groupId}/exclusions`, {
        method: 'POST',
        body: JSON.stringify({ userAId: exA, userBId: exB }),
      });
      await loadAll();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setActionBusy(false);
    }
  }

  async function handleDeleteExclusion(exclusionId: string) {
    triggerHaptic('light');
    setActionBusy(true);
    try {
      await apiRequest(`/groups/${groupId}/exclusions/${exclusionId}`, { method: 'DELETE' });
      await loadAll();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setActionBusy(false);
    }
  }

  async function handleRunDraw() {
    triggerHaptic('medium');
    setActionBusy(true);
    setError('');
    try {
      await apiRequest(`/groups/${groupId}/draw`, { method: 'POST' });
      triggerHaptic('success');
      await loadAll();
    } catch (err) {
      triggerHaptic('error');
      setError((err as Error).message);
    } finally {
      setActionBusy(false);
    }
  }

  async function handleToggleBought() {
    triggerHaptic('medium');
    setActionBusy(true);
    try {
      const res = await apiRequest<{ boughtAt: string | null }>(`/groups/${groupId}/mark-bought`, {
        method: 'POST',
      });
      setAssignment((prev) => (prev ? { ...prev, boughtAt: res.boughtAt } : prev));
      triggerHaptic('success');
      await loadAll();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setActionBusy(false);
    }
  }

  async function handleToggleReceived() {
    triggerHaptic('medium');
    setActionBusy(true);
    try {
      const res = await apiRequest<{ receivedAt: string | null }>(
        `/groups/${groupId}/mark-received`,
        { method: 'POST' },
      );
      setSantaStatus((prev) => (prev ? { ...prev, receivedAt: res.receivedAt } : prev));
      triggerHaptic('success');
      await loadAll();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setActionBusy(false);
    }
  }

  async function handleSendReminder() {
    triggerHaptic('light');
    setActionBusy(true);
    try {
      await apiRequest(`/groups/${groupId}/send-reminder`, { method: 'POST' });
      triggerHaptic('success');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setActionBusy(false);
    }
  }

  async function handleReveal() {
    triggerHaptic('medium');
    setActionBusy(true);
    try {
      await apiRequest(`/groups/${groupId}/reveal`, { method: 'POST' });
      triggerHaptic('success');
      await loadAll();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setActionBusy(false);
    }
  }

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await resizeImageToDataUrl(file, 640);
      setThankPhoto(dataUrl);
      triggerHaptic('success');
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleSendThankYou(e: React.FormEvent) {
    e.preventDefault();
    if (!thankText.trim()) return;
    triggerHaptic('medium');
    setActionBusy(true);
    try {
      await apiRequest(`/groups/${groupId}/thank-you`, {
        method: 'POST',
        body: JSON.stringify({ text: thankText.trim(), photo: thankPhoto || undefined }),
      });
      setThankSaved(true);
      triggerHaptic('success');
      await loadAll();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setActionBusy(false);
    }
  }

  const myRevealedSanta = revealPairs?.find((p) => p.receiverId === currentUserId);

  return (
    <>
      <AppHeader
        title={group.name}
        left={
          <button
            type="button"
            className="tg-pill-btn"
            onClick={() => {
              triggerHaptic('light');
              onBack();
            }}
          >
            {t('back')}
          </button>
        }
        right={
          <button type="button" className="tg-pill-btn ghost" onClick={handleShareInvite}>
            <Share2 size={15} />
            <span>{t('share')}</span>
          </button>
        }
      />

      <div className="tg-content">

      {/* Group hero summary card */}
      <div className="tg-card-ios">
        <img
          src={group.coverUrl || '/assets/figma/card_cover.png'}
          alt={group.name}
          style={{ width: '100%', height: 132, objectFit: 'cover', display: 'block' }}
        />
        <div style={{ padding: '14px 18px 18px', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <div>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>{group.name}</h3>
              <p style={{ margin: '2px 0 0', fontSize: 14, color: 'var(--subtitle_text_color)' }}>
                Бюджет: {group.budget.toLocaleString('en-US')} {group.currency} •{' '}
                {formatRuDate(group.drawDate)} — {formatRuDate(group.giftDate)}
              </p>
            </div>
          </div>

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
              <span style={{ fontSize: 12, color: 'var(--hint_color)', display: 'block' }}>
                Код приглашения
              </span>
              <strong style={{ fontSize: 16, letterSpacing: '1.5px' }}>{group.inviteCode}</strong>
            </div>
            <button type="button" className="tg-pill-btn ghost" onClick={handleCopyCode}>
              <Copy size={14} />
              <span>{copied ? 'Скопировано!' : 'Копировать'}</span>
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div
          className="tg-card-ios"
          style={{ padding: '12px 16px', background: '#fef2f2', color: '#b91c1c', fontSize: 14 }}
        >
          {error}
        </div>
      )}

      <div className="tg-card-ios" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <strong style={{ fontSize: 16 }}>{t('myGroupWishlist')}</strong>
        <p style={{ margin: 0, fontSize: 13, color: 'var(--hint_color)' }}>{t('privateWishlistHint')}</p>
        {myWishlist.length === 0 && (
          <p style={{ margin: 0, fontSize: 13 }}>{t('addPersonalWishesFirst')}</p>
        )}
        {myWishlist.map((item) => (
          <label key={item.id} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14 }}>
            <input
              type="checkbox"
              checked={!!item.shared}
              disabled={actionBusy}
              onChange={() => void toggleWish(item)}
            />
            <span>{item.title}</span>
          </label>
        ))}
        <label className="tg-input-label danger" htmlFor="group-avoid">
          {t('groupAvoidLabel')}
        </label>
        <textarea
          id="group-avoid"
          className="tg-textarea-field danger"
          value={groupAvoid}
          maxLength={1000}
          onChange={(e) => setGroupAvoid(e.target.value)}
        />
        <button
          type="button"
          className="tg-button-ios secondary"
          disabled={actionBusy}
          onClick={() => void saveGroupAvoid()}
        >
          {t('save')}
        </button>
      </div>

      {/* POST-DRAW: My Recipient Card */}
      {assignment && (
        <div className="tg-card-ios gift-pop" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <h3 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>Кому вы дарите</h3>
            {assignment.boughtAt && <span className="tg-chip open">Подарок куплен ✓</span>}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <img
              src={assignment.recipient.avatarUrl}
              alt={assignment.recipient.name}
              style={{ width: 56, height: 56, borderRadius: '999px', objectFit: 'cover' }}
            />
            <div>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>{assignment.recipient.name}</h3>
              <p style={{ margin: '2px 0 0', fontSize: 13, color: 'var(--hint_color)' }}>
                Держите пару в секрете до вручения!
              </p>
            </div>
          </div>

          {assignment.recipient.avoidNote && (
            <div
              className="tg-input-group"
              style={{ '--input-bg': '#ffffff', marginTop: 4 } as React.CSSProperties}
            >
              <span className="tg-input-label danger">Что точно не дарить</span>
              <div
                className="tg-textarea-field danger"
                style={{
                  minHeight: 'auto',
                  resize: 'none',
                  whiteSpace: 'pre-wrap',
                }}
              >
                {assignment.recipient.avoidNote}
              </div>
            </div>
          )}

          <div>
            <strong style={{ fontSize: 14, display: 'block', marginBottom: 8 }}>
              Вишлист получателя ({assignment.recipient.wishlist.length})
            </strong>
            {assignment.recipient.wishlist.length === 0 ? (
              <p style={{ margin: 0, fontSize: 13, color: 'var(--hint_color)' }}>
                Получатель ещё не заполнил вишлист — спросите в анонимном чате!
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {assignment.recipient.wishlist.map((w) => (
                  <div
                    key={w.id}
                    style={{
                      background: 'var(--custom-tertiary_bg_color)',
                      borderRadius: 14,
                      padding: '10px 12px',
                    }}
                  >
                    <div style={{ fontWeight: 600, fontSize: 14 }}>
                      {w.title} {w.sizeNote ? `(${w.sizeNote})` : ''}
                    </div>
                    {w.comment && (
                      <div style={{ fontSize: 13, color: 'var(--subtitle_text_color)', marginTop: 2 }}>
                        {w.comment}
                      </div>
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
                        <ExternalLink size={12} /> Ссылка на подарок
                      </a>
                    )}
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
              onClick={handleToggleBought}
              style={{
                background: assignment.boughtAt ? 'var(--festive-green)' : 'var(--button_color)',
              }}
            >
              <CheckCircle2 size={18} />
              <span>{assignment.boughtAt ? 'Подарок куплен ✓' : 'Отметить «Подарок куплен»'}</span>
            </button>

            <button
              type="button"
              className="tg-button-ios secondary"
              onClick={() => onOpenChat(groupId, 'to-recipient')}
            >
              <MessageCircle size={18} />
              <span>Написать получателю анонимно</span>
            </button>
          </div>
        </div>
      )}

      {/* POST-DRAW: My Secret Santa Status (strictly anonymous) */}
      {santaStatus && (
        <div className="tg-card-ios" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <h3 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>Ваш Тайный Санта</h3>
            <span style={{ fontSize: 13, fontWeight: 600, color: santaStatus.boughtAt ? 'var(--festive-green)' : 'var(--hint_color)' }}>
              {santaStatus.boughtAt ? 'Подарок куплен!' : 'Выбирает подарок'}
            </span>
          </div>

          <div style={{ display: 'flex', gap: 10 }}>
            <button
              type="button"
              className="tg-button-ios"
              disabled={actionBusy}
              onClick={handleToggleReceived}
              style={{
                flex: 1,
                height: 44,
                fontSize: 15,
                background: santaStatus.receivedAt ? 'var(--festive-green)' : 'var(--button_color)',
              }}
            >
              <Gift size={17} />
              <span>{santaStatus.receivedAt ? 'Получен ✓' : 'Подарок получен'}</span>
            </button>
            <button
              type="button"
              className="tg-button-ios secondary"
              style={{ flex: 1, height: 44, fontSize: 15 }}
              onClick={() => onOpenChat(groupId, 'from-santa')}
            >
              <MessageCircle size={17} />
              <span>Чат с Сантой</span>
            </button>
          </div>
        </div>
      )}

      {/* BONUS: Reveal Celebration & Thank-You Photo */}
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
            <PartyPopper size={22} color="#d97706" />
            <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>Тайны раскрыты!</h3>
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
              <div>
                <span style={{ fontSize: 12, color: 'var(--hint_color)' }}>Вашим Тайным Сантой был(а):</span>
                <div style={{ fontSize: 17, fontWeight: 700 }}>{myRevealedSanta.giverName} 🎅</div>
              </div>
            </div>
          )}

          {/* Thank-you note + gift photo */}
          <form onSubmit={handleSendThankYou} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <input
              ref={photoRef}
              type="file"
              accept="image/*"
              hidden
              onChange={handlePhotoUpload}
            />
            <OutlinedTextarea
              label="Благодарность вашему Санте"
              inputBg="#ffffff"
              placeholder="Напишите тёплые слова за подарок..."
              value={thankText}
              onChange={(e) => {
                setThankText(e.target.value);
                setThankSaved(false);
              }}
            />
            {thankPhoto && (
              <img
                src={thankPhoto}
                alt="Фото подарка"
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
                <span>{thankPhoto ? 'Другое фото' : 'Фото подарка'}</span>
              </button>
              <button
                type="submit"
                className="tg-button-ios"
                disabled={actionBusy || !thankText.trim()}
                style={{ flex: 1, height: 42, fontSize: 14 }}
              >
                {thankSaved ? 'Отправлено ✓' : 'Поблагодарить'}
              </button>
            </div>
          </form>

          <div>
            <strong style={{ fontSize: 14, display: 'block', marginBottom: 8 }}>Все пары группы</strong>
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
                    <div style={{ fontSize: 13, color: 'var(--subtitle_text_color)' }}>
                      💬 «{pair.thankYouText}»
                    </div>
                  )}
                  {pair.thankYouPhoto && (
                    <img
                      src={pair.thankYouPhoto}
                      alt="Gift"
                      style={{ width: '100%', maxHeight: 150, objectFit: 'cover', borderRadius: 10 }}
                    />
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Organizer Progress Card (Post-draw, aggregate ONLY) */}
      {group.status !== 'open' && (
        <div className="tg-card-ios" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <strong style={{ fontSize: 16 }}>Общий прогресс группы</strong>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
                <span>Подарки куплены</span>
                <strong>
                  {progress.boughtCount} / {progress.total}
                </strong>
              </div>
              <div style={{ height: 8, borderRadius: 999, background: '#e5e7eb', overflow: 'hidden' }}>
                <div
                  style={{
                    width: `${progress.total ? (progress.boughtCount / progress.total) * 100 : 0}%`,
                    height: '100%',
                    background: 'var(--link_color)',
                    transition: 'width 0.3s ease',
                  }}
                />
              </div>
            </div>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
                <span>Подарки получены</span>
                <strong>
                  {progress.receivedCount} / {progress.total}
                </strong>
              </div>
              <div style={{ height: 8, borderRadius: 999, background: '#e5e7eb', overflow: 'hidden' }}>
                <div
                  style={{
                    width: `${progress.total ? (progress.receivedCount / progress.total) * 100 : 0}%`,
                    height: '100%',
                    background: 'var(--festive-green)',
                    transition: 'width 0.3s ease',
                  }}
                />
              </div>
            </div>
          </div>

          {isOrganizer && group.status === 'drawn' && (
            <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
              <button
                type="button"
                className="tg-button-ios secondary"
                style={{ flex: 1, height: 42, fontSize: 14 }}
                disabled={actionBusy}
                onClick={handleSendReminder}
              >
                <Bell size={16} />
                <span>Напомнить</span>
              </button>
              <button
                type="button"
                className="tg-button-ios"
                style={{ flex: 1, height: 42, fontSize: 14, background: '#d97706' }}
                disabled={actionBusy}
                onClick={handleReveal}
              >
                <PartyPopper size={16} />
                <span>Раскрыть пары</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* PRE-DRAW: Organizer Controls (Exclusions + Launch Draw) */}
      {isOrganizer && group.status === 'open' && (
        <div className="tg-card-ios" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <strong style={{ fontSize: 16 }}>Панель организатора</strong>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--hint_color)' }}>
              Настройте исключения (например, пары или члены семьи не дарят друг другу) и запустите жеребьёвку.
            </p>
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
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
                <select
                  className="tg-input-field"
                  style={{ height: 42, fontSize: 14 }}
                  value={exB}
                  onChange={(e) => setExB(e.target.value)}
                >
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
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
                <span>Добавить исключение (не дарят друг другу)</span>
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
                    onClick={() => handleDeleteExclusion(ex.id)}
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
            onClick={handleRunDraw}
          >
            <Shuffle size={18} />
            <span>{actionBusy ? 'Проводим жеребьёвку...' : 'Запустить жеребьёвку'}</span>
          </button>
          {members.length < 3 && (
            <p style={{ margin: 0, fontSize: 12, color: 'var(--hint_color)', textAlign: 'center' }}>
              Для запуска жеребьёвки нужно минимум 3 участника (сейчас {members.length}).
            </p>
          )}
        </div>
      )}

      {/* Members List */}
      <div className="tg-card-ios" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <strong style={{ fontSize: 16 }}>Участники ({members.length})</strong>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {members.map((m) => (
            <div key={m.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <img
                  src={m.avatarUrl}
                  alt={m.name}
                  style={{ width: 38, height: 38, borderRadius: '999px', objectFit: 'cover' }}
                />
                <span style={{ fontSize: 15, fontWeight: 500 }}>
                  {m.name} {m.id === currentUserId ? '(Вы)' : ''}
                </span>
              </div>
              {m.role === 'organizer' && <span className="tg-chip open">Организатор</span>}
              {isOrganizer && group.status === 'open' && m.id !== currentUserId && (
                <div style={{ position: 'relative' }}>
                  <button
                    type="button"
                    className="tg-icon-btn"
                    aria-label={t('participantActions')}
                    aria-expanded={memberMenuId === m.id}
                    onClick={() => setMemberMenuId(memberMenuId === m.id ? null : m.id)}
                  >
                    <MoreVertical size={20} />
                  </button>
                  {memberMenuId === m.id && (
                    <button
                      type="button"
                      className="tg-pill-btn danger"
                      disabled={actionBusy}
                      style={{ position: 'absolute', right: 0, top: '100%', zIndex: 2, whiteSpace: 'nowrap' }}
                      onClick={() => void removeMember(m.id, m.name)}
                    >
                      {t('removeParticipant')}
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
      </div>
    </>
  );
}
