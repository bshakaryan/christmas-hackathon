import React from 'react';
import { Bell, ChevronLeft, Snowflake } from 'lucide-react';
import { getTelegramWebApp, triggerHaptic } from '../lib/telegram';

export type MainTab = 'groups' | 'wishlist' | 'chats' | 'profile';

interface AppHeaderProps {
  title?: string;
  subtitle?: string;
  leftLabel?: string;
  onLeftClick?: () => void;
  showBackArrow?: boolean;
  unreadNotifications?: number;
  onNotificationsClick?: () => void;
  snowEnabled?: boolean;
  onToggleSnow?: () => void;
}

export function AppHeader({
  title = 'Secret Santa',
  subtitle = 'bot',
  leftLabel = 'Cancel',
  onLeftClick,
  showBackArrow = false,
  unreadNotifications = 0,
  onNotificationsClick,
  snowEnabled,
  onToggleSnow,
}: AppHeaderProps) {
  const handleLeft = () => {
    triggerHaptic('light');
    if (onLeftClick) {
      onLeftClick();
    } else {
      getTelegramWebApp()?.close();
    }
  };

  return (
    <header className="tg-header">
      <div className="tg-header-left">
        <button type="button" className="tg-text-btn" onClick={handleLeft}>
          {showBackArrow && <ChevronLeft size={20} strokeWidth={2.3} style={{ marginLeft: -6 }} />}
          <span>{leftLabel}</span>
        </button>
      </div>

      <div className="tg-header-center">
        <h1 className="tg-header-title">{title}</h1>
        <p className="tg-header-subtitle">{subtitle}</p>
      </div>

      <div className="tg-header-right">
        {onToggleSnow && (
          <button
            type="button"
            className="tg-icon-btn"
            onClick={() => {
              triggerHaptic('select');
              onToggleSnow();
            }}
            title={snowEnabled ? 'Выключить снег' : 'Включить снег'}
            style={{ opacity: snowEnabled ? 1 : 0.45 }}
          >
            <Snowflake size={20} />
          </button>
        )}
        {onNotificationsClick && (
          <button
            type="button"
            className="tg-icon-btn"
            onClick={() => {
              triggerHaptic('light');
              onNotificationsClick();
            }}
            title="Уведомления"
          >
            <Bell size={20} />
            {unreadNotifications > 0 && <span className="tg-badge-dot" />}
          </button>
        )}
      </div>
    </header>
  );
}

interface TabBarProps {
  activeTab: MainTab;
  onSelect: (tab: MainTab) => void;
  unreadChats?: number;
}

const TABS: Array<{ id: MainTab; label: string; iconPath: string }> = [
  { id: 'groups', label: 'Groups', iconPath: '/assets/figma/group_24.svg' },
  { id: 'wishlist', label: 'Wishlist', iconPath: '/assets/figma/heart_28.svg' },
  { id: 'chats', label: 'Chats', iconPath: '/assets/figma/channel_25.svg' },
  { id: 'profile', label: 'Profile', iconPath: '/assets/figma/person_24.svg' },
];

export function TabBar({ activeTab, onSelect, unreadChats = 0 }: TabBarProps) {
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
            <span className="tg-tab-label">{tab.label}</span>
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
          reject(new Error('Canvas unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.84));
      };
      img.onerror = () => reject(new Error('Не удалось прочитать изображение'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Ошибка чтения файла'));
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
