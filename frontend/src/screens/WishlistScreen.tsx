import React, { useEffect, useRef, useState } from 'react';
import { Ban, ExternalLink, Link2, Plus, Trash2 } from 'lucide-react';
import { AppHeader, ConfirmSheet, DraggableBottomSheet, OutlinedInput } from '../components/UiKit';
import { apiRequest } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { triggerHaptic } from '../lib/telegram';
import type { WishlistItem } from '../types';

interface SwipeableWishCardProps {
  item: WishlistItem;
  isOpen: boolean;
  onSwipeOpen: (id: string | null) => void;
  onEdit: (item: WishlistItem) => void;
  onDelete: (id: string) => Promise<void>;
  onAskDelete: (item: WishlistItem) => void;
}

const REVEAL_WIDTH = 88;
const FULL_DELETE_THRESHOLD = 170;

function SwipeableWishCard({
  item,
  isOpen,
  onSwipeOpen,
  onEdit,
  onDelete,
  onAskDelete,
}: SwipeableWishCardProps) {
  const { t, tf } = useI18n();
  const groupNames = item.groups?.map((g) => g.name).join(', ');
  const [offsetX, setOffsetX] = useState(isOpen ? -REVEAL_WIDTH : 0);
  const [dragging, setDragging] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const cardRef = useRef<HTMLDivElement | null>(null);
  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const baseOffsetRef = useRef(0);
  const axisLockRef = useRef<'none' | 'x' | 'y'>('none');

  useEffect(() => {
    if (!dragging && !deleting) {
      setOffsetX(isOpen ? -REVEAL_WIDTH : 0);
    }
  }, [isOpen, dragging, deleting]);

  async function commitDelete() {
    if (deleting) return;
    triggerHaptic('medium');
    setDeleting(true);
    const width = cardRef.current?.offsetWidth || 360;
    setOffsetX(-width);
    setTimeout(() => {
      void onDelete(item.id);
    }, 200);
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (deleting) return;
    if ((e.target as HTMLElement).closest('button, a')) return;
    startXRef.current = e.clientX;
    startYRef.current = e.clientY;
    baseOffsetRef.current = isOpen ? -REVEAL_WIDTH : 0;
    axisLockRef.current = 'none';
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragging || deleting) return;
    const dx = e.clientX - startXRef.current;
    const dy = e.clientY - startYRef.current;

    if (axisLockRef.current === 'none') {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      axisLockRef.current = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      if (axisLockRef.current === 'x') {
        onSwipeOpen(item.id);
      }
    }

    if (axisLockRef.current !== 'x') return;

    const width = cardRef.current?.offsetWidth || 360;
    const next = Math.min(0, Math.max(-width, baseOffsetRef.current + dx));
    setOffsetX(next);
  }

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragging || deleting) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDragging(false);

    if (axisLockRef.current !== 'x') {
      if (isOpen) {
        onSwipeOpen(null);
        setOffsetX(0);
      }
      return;
    }

    const width = cardRef.current?.offsetWidth || 360;
    const fullLimit = Math.max(FULL_DELETE_THRESHOLD, width * 0.46);

    if (offsetX <= -fullLimit) {
      void commitDelete();
    } else if (offsetX <= -REVEAL_WIDTH * 0.45) {
      setOffsetX(-REVEAL_WIDTH);
      onSwipeOpen(item.id);
    } else {
      setOffsetX(0);
      onSwipeOpen(null);
    }
  }

  return (
    <div ref={cardRef} className={`tg-wish-swipe-wrap ${deleting ? 'deleting' : ''}`}>
      <button
        type="button"
        className="tg-wish-delete-bg"
        aria-label={t('delete')}
        onClick={() => void commitDelete()}
      >
        <div className="tg-wish-delete-icon-box">
          <img
            src="/assets/figma/delete_24.svg"
            alt="Delete"
            style={{ width: 24, height: 24, display: 'block' }}
          />
        </div>
      </button>

      <div
        className="tg-wish-card"
        style={{
          transform: `translateX(${offsetX}px)`,
          transition: dragging ? 'none' : 'transform 0.22s cubic-bezier(0.22, 1, 0.36, 1)',
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          {item.imageUrl && (
            <img
              src={item.imageUrl}
              alt=""
              referrerPolicy="no-referrer"
              style={{ width: 44, height: 44, borderRadius: 10, objectFit: 'cover', flexShrink: 0 }}
              onError={(e) => (e.currentTarget.style.display = 'none')}
            />
          )}
          <h3
            style={{
              margin: 0,
              fontSize: 15,
              fontWeight: 600,
              lineHeight: '20px',
              letterSpacing: '-0.23px',
              color: '#000000',
              flex: 1,
            }}
          >
            {item.title}
          </h3>
          <button
            type="button"
            className="tg-icon-btn"
            aria-label={t('delete')}
            style={{ color: 'var(--festive-red)' }}
            onClick={() => {
              triggerHaptic('light');
              onAskDelete(item);
            }}
          >
            <Trash2 size={20} />
          </button>
          <button
            type="button"
            className="tg-icon-btn"
            aria-label="Edit"
            onClick={() => {
              triggerHaptic('light');
              onEdit(item);
            }}
          >
            <img
              src="/assets/figma/edit_24.svg"
              alt="Edit"
              style={{ width: 24, height: 24, display: 'block' }}
            />
          </button>
        </div>

        {item.price && (
          <p style={{ margin: 0, fontSize: 15, fontWeight: 600, color: 'var(--festive-green)' }}>{item.price}</p>
        )}

        {item.sizeNote && (
          <p
            style={{
              margin: 0,
              fontSize: 15,
              lineHeight: '22px',
              letterSpacing: '0.15px',
              color: '#a2acb0',
            }}
          >
            {t('additionalPrefix')} {item.sizeNote}
          </p>
        )}

        {item.comment && (
          <p
            style={{
              margin: 0,
              fontSize: 15,
              lineHeight: '22px',
              letterSpacing: '0.15px',
              color: '#a2acb0',
            }}
          >
            {t('commentsPrefix')} {item.comment}
          </p>
        )}

        {item.link && (
          <a
            href={item.link.startsWith('http') ? item.link : `https://${item.link}`}
            target="_blank"
            rel="noreferrer"
            style={{
              marginTop: 4,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              fontSize: 14,
              fontWeight: 600,
              color: 'var(--link_color)',
              textDecoration: 'none',
              alignSelf: 'flex-start',
            }}
          >
            <ExternalLink size={14} />
            <span>{t('openLink')}</span>
          </a>
        )}

        <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--hint_color)' }}>
          {groupNames ? tf('inGroups', { groups: groupNames }) : t('privateWish')}
        </p>
      </div>
    </div>
  );
}

