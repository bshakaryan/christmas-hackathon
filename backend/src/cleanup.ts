import type { Db } from './db.js';

// Каскадное удаление руками. В схеме есть ON DELETE CASCADE, но в Turso запись
// уходит на удалённую базу, и рассчитывать на PRAGMA foreign_keys там нельзя.

export function deleteWishlistItem(db: Db, itemId: string) {
  db.prepare('DELETE FROM group_wishlist_items WHERE item_id = ?').run(itemId);
  db.prepare('DELETE FROM wishlist_items WHERE id = ?').run(itemId);
}

// Всё, что связывает человека с группой. Аккаунт и личный вишлист остаются.
export function removeMembership(db: Db, groupId: string, userId: string) {
  db.prepare(
    `DELETE FROM anonymous_messages
     WHERE group_id = ? AND assignment_id IN (
       SELECT id FROM assignments WHERE group_id = ? AND (giver_id = ? OR receiver_id = ?)
     )`,
  ).run(groupId, groupId, userId, userId);
  db.prepare('DELETE FROM assignments WHERE group_id = ? AND (giver_id = ? OR receiver_id = ?)').run(
    groupId,
    userId,
    userId,
  );
  db.prepare('DELETE FROM santa_guesses WHERE group_id = ? AND user_id = ?').run(groupId, userId);
  db.prepare('DELETE FROM notifications WHERE group_id = ? AND user_id = ?').run(groupId, userId);
  db.prepare('DELETE FROM exclusions WHERE group_id = ? AND (user_a_id = ? OR user_b_id = ?)').run(
    groupId,
    userId,
    userId,
  );
  db.prepare(
    `DELETE FROM group_wishlist_items
     WHERE group_id = ? AND item_id IN (SELECT id FROM wishlist_items WHERE user_id = ?)`,
  ).run(groupId, userId);
  db.prepare('DELETE FROM santa_facts WHERE group_id = ? AND user_id = ?').run(groupId, userId);
  db.prepare(
    `DELETE FROM pool_contributions
     WHERE user_id = ? AND pool_id IN (SELECT id FROM gift_pools WHERE group_id = ?)`,
  ).run(userId, groupId);
  db.prepare('UPDATE group_invites SET joined_user_id = NULL WHERE group_id = ? AND joined_user_id = ?').run(
    groupId,
    userId,
  );
  db.prepare('DELETE FROM group_members WHERE group_id = ? AND user_id = ?').run(groupId, userId);
}

export function deleteGroup(db: Db, groupId: string) {
  db.prepare(
    'DELETE FROM pool_contributions WHERE pool_id IN (SELECT id FROM gift_pools WHERE group_id = ?)',
  ).run(groupId);
  for (const table of [
    'notifications',
    'gift_pools',
    'group_invites',
    'santa_guesses',
    'santa_facts',
    'group_wishlist_items',
    'anonymous_messages',
    'assignments',
    'exclusions',
    'group_members',
  ]) {
    db.prepare(`DELETE FROM ${table} WHERE group_id = ?`).run(groupId);
  }
  db.prepare('DELETE FROM groups WHERE id = ?').run(groupId);
}

// Полное удаление пользователя, у которого нет пар в жеребьёвках
export function deleteUserRows(db: Db, userId: string) {
  db.prepare(
    'DELETE FROM group_wishlist_items WHERE item_id IN (SELECT id FROM wishlist_items WHERE user_id = ?)',
  ).run(userId);
  db.prepare('DELETE FROM wishlist_items WHERE user_id = ?').run(userId);
  db.prepare(
    'DELETE FROM pool_contributions WHERE pool_id IN (SELECT id FROM gift_pools WHERE created_by = ?)',
  ).run(userId);
  db.prepare('DELETE FROM gift_pools WHERE created_by = ?').run(userId);
  db.prepare('UPDATE gift_pools SET hidden_from = NULL WHERE hidden_from = ?').run(userId);
  for (const table of ['pool_contributions', 'santa_facts', 'santa_guesses', 'notifications', 'group_members']) {
    db.prepare(`DELETE FROM ${table} WHERE user_id = ?`).run(userId);
  }
  db.prepare('UPDATE group_invites SET joined_user_id = NULL WHERE joined_user_id = ?').run(userId);
  db.prepare('DELETE FROM users WHERE id = ?').run(userId);
}
