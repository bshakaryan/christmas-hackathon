import React, { useEffect, useRef, useState } from 'react';
import { Send } from 'lucide-react';
import { AppHeader } from '../components/UiKit';
import { apiRequest } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { triggerHaptic } from '../lib/telegram';
import type { ChatMessage, ChatThread } from '../types';

interface ChatsScreenProps {
  isActive?: boolean;
  selectedThread: { groupId: string; role: 'to-recipient' | 'from-santa' } | null;
  onSelectThread: (thread: { groupId: string; role: 'to-recipient' | 'from-santa' } | null) => void;
  onUnreadChange: (unread: number) => void;
}

export function ChatsScreen({
  isActive = true,
  selectedThread,
  onSelectThread,
  onUnreadChange,
}: ChatsScreenProps) {
  const { t } = useI18n();
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [loadingThreads, setLoadingThreads] = useState(true);

  const [peerTitle, setPeerTitle] = useState('');
  const [peerAvatar, setPeerAvatar] = useState<string | null>(null);
  const [groupName, setGroupName] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const messagesContainerRef = useRef<HTMLDivElement | null>(null);
  const threadCacheRef = useRef<
    Map<string, { peerTitle: string; peerAvatar: string | null; groupName: string; messages: ChatMessage[] }>
  >(new Map());

  async function loadThreads() {
    try {
      const res = await apiRequest<{ threads: ChatThread[] }>('/chats');
      setThreads(res.threads);
      const totalUnread = res.threads.reduce((acc, item) => acc + (item.unreadCount || 0), 0);
      onUnreadChange(totalUnread);
    } finally {
      setLoadingThreads(false);
    }
  }

  async function loadMessages(groupId: string, role: 'to-recipient' | 'from-santa') {
    try {
      const res = await apiRequest<{
        peerTitle: string;
        peerAvatar: string | null;
        groupName: string;
        messages: ChatMessage[];
      }>(`/groups/${groupId}/chat/${role}`);
      const payload = {
        peerTitle: res.peerTitle,
        peerAvatar: res.peerAvatar ?? null,
        groupName: res.groupName,
        messages: res.messages,
      };
      threadCacheRef.current.set(`${groupId}:${role}`, payload);
      setPeerTitle(payload.peerTitle);
      setPeerAvatar(payload.peerAvatar);
      setGroupName(payload.groupName);
      setMessages(payload.messages);
    } catch {
      onSelectThread(null);
      void loadThreads();
    }
  }

  useEffect(() => {
    void loadThreads();
    const timer = setInterval(() => {
      void loadThreads();
    }, 5000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (isActive) {
      void loadThreads();
    }
  }, [isActive]);

  useEffect(() => {
    if (!selectedThread) return;
    const cacheKey = `${selectedThread.groupId}:${selectedThread.role}`;
    const cached = threadCacheRef.current.get(cacheKey);
    if (cached) {
      setPeerTitle(cached.peerTitle);
      setPeerAvatar(cached.peerAvatar);
      setGroupName(cached.groupName);
      setMessages(cached.messages);
    } else {
      setPeerAvatar(null);
      setMessages([]);
    }
    void loadMessages(selectedThread.groupId, selectedThread.role);
    const timer = setInterval(() => {
      void loadMessages(selectedThread.groupId, selectedThread.role);
    }, 3500);
    return () => clearInterval(timer);
  }, [selectedThread]);

  useEffect(() => {
    const el = messagesContainerRef.current;
    if (el) {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    }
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
    const rightAvatar =
      selectedThread.role === 'to-recipient' ? (
        peerAvatar ? (
          <img
            src={peerAvatar}
            alt={peerTitle}
            style={{
              width: 38,
              height: 38,
              borderRadius: '999px',
              objectFit: 'cover',
              display: 'block',
            }}
          />
        ) : (
          <div
            style={{
              width: 38,
              height: 38,
              borderRadius: '999px',
              background: '#7a1c1c',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 16,
              fontWeight: 600,
            }}
          >
            {peerTitle.replace(/^Получатель:\s*/i, '').charAt(0).toUpperCase() || 'R'}
          </div>
        )
      ) : (
        <div
          style={{
            width: 38,
            height: 38,
            borderRadius: '999px',
            background: '#ff5c5c',
            color: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 16,
            fontWeight: 600,
          }}
        >
          S
        </div>
      );

    return (
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <AppHeader
          title={peerTitle || 'Тайный Санта'}
          subtitle={groupName}
          left={
            <button
              type="button"
              className="tg-pill-btn"
              onClick={() => {
                triggerHaptic('light');
                onSelectThread(null);
                void loadThreads();
              }}
            >
              {t('back')}
            </button>
          }
          right={rightAvatar}
        />

        <div
          ref={messagesContainerRef}
          style={{
            flex: 1,
            minHeight: 0,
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
              style={{
                padding: 20,
                textAlign: 'center',
                color: 'var(--hint_color)',
                fontSize: 14,
                marginTop: 20,
              }}
            >
              {t('noMessagesYet')}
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
                  <div
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      color: 'var(--link_color)',
                      marginBottom: 2,
                    }}
                  >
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
                  {new Date(m.createdAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        <form
          onSubmit={handleSend}
          style={{
            flexShrink: 0,
            padding:
              '10px 12px calc(max(10px, var(--tg-safe-area-inset-bottom, env(safe-area-inset-bottom, 0px))) + var(--tg-content-safe-area-inset-bottom, 0px))',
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
            placeholder={t('chatPlaceholder')}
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
      <AppHeader title={t('tabChats')} />

      <div className="tg-content" style={{ paddingLeft: 0, paddingRight: 0, paddingTop: 0, gap: 0 }}>
        {loadingThreads ? (
          <div style={{ padding: 24, textAlign: 'center', color: 'var(--hint_color)' }}>...</div>
        ) : threads.length === 0 ? (
          <div
            style={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 24,
            }}
          >
            <div
              className="tg-card-ios"
              style={{
                width: '100%',
                padding: 24,
                textAlign: 'center',
                color: 'var(--hint_color)',
                fontSize: 15,
              }}
            >
              <div style={{ fontSize: 44, marginBottom: 8 }}>💌</div>
              {t('noChats')}
            </div>
          </div>
        ) : (
          <div style={{ background: '#ffffff' }}>
            {threads.map((item, idx) => (
              <div
                key={`${item.groupId}-${item.role}`}
                role="button"
                tabIndex={0}
                onClick={() => {
                  triggerHaptic('light');
                  onSelectThread({ groupId: item.groupId, role: item.role });
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    onSelectThread({ groupId: item.groupId, role: item.role });
                  }
                }}
                style={{
                  padding: '11px 16px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 14,
                  cursor: 'pointer',
                  borderBottom:
                    idx < threads.length - 1 ? '0.5px solid rgba(0, 0, 0, 0.1)' : 'none',
                }}
              >
                {item.role === 'to-recipient' ? (
                  <img
                    src={item.avatarUrl}
                    alt={item.title}
                    style={{
                      width: 64,
                      height: 64,
                      borderRadius: '999px',
                      objectFit: 'cover',
                      flexShrink: 0,
                    }}
                  />
                ) : (
                  <div
                    style={{
                      width: 64,
                      height: 64,
                      borderRadius: '999px',
                      background: '#ff5c5c',
                      color: '#ffffff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 22,
                      fontWeight: 500,
                      flexShrink: 0,
                    }}
                  >
                    S
                  </div>
                )}

                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <strong
                      style={{
                        fontSize: 15,
                        fontWeight: 600,
                        lineHeight: '20px',
                        letterSpacing: '-0.23px',
                        color: '#000000',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {item.title}
                    </strong>
                    {item.unreadCount > 0 && (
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
                        {item.unreadCount}
                      </span>
                    )}
                  </div>

                  <div
                    style={{
                      fontSize: 15,
                      lineHeight: '20px',
                      color: '#000000',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {t('groupPrefix')} {item.groupName}
                  </div>

                  <div
                    style={{
                      fontSize: 15,
                      lineHeight: '20px',
                      color: '#a2acb0',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {item.lastMessage || t('tapToSendMessage')}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
