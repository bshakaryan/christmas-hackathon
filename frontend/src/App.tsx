import React, { useEffect, useState } from 'react';
import { SnowOverlay, TabBar, type MainTab } from './components/UiKit';
import { apiRequest, getStoredToken, setStoredToken } from './lib/api';
import { getTelegramWebApp, initTelegramMiniApp } from './lib/telegram';
import { ProfileSetupScreen, SignInScreen } from './screens/AuthScreens';
import { ChatsScreen } from './screens/ChatsScreen';
import { GroupDetailScreen } from './screens/GroupDetailScreen';
import { CreateGroupScreen, JoinGroupScreen } from './screens/GroupForms';
import { GroupsScreen } from './screens/GroupsScreen';
import { ProfileScreen } from './screens/ProfileScreen';
import { WishlistScreen } from './screens/WishlistScreen';
import type { GroupSummary, User } from './types';

type SubView =
  | { type: 'none' }
  | { type: 'join'; code?: string }
  | { type: 'create' }
  | { type: 'group'; groupId: string };

export default function App() {
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [activeTab, setActiveTab] = useState<MainTab>('groups');
  const [subView, setSubView] = useState<SubView>({ type: 'none' });
  const [pendingJoinCode, setPendingJoinCode] = useState<string | null>(null);
  // кнопка в уведомлении бота открывает сразу нужную группу
  const [pendingGroupId, setPendingGroupId] = useState<string | null>(null);

  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [loadingGroups, setLoadingGroups] = useState(false);
  const [groupsLoaded, setGroupsLoaded] = useState(false);

  const [selectedChat, setSelectedChat] = useState<{
    groupId: string;
    role: 'to-recipient' | 'from-santa';
  } | null>(null);

  const [unreadChats, setUnreadChats] = useState(0);
  const [snowEnabled, setSnowEnabled] = useState(true);
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  useEffect(() => {
    const isEditableElement = (el: EventTarget | null): boolean => {
      if (!(el instanceof HTMLElement)) return false;
      if (el.tagName === 'TEXTAREA') return true;
      if (el.tagName === 'INPUT') {
        const type = (el as HTMLInputElement).type;
        return !['checkbox', 'radio', 'file', 'button', 'submit', 'reset'].includes(type);
      }
      return el.isContentEditable;
    };

    const isMobileEnv = () =>
      window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 768;

    let maxHeight = window.visualViewport?.height || window.innerHeight;
    let blurTimer: number | undefined;

    const onFocusIn = (e: FocusEvent) => {
      window.clearTimeout(blurTimer);
      if (isMobileEnv() && isEditableElement(e.target)) {
        setKeyboardOpen(true);
      }
    };

    const onFocusOut = () => {
      window.clearTimeout(blurTimer);
      blurTimer = window.setTimeout(() => {
        const vv = window.visualViewport;
        const shrunk = vv ? maxHeight - vv.height > 140 : false;
        if (!isEditableElement(document.activeElement) && !shrunk) {
          setKeyboardOpen(false);
        }
      }, 80);
    };

    const onViewportResize = () => {
      const vv = window.visualViewport;
      if (!vv) return;
      if (vv.height > maxHeight) maxHeight = vv.height;
      const shrunk = maxHeight - vv.height > 140;
      if (shrunk) {
        setKeyboardOpen(true);
      } else if (!isEditableElement(document.activeElement) || !isMobileEnv()) {
        setKeyboardOpen(false);
      }
    };

    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    window.visualViewport?.addEventListener('resize', onViewportResize);

    return () => {
      window.clearTimeout(blurTimer);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      window.visualViewport?.removeEventListener('resize', onViewportResize);
    };
  }, []);

  useEffect(() => {
    setKeyboardOpen(false);
  }, [activeTab, subView.type]);

  useEffect(() => {
    const { startParam } = initTelegramMiniApp();
    if (startParam) {
      const codeMatch = startParam.match(/^(?:join_)?([A-Za-z0-9]{4,12})$/i);
      if (codeMatch) {
        setPendingJoinCode(codeMatch[1].toUpperCase());
      }
      const groupMatch = startParam.match(/^g_([A-Za-z0-9-]{4,64})$/);
      if (groupMatch) {
        setPendingGroupId(groupMatch[1]);
      }
    }

    async function bootstrap() {
      const token = getStoredToken();
      if (token) {
        try {
          const res = await apiRequest<{ user: User }>('/auth/me');
          setUser(res.user);
          setBooting(false);
          return;
        } catch {
          setStoredToken(null);
        }
      }

      const tg = getTelegramWebApp();
      if (tg?.initData) {
        try {
          const res = await apiRequest<{ token: string; user: User }>('/auth/telegram', {
            method: 'POST',
            body: JSON.stringify({ initData: tg.initData }),
          });
          setStoredToken(res.token);
          setUser(res.user);
        } catch {
          // User can sign in manually
        }
      }
      setBooting(false);
    }

    void bootstrap();
  }, []);

  async function refreshGroups(showLoader = !groupsLoaded) {
    if (showLoader) setLoadingGroups(true);
    try {
      const res = await apiRequest<{ groups: GroupSummary[] }>('/groups');
      setGroups(res.groups);
      setGroupsLoaded(true);
    } finally {
      setLoadingGroups(false);
    }
  }

  async function refreshChatsUnread() {
    try {
      const cRes = await apiRequest<{ threads: Array<{ unreadCount: number }> }>('/chats');
      setUnreadChats(cRes.threads.reduce((acc, t) => acc + (t.unreadCount || 0), 0));
    } catch {
      // ignore transient polling errors
    }
  }

  useEffect(() => {
    if (!user || !user.isOnboarded) return;
    void refreshGroups();
    void refreshChatsUnread();

    if (pendingJoinCode) {
      setActiveTab('groups');
      setSubView({ type: 'join', code: pendingJoinCode });
      setPendingJoinCode(null);
    } else if (pendingGroupId) {
      setActiveTab('groups');
      setSubView({ type: 'group', groupId: pendingGroupId });
      setPendingGroupId(null);
    }

    const timer = setInterval(() => {
      void refreshChatsUnread();
    }, 8000);
    return () => clearInterval(timer);
  }, [user?.id, user?.isOnboarded]);

  function handleSignOut() {
    setStoredToken(null);
    setUser(null);
    setGroups([]);
    setGroupsLoaded(false);
    setSelectedChat(null);
    setSubView({ type: 'none' });
    setActiveTab('groups');
  }

  if (booting) {
    return (
      <div className="tg-viewport">
        <div className="tg-app-shell" style={{ alignItems: 'center', justifyContent: 'center', gap: 12 }}>
          <img
            src="/assets/figma/fstik_santa.png"
            alt="Loading"
            style={{ width: 96, height: 96, objectFit: 'contain' }}
          />
          <span style={{ color: 'var(--hint_color)', fontSize: 15 }}>Загружаем Secret Santa...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="tg-viewport">
        <SignInScreen onAuthenticated={(u) => setUser(u)} />
      </div>
    );
  }

  if (!user.isOnboarded) {
    return (
      <div className="tg-viewport">
        <ProfileSetupScreen user={user} onComplete={(u) => setUser(u)} />
      </div>
    );
  }

  return (
    <div className="tg-viewport">
      <div className={`tg-app-shell grouped-bg ${keyboardOpen ? 'keyboard-open' : ''}`}>
        {snowEnabled && <SnowOverlay />}

        <div
          style={{
            display: activeTab === 'groups' && subView.type === 'none' ? 'flex' : 'none',
            flexDirection: 'column',
            flex: 1,
            minHeight: 0,
          }}
        >
          <GroupsScreen
            groups={groups}
            loading={loadingGroups && !groupsLoaded}
            onJoinClick={() => setSubView({ type: 'join' })}
            onCreateClick={() => setSubView({ type: 'create' })}
            onOpenGroup={(groupId) => setSubView({ type: 'group', groupId })}
          />
        </div>

        {activeTab === 'groups' && subView.type === 'join' && (
          <JoinGroupScreen
            initialCode={subView.code}
            onCancel={() => setSubView({ type: 'none' })}
            onJoined={(groupId) => {
              void refreshGroups();
              setSubView({ type: 'group', groupId });
            }}
          />
        )}

        {activeTab === 'groups' && subView.type === 'create' && (
          <CreateGroupScreen
            onCancel={() => setSubView({ type: 'none' })}
            onCreated={(groupId) => {
              void refreshGroups();
              setSubView({ type: 'group', groupId });
            }}
          />
        )}

        {activeTab === 'groups' && subView.type === 'group' && (
          <GroupDetailScreen
            groupId={subView.groupId}
            currentUserId={user.id}
            onBack={() => {
              setSubView({ type: 'none' });
              void refreshGroups();
            }}
            onGroupRemoved={() => {
              const removedGroupId = subView.groupId;
              setSubView({ type: 'none' });
              setSelectedChat((prev) => (prev?.groupId === removedGroupId ? null : prev));
              void refreshGroups();
              void refreshChatsUnread();
            }}
            onOpenChat={(groupId, role) => {
              setSubView({ type: 'none' });
              setSelectedChat({ groupId, role });
              setActiveTab('chats');
            }}
          />
        )}

        <div
          style={{
            display: activeTab === 'wishlist' ? 'flex' : 'none',
            flexDirection: 'column',
            flex: 1,
            minHeight: 0,
          }}
        >
          <WishlistScreen isActive={activeTab === 'wishlist'} />
        </div>

        <div
          style={{
            display: activeTab === 'chats' ? 'flex' : 'none',
            flexDirection: 'column',
            flex: 1,
            minHeight: 0,
          }}
        >
          <ChatsScreen
            isActive={activeTab === 'chats'}
            selectedThread={selectedChat}
            onSelectThread={setSelectedChat}
            onUnreadChange={setUnreadChats}
          />
        </div>

        <div
          style={{
            display: activeTab === 'profile' ? 'flex' : 'none',
            flexDirection: 'column',
            flex: 1,
            minHeight: 0,
          }}
        >
          <ProfileScreen
            user={user}
            snowEnabled={snowEnabled}
            onToggleSnow={() => setSnowEnabled((s) => !s)}
            onUserUpdated={setUser}
            onSignOut={handleSignOut}
          />
        </div>

        {!(activeTab === 'chats' && selectedChat) && (
          <TabBar
            activeTab={activeTab}
            unreadChats={unreadChats}
            onSelect={(tab) => {
              setActiveTab(tab);
              if (tab === 'groups') {
                setSubView({ type: 'none' });
                void refreshGroups();
              }
              if (tab !== 'chats') {
                setSelectedChat(null);
              }
            }}
          />
        )}
      </div>
    </div>
  );
}
