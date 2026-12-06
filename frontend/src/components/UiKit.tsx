import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useI18n } from '../lib/i18n';
import { triggerHaptic } from '../lib/telegram';

export type MainTab = 'groups' | 'wishlist' | 'chats' | 'profile';

interface AppHeaderProps {
  title: string;
  subtitle?: string;
  left?: React.ReactNode;
  right?: React.ReactNode;
}

export function AppHeader({ title, subtitle, left, right }: AppHeaderProps) {
  return (
    <header className="tg-header">
      <div className="tg-header-left">{left}</div>

      <div className="tg-header-center" style={{ minWidth: 0 }}>
        <h1
          className="tg-header-title"
          style={{
            width: '100%',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {title}
        </h1>
        {subtitle && <p className="tg-header-subtitle">{subtitle}</p>}
      </div>

      <div className="tg-header-right">{right}</div>
    </header>
  );
}

interface TabBarProps {
  activeTab: MainTab;
  onSelect: (tab: MainTab) => void;
  unreadChats?: number;
}

const TABS: Array<{
  id: MainTab;
  labelKey: 'tabGroups' | 'tabWishlist' | 'tabChats' | 'tabProfile';
  iconPath: string;
}> = [
  { id: 'groups', labelKey: 'tabGroups', iconPath: '/assets/figma/group_24.svg' },
  { id: 'wishlist', labelKey: 'tabWishlist', iconPath: '/assets/figma/heart_28.svg' },
  { id: 'chats', labelKey: 'tabChats', iconPath: '/assets/figma/channel_25.svg' },
  { id: 'profile', labelKey: 'tabProfile', iconPath: '/assets/figma/person_24.svg' },
];

export function TabBar({ activeTab, onSelect, unreadChats = 0 }: TabBarProps) {
  const { t } = useI18n();
  return (
    <nav className="tg-tabbar" aria-label="Primary navigation">
      {TABS.map((tab) => {
        const isActive = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            className={`tg-tab-item ${isActive ? 'active' : ''}`}
            onClick={() => {
              triggerHaptic('select');
              onSelect(tab.id);
            }}
          >
            <div className="tg-tab-icon-pill">
              <span
                className="tg-tab-icon-mask"
                style={{
                  WebkitMaskImage: `url(${tab.iconPath})`,
                  maskImage: `url(${tab.iconPath})`,
                }}
              />
              {tab.id === 'chats' && unreadChats > 0 && (
                <span className="tg-tab-badge">{unreadChats > 9 ? '9+' : unreadChats}</span>
              )}
            </div>
            <span className="tg-tab-label">{t(tab.labelKey)}</span>
          </button>
        );
      })}
    </nav>
  );
}

interface OutlinedInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  inputBg?: string;
}

export function OutlinedInput({ label, inputBg, style, ...rest }: OutlinedInputProps) {
  return (
    <div
      className="tg-input-group"
      style={{ '--input-bg': inputBg || 'var(--bg_color)' } as React.CSSProperties}
    >
      <label className="tg-input-label">{label}</label>
      <input className="tg-input-field" style={style} {...rest} />
    </div>
  );
}

interface OutlinedTextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
  inputBg?: string;
}

export function OutlinedTextarea({ label, inputBg, style, ...rest }: OutlinedTextareaProps) {
  return (
    <div
      className="tg-input-group"
      style={{ '--input-bg': inputBg || 'var(--bg_color)' } as React.CSSProperties}
    >
      <label className="tg-input-label">{label}</label>
      <textarea className="tg-textarea-field" style={style} {...rest} />
    </div>
  );
}

const FLAKES = Array.from({ length: 16 }, (_, i) => ({
  id: i,
  left: `${(i * 6.4 + (i % 3) * 2) % 98}%`,
  duration: `${7 + (i % 5) * 2.2}s`,
  delay: `${(i % 7) * -1.4}s`,
  size: `${11 + (i % 4) * 3}px`,
}));

export function SnowOverlay() {
  return (
    <div className="snow-layer" aria-hidden="true">
      {FLAKES.map((f) => (
        <span
          key={f.id}
          className="snowflake"
          style={{
            left: f.left,
            animationDuration: f.duration,
            animationDelay: f.delay,
            fontSize: f.size,
          }}
        >
          ❄
        </span>
      ))}
    </div>
  );
}

export function resizeImageToDataUrl(file: File, maxSize = 480): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          const lang = localStorage.getItem('secret_santa_lang');
          reject(
            new Error(
              lang === 'kk' ? 'Canvas қолжетімсіз' : lang === 'en' ? 'Canvas unavailable' : 'Canvas недоступен',
            ),
          );
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.84));
      };
      img.onerror = () => {
        const lang = localStorage.getItem('secret_santa_lang');
        reject(
          new Error(
            lang === 'kk'
              ? 'Суретті оқу мүмкін болмады'
              : lang === 'en'
                ? 'Could not read image'
                : 'Не удалось прочитать изображение',
          ),
        );
      };
      img.src = String(reader.result);
    };
    reader.onerror = () => {
      const lang = localStorage.getItem('secret_santa_lang');
      reject(
        new Error(
          lang === 'kk' ? 'Файлды оқу қатесі' : lang === 'en' ? 'File read error' : 'Ошибка чтения файла',
        ),
      );
    };
    reader.readAsDataURL(file);
  });
}

