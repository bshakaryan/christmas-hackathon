import React, { useEffect, useRef, useState } from 'react';
import { ExternalLink, Pencil, Plus, ShieldAlert, Trash2 } from 'lucide-react';
import {
  AppHeader,
  DraggableBottomSheet,
  OutlinedInput,
  OutlinedTextarea,
} from '../components/UiKit';
import { apiRequest } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { triggerHaptic } from '../lib/telegram';
import type { WishlistItem } from '../types';

export function WishlistScreen() {
  const { t } = useI18n();
  const [items, setItems] = useState<WishlistItem[]>([]);
  const [avoidNote, setAvoidNote] = useState('');
  const [savedAvoid, setSavedAvoid] = useState('');
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<WishlistItem | null>(null);

  const [notSheetOpen, setNotSheetOpen] = useState(false);
  const avoidTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const [title, setTitle] = useState('');
  const [sizeNote, setSizeNote] = useState('');
  const [comment, setComment] = useState('');
  const [link, setLink] = useState('');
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

  function syncAvoidTextareaHeight() {
    const el = avoidTextareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const next = Math.min(Math.max(el.scrollHeight, 80), 300);
    el.style.height = `${next}px`;
    el.style.overflowY = el.scrollHeight > 300 ? 'auto' : 'hidden';
  }

  useEffect(() => {
    if (notSheetOpen) {
      const id = requestAnimationFrame(() => {
        syncAvoidTextareaHeight();
      });
      return () => cancelAnimationFrame(id);
    }
  }, [notSheetOpen, avoidNote]);

  function openNotSheet() {
    triggerHaptic('light');
    setAvoidNote(savedAvoid);
    setNotSheetOpen(true);
  }

  function openNewForm() {
    setEditing(null);
    setTitle('');
    setSizeNote('');
    setComment('');
    setLink('');
    setError('');
    setShowForm(true);
  }

  function openEditForm(item: WishlistItem) {
    setEditing(item);
    setTitle(item.title);
    setSizeNote(item.sizeNote);
    setComment(item.comment);
    setLink(item.link);
    setError('');
    setShowForm(true);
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
          body: JSON.stringify({ title, sizeNote, comment, link }),
        });
        setItems((prev) => prev.map((it) => (it.id === editing.id ? res.item : it)));
      } else {
        const res = await apiRequest<{ item: WishlistItem }>('/wishlist', {
          method: 'POST',
          body: JSON.stringify({ title, sizeNote, comment, link }),
        });
        setItems((prev) => [res.item, ...prev]);
      }
      triggerHaptic('success');
      setShowForm(false);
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
          <button type="button" className="tg-pill-btn danger" onClick={openNotSheet}>
            {t('notBtn')}
          </button>
        }
        right={
          <button
            type="button"
            className="tg-pill-btn"
            onClick={() => {
              triggerHaptic('light');
              openNewForm();
            }}
          >
            <Plus size={16} />
            <span>{t('add')}</span>
          </button>
        }
      />

      <div className="tg-content">
        {savedAvoid && (
          <div
            role="button"
            tabIndex={0}
            className="tg-card-ios"
            onClick={openNotSheet}
            onKeyDown={(e) => {
              if (e.key === 'Enter') openNotSheet();
            }}
            style={{
              padding: '12px 16px',
              background: '#fff5f5',
              border: '1px solid rgba(229, 57, 53, 0.25)',
              display: 'flex',
              alignItems: 'flex-start',
              gap: 10,
              cursor: 'pointer',
            }}
          >
            <ShieldAlert size={18} color="#e53935" style={{ flexShrink: 0, marginTop: 2 }} />
            <div style={{ fontSize: 13, lineHeight: '18px', color: '#991b1b' }}>
              <strong>{t('notToGiftLabel')}:</strong> {savedAvoid}
            </div>
          </div>
        )}

        {showForm && (
          <form
            onSubmit={handleSaveItem}
            className="tg-card-ios gift-pop"
            style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 16 }}>
                {editing ? 'Редактировать желание' : 'Новое желание'}
              </strong>
              <button
                type="button"
                className="tg-text-btn"
                style={{ fontSize: 15 }}
                onClick={() => setShowForm(false)}
              >
                {t('cancel')}
              </button>
            </div>

            <OutlinedInput
              label="Название подарка"
              inputBg="#ffffff"
              placeholder="Например: Термокружка или книга"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />

            <OutlinedInput
              label="Размер / цвет (опционально)"
              inputBg="#ffffff"
              placeholder="Например: M, чёрный"
              value={sizeNote}
              onChange={(e) => setSizeNote(e.target.value)}
            />

            <OutlinedInput
              label="Ссылка (Kaspi, Ozon, WB...)"
              inputBg="#ffffff"
              placeholder="https://..."
              value={link}
              onChange={(e) => setLink(e.target.value)}
            />

            <OutlinedTextarea
              label="Комментарий для Санты"
              inputBg="#ffffff"
              placeholder="Любые уточнения и пожелания"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
            />

            {error && <p style={{ margin: 0, color: 'var(--festive-red)', fontSize: 13 }}>{error}</p>}

            <button type="submit" className="tg-button-ios" disabled={saving}>
              {saving ? t('saving') : t('save')}
            </button>
          </form>
        )}

        {loading ? (
          <div className="tg-card-ios" style={{ padding: 24, textAlign: 'center', color: 'var(--hint_color)' }}>
            ...
          </div>
        ) : items.length === 0 ? (
          <div className="tg-card-ios" style={{ padding: 24, textAlign: 'center' }}>
            <p style={{ margin: '0 0 12px', color: 'var(--hint_color)', fontSize: 15 }}>
              {t('emptyWishlist')}
            </p>
            <button type="button" className="tg-button-ios secondary" onClick={openNewForm}>
              {t('addFirstWish')}
            </button>
          </div>
        ) : (
          items.map((item) => (
            <div
              key={item.id}
              className="tg-card-ios"
              style={{ padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 6 }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{item.title}</h3>
                  {item.sizeNote && (
                    <span className="tg-chip open" style={{ marginTop: 6 }}>
                      {item.sizeNote}
                    </span>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="tg-icon-btn"
                    onClick={() => openEditForm(item)}
                    title="Edit"
                  >
                    <Pencil size={17} />
                  </button>
                  <button
                    type="button"
                    className="tg-icon-btn"
                    style={{ color: 'var(--festive-red)' }}
                    onClick={() => handleDelete(item.id)}
                    title="Delete"
                  >
                    <Trash2 size={17} />
                  </button>
                </div>
              </div>

              {item.comment && (
                <p style={{ margin: '2px 0 0', fontSize: 14, color: 'var(--subtitle_text_color)', lineHeight: '20px' }}>
                  {item.comment}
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
                    gap: 4,
                    fontSize: 13,
                    fontWeight: 600,
                    color: 'var(--link_color)',
                    textDecoration: 'none',
                  }}
                >
                  <ExternalLink size={14} />
                  <span>Открыть ссылку</span>
                </a>
              )}
            </div>
          ))
        )}
      </div>

      {/* Draggable auto-expanding "Not to Gift" bottom sheet */}
      <DraggableBottomSheet
        open={notSheetOpen}
        onClose={() => setNotSheetOpen(false)}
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
