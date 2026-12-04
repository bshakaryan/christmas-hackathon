import React, { useEffect, useRef, useState } from 'react';
import { Send } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { triggerHaptic } from '../lib/telegram';
import type { ChatMessage, ChatThread } from '../types';

interface ChatsScreenProps {
  selectedThread: { groupId: string; role: 'to-recipient' | 'from-santa' } | null;
  onSelectThread: (thread: { groupId: string; role: 'to-recipient' | 'from-santa' } | null) => void;
  onUnreadChange: (unread: number) => void;
}

export function ChatsScreen({
  selectedThread,
  onSelectThread,
  onUnreadChange,
}: ChatsScreenProps) {
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [loadingThreads, setLoadingThreads] = useState(true);

  const [peerTitle, setPeerTitle] = useState('');
  const [groupName, setGroupName] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  async function loadThreads() {
    try {
      const res = await apiRequest<{ threads: ChatThread[] }>('/chats');
      setThreads(res.threads);
      const totalUnread = res.threads.reduce((acc, t) => acc + (t.unreadCount || 0), 0);
      onUnreadChange(totalUnread);
    } finally {
      setLoadingThreads(false);
    }
  }

  async function loadMessages(groupId: string, role: 'to-recipient' | 'from-santa') {
    const res = await apiRequest<{
      peerTitle: string;
      groupName: string;
      messages: ChatMessage[];
    }>(`/groups/${groupId}/chat/${role}`);
    setPeerTitle(res.peerTitle);
    setGroupName(res.groupName);
    setMessages(res.messages);
  }

  useEffect(() => {
    void loadThreads();
    const timer = setInterval(() => {
      void loadThreads();
    }, 5000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!selectedThread) return;
    void loadMessages(selectedThread.groupId, selectedThread.role);
    const timer = setInterval(() => {
      void loadMessages(selectedThread.groupId, selectedThread.role);
    }, 3500);
    return () => clearInterval(timer);
  }, [selectedThread]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedThread || !draft.trim() || sending) return;
    const text = draft.trim();
    setDraft('');
    setSending(true);
    triggerHaptic('light');
    try {
      const res = await apiRequest<{ message: ChatMessage }>(
        `/groups/${selectedThread.groupId}/chat/${selectedThread.role}`,
        {
          method: 'POST',
          body: JSON.stringify({ text }),
        },
      );
      setMessages((prev) => [...prev, res.message]);
    } catch {
      setDraft(text);
    } finally {
      setSending(false);
    }
  }

  if (selectedThread) {
    return (
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <div
          style={{
            padding: '10px 14px',
            background: '#fff',
            borderBottom: '0.5px solid rgba(0,0,0,0.08)',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <button
            type="button"
            className="tg-text-btn"
            style={{ fontSize: 15 }}
            onClick={() => {
              onSelectThread(null);
              void loadThreads();
            }}
          >
            ← Чаты
          </button>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 15, fontWeight: 600 }}>{peerTitle || 'Анонимный чат'}</div>
            <div style={{ fontSize: 12, color: 'var(--hint_color)' }}>
              {groupName} • {selectedThread.role === 'to-recipient' ? 'Вы анонимный Санта 🎅' : 'Имя Санты скрыто 🔒'}
            </div>
          </div>
        </div>

        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '14px 13px',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          {messages.length === 0 ? (
            <div
              className="tg-card-ios"
              style={{ padding: 20, textAlign: 'center', color: 'var(--hint_color)', fontSize: 14, marginTop: 20 }}
            >
              Сообщений пока нет. Напишите первым — анонимность гарантирована!
            </div>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                style={{
                  alignSelf: m.isMine ? 'flex-end' : 'flex-start',
                  maxWidth: '80%',
                  background: m.isMine ? 'var(--button_color)' : '#ffffff',
                  color: m.isMine ? '#ffffff' : 'var(--text_color)',
                  padding: '10px 14px',
                  borderRadius: m.isMine ? '18px 18px 4px 18px' : '18px 18px 18px 4px',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
                  fontSize: 15,
                  lineHeight: '20px',
                }}
              >
                {!m.isMine && (
                  <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--link_color)', marginBottom: 2 }}>
                    {m.senderLabel}
                  </div>
                )}
                <div>{m.text}</div>
                <div
                  style={{
                    fontSize: 10,
                    opacity: 0.65,
                    textAlign: 'right',
                    marginTop: 3,
                  }}
                >
                  {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </div>
              </div>
            ))
          )}
          <div ref={bottomRef} />
        </div>

        <form
          onSubmit={handleSend}
          style={{
            padding: '10px 12px',
            background: 'rgba(255,255,255,0.95)',
            borderTop: '0.5px solid var(--custom-divider)',
            display: 'flex',
            gap: 8,
            alignItems: 'center',
          }}
        >
          <input
            className="tg-input-field"
            style={{ height: 42, borderRadius: 21 }}
            placeholder="Анонимное сообщение..."
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <button
            type="submit"
            disabled={sending || !draft.trim()}
            style={{
              width: 42,
              height: 42,
              borderRadius: '999px',
              border: 'none',
              background: 'var(--button_color)',
              color: '#fff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              flexShrink: 0,
              opacity: !draft.trim() ? 0.5 : 1,
            }}
          >
            <Send size={18} />
          </button>
        </form>
      </div>
    );
  }

  return (
    <>
      <div className="tg-subbar">
        <div />
        <h2 className="tg-subbar-title">Chats</h2>
        <div />
      </div>

      <div className="tg-content">
        {loadingThreads ? (
          <div className="tg-card-ios" style={{ padding: 24, textAlign: 'center', color: 'var(--hint_color)' }}>
            Загрузка чатов...
          </div>
        ) : threads.length === 0 ? (
          <div className="tg-card-ios" style={{ padding: 24, textAlign: 'center', color: 'var(--hint_color)', fontSize: 15 }}>
            Анонимные чаты появятся автоматически сразу после проведения жеребьёвки в любой из ваших групп.
          </div>
        ) : (
          threads.map((t) => (
            <div
              key={`${t.groupId}-${t.role}`}
              role="button"
              tabIndex={0}
              className="tg-card-ios"
              onClick={() => {
                triggerHaptic('light');
                onSelectThread({ groupId: t.groupId, role: t.role });
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') onSelectThread({ groupId: t.groupId, role: t.role });
              }}
              style={{
                padding: '14px 16px',
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                cursor: 'pointer',
              }}
            >
              <img
                src={t.avatarUrl}
                alt={t.title}
                style={{ width: 48, height: 48, borderRadius: '999px', objectFit: 'cover', flexShrink: 0 }}
              />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <strong
                    style={{
                      fontSize: 16,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {t.title}
                  </strong>
                  {t.unreadCount > 0 && (
                    <span
                      style={{
                        minWidth: 20,
                        height: 20,
                        padding: '0 6px',
                        borderRadius: 999,
                        background: 'var(--link_color)',
                        color: '#fff',
                        fontSize: 12,
                        fontWeight: 700,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {t.unreadCount}
                    </span>
                  )}
                </div>
                <div style={{ fontSize: 12, color: 'var(--link_color)', marginTop: 1 }}>{t.subtitle}</div>
                <div
                  style={{
                    fontSize: 13,
                    color: 'var(--hint_color)',
                    marginTop: 3,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {t.lastMessage || 'Нажмите, чтобы написать сообщение'}
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </>
  );
}