export function formatRuDate(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}.${mm}.${yyyy}`;
}

interface DraggableBottomSheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  ariaLabel?: string;
  children: React.ReactNode;
}

export function DraggableBottomSheet({
  open,
  onClose,
  title,
  ariaLabel,
  children,
}: DraggableBottomSheetProps) {
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);
  const [dragY, setDragY] = useState(0);
  const [dragging, setDragging] = useState(false);

  const startYRef = useRef(0);
  const startTimeRef = useRef(0);
  const closeTimerRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    window.clearTimeout(closeTimerRef.current);
    if (open) {
      setMounted(true);
      setClosing(false);
      setDragY(0);
      setDragging(false);
    } else if (mounted) {
      setClosing(true);
      setDragging(false);
      closeTimerRef.current = window.setTimeout(() => {
        setMounted(false);
        setClosing(false);
        setDragY(0);
      }, 220);
    }
    return () => window.clearTimeout(closeTimerRef.current);
  }, [open]);

  if (!mounted) return null;

  function triggerAnimatedClose() {
    if (closing) return;
    setClosing(true);
    setDragging(false);
    window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => {
      onClose();
    }, 200);
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest('button')) return;
    startYRef.current = e.clientY - dragY;
    startTimeRef.current = performance.now();
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragging) return;
    const nextY = Math.max(0, e.clientY - startYRef.current);
    setDragY(nextY);
  }

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragging) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDragging(false);
    const elapsed = Math.max(1, performance.now() - startTimeRef.current);
    const velocity = dragY / elapsed;
    if (dragY > 75 || (dragY > 24 && velocity > 0.45)) {
      triggerHaptic('light');
      triggerAnimatedClose();
    } else {
      setDragY(0);
    }
  }

  const sheetStyle: React.CSSProperties = closing
    ? ({
        '--sheet-start-y': `${dragY}px`,
        animation: 'sheetSlideDown 0.22s cubic-bezier(0.22, 1, 0.36, 1) forwards',
      } as React.CSSProperties)
    : dragY > 0
      ? {
          transform: `translateY(${dragY}px)`,
          animation: 'none',
          transition: dragging ? 'none' : 'transform 0.2s cubic-bezier(0.22, 1, 0.36, 1)',
        }
      : {
          transition: 'transform 0.2s cubic-bezier(0.22, 1, 0.36, 1)',
        };

  const modalContent = (
    <div
      className={`tg-sheet-backdrop ${closing ? 'closing' : ''}`}
      style={
        dragY > 0 && !closing
          ? { background: `rgba(0, 0, 0, ${Math.max(0.04, 0.25 * (1 - dragY / 320))})` }
          : undefined
      }
      onClick={() => {
        if (!dragging) triggerAnimatedClose();
      }}
    >
      <div
        className="tg-bottom-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        onClick={(e) => e.stopPropagation()}
        style={sheetStyle}
      >
        <div
          className="tg-sheet-header"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          <div className="tg-sheet-handle" />
          {title && <h3 className="tg-sheet-title">{title}</h3>}
          <button
            type="button"
            className="tg-sheet-close"
            aria-label="Close"
            onClick={() => {
              triggerHaptic('light');
              triggerAnimatedClose();
            }}
          >
            <img
              src="/assets/figma/close_28.svg"
              alt="Close"
              style={{ width: 28, height: 28, display: 'block' }}
            />
          </button>
        </div>

        {children}
      </div>
    </div>
  );

  const portalTarget =
    typeof document !== 'undefined'
      ? document.querySelector('.tg-app-shell') || document.body
      : null;

  return portalTarget ? createPortal(modalContent, portalTarget) : modalContent;
}

interface ConfirmSheetProps {
  open: boolean;
  title: string;
  text?: string;
  confirmLabel: string;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmSheet({ open, title, text, confirmLabel, busy, onConfirm, onClose }: ConfirmSheetProps) {
  const { t } = useI18n();
  return (
    <DraggableBottomSheet open={open} onClose={onClose} ariaLabel={title}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '8px 0 4px', textAlign: 'center' }}>
        <h3 style={{ margin: 0, fontSize: 19, fontWeight: 600 }}>{title}</h3>
        {text && <p style={{ margin: 0, fontSize: 15, color: 'var(--hint_color)' }}>{text}</p>}
        <button type="button" className="tg-button-ios danger" disabled={busy} onClick={onConfirm}>
          {confirmLabel}
        </button>
        <button type="button" className="tg-button-ios secondary" disabled={busy} onClick={onClose}>
          {t('cancel')}
        </button>
      </div>
    </DraggableBottomSheet>
  );
}
