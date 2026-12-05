import type { Db } from './db.js';

export interface GroupRow {
  id: string;
  name: string;
  organizer_id: string;
  status: 'open' | 'drawn' | 'revealed';
  gift_date: string;
  budget: number;
  currency: string;
}

export function getGroup(db: Db, groupId: string) {
  return db
    .prepare('SELECT id, name, organizer_id, status, gift_date, budget, currency FROM groups WHERE id = ?')
    .get(groupId) as GroupRow | undefined;
}

export function getMemberRole(db: Db, groupId: string, userId: string) {
  const row = db
    .prepare('SELECT role FROM group_members WHERE group_id = ? AND user_id = ?')
    .get(groupId, userId) as { role: 'organizer' | 'member' } | undefined;
  return row?.role ?? null;
}

// Фронт сохраняет дату вручения как 18:00 по локальному времени,
// так что «день вручения» начинается примерно за 18 часов до неё.
const GIFT_DAY_OFFSET_MS = 18 * 60 * 60 * 1000;

export function isGiftDay(giftDateIso: string, now = Date.now()) {
  const giftTime = new Date(giftDateIso).getTime();
  if (Number.isNaN(giftTime)) return false;
  return now >= giftTime - GIFT_DAY_OFFSET_MS;
}

// Получатель должен сначала сам угадать (или сдаться) своего Санту,
// иначе общий список пар заспойлерит ему всю игру.
export function hasFinishedGuessing(db: Db, groupId: string, userId: string) {
  const isReceiver = db
    .prepare('SELECT 1 FROM assignments WHERE group_id = ? AND receiver_id = ?')
    .get(groupId, userId);
  if (!isReceiver) return true;

  const row = db
    .prepare('SELECT finished_at FROM santa_guesses WHERE group_id = ? AND user_id = ?')
    .get(groupId, userId) as { finished_at: string | null } | undefined;
  return Boolean(row?.finished_at);
}

// Даты приходят от разных часовых поясов, поэтому «уже прошло» считаем с запасом в полтора дня
const PAST_SLACK_MS = 36 * 60 * 60 * 1000;

export function checkGroupDates(
  drawDate: string,
  giftDate: string,
  { checkDraw = true, now = Date.now() }: { checkDraw?: boolean; now?: number } = {},
): string | null {
  const draw = Date.parse(drawDate);
  const gift = Date.parse(giftDate);
  if (Number.isNaN(draw) || Number.isNaN(gift)) return 'Некорректные даты';
  if (checkDraw && draw < now - PAST_SLACK_MS) return 'Дата жеребьёвки уже прошла';
  if (gift < now - PAST_SLACK_MS) return 'День вручения уже прошёл';
  if (checkDraw && gift < draw) return 'День вручения не может быть раньше жеребьёвки';
  return null;
}
