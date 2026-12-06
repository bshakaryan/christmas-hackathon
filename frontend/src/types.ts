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
  character?: string | null;
  createdAt: string;
}

export interface WishlistItem {
  id: string;
  title: string;
  comment: string;
  link: string;
  sizeNote: string;
  imageUrl?: string;
  price?: string;
  createdAt?: string;
  groups?: Array<{ id: string; name: string }>;
}

export interface GroupWishItem {
  id: string;
  title: string;
  sizeNote: string;
  imageUrl: string;
  price: string;
  shared: boolean;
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
  letter: string;
  giftTitle: string;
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

export interface Person {
  id: string;
  name: string;
  avatarUrl: string;
}

export type WrappedClue =
  | { kind: 'fact'; text: string }
  | { kind: 'messages'; value: number }
  | { kind: 'bought'; value: number }
  | { kind: 'initial'; value: string };

export interface WrappedState {
  maxAttempts: number;
  totalClues: number;
  clues: WrappedClue[];
  candidates: Person[];
  guesses: string[];
  solved: boolean;
  finished: boolean;
  santa: Person | null;
  letter: string | null;
  scene: {
    santaName: string;
    santaAvatar: string | null;
    recipientName: string;
    giftTitle: string;
    groupName: string;
  } | null;
  correct?: boolean;
}

export interface GroupWrappedStats {
  members: number;
  gifts: number;
  bought: number;
  received: number;
  messages: number;
  letters: number;
  thanks: number;
  played: number;
  solved: number;
  firstTry: number;
  awards: Array<{ code: 'sherlock' | 'disguise' | 'fastest' | 'chatty' | 'poet'; people: Person[] }>;
}

export interface GiftPool {
  id: string;
  title: string;
  targetAmount: number;
  forName: string | null;
  pledged: number;
  paid: number;
  contributors: number;
  isMine: boolean;
  myContribution: { amount: number; paid: boolean } | null;
}

export interface GroupInvite {
  id: string;
  name: string;
  contact: string;
  joined: boolean;
}

export interface GiftIdea {
  title: string;
  price: string;
  why: string;
}