export function WishlistScreen() {
  const { t, tf } = useI18n();
  const [items, setItems] = useState<WishlistItem[]>([]);
  const [avoidNote, setAvoidNote] = useState('');
  const [savedAvoid, setSavedAvoid] = useState('');
  const [loading, setLoading] = useState(true);
  const [giftSheetOpen, setGiftSheetOpen] = useState(false);
  const [editing, setEditing] = useState<WishlistItem | null>(null);
  const [openSwipeId, setOpenSwipeId] = useState<string | null>(null);

  const [notSheetOpen, setNotSheetOpen] = useState(false);
  const avoidTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const commentTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const [title, setTitle] = useState('');
  const [sizeNote, setSizeNote] = useState('');
  const [comment, setComment] = useState('');
  const [link, setLink] = useState('');
  const [price, setPrice] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [fetchingLink, setFetchingLink] = useState(false);
  const [toDelete, setToDelete] = useState<WishlistItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [avoidSaving, setAvoidSaving] = useState(false);
  const [error, setError] = useState('');

  async function loadWishlist() {
    setLoading(true);
    try {
      const res = await apiRequest<{ items: WishlistItem[]; avoidNote: string }>('/wishlist');
      setItems(res.items);
      setAvoidNote(res.avoidNote || '');
      setSavedAvoid(res.avoidNote || '');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadWishlist();
  }, []);

  function syncTextareaHeight(el: HTMLTextAreaElement | null, minH = 80, maxH = 260) {
    if (!el) return;
    el.style.height = 'auto';
    const next = Math.min(Math.max(el.scrollHeight, minH), maxH);
    el.style.height = `${next}px`;
    el.style.overflowY = el.scrollHeight > maxH ? 'auto' : 'hidden';
  }

  useEffect(() => {
    if (notSheetOpen) {
      const id = requestAnimationFrame(() => syncTextareaHeight(avoidTextareaRef.current, 80, 300));
      return () => cancelAnimationFrame(id);
    }
  }, [notSheetOpen, avoidNote]);

  useEffect(() => {
    if (giftSheetOpen) {
      const id = requestAnimationFrame(() => syncTextareaHeight(commentTextareaRef.current, 80, 200));
      return () => cancelAnimationFrame(id);
    }
  }, [giftSheetOpen, comment]);

  function openNotSheet() {
    triggerHaptic('light');
    setOpenSwipeId(null);
    setAvoidNote(savedAvoid);
    setError('');
    setNotSheetOpen(true);
  }

  function openNewForm() {
    setOpenSwipeId(null);
    setEditing(null);
    setTitle('');
    setSizeNote('');
    setComment('');
    setLink('');
    setPrice('');
    setImageUrl('');
    setError('');
    setGiftSheetOpen(true);
  }

  function openEditForm(item: WishlistItem) {
    setOpenSwipeId(null);
    setEditing(item);
    setTitle(item.title);
    setSizeNote(item.sizeNote);
    setComment(item.comment);
    setLink(item.link);
    setPrice(item.price ?? '');
    setImageUrl(item.imageUrl ?? '');
    setError('');
    setGiftSheetOpen(true);
  }

  async function fillFromLink() {
    if (!link.trim()) return;
    triggerHaptic('light');
    setFetchingLink(true);
    setError('');
    try {
      const { preview } = await apiRequest<{ preview: { title: string; imageUrl: string; price: string } }>(
        '/wishlist/preview-link',
        { method: 'POST', body: JSON.stringify({ url: link.trim() }) },
      );
      if (preview.title) setTitle(preview.title);
      if (preview.price) setPrice(preview.price);
      setImageUrl(preview.imageUrl);
      triggerHaptic('success');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setFetchingLink(false);
    }
  }

  async function handleSaveItem(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    triggerHaptic('medium');
    setSaving(true);
    setError('');
    try {
      if (editing) {
        const res = await apiRequest<{ item: WishlistItem }>(`/wishlist/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ title, sizeNote, comment, link, price, imageUrl }),
        });
        setItems((prev) => prev.map((it) => (it.id === editing.id ? res.item : it)));
      } else {
        const res = await apiRequest<{ item: WishlistItem }>('/wishlist', {
          method: 'POST',
          body: JSON.stringify({ title, sizeNote, comment, link, price, imageUrl }),
        });
        setItems((prev) => [res.item, ...prev]);
      }
      triggerHaptic('success');
      setGiftSheetOpen(false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(itemId: string) {
    triggerHaptic('light');
    try {
      await apiRequest(`/wishlist/${itemId}`, { method: 'DELETE' });
      setItems((prev) => prev.filter((it) => it.id !== itemId));
      if (openSwipeId === itemId) setOpenSwipeId(null);
      setToDelete(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleSaveAvoid(e: React.FormEvent) {
    e.preventDefault();
    triggerHaptic('medium');
    setAvoidSaving(true);
    setError('');
    try {
      const res = await apiRequest<{ avoidNote: string }>('/wishlist/avoid', {
        method: 'PUT',
        body: JSON.stringify({ avoidNote }),
      });
      setSavedAvoid(res.avoidNote);
      triggerHaptic('success');
      setNotSheetOpen(false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setAvoidSaving(false);
    }
  }

  return (
    <>
      <AppHeader
        title={t('tabWishlist')}
        left={
          <button
            type="button"
            className="tg-pill-btn danger"
            aria-label={t('notToGiftLabel')}
            style={{ height: 36, padding: '0 12px', gap: 4, fontSize: 14, whiteSpace: 'nowrap' }}
            onClick={openNotSheet}
          >
            <Ban size={16} strokeWidth={2.4} />
            <span>{t('notToGiftShort')}</span>
          </button>
        }
        right={
          <button
            type="button"
            className="tg-pill-btn"
            aria-label={t('add')}
            style={{ minWidth: 44, height: 36, padding: '0 12px' }}
            onClick={() => {
              triggerHaptic('light');
              openNewForm();
            }}
          >
            <Plus size={18} strokeWidth={2.5} />
          </button>
        }
      />

      <div className="tg-content" style={{ paddingLeft: 0, paddingRight: 0, paddingTop: 0, gap: 0 }}>
        {loading ? (
          <div style={{ padding: '12px 13px' }}>
            <div className="tg-card-ios" style={{ padding: 24, textAlign: 'center', color: 'var(--hint_color)' }}>
              ...
            </div>
          </div>
        ) : items.length === 0 ? (
          <div style={{ padding: '12px 13px' }}>
            <div className="tg-card-ios" style={{ padding: 24, textAlign: 'center' }}>
              <p style={{ margin: '0 0 12px', color: 'var(--hint_color)', fontSize: 15 }}>
                {t('emptyWishlist')}
              </p>
              <button type="button" className="tg-button-ios secondary" onClick={openNewForm}>
                {t('addFirstWish')}
              </button>
            </div>
          </div>
        ) : (
          <div className="wish-list">
            {items.map((item) => (
              <SwipeableWishCard
                key={item.id}
                item={item}
                isOpen={openSwipeId === item.id}
                onSwipeOpen={setOpenSwipeId}
                onEdit={openEditForm}
                onDelete={handleDelete}
                onAskDelete={(it) => {
                  setOpenSwipeId(null);
                  setToDelete(it);
                }}
              />
            ))}
          </div>
        )}
      </div>

      {/* Draggable bottom sheet for Gift (+ Add / Edit) matching Figma 21:3471 */}
      <DraggableBottomSheet
        open={giftSheetOpen}
        onClose={() => {
          if (!saving) setGiftSheetOpen(false);
        }}
        title={t('giftModalTitle')}
        ariaLabel={t('giftModalTitle')}
      >
        <form
          onSubmit={handleSaveItem}
          style={{
            width: '100%',
            display: 'flex',
            flexDirection: 'column',
            gap: 18,
            paddingTop: 12,
          }}
        >
          <OutlinedInput
            label={t('giftLabel')}
            inputBg="#ffffff"
            placeholder={t('giftPlaceholder')}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
          />

          <OutlinedInput
            label={t('optionalLabel')}
            inputBg="#ffffff"
            placeholder={t('optionalPlaceholder')}
            value={sizeNote}
            onChange={(e) => setSizeNote(e.target.value)}
          />

          <OutlinedInput
            label={t('linkLabel')}
            inputBg="#ffffff"
            placeholder="https://..."
            value={link}
            onChange={(e) => setLink(e.target.value)}
          />
          {link.trim().length > 6 && (
            <button
              type="button"
              className="tg-button-ios secondary"
              style={{ height: 40, fontSize: 14, marginTop: -8 }}
              disabled={fetchingLink}
              onClick={fillFromLink}
            >
              <Link2 size={16} />
              <span>{fetchingLink ? t('fetching') : t('fetchFromLink')}</span>
            </button>
          )}

          {imageUrl && (
            <img
              src={imageUrl}
              alt=""
              referrerPolicy="no-referrer"
              style={{ width: '100%', maxHeight: 160, objectFit: 'contain', borderRadius: 12, background: '#f4f4f7' }}
              onError={() => setImageUrl('')}
            />
          )}

          <OutlinedInput
            label={t('priceLabel')}
            inputBg="#ffffff"
            placeholder="15 000 ₸"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
          />

          <div className="tg-input-group" style={{ '--input-bg': '#ffffff' } as React.CSSProperties}>
            <label className="tg-input-label">{t('commentLabel')}</label>
            <textarea
              ref={commentTextareaRef}
              className="tg-textarea-field"
              style={{
                minHeight: 80,
                resize: 'none',
                overflowY: 'hidden',
                transition: 'height 0.08s ease',
              }}
              placeholder={t('commentPlaceholder')}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
            />
          </div>

          {error && (
            <p style={{ margin: 0, color: 'var(--festive-red)', fontSize: 13, textAlign: 'center' }}>
              {error}
            </p>
          )}

          <button type="submit" className="tg-button-ios" disabled={saving}>
            {saving ? t('saving') : t('save')}
          </button>
        </form>
      </DraggableBottomSheet>

      <ConfirmSheet
        open={Boolean(toDelete)}
        title={toDelete ? tf('deleteWishTitle', { title: toDelete.title }) : ''}
        text={
          toDelete?.groups?.length
            ? tf('deleteWishInGroups', { groups: toDelete.groups.map((g) => g.name).join(', ') })
            : t('deleteWishText')
        }
        confirmLabel={t('delete')}
        onConfirm={() => toDelete && void handleDelete(toDelete.id)}
        onClose={() => setToDelete(null)}
      />

      {/* Draggable auto-expanding "Not to Gift" bottom sheet matching Figma 21:3435 */}
      <DraggableBottomSheet
        open={notSheetOpen}
        onClose={() => {
          if (!avoidSaving) setNotSheetOpen(false);
        }}
        title={t('notToGiftLabel')}
        ariaLabel={t('notToGiftLabel')}
      >
        <form
          onSubmit={handleSaveAvoid}
          style={{
            width: '100%',
            display: 'flex',
            flexDirection: 'column',
            gap: 18,
            paddingTop: 12,
          }}
        >
          <div className="tg-input-group" style={{ '--input-bg': '#ffffff' } as React.CSSProperties}>
            <label className="tg-input-label danger">{t('notToGiftLabel')}</label>
            <textarea
              ref={avoidTextareaRef}
              className="tg-textarea-field danger"
              style={{
                minHeight: 80,
                resize: 'none',
                overflowY: 'hidden',
                transition: 'height 0.08s ease',
              }}
              placeholder={t('avoidPlaceholder')}
              value={avoidNote}
              onChange={(e) => {
                setAvoidNote(e.target.value);
              }}
            />
          </div>

          {error && (
            <p style={{ margin: 0, color: 'var(--festive-red)', fontSize: 13, textAlign: 'center' }}>
              {error}
            </p>
          )}

          <button type="submit" className="tg-button-ios" disabled={avoidSaving}>
            {avoidSaving ? t('saving') : t('save')}
          </button>
        </form>
      </DraggableBottomSheet>
    </>
  );
}
