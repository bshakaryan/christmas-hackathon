import crypto from 'node:crypto';
import express, { type Express } from 'express';
import cors from 'cors';
import { z } from 'zod';
import type { DatabaseSync } from 'node:sqlite';
import {
  createAuthMiddleware,
  signAuthToken,
  verifyTelegramInitData,
  type AuthedRequest,
} from './auth.js';
import { executeDrawForGroup } from './scheduler.js';
import type { NotificationService } from './telegramBot.js';

export interface AppConfig {
  jwtSecret: string;
  botToken?: string;
  allowDevAuth: boolean;
}

interface UserRow {
  id: string;
  telegram_id: string | null;
  username: string | null;
  email: string | null;
  phone: string | null;
  name: string;
  avatar_url: string;
  avoid_note: string;
  is_onboarded: number;
  created_at: string;
}

function serializeUser(u: UserRow) {
  return {
    id: u.id,
    telegramId: u.telegram_id,
    username: u.username,
    email: u.email,
    phone: u.phone,
    name: u.name,
    avatarUrl: u.avatar_url,
    avoidNote: u.avoid_note,
    isOnboarded: u.is_onboarded === 1,
    createdAt: u.created_at,
  };
}

function generateInviteCode(db: DatabaseSync): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += alphabet[crypto.randomInt(0, alphabet.length)];
    }
    const existing = db.prepare('SELECT id FROM groups WHERE invite_code = ?').get(code);
    if (!existing) return code;
  }
  return crypto.randomBytes(4).toString('hex').toUpperCase();
}

