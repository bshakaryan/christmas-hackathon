export interface User {
  id: string;
  telegramId: string | null;
  username: string | null;
  email: string | null;
  phone: string | null;
  name: string;
  avatarUrl: string;
  avoidNote: string;
  isOnboarded: boolean;
  createdAt: string;
}

export interface WishlistItem {
  id: string;
  title: string;
  comment: string;
  link: string;
  sizeNote: string;
  createdAt?: string;
  groups?: Array<{ id: string; name: string }>;
}

export interface GroupSummary {
  id: string;
  name: string;
  coverUrl: string;
  budget: number;
  currency: string;
  drawDate: string;
  giftDate: string;
  inviteCode: string;
  organizerId: string;
  autoDraw: boolean;
  status: 'open' | 'drawn' | 'revealed';
  createdAt: string;
  myRole: 'organizer' | 'member';
  memberCount: number;
}

export interface GroupMember {
  id: string;
  name: string;
  avatarUrl: string;
  role: 'organizer' | 'member';
  joinedAt: string;
}

export interface ExclusionItem {
  id: string;
  userAId: string;
  userBId: string;
  userAName: string;
  userBName: string;
}

export interface GroupDetailResponse {
  group: GroupSummary;
  members: GroupMember[];
  exclusions: ExclusionItem[];
  progress: {
    total: number;
    boughtCount: number;
    receivedCount: number;
  };
}

export interface MyAssignment {
  id: string;
  boughtAt: string | null;
  receivedAt: string | null;
  recipient: {
    id: string;
    name: string;
    avatarUrl: string;
    avoidNote: string;
    wishlist: WishlistItem[];
  };
}

export interface MySantaStatus {
  id: string;
  boughtAt: string | null;
  receivedAt: string | null;
  thankYouText: string | null;
  thankYouPhoto: string | null;
}

export interface ChatThread {
  groupId: string;
  groupName: string;
  role: 'to-recipient' | 'from-santa';
  title: string;
  subtitle: string;
  avatarUrl: string;
  lastMessage: string | null;
  lastMessageAt: string | null;
  unreadCount: number;
}

export interface ChatMessage {
  id: string;
  text: string;
  createdAt: string;
  isMine: boolean;
  senderLabel: string;
}

export interface RevealPair {
  id: string;
  giverId: string;
  giverName: string;
  giverAvatar: string;
  receiverId: string;
  receiverName: string;
  receiverAvatar: string;
  boughtAt: string | null;
  receivedAt: string | null;
  thankYouText: string | null;
  thankYouPhoto: string | null;
}

export interface AppNotification {
  id: string;
  groupId: string | null;
  type: 'draw' | 'message' | 'reminder' | 'reveal' | 'system';
  title: string;
  body: string;
  isRead: boolean;
  createdAt: string;
}