export function createApp(
  db: DatabaseSync,
  notifier: NotificationService,
  config: AppConfig,
): Express {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '5mb' }));

  const requireAuth = createAuthMiddleware(db, config.jwtSecret);

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'secret-santa-api' });
  });

  // --- AUTH ---
  const telegramAuthSchema = z.object({
    initData: z.string().optional(),
    devUser: z
      .object({
        telegramId: z.string().min(1),
        name: z.string().min(1).max(80),
        username: z.string().optional(),
        avatarUrl: z.string().optional(),
      })
      .optional(),
  });

  app.post('/api/auth/telegram', (req, res) => {
    const parsed = telegramAuthSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Неверные данные входа' });
      return;
    }

    let tgId: string | null = null;
    let firstName = 'Guest';
    let username: string | null = null;
    let avatarUrl = '/assets/figma/dino_avatar.png';

    if (parsed.data.initData && config.botToken) {
      const check = verifyTelegramInitData(parsed.data.initData, config.botToken);
      if (!check.valid) {
        res.status(401).json({ error: `Ошибка проверки Telegram: ${check.reason}` });
        return;
      }
      tgId = String(check.user.id);
      firstName = [check.user.first_name, check.user.last_name].filter(Boolean).join(' ') || 'Santa';
      username = check.user.username ?? null;
      if (check.user.photo_url) avatarUrl = check.user.photo_url;
    } else if (config.allowDevAuth) {
      if (parsed.data.initData) {
        const params = new URLSearchParams(parsed.data.initData);
        const userStr = params.get('user');
        if (userStr) {
          try {
            const u = JSON.parse(userStr) as {
              id: number;
              first_name?: string;
              last_name?: string;
              username?: string;
              photo_url?: string;
            };
            tgId = String(u.id);
            firstName = [u.first_name, u.last_name].filter(Boolean).join(' ') || 'Santa';
            username = u.username ?? null;
            if (u.photo_url) avatarUrl = u.photo_url;
          } catch {
            // fallback below
          }
        }
      }
      if (!tgId && parsed.data.devUser) {
        tgId = parsed.data.devUser.telegramId;
        firstName = parsed.data.devUser.name;
        username = parsed.data.devUser.username ?? null;
        if (parsed.data.devUser.avatarUrl) avatarUrl = parsed.data.devUser.avatarUrl;
      }
    } else {
      res.status(401).json({ error: 'Требуется подпись Telegram initData' });
      return;
    }

    if (!tgId) {
      res.status(400).json({ error: 'Не удалось определить пользователя Telegram' });
      return;
    }

    let user = db
      .prepare('SELECT * FROM users WHERE telegram_id = ? AND is_deleted = 0')
      .get(tgId) as UserRow | undefined;

    if (!user) {
      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO users (id, telegram_id, username, name, avatar_url, is_onboarded, created_at)
         VALUES (?, ?, ?, ?, ?, 0, ?)`,
      ).run(id, tgId, username, firstName, avatarUrl, now);
      user = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as unknown as UserRow;
    }

    const token = signAuthToken(user.id, config.jwtSecret);
    res.json({ token, user: serializeUser(user) });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.userId!) as unknown as UserRow;
    res.json({ user: serializeUser(user) });
  });

  const updateProfileSchema = z.object({
    name: z.string().trim().min(1).max(80).optional(),
    avatarUrl: z.string().max(2_000_000).optional(),
    avoidNote: z.string().max(1000).optional(),
    isOnboarded: z.boolean().optional(),
  });

  app.patch('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    const parsed = updateProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Некорректные данные профиля' });
      return;
    }

    const current = db.prepare('SELECT * FROM users WHERE id = ?').get(req.userId!) as unknown as UserRow;
    const nextName = parsed.data.name ?? current.name;
    const nextAvatar = parsed.data.avatarUrl ?? current.avatar_url;
    const nextAvoid = parsed.data.avoidNote ?? current.avoid_note;
    const nextOnboarded =
      parsed.data.isOnboarded !== undefined ? (parsed.data.isOnboarded ? 1 : 0) : current.is_onboarded;

    db.prepare(
      'UPDATE users SET name = ?, avatar_url = ?, avoid_note = ?, is_onboarded = ? WHERE id = ?',
    ).run(nextName, nextAvatar, nextAvoid, nextOnboarded, req.userId!);

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.userId!) as unknown as UserRow;
    res.json({ user: serializeUser(updated) });
  });

  app.delete('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.userId!;
    db.exec('BEGIN');
    try {
      db.prepare('DELETE FROM wishlist_items WHERE user_id = ?').run(userId);
      db.prepare('DELETE FROM notifications WHERE user_id = ?').run(userId);

      // Leave open groups cleanly
      const openGroups = db
        .prepare(
          `SELECT g.id, g.organizer_id FROM groups g
           JOIN group_members gm ON gm.group_id = g.id
           WHERE gm.user_id = ? AND g.status = 'open'`,
        )
        .all(userId) as Array<{ id: string; organizer_id: string }>;

      for (const g of openGroups) {
        db.prepare('DELETE FROM exclusions WHERE group_id = ? AND (user_a_id = ? OR user_b_id = ?)').run(
          g.id,
          userId,
          userId,
        );
        db.prepare('DELETE FROM group_members WHERE group_id = ? AND user_id = ?').run(g.id, userId);

        if (g.organizer_id === userId) {
          const nextMember = db
            .prepare('SELECT user_id FROM group_members WHERE group_id = ? ORDER BY joined_at ASC LIMIT 1')
            .get(g.id) as { user_id: string } | undefined;
          if (nextMember) {
            db.prepare('UPDATE groups SET organizer_id = ? WHERE id = ?').run(nextMember.user_id, g.id);
            db.prepare("UPDATE group_members SET role = 'organizer' WHERE group_id = ? AND user_id = ?").run(
              g.id,
              nextMember.user_id,
            );
          } else {
            db.prepare('DELETE FROM groups WHERE id = ?').run(g.id);
          }
        }
      }

      // Check if user is still referenced in any drawn/revealed assignment
      const activeAssignments = db
        .prepare('SELECT COUNT(*) as cnt FROM assignments WHERE giver_id = ? OR receiver_id = ?')
        .get(userId, userId) as { cnt: number };

      if (activeAssignments.cnt > 0) {
        // Erase all PII while preserving draw integrity for the group
        db.prepare(
          `UPDATE users
           SET telegram_id = NULL, username = NULL, email = NULL, phone = NULL,
               password_hash = NULL, name = 'Удалённый участник',
               avatar_url = '/assets/figma/dino_avatar.png', avoid_note = '', is_deleted = 1
           WHERE id = ?`,
        ).run(userId);
      } else {
        db.prepare('DELETE FROM users WHERE id = ?').run(userId);
      }

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    res.json({ ok: true });
  });

  // --- WISHLIST ---
  app.get('/api/wishlist', requireAuth, (req: AuthedRequest, res) => {
    const user = db.prepare('SELECT avoid_note FROM users WHERE id = ?').get(req.userId!) as {
      avoid_note: string;
    };
    const items = db
      .prepare(
        `SELECT id, title, comment, link, size_note as sizeNote, created_at as createdAt
         FROM wishlist_items WHERE user_id = ? ORDER BY created_at DESC`,
      )
      .all(req.userId!);
    const shares = db
      .prepare(
        `SELECT gw.item_id as itemId, g.id, g.name
         FROM group_wishlist_items gw
         JOIN groups g ON g.id = gw.group_id
         WHERE gw.user_id = ?`,
      )
      .all(req.userId!) as Array<{ itemId: string; id: string; name: string }>;

    const itemsWithGroups = items.map((item) => ({
      ...item,
      groups: shares
        .filter((share) => share.itemId === (item as { id: string }).id)
        .map(({ id, name }) => ({ id, name })),
    }));
    res.json({ items: itemsWithGroups, avoidNote: user.avoid_note });
  });

  const wishlistItemSchema = z.object({
    title: z.string().trim().min(1).max(160),
    comment: z.string().max(600).optional(),
    link: z.string().max(500).optional(),
    sizeNote: z.string().max(120).optional(),
  });

  app.post('/api/wishlist', requireAuth, (req: AuthedRequest, res) => {
    const parsed = wishlistItemSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Укажите название подарка' });
      return;
    }
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO wishlist_items (id, user_id, title, comment, link, size_note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      req.userId!,
      parsed.data.title,
      parsed.data.comment ?? '',
      parsed.data.link ?? '',
      parsed.data.sizeNote ?? '',
      now,
    );
    const item = db
      .prepare(
        `SELECT id, title, comment, link, size_note as sizeNote, created_at as createdAt
         FROM wishlist_items WHERE id = ?`,
      )
      .get(id);
    res.status(201).json({ item });
  });

  app.patch('/api/wishlist/:itemId', requireAuth, (req: AuthedRequest, res) => {
    const parsed = wishlistItemSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Неверные данные позиции' });
      return;
    }
    const existing = db
      .prepare('SELECT * FROM wishlist_items WHERE id = ? AND user_id = ?')
      .get(String(req.params.itemId), req.userId!) as
      | { id: string; title: string; comment: string; link: string; size_note: string }
      | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Позиция вишлиста не найдена' });
      return;
    }

    db.prepare(
      'UPDATE wishlist_items SET title = ?, comment = ?, link = ?, size_note = ? WHERE id = ?',
    ).run(
      parsed.data.title ?? existing.title,
      parsed.data.comment ?? existing.comment,
      parsed.data.link ?? existing.link,
      parsed.data.sizeNote ?? existing.size_note,
      existing.id,
    );

    const updated = db
      .prepare(
        `SELECT id, title, comment, link, size_note as sizeNote, created_at as createdAt
         FROM wishlist_items WHERE id = ?`,
      )
      .get(existing.id);
    res.json({ item: updated });
  });

  app.delete('/api/wishlist/:itemId', requireAuth, (req: AuthedRequest, res) => {
    const info = db
      .prepare('DELETE FROM wishlist_items WHERE id = ? AND user_id = ?')
      .run(String(req.params.itemId), req.userId!);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Позиция не найдена' });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/groups/:id/my-wishlist', requireAuth, (req: AuthedRequest, res) => {
    const groupId = String(req.params.id);
    const member = db
      .prepare('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?')
      .get(groupId, req.userId!);
    if (!member) {
      res.status(403).json({ error: 'Нет доступа к группе' });
      return;
    }

    const items = db
      .prepare(
        `SELECT w.id, w.title, w.comment, w.link, w.size_note as sizeNote,
                CASE WHEN gw.item_id IS NULL THEN 0 ELSE 1 END as shared
         FROM wishlist_items w
         LEFT JOIN group_wishlist_items gw
           ON gw.item_id = w.id AND gw.user_id = w.user_id AND gw.group_id = ?
         WHERE w.user_id = ?
         ORDER BY w.created_at DESC`,
      )
      .all(groupId, req.userId!);
    const note = db
      .prepare('SELECT avoid_note as avoidNote FROM group_avoid_notes WHERE group_id = ? AND user_id = ?')
      .get(groupId, req.userId!) as { avoidNote: string } | undefined;
    res.json({ items, avoidNote: note?.avoidNote ?? '' });
  });

  app.put('/api/groups/:id/my-wishlist/:itemId', requireAuth, (req: AuthedRequest, res) => {
    const groupId = String(req.params.id);
    const itemId = String(req.params.itemId);
    const member = db
      .prepare('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?')
      .get(groupId, req.userId!);
    const item = db
      .prepare('SELECT 1 FROM wishlist_items WHERE id = ? AND user_id = ?')
      .get(itemId, req.userId!);
    if (!member || !item) {
      res.status(404).json({ error: 'Группа или позиция не найдена' });
      return;
    }

    db.prepare('INSERT OR IGNORE INTO group_wishlist_items (group_id, item_id, user_id) VALUES (?, ?, ?)')
      .run(groupId, itemId, req.userId!);
    res.json({ ok: true });
  });

  app.delete('/api/groups/:id/my-wishlist/:itemId', requireAuth, (req: AuthedRequest, res) => {
    const result = db
      .prepare('DELETE FROM group_wishlist_items WHERE group_id = ? AND item_id = ? AND user_id = ?')
      .run(String(req.params.id), String(req.params.itemId), req.userId!);
    if (!result.changes) {
      res.status(404).json({ error: 'Позиция не найдена в группе' });
      return;
    }
    res.json({ ok: true });
  });

  app.put('/api/groups/:id/my-avoid', requireAuth, (req: AuthedRequest, res) => {
    const groupId = String(req.params.id);
    const member = db
      .prepare('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?')
      .get(groupId, req.userId!);
    if (!member) {
      res.status(403).json({ error: 'Нет доступа к группе' });
      return;
    }
    const parsed = z.object({ avoidNote: z.string().max(1000) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Слишком длинный текст' });
      return;
    }

    db.prepare(
      `INSERT INTO group_avoid_notes (group_id, user_id, avoid_note) VALUES (?, ?, ?)
       ON CONFLICT(group_id, user_id) DO UPDATE SET avoid_note = excluded.avoid_note`,
    )
      .run(groupId, req.userId!, parsed.data.avoidNote);
    res.json({ avoidNote: parsed.data.avoidNote });
  });

  app.put('/api/wishlist/avoid', requireAuth, (req: AuthedRequest, res) => {
    const parsed = z.object({ avoidNote: z.string().max(1000) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Слишком длинный текст' });
      return;
    }
    db.prepare('UPDATE users SET avoid_note = ? WHERE id = ?').run(parsed.data.avoidNote, req.userId!);
    res.json({ avoidNote: parsed.data.avoidNote });
  });

  // --- GROUPS ---
  app.get('/api/groups', requireAuth, (req: AuthedRequest, res) => {
    const rows = db
      .prepare(
        `SELECT g.id, g.name, g.cover_url as coverUrl, g.budget, g.currency,
                g.draw_date as drawDate, g.gift_date as giftDate, g.invite_code as inviteCode,
                g.organizer_id as organizerId, g.auto_draw as autoDraw, g.status, g.created_at as createdAt,
                gm.role as myRole,
                (SELECT COUNT(*) FROM group_members gm2 WHERE gm2.group_id = g.id) as memberCount
         FROM groups g
         JOIN group_members gm ON gm.group_id = g.id
         WHERE gm.user_id = ?
         ORDER BY g.created_at DESC`,
      )
      .all(req.userId!) as Array<Record<string, unknown>>;

    res.json({
      groups: rows.map((r) => ({
        ...r,
        autoDraw: r.autoDraw === 1,
      })),
    });
  });

  const createGroupSchema = z.object({
    name: z.string().trim().min(1).max(100),
    coverUrl: z.string().max(2_000_000).optional(),
    budget: z.number().int().min(0).max(10_000_000),
    currency: z.string().min(1).max(8).optional(),
    drawDate: z.string().min(4),
    giftDate: z.string().min(4),
    autoDraw: z.boolean().optional(),
  });

  app.post('/api/groups', requireAuth, (req: AuthedRequest, res) => {
    const parsed = createGroupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Проверьте название, бюджет и даты группы' });
      return;
    }

    const id = crypto.randomUUID();
    const inviteCode = generateInviteCode(db);
    const now = new Date().toISOString();

    db.exec('BEGIN');
    try {
      db.prepare(
        `INSERT INTO groups (id, name, cover_url, budget, currency, draw_date, gift_date, invite_code, organizer_id, auto_draw, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)`,
      ).run(
        id,
        parsed.data.name,
        parsed.data.coverUrl || '/assets/figma/card_cover.png',
        parsed.data.budget,
        parsed.data.currency || '₸',
        parsed.data.drawDate,
        parsed.data.giftDate,
        inviteCode,
        req.userId!,
        parsed.data.autoDraw !== false ? 1 : 0,
        now,
      );

      db.prepare(
        `INSERT INTO group_members (group_id, user_id, role, joined_at)
         VALUES (?, ?, 'organizer', ?)`,
      ).run(id, req.userId!, now);

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const group = db
      .prepare(
        `SELECT id, name, cover_url as coverUrl, budget, currency,
                draw_date as drawDate, gift_date as giftDate, invite_code as inviteCode,
                organizer_id as organizerId, auto_draw as autoDraw, status, created_at as createdAt
         FROM groups WHERE id = ?`,
      )
      .get(id) as Record<string, unknown>;

    res.status(201).json({
      group: { ...group, autoDraw: group.autoDraw === 1, myRole: 'organizer', memberCount: 1 },
    });
  });

  app.get('/api/groups/preview/:code', requireAuth, (req, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    const group = db
      .prepare(
        `SELECT g.id, g.name, g.cover_url as coverUrl, g.budget, g.currency,
                g.draw_date as drawDate, g.gift_date as giftDate, g.invite_code as inviteCode,
                g.status,
                (SELECT COUNT(*) FROM group_members gm WHERE gm.group_id = g.id) as memberCount
         FROM groups g WHERE g.invite_code = ?`,
      )
      .get(code);

    if (!group) {
      res.status(404).json({ error: 'Группа с таким кодом не найдена' });
      return;
    }
    res.json({ group });
  });

  app.post('/api/groups/join', requireAuth, (req: AuthedRequest, res) => {
    const parsed = z.object({ inviteCode: z.string().trim().min(3).max(32) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Введите корректный код приглашения' });
      return;
    }

    const code = parsed.data.inviteCode.toUpperCase();
    const group = db
      .prepare('SELECT id, name, status FROM groups WHERE invite_code = ?')
      .get(code) as { id: string; name: string; status: string } | undefined;

    if (!group) {
      res.status(404).json({ error: 'Группа с таким кодом не найдена' });
      return;
    }

    const existingMember = db
      .prepare('SELECT role FROM group_members WHERE group_id = ? AND user_id = ?')
      .get(group.id, req.userId!);

    if (existingMember) {
      res.json({ ok: true, groupId: group.id, alreadyJoined: true });
      return;
    }

    if (group.status !== 'open') {
      res.status(400).json({ error: 'Жеребьёвка в этой группе уже проведена — вступление закрыто' });
      return;
    }

    db.prepare(
      `INSERT INTO group_members (group_id, user_id, role, joined_at)
       VALUES (?, ?, 'member', ?)`,
    ).run(group.id, req.userId!, new Date().toISOString());

    res.status(201).json({ ok: true, groupId: group.id, alreadyJoined: false });
  });

  app.get('/api/groups/:id', requireAuth, (req: AuthedRequest, res) => {
    const groupId = String(req.params.id);
    const membership = db
      .prepare('SELECT role FROM group_members WHERE group_id = ? AND user_id = ?')
      .get(groupId, req.userId!) as { role: string } | undefined;

    if (!membership) {
      res.status(403).json({ error: 'Вы не состоите в этой группе' });
      return;
    }

    const group = db
      .prepare(
        `SELECT id, name, cover_url as coverUrl, budget, currency,
                draw_date as drawDate, gift_date as giftDate, invite_code as inviteCode,
                organizer_id as organizerId, auto_draw as autoDraw, status, created_at as createdAt
         FROM groups WHERE id = ?`,
      )
      .get(groupId) as Record<string, unknown> | undefined;

    if (!group) {
      res.status(404).json({ error: 'Группа не найдена' });
      return;
    }

    const members = db
      .prepare(
        `SELECT u.id, u.name, u.avatar_url as avatarUrl, gm.role, gm.joined_at as joinedAt
         FROM group_members gm
         JOIN users u ON u.id = gm.user_id
         WHERE gm.group_id = ?
         ORDER BY CASE WHEN gm.role = 'organizer' THEN 0 ELSE 1 END, gm.joined_at ASC`,
      )
      .all(groupId);

    // Exclusions visible to organizer (no draw pairs exposed!)
    const exclusions =
      membership.role === 'organizer'
        ? db
            .prepare(
              `SELECT e.id, e.user_a_id as userAId, e.user_b_id as userBId,
                      ua.name as userAName, ub.name as userBName
               FROM exclusions e
               JOIN users ua ON ua.id = e.user_a_id
               JOIN users ub ON ub.id = e.user_b_id
               WHERE e.group_id = ?`,
            )
            .all(groupId)
        : [];

    // Aggregate progress ONLY — NEVER names or pairings!
    const stats = db
      .prepare(
        `SELECT COUNT(*) as total,
                SUM(CASE WHEN bought_at IS NOT NULL THEN 1 ELSE 0 END) as boughtCount,
                SUM(CASE WHEN received_at IS NOT NULL THEN 1 ELSE 0 END) as receivedCount
         FROM assignments WHERE group_id = ?`,
      )
      .get(groupId) as { total: number; boughtCount: number | null; receivedCount: number | null };

    res.json({
      group: {
        ...group,
        autoDraw: group.autoDraw === 1,
        myRole: membership.role,
      },
      members,
      exclusions,
      progress: {
        total: stats.total || 0,
        boughtCount: stats.boughtCount || 0,
        receivedCount: stats.receivedCount || 0,
      },
    });
  });

  app.delete('/api/groups/:id/members/:userId', requireAuth, (req: AuthedRequest, res) => {
    const groupId = String(req.params.id);
    const userId = String(req.params.userId);
    const group = db
      .prepare('SELECT organizer_id, status FROM groups WHERE id = ?')
      .get(groupId) as { organizer_id: string; status: string } | undefined;
    if (!group) {
      res.status(404).json({ error: 'Группа не найдена' });
      return;
    }
    if (group.organizer_id !== req.userId || userId === req.userId) {
      res.status(403).json({ error: 'Только организатор может удалить другого участника' });
      return;
    }
    if (group.status !== 'open') {
      res.status(409).json({ error: 'После жеребьёвки удалять участников нельзя' });
      return;
    }

    db.exec('BEGIN');
    try {
      db.prepare('DELETE FROM exclusions WHERE group_id = ? AND (user_a_id = ? OR user_b_id = ?)')
        .run(groupId, userId, userId);
      const result = db.prepare('DELETE FROM group_members WHERE group_id = ? AND user_id = ?')
        .run(groupId, userId);
      db.exec('COMMIT');

      if (!result.changes) {
        res.status(404).json({ error: 'Участник не найден' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  });

  app.post('/api/groups/:id/exclusions', requireAuth, (req: AuthedRequest, res) => {
    const groupId = String(req.params.id);
    const group = db
      .prepare('SELECT organizer_id, status FROM groups WHERE id = ?')
      .get(groupId) as { organizer_id: string; status: string } | undefined;

    if (!group) {
      res.status(404).json({ error: 'Группа не найдена' });
      return;
    }
    if (group.organizer_id !== req.userId) {
      res.status(403).json({ error: 'Только организатор может настраивать исключения' });
      return;
    }
    if (group.status !== 'open') {
      res.status(400).json({ error: 'Нельзя менять исключения после жеребьёвки' });
      return;
    }

    const parsed = z
      .object({ userAId: z.string().min(1), userBId: z.string().min(1) })
      .safeParse(req.body);
    if (!parsed.success || parsed.data.userAId === parsed.data.userBId) {
      res.status(400).json({ error: 'Выберите двух разных участников' });
      return;
    }

    const [a, b] = [parsed.data.userAId, parsed.data.userBId].sort();
    const memberA = db
      .prepare('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?')
      .get(groupId, a);
    const memberB = db
      .prepare('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?')
      .get(groupId, b);

    if (!memberA || !memberB) {
      res.status(400).json({ error: 'Оба участника должны состоять в группе' });
      return;
    }

    const dup = db
      .prepare(
        'SELECT id FROM exclusions WHERE group_id = ? AND ((user_a_id = ? AND user_b_id = ?) OR (user_a_id = ? AND user_b_id = ?))',
      )
      .get(groupId, a, b, b, a);
    if (dup) {
      res.status(409).json({ error: 'Такое исключение уже добавлено' });
      return;
    }

    const id = crypto.randomUUID();
    db.prepare(
      'INSERT INTO exclusions (id, group_id, user_a_id, user_b_id, created_at) VALUES (?, ?, ?, ?, ?)',
    ).run(id, groupId, a, b, new Date().toISOString());

    res.status(201).json({ id, userAId: a, userBId: b });
  });

  app.delete('/api/groups/:id/exclusions/:exclusionId', requireAuth, (req: AuthedRequest, res) => {
    const groupId = String(req.params.id);
    const group = db
      .prepare('SELECT organizer_id, status FROM groups WHERE id = ?')
      .get(groupId) as { organizer_id: string; status: string } | undefined;

    if (!group || group.organizer_id !== req.userId) {
      res.status(403).json({ error: 'Только организатор может удалять исключения' });
      return;
    }
    if (group.status !== 'open') {
      res.status(400).json({ error: 'Нельзя менять исключения после жеребьёвки' });
      return;
    }

    db.prepare('DELETE FROM exclusions WHERE id = ? AND group_id = ?').run(
      String(req.params.exclusionId),
      groupId,
    );
    res.json({ ok: true });
  });

  app.post('/api/groups/:id/draw', requireAuth, (req: AuthedRequest, res) => {
    const groupId = String(req.params.id);
    const group = db
      .prepare('SELECT organizer_id, status FROM groups WHERE id = ?')
      .get(groupId) as { organizer_id: string; status: string } | undefined;

    if (!group) {
      res.status(404).json({ error: 'Группа не найдена' });
      return;
    }
    if (group.organizer_id !== req.userId) {
      res.status(403).json({ error: 'Только организатор может запустить жеребьёвку' });
      return;
    }

    const result = executeDrawForGroup(db, groupId, notifier);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }

    res.json({ ok: true });
  });

  // --- ANONYMOUS ASSIGNMENT & STATUSES ---
  app.get('/api/groups/:id/my-assignment', requireAuth, (req: AuthedRequest, res) => {
    const groupId = String(req.params.id);
    const membership = db
      .prepare('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?')
      .get(groupId, req.userId!);
    if (!membership) {
      res.status(403).json({ error: 'Нет доступа к группе' });
      return;
    }

    const assignment = db
      .prepare(
        `SELECT a.id, a.receiver_id, a.bought_at as boughtAt, a.received_at as receivedAt,
                u.name as recipientName, u.avatar_url as recipientAvatar,
                COALESCE(gn.avoid_note, '') as recipientAvoid
         FROM assignments a
         JOIN users u ON u.id = a.receiver_id
         LEFT JOIN group_avoid_notes gn ON gn.group_id = a.group_id AND gn.user_id = a.receiver_id
         WHERE a.group_id = ? AND a.giver_id = ?`,
      )
      .get(groupId, req.userId!) as
      | {
          id: string;
          receiver_id: string;
          boughtAt: string | null;
          receivedAt: string | null;
          recipientName: string;
          recipientAvatar: string;
          recipientAvoid: string;
        }
      | undefined;

    if (!assignment) {
      res.status(404).json({ error: 'Жеребьёвка ещё не проведена' });
      return;
    }

    const wishlist = db
      .prepare(
        `SELECT w.id, w.title, w.comment, w.link, w.size_note as sizeNote
         FROM wishlist_items w JOIN group_wishlist_items gw
           ON gw.item_id = w.id AND gw.user_id = w.user_id
         WHERE gw.group_id = ? AND gw.user_id = ? ORDER BY w.created_at DESC`,
      )
      .all(groupId, assignment.receiver_id);

    res.json({
      assignment: {
        id: assignment.id,
        boughtAt: assignment.boughtAt,
        receivedAt: assignment.receivedAt,
        recipient: {
          id: assignment.receiver_id,
          name: assignment.recipientName,
          avatarUrl: assignment.recipientAvatar,
          avoidNote: assignment.recipientAvoid,
          wishlist,
        },
      },
    });
  });

  app.get('/api/groups/:id/my-santa-status', requireAuth, (req: AuthedRequest, res) => {
    const groupId = String(req.params.id);
    const membership = db
      .prepare('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?')
      .get(groupId, req.userId!);
    if (!membership) {
      res.status(403).json({ error: 'Нет доступа к группе' });
      return;
    }

    // NEVER select giver_id here — preserves strict anonymity!
    const row = db
      .prepare(
        `SELECT id, bought_at as boughtAt, received_at as receivedAt,
                thank_you_text as thankYouText, thank_you_photo as thankYouPhoto
         FROM assignments WHERE group_id = ? AND receiver_id = ?`,
      )
      .get(groupId, req.userId!);

    if (!row) {
      res.status(404).json({ error: 'Жеребьёвка ещё не проведена' });
      return;
    }

    res.json({ santaStatus: row });
  });

  app.post('/api/groups/:id/mark-bought', requireAuth, async (req: AuthedRequest, res) => {
    const groupId = String(req.params.id);
    const assignment = db
      .prepare('SELECT id, receiver_id, bought_at FROM assignments WHERE group_id = ? AND giver_id = ?')
      .get(groupId, req.userId!) as
      | { id: string; receiver_id: string; bought_at: string | null }
      | undefined;

    if (!assignment) {
      res.status(404).json({ error: 'Назначение не найдено' });
      return;
    }

    const boughtAt = assignment.bought_at ? null : new Date().toISOString();
    db.prepare('UPDATE assignments SET bought_at = ? WHERE id = ?').run(boughtAt, assignment.id);

    if (boughtAt) {
      const g = db.prepare('SELECT name FROM groups WHERE id = ?').get(groupId) as { name: string };
      await notifier.notifyUser({
        userId: assignment.receiver_id,
        groupId,
        type: 'system',
        title: '🎁 Подарок уже куплен',
        body: `Тайный Санта\nГруппа: ${g.name}\nСтатус: Ваш Тайный Санта отметил, что подарок куплен!`,
      });
    }

    res.json({ boughtAt });
  });

  app.post('/api/groups/:id/mark-received', requireAuth, async (req: AuthedRequest, res) => {
    const groupId = String(req.params.id);
    const assignment = db
      .prepare('SELECT id, giver_id, received_at FROM assignments WHERE group_id = ? AND receiver_id = ?')
      .get(groupId, req.userId!) as
      | { id: string; giver_id: string; received_at: string | null }
      | undefined;

    if (!assignment) {
      res.status(404).json({ error: 'Назначение не найдено' });
      return;
    }

    const receivedAt = assignment.received_at ? null : new Date().toISOString();
    db.prepare('UPDATE assignments SET received_at = ? WHERE id = ?').run(receivedAt, assignment.id);

    if (receivedAt) {
      const g = db.prepare('SELECT name FROM groups WHERE id = ?').get(groupId) as { name: string };
      const receiver = db.prepare('SELECT name FROM users WHERE id = ?').get(req.userId!) as {
        name: string;
      };
      await notifier.notifyUser({
        userId: assignment.giver_id,
        groupId,
        type: 'system',
        title: '🎉 Подарок получен',
        body: `Получатель: ${receiver.name}\nГруппа: ${g.name}\nСтатус: Отметил, что подарок получен!`,
      });
    }

    res.json({ receivedAt });
  });

  app.post('/api/groups/:id/send-reminder', requireAuth, async (req: AuthedRequest, res) => {
    const groupId = String(req.params.id);
    const group = db
      .prepare('SELECT organizer_id, name FROM groups WHERE id = ?')
      .get(groupId) as { organizer_id: string; name: string } | undefined;

    if (!group || group.organizer_id !== req.userId) {
      res.status(403).json({ error: 'Только организатор может отправлять напоминания' });
      return;
    }

    const members = db
      .prepare('SELECT user_id FROM group_members WHERE group_id = ?')
      .all(groupId) as Array<{ user_id: string }>;

    for (const m of members) {
      await notifier.notifyUser({
        userId: m.user_id,
        groupId,
        type: 'reminder',
        title: '⏰ Напоминание от организатора',
        body: `Группа: ${group.name}\nСообщение: Приближается день вручения подарков! Не забудьте отметить статус.`,
      });
    }
    res.json({ ok: true, notifiedCount: members.length });
  });

  // --- REVEAL & THANK YOU ---
  app.post('/api/groups/:id/reveal', requireAuth, async (req: AuthedRequest, res) => {
    const groupId = String(req.params.id);
    const group = db
      .prepare('SELECT organizer_id, status, name, gift_date FROM groups WHERE id = ?')
      .get(groupId) as { organizer_id: string; status: string; name: string; gift_date: string } | undefined;

    if (!group) {
      res.status(404).json({ error: 'Группа не найдена' });
      return;
    }
    if (group.organizer_id !== req.userId) {
      res.status(403).json({ error: 'Только организатор может открыть раскрытие пар' });
      return;
    }
    if (group.status === 'open') {
      res.status(400).json({ error: 'Сначала нужно провести жеребьёвку' });
      return;
    }
    const giftTime = Date.parse(group.gift_date);
    if (!Number.isFinite(giftTime) || Date.now() < giftTime) {
      res.status(403).json({ error: 'Раскрытие пар доступно в день вручения подарков' });
      return;
    }

    db.prepare("UPDATE groups SET status = 'revealed' WHERE id = ?").run(groupId);
    const members = db
      .prepare('SELECT user_id FROM group_members WHERE group_id = ?')
      .all(groupId) as Array<{ user_id: string }>;

    for (const m of members) {
      await notifier.notifyUser({
        userId: m.user_id,
        groupId,
        type: 'reveal',
        title: '✨ Пары раскрыты',
        body: `Группа: ${group.name}\nСтатус: Организатор открыл результаты жеребьёвки. Узнайте, кто был вашим Тайным Сантой!`,
      });
    }

    res.json({ ok: true });
  });

  app.get('/api/groups/:id/reveal', requireAuth, (req: AuthedRequest, res) => {
    const groupId = String(req.params.id);
    const membership = db
      .prepare('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?')
      .get(groupId, req.userId!);
    if (!membership) {
      res.status(403).json({ error: 'Нет доступа к группе' });
      return;
    }

    const group = db.prepare('SELECT status FROM groups WHERE id = ?').get(groupId) as {
      status: string;
    };
    if (group.status !== 'revealed') {
      res.status(403).json({ error: 'Раскрытие пар ещё не открыто организатором' });
      return;
    }

    const pairs = db
      .prepare(
        `SELECT a.id,
                a.giver_id as giverId, g.name as giverName, g.avatar_url as giverAvatar,
                a.receiver_id as receiverId, r.name as receiverName, r.avatar_url as receiverAvatar,
                a.bought_at as boughtAt, a.received_at as receivedAt,
                a.thank_you_text as thankYouText, a.thank_you_photo as thankYouPhoto
         FROM assignments a
         JOIN users g ON g.id = a.giver_id
         JOIN users r ON r.id = a.receiver_id
         WHERE a.group_id = ?`,
      )
      .all(groupId);

    res.json({ pairs });
  });

  app.post('/api/groups/:id/thank-you', requireAuth, (req: AuthedRequest, res) => {
    const groupId = String(req.params.id);
    const group = db.prepare('SELECT status FROM groups WHERE id = ?').get(groupId) as
      | { status: string }
      | undefined;
    if (!group || group.status !== 'revealed') {
      res.status(403).json({ error: 'Благодарность доступна после раскрытия пар' });
      return;
    }

    const parsed = z
      .object({
        text: z.string().trim().min(1).max(600),
        photo: z.string().max(2_500_000).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Напишите текст благодарности' });
      return;
    }

    const info = db
      .prepare(
        'UPDATE assignments SET thank_you_text = ?, thank_you_photo = ? WHERE group_id = ? AND receiver_id = ?',
      )
      .run(parsed.data.text, parsed.data.photo ?? null, groupId, req.userId!);

    if (info.changes === 0) {
      res.status(404).json({ error: 'Назначение не найдено' });
      return;
    }
    res.json({ ok: true });
  });

  // --- ANONYMOUS CHAT ---
  app.get('/api/chats', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.userId!;

    // 1) Threads where user is the Secret Santa (talking to their recipient)
    const asSanta = db
      .prepare(
        `SELECT a.id as assignmentId, a.group_id as groupId, g.name as groupName,
                u.name as counterpartName, u.avatar_url as counterpartAvatar,
                (SELECT text FROM anonymous_messages m WHERE m.assignment_id = a.id ORDER BY m.created_at DESC LIMIT 1) as lastMessage,
                (SELECT created_at FROM anonymous_messages m WHERE m.assignment_id = a.id ORDER BY m.created_at DESC LIMIT 1) as lastMessageAt,
                (SELECT COUNT(*) FROM anonymous_messages m WHERE m.assignment_id = a.id AND m.sender_id != ? AND m.is_read = 0) as unreadCount
         FROM assignments a
         JOIN groups g ON g.id = a.group_id
         JOIN users u ON u.id = a.receiver_id
         WHERE a.giver_id = ? AND g.status IN ('drawn', 'revealed')`,
      )
      .all(userId, userId) as Array<Record<string, unknown>>;

    // 2) Threads where user is the Recipient (talking to their Secret Santa — masked!)
    const asRecipient = db
      .prepare(
        `SELECT a.id as assignmentId, a.group_id as groupId, g.name as groupName,
                (SELECT text FROM anonymous_messages m WHERE m.assignment_id = a.id ORDER BY m.created_at DESC LIMIT 1) as lastMessage,
                (SELECT created_at FROM anonymous_messages m WHERE m.assignment_id = a.id ORDER BY m.created_at DESC LIMIT 1) as lastMessageAt,
                (SELECT COUNT(*) FROM anonymous_messages m WHERE m.assignment_id = a.id AND m.sender_id != ? AND m.is_read = 0) as unreadCount
         FROM assignments a
         JOIN groups g ON g.id = a.group_id
         WHERE a.receiver_id = ? AND g.status IN ('drawn', 'revealed')`,
      )
      .all(userId, userId) as Array<Record<string, unknown>>;

    const threads = [
      ...asSanta.map((t) => ({
        groupId: t.groupId,
        groupName: t.groupName,
        role: 'to-recipient' as const,
        title: `Получатель: ${t.counterpartName}`,
        subtitle: `${t.groupName} • Вы пишете как Санта`,
        avatarUrl: t.counterpartAvatar,
        lastMessage: t.lastMessage ?? null,
        lastMessageAt: t.lastMessageAt ?? null,
        unreadCount: t.unreadCount ?? 0,
      })),
      ...asRecipient.map((t) => ({
        groupId: t.groupId,
        groupName: t.groupName,
        role: 'from-santa' as const,
        title: 'Ваш Тайный Санта',
        subtitle: `${t.groupName} • Анонимный чат`,
        avatarUrl: '/assets/figma/fstik_santa.png',
        lastMessage: t.lastMessage ?? null,
        lastMessageAt: t.lastMessageAt ?? null,
        unreadCount: t.unreadCount ?? 0,
      })),
    ];

    res.json({ threads });
  });

  function resolveChatAssignment(groupId: string, userId: string, role: string) {
    if (role === 'to-recipient') {
      return db
        .prepare(
          `SELECT a.id, a.giver_id, a.receiver_id, u.name as recipientName, u.avatar_url as recipientAvatar, g.name as groupName
           FROM assignments a
           JOIN users u ON u.id = a.receiver_id
           JOIN groups g ON g.id = a.group_id
           WHERE a.group_id = ? AND a.giver_id = ?`,
        )
        .get(groupId, userId) as
        | {
            id: string;
            giver_id: string;
            receiver_id: string;
            recipientName: string;
            recipientAvatar: string;
            groupName: string;
          }
        | undefined;
    }
    if (role === 'from-santa') {
      return db
        .prepare(
          `SELECT a.id, a.giver_id, a.receiver_id, u.name as recipientName, g.name as groupName
           FROM assignments a
           JOIN users u ON u.id = a.receiver_id
           JOIN groups g ON g.id = a.group_id
           WHERE a.group_id = ? AND a.receiver_id = ?`,
        )
        .get(groupId, userId) as
        | {
            id: string;
            giver_id: string;
            receiver_id: string;
            groupName: string;
            recipientName: string;
            recipientAvatar?: string;
          }
        | undefined;
    }
    return undefined;
  }

  app.get('/api/groups/:id/chat/:role', requireAuth, (req: AuthedRequest, res) => {
    const groupId = String(req.params.id);
    const role = String(req.params.role);
    const assignment = resolveChatAssignment(groupId, req.userId!, role);

    if (!assignment) {
      res.status(404).json({ error: 'Чат недоступен' });
      return;
    }

    db.prepare(
      'UPDATE anonymous_messages SET is_read = 1 WHERE assignment_id = ? AND sender_id != ?',
    ).run(assignment.id, req.userId!);

    const rows = db
      .prepare(
        `SELECT id, sender_id, text, created_at as createdAt
         FROM anonymous_messages WHERE assignment_id = ? ORDER BY created_at ASC`,
      )
      .all(assignment.id) as Array<{
      id: string;
      sender_id: string;
      text: string;
      createdAt: string;
    }>;

    // Strictly mask sender identity in JSON!
    const messages = rows.map((m) => {
      const isMine = m.sender_id === req.userId;
      return {
        id: m.id,
        text: m.text,
        createdAt: m.createdAt,
        isMine,
        senderLabel: isMine
          ? 'Вы'
          : role === 'to-recipient'
            ? assignment.recipientName || 'Получатель'
            : 'Тайный Санта',
      };
    });

    res.json({
      peerTitle:
        role === 'to-recipient'
          ? `Получатель: ${assignment.recipientName}`
          : 'Тайный Санта',
      peerAvatar: role === 'to-recipient' ? assignment.recipientAvatar || null : null,
      groupName: assignment.groupName,
      messages,
    });
  });

  app.post('/api/groups/:id/chat/:role', requireAuth, async (req: AuthedRequest, res) => {
    const groupId = String(req.params.id);
    const role = String(req.params.role);
    const assignment = resolveChatAssignment(groupId, req.userId!, role);

    if (!assignment) {
      res.status(404).json({ error: 'Чат недоступен' });
      return;
    }

    const parsed = z.object({ text: z.string().trim().min(1).max(2000) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Введите сообщение' });
      return;
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO anonymous_messages (id, assignment_id, group_id, sender_id, text, created_at, is_read)
       VALUES (?, ?, ?, ?, ?, ?, 0)`,
    ).run(id, assignment.id, groupId, req.userId!, parsed.data.text, now);

    const targetUserId = role === 'to-recipient' ? assignment.receiver_id : assignment.giver_id;
    const preview = parsed.data.text.slice(0, 200);
    const notifTitle = role === 'to-recipient' ? '🎅 Новое сообщение' : '💬 Новое сообщение';
    const notifBody =
      role === 'to-recipient'
        ? `Тайный Санта\nГруппа: ${assignment.groupName}\nСообщение: ${preview}`
        : `Получатель: ${assignment.recipientName}\nГруппа: ${assignment.groupName}\nСообщение: ${preview}`;

    await notifier.notifyUser({
      userId: targetUserId,
      groupId,
      type: 'message',
      title: notifTitle,
      body: notifBody,
    });

    res.status(201).json({
      message: {
        id,
        text: parsed.data.text,
        createdAt: now,
        isMine: true,
        senderLabel: 'Вы',
      },
    });
  });

  // --- NOTIFICATIONS ---
  app.get('/api/notifications', requireAuth, (req: AuthedRequest, res) => {
    const rows = db
      .prepare(
        `SELECT id, group_id as groupId, type, title, body, is_read as isRead, created_at as createdAt
         FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`,
      )
      .all(req.userId!) as Array<Record<string, unknown>>;

    res.json({
      notifications: rows.map((n) => ({ ...n, isRead: n.isRead === 1 })),
    });
  });

  app.post('/api/notifications/read-all', requireAuth, (req: AuthedRequest, res) => {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.userId!);
    res.json({ ok: true });
  });

  return app;
}
