import crypto from 'node:crypto';
import express, { type Express } from 'express';
import cors from 'cors';
import { z } from 'zod';
import type { Db } from './db.js';
import {
  createAuthMiddleware,
  signAuthToken,
  verifyTelegramInitData,
  type AuthedRequest,
} from './auth.js';
import { executeDrawForGroup } from './scheduler.js';
import type { NotificationService } from './telegramBot.js';
import { checkGroupDates, getGroup, getMemberRole, hasFinishedGuessing, isGiftDay } from './access.js';
import { deleteGroup, deleteUserRows, deleteWishlistItem, removeMembership } from './cleanup.js';
import { registerWrappedRoutes } from './wrapped.js';
import { registerGiftIdeaRoutes, type AiConfig } from './giftIdeas.js';
import { registerLinkPreviewRoute } from './linkPreview.js';
import { matchInviteOnJoin, registerCorporateRoutes } from './corporate.js';
import { registerPoolRoutes } from './pools.js';
import { registerAvatarRoute } from './avatar.js';
import { localizeError, normalizeLang } from './errors.js';

export interface AppConfig {
  jwtSecret: string;
  botToken?: string;
  allowDevAuth: boolean;
  // только для демо: разрешает раскрытие пар раньше дня вручения
  allowEarlyReveal?: boolean;
  ai?: AiConfig;
  // короткое имя Mini App из @BotFather (/newapp), для ссылок вида t.me/bot/app
  miniAppShortName?: string;
}

const WISH_COLUMNS = `id, title, comment, link, size_note as sizeNote, image_url as imageUrl, price,
  created_at as createdAt`;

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
  character: string | null;
  created_at: string;
}

// персонажи для финальной сцены Santa Wrapped (рисуются на фронте)
export const CHARACTERS = ['deer', 'snowman', 'penguin', 'elf', 'bear', 'cat'] as const;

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
    character: u.character ?? null,
    createdAt: u.created_at,
  };
}

function generateInviteCode(db: Db): string {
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
  db: Db,
  notifier: NotificationService,
  config: AppConfig,
): Express {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '5mb' }));
  app.use((req, res, next) => {
    const lang = normalizeLang(req.headers['x-lang'] ?? req.query.lang);
    if (lang !== 'ru') {
      const origJson = res.json.bind(res);
      res.json = ((body: unknown) => {
        if (
          body &&
          typeof body === 'object' &&
          'error' in body &&
          typeof (body as { error?: unknown }).error === 'string'
        ) {
          return origJson({
            ...body,
            error: localizeError((body as { error: string }).error, lang),
          });
        }
        return origJson(body);
      }) as typeof res.json;
    }
    next();
  });

  const requireAuth = createAuthMiddleware(db, config.jwtSecret);

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'secret-santa-api' });
  });

  // фронту нужно знать, на какого бота вести ссылки и показывать ли демо-вход
  app.get('/api/config', (_req, res) => {
    res.json({
      botUsername: notifier.botUsername?.() ?? null,
      miniAppShortName: config.miniAppShortName ?? null,
      demoLogin: config.allowDevAuth,
    });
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
    character: z.enum(CHARACTERS).optional(),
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
      'UPDATE users SET name = ?, avatar_url = ?, avoid_note = ?, is_onboarded = ?, character = ? WHERE id = ?',
    ).run(nextName, nextAvatar, nextAvoid, nextOnboarded, parsed.data.character ?? current.character, req.userId!);

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.userId!) as unknown as UserRow;
    res.json({ user: serializeUser(updated) });
  });

  app.delete('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.userId!;
    db.exec('BEGIN');
    try {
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
        removeMembership(db, g.id, userId);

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
            deleteGroup(db, g.id);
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
        db.prepare(
          'DELETE FROM group_wishlist_items WHERE item_id IN (SELECT id FROM wishlist_items WHERE user_id = ?)',
        ).run(userId);
        db.prepare('DELETE FROM wishlist_items WHERE user_id = ?').run(userId);
        db.prepare('DELETE FROM santa_facts WHERE user_id = ?').run(userId);
      } else {
        deleteUserRows(db, userId);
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
      .prepare(`SELECT ${WISH_COLUMNS} FROM wishlist_items WHERE user_id = ? ORDER BY created_at DESC`)
      .all(req.userId!) as Array<Record<string, unknown> & { id: string }>;

    const links = db
      .prepare(
        `SELECT gwi.item_id as itemId, g.id, g.name
         FROM group_wishlist_items gwi
         JOIN groups g ON g.id = gwi.group_id
         JOIN wishlist_items w ON w.id = gwi.item_id
         WHERE w.user_id = ?`,
      )
      .all(req.userId!) as Array<{ itemId: string; id: string; name: string }>;

    res.json({
      items: items.map((item) => ({
        ...item,
        groups: links.filter((l) => l.itemId === item.id).map(({ id, name }) => ({ id, name })),
      })),
      avoidNote: user.avoid_note,
    });
  });

  const wishlistItemSchema = z.object({
    title: z.string().trim().min(1).max(160),
    comment: z.string().max(600).optional(),
    link: z.string().max(500).optional(),
    sizeNote: z.string().max(120).optional(),
    imageUrl: z.string().max(1000).optional(),
    price: z.string().max(40).optional(),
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
      `INSERT INTO wishlist_items (id, user_id, title, comment, link, size_note, image_url, price, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      req.userId!,
      parsed.data.title,
      parsed.data.comment ?? '',
      parsed.data.link ?? '',
      parsed.data.sizeNote ?? '',
      parsed.data.imageUrl ?? '',
      parsed.data.price ?? '',
      now,
    );
    const item = db.prepare(`SELECT ${WISH_COLUMNS} FROM wishlist_items WHERE id = ?`).get(id) as Record<string, unknown>;
    res.status(201).json({ item: { ...item, groups: [] } });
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
      | {
          id: string;
          title: string;
          comment: string;
          link: string;
          size_note: string;
          image_url: string;
          price: string;
        }
      | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Позиция вишлиста не найдена' });
      return;
    }

    db.prepare(
      `UPDATE wishlist_items SET title = ?, comment = ?, link = ?, size_note = ?, image_url = ?, price = ?
       WHERE id = ?`,
    ).run(
      parsed.data.title ?? existing.title,
      parsed.data.comment ?? existing.comment,
      parsed.data.link ?? existing.link,
      parsed.data.sizeNote ?? existing.size_note,
      parsed.data.imageUrl ?? existing.image_url,
      parsed.data.price ?? existing.price,
      existing.id,
    );

    const updated = db.prepare(`SELECT ${WISH_COLUMNS} FROM wishlist_items WHERE id = ?`).get(existing.id) as Record<string, unknown>;
    const groups = db
      .prepare(
        `SELECT g.id, g.name FROM group_wishlist_items gwi
         JOIN groups g ON g.id = gwi.group_id WHERE gwi.item_id = ?`,
      )
      .all(existing.id);
    res.json({ item: { ...updated, groups } });
  });

  app.delete('/api/wishlist/:itemId', requireAuth, (req: AuthedRequest, res) => {
    const itemId = String(req.params.itemId);
    const own = db.prepare('SELECT 1 FROM wishlist_items WHERE id = ? AND user_id = ?').get(itemId, req.userId!);
    if (!own) {
      res.status(404).json({ error: 'Позиция не найдена' });
      return;
    }
    deleteWishlistItem(db, itemId);
    res.json({ ok: true });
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
    const datesError = checkGroupDates(parsed.data.drawDate, parsed.data.giftDate);
    if (datesError) {
      res.status(400).json({ error: datesError });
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
    matchInviteOnJoin(db, group.id, req.userId!);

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

  // --- ВИШЛИСТ ДЛЯ КОНКРЕТНОЙ ГРУППЫ ---
  // Личный вишлист по умолчанию приватный: в группе видно только то,
  // что пользователь сам отметил для этой группы.
  app.get('/api/groups/:id/my-wishlist', requireAuth, (req: AuthedRequest, res) => {
    const groupId = String(req.params.id);
    if (!getMemberRole(db, groupId, req.userId!)) {
      res.status(403).json({ error: 'Вы не состоите в этой группе' });
      return;
    }

    const items = db
      .prepare(
        `SELECT w.id, w.title, w.size_note as sizeNote, w.image_url as imageUrl, w.price,
                CASE WHEN gwi.item_id IS NULL THEN 0 ELSE 1 END as shared
         FROM wishlist_items w
         LEFT JOIN group_wishlist_items gwi ON gwi.item_id = w.id AND gwi.group_id = ?
         WHERE w.user_id = ?
         ORDER BY w.created_at DESC`,
      )
      .all(groupId, req.userId!) as Array<Record<string, unknown>>;

    const member = db
      .prepare('SELECT avoid_note FROM group_members WHERE group_id = ? AND user_id = ?')
      .get(groupId, req.userId!) as { avoid_note: string | null };

    res.json({
      items: items.map((i) => ({ ...i, shared: i.shared === 1 })),
      avoidNote: member.avoid_note,
    });
  });

  const groupWishlistSchema = z.object({
    itemIds: z.array(z.string().min(1)).max(200),
    // null = использовать общий «что не дарить» из профиля
    avoidNote: z.string().max(1000).nullable().optional(),
  });

  app.put('/api/groups/:id/my-wishlist', requireAuth, (req: AuthedRequest, res) => {
    const groupId = String(req.params.id);
    if (!getMemberRole(db, groupId, req.userId!)) {
      res.status(403).json({ error: 'Вы не состоите в этой группе' });
      return;
    }
    const parsed = groupWishlistSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Неверный список подарков' });
      return;
    }

    const ownIds = new Set(
      (
        db.prepare('SELECT id FROM wishlist_items WHERE user_id = ?').all(req.userId!) as Array<{
          id: string;
        }>
      ).map((r) => r.id),
    );
    const itemIds = [...new Set(parsed.data.itemIds)];
    if (itemIds.some((id) => !ownIds.has(id))) {
      res.status(403).json({ error: 'Можно добавлять только свои подарки' });
      return;
    }

    const now = new Date().toISOString();
    db.exec('BEGIN');
    try {
      db.prepare(
        `DELETE FROM group_wishlist_items
         WHERE group_id = ? AND item_id IN (SELECT id FROM wishlist_items WHERE user_id = ?)`,
      ).run(groupId, req.userId!);
      const insert = db.prepare(
        'INSERT INTO group_wishlist_items (group_id, item_id, added_at) VALUES (?, ?, ?)',
      );
      for (const itemId of itemIds) insert.run(groupId, itemId, now);

      if (parsed.data.avoidNote !== undefined) {
        const note = parsed.data.avoidNote?.trim() || null;
        db.prepare('UPDATE group_members SET avoid_note = ? WHERE group_id = ? AND user_id = ?').run(
          note,
          groupId,
          req.userId!,
        );
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    res.json({ ok: true, sharedCount: itemIds.length });
  });

  // --- УДАЛЕНИЕ УЧАСТНИКА ---
  app.delete('/api/groups/:id/members/:userId', requireAuth, (req: AuthedRequest, res) => {
    const groupId = String(req.params.id);
    const targetId = String(req.params.userId);
    const group = getGroup(db, groupId);

    if (!group) {
      res.status(404).json({ error: 'Группа не найдена' });
      return;
    }
    if (group.organizer_id !== req.userId) {
      res.status(403).json({ error: 'Удалять участников может только организатор' });
      return;
    }
    if (targetId === req.userId) {
      res.status(400).json({ error: 'Организатор не может удалить сам себя' });
      return;
    }
    if (group.status !== 'open') {
      // после жеребьёвки удаление ломает цепочку: кто-то останется без подарка
      res.status(409).json({ error: 'После жеребьёвки удалять участников нельзя' });
      return;
    }
    if (!getMemberRole(db, groupId, targetId)) {
      res.status(404).json({ error: 'Участник не найден в группе' });
      return;
    }

    db.exec('BEGIN');
    try {
      removeMembership(db, groupId, targetId);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    void notifier.notifyUser({
      userId: targetId,
      type: 'system',
      title: '👋 Вас удалили из группы',
      body: `Группа: ${group.name}\nОрганизатор исключил вас из группы до жеребьёвки.`,
    });

    res.json({ ok: true });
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
                a.santa_letter as letter, a.gift_title as giftTitle,
                u.name as recipientName, u.avatar_url as recipientAvatar,
                COALESCE(gm.avoid_note, u.avoid_note) as recipientAvoid
         FROM assignments a
         JOIN users u ON u.id = a.receiver_id
         LEFT JOIN group_members gm ON gm.group_id = a.group_id AND gm.user_id = a.receiver_id
         WHERE a.group_id = ? AND a.giver_id = ?`,
      )
      .get(groupId, req.userId!) as
      | {
          id: string;
          receiver_id: string;
          boughtAt: string | null;
          receivedAt: string | null;
          letter: string | null;
          giftTitle: string | null;
          recipientName: string;
          recipientAvatar: string;
          recipientAvoid: string;
        }
      | undefined;

    if (!assignment) {
      res.status(404).json({ error: 'Жеребьёвка ещё не проведена' });
      return;
    }

    // Санта видит только то, что получатель открыл именно для этой группы
    const wishlist = db
      .prepare(
        `SELECT w.id, w.title, w.comment, w.link, w.size_note as sizeNote,
                w.image_url as imageUrl, w.price
         FROM wishlist_items w
         JOIN group_wishlist_items gwi ON gwi.item_id = w.id AND gwi.group_id = ?
         WHERE w.user_id = ?
         ORDER BY w.created_at DESC`,
      )
      .all(groupId, assignment.receiver_id);

    res.json({
      assignment: {
        id: assignment.id,
        boughtAt: assignment.boughtAt,
        receivedAt: assignment.receivedAt,
        letter: assignment.letter ?? '',
        giftTitle: assignment.giftTitle ?? '',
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

    // что именно подарил — попадёт в финальную сцену у получателя
    const giftTitle = z.string().trim().max(80).optional().safeParse(req.body?.giftTitle);
    if (boughtAt && giftTitle.success && giftTitle.data) {
      db.prepare('UPDATE assignments SET gift_title = ? WHERE id = ?').run(giftTitle.data, assignment.id);
    }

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
    // раз подарок в руках — значит, его купили, даже если Санта забыл отметить
    if (receivedAt) {
      db.prepare('UPDATE assignments SET bought_at = ? WHERE id = ? AND bought_at IS NULL').run(
        receivedAt,
        assignment.id,
      );
    }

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

    // Напоминаем адресно: кто ещё не купил подарок, и кто получил, но не отметил
    const notBought = db
      .prepare('SELECT giver_id as userId FROM assignments WHERE group_id = ? AND bought_at IS NULL')
      .all(groupId) as Array<{ userId: string }>;
    const notReceived = db
      .prepare(
        `SELECT receiver_id as userId FROM assignments
         WHERE group_id = ? AND bought_at IS NOT NULL AND received_at IS NULL`,
      )
      .all(groupId) as Array<{ userId: string }>;

    for (const { userId } of notBought) {
      await notifier.notifyUser({
        userId,
        groupId,
        type: 'reminder',
        title: '⏰ Подарок ещё не куплен',
        body: `Группа: ${group.name}\nОрганизатор напоминает: ваш получатель ждёт подарок. Когда купите — отметьте «Подарок куплен».`,
      });
    }
    for (const { userId } of notReceived) {
      await notifier.notifyUser({
        userId,
        groupId,
        type: 'reminder',
        title: '🎁 Вы уже получили подарок?',
        body: `Группа: ${group.name}\nВаш Тайный Санта купил подарок. Когда получите его — отметьте «Подарок получен».`,
      });
    }

    res.json({ ok: true, notBought: notBought.length, notReceived: notReceived.length });
  });

  // --- ОТМЕНА ЖЕРЕБЬЁВКИ ---
  // Только до раскрытия. Удаляем пары вместе с перепиской и письмами:
  // по старым сообщениям потом можно было бы догадаться, кто кому дарил.
  app.post('/api/groups/:id/draw/cancel', requireAuth, async (req: AuthedRequest, res) => {
    const groupId = String(req.params.id);
    const group = getGroup(db, groupId);
    if (!group) {
      res.status(404).json({ error: 'Группа не найдена' });
      return;
    }
    if (group.organizer_id !== req.userId) {
      res.status(403).json({ error: 'Отменить жеребьёвку может только организатор' });
      return;
    }
    if (group.status !== 'drawn') {
      res.status(409).json({
        error: group.status === 'open' ? 'Жеребьёвка ещё не проводилась' : 'После раскрытия пар отменить нельзя',
      });
      return;
    }

    db.exec('BEGIN');
    try {
      db.prepare('DELETE FROM anonymous_messages WHERE group_id = ?').run(groupId);
      db.prepare('DELETE FROM santa_guesses WHERE group_id = ?').run(groupId);
      db.prepare('DELETE FROM assignments WHERE group_id = ?').run(groupId);
      db.prepare("UPDATE groups SET status = 'open', auto_draw = 0, reminder_sent = 0 WHERE id = ?").run(groupId);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const members = db.prepare('SELECT user_id FROM group_members WHERE group_id = ?').all(groupId) as Array<{
      user_id: string;
    }>;
    for (const m of members) {
      await notifier.notifyUser({
        userId: m.user_id,
        groupId,
        type: 'draw',
        title: '↩️ Жеребьёвка отменена',
        body: `Группа: ${group.name}\nОрганизатор отменил жеребьёвку. Скоро пары распределят заново.`,
      });
    }

    res.json({ ok: true });
  });

  // --- ИЗМЕНЕНИЕ ДАТ ---
  const groupDatesSchema = z.object({
    drawDate: z.string().min(4).optional(),
    giftDate: z.string().min(4).optional(),
  });

  app.patch('/api/groups/:id', requireAuth, (req: AuthedRequest, res) => {
    const groupId = String(req.params.id);
    const group = db
      .prepare('SELECT organizer_id, status, draw_date, gift_date FROM groups WHERE id = ?')
      .get(groupId) as { organizer_id: string; status: string; draw_date: string; gift_date: string } | undefined;
    if (!group) {
      res.status(404).json({ error: 'Группа не найдена' });
      return;
    }
    if (group.organizer_id !== req.userId) {
      res.status(403).json({ error: 'Менять даты может только организатор' });
      return;
    }
    if (group.status === 'revealed') {
      res.status(409).json({ error: 'Пары уже раскрыты — даты менять поздно' });
      return;
    }
    const parsed = groupDatesSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Некорректные даты' });
      return;
    }

    // дату жеребьёвки после самой жеребьёвки двигать незачем
    const drawDate = group.status === 'open' ? parsed.data.drawDate ?? group.draw_date : group.draw_date;
    const giftDate = parsed.data.giftDate ?? group.gift_date;
    // после жеребьёвки плановая дата жеребьёвки уже ничего не значит
    const datesError = checkGroupDates(drawDate, giftDate, { checkDraw: group.status === 'open' });
    if (datesError) {
      res.status(400).json({ error: datesError });
      return;
    }

    db.prepare('UPDATE groups SET draw_date = ?, gift_date = ?, reminder_sent = 0 WHERE id = ?').run(
      drawDate,
      giftDate,
      groupId,
    );

    // перенос вручения меняет момент раскрытия — пусть все об этом знают
    if (giftDate !== group.gift_date) {
      const info = db.prepare('SELECT name FROM groups WHERE id = ?').get(groupId) as { name: string };
      const members = db.prepare('SELECT user_id FROM group_members WHERE group_id = ?').all(groupId) as Array<{
        user_id: string;
      }>;
      const day = new Date(giftDate).toLocaleDateString('ru-RU', { timeZone: 'Asia/Almaty' });
      for (const m of members) {
        void notifier.notifyUser({
          userId: m.user_id,
          groupId,
          type: 'system',
          title: '📅 Дата вручения изменилась',
          body: `Группа: ${info.name}\nНовый день вручения: ${day}`,
        });
      }
    }

    res.json({ ok: true, drawDate, giftDate });
  });

  app.post('/api/groups/:id/leave', requireAuth, (req: AuthedRequest, res) => {
    const groupId = String(req.params.id);
    const userId = req.userId!;
    const group = getGroup(db, groupId);

    if (!group) {
      res.status(404).json({ error: 'Группа не найдена' });
      return;
    }
    if (group.status !== 'open') {
      res.status(409).json({ error: 'После жеребьёвки выйти из группы нельзя' });
      return;
    }
    if (!getMemberRole(db, groupId, userId)) {
      res.status(404).json({ error: 'Вы не состоите в этой группе' });
      return;
    }

    let groupDeleted = false;
    db.exec('BEGIN');
    try {
      removeMembership(db, groupId, userId);
      const nextMember = db
        .prepare('SELECT user_id FROM group_members WHERE group_id = ? ORDER BY joined_at ASC LIMIT 1')
        .get(groupId) as { user_id: string } | undefined;

      if (!nextMember) {
        deleteGroup(db, groupId);
        groupDeleted = true;
      } else if (group.organizer_id === userId) {
        db.prepare('UPDATE groups SET organizer_id = ? WHERE id = ?').run(nextMember.user_id, groupId);
        db.prepare("UPDATE group_members SET role = 'organizer' WHERE group_id = ? AND user_id = ?").run(
          groupId,
          nextMember.user_id,
        );
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    res.json({ ok: true, groupDeleted });
  });

  app.delete('/api/groups/:id', requireAuth, (req: AuthedRequest, res) => {
    const groupId = String(req.params.id);
    const userId = req.userId!;
    const group = getGroup(db, groupId);

    if (!group) {
      res.status(404).json({ error: 'Группа не найдена' });
      return;
    }
    if (group.organizer_id !== userId) {
      res.status(403).json({ error: 'Удалить группу может только организатор' });
      return;
    }

    const otherMembers = db
      .prepare('SELECT user_id FROM group_members WHERE group_id = ? AND user_id != ?')
      .all(groupId, userId) as Array<{ user_id: string }>;

    db.exec('BEGIN');
    try {
      deleteGroup(db, groupId);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    for (const m of otherMembers) {
      void notifier.notifyUser({
        userId: m.user_id,
        type: 'system',
        title: '🗑 Группа удалена',
        body: `Группа «${group.name}» была удалена организатором.`,
      });
    }

    res.json({ ok: true });
  });

  // --- REVEAL & THANK YOU ---
  app.post('/api/groups/:id/reveal', requireAuth, async (req: AuthedRequest, res) => {
    const groupId = String(req.params.id);
    const group = db
      .prepare('SELECT organizer_id, status, name, gift_date FROM groups WHERE id = ?')
      .get(groupId) as
      | { organizer_id: string; status: string; name: string; gift_date: string }
      | undefined;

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
    if (group.status === 'revealed') {
      res.json({ ok: true });
      return;
    }
    if (!config.allowEarlyReveal && !isGiftDay(group.gift_date)) {
      res.status(403).json({ error: 'Раскрыть пары можно только в день вручения подарков' });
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
        title: '✨ Время узнать своего Санту',
        body: `Группа: ${group.name}\nОткройте группу и попробуйте угадать, кто был вашим Тайным Сантой!`,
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
    if (!hasFinishedGuessing(db, groupId, req.userId!)) {
      res.status(403).json({ error: 'Сначала угадайте своего Санту', code: 'GUESS_FIRST' });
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
         JOIN group_members gm1 ON gm1.group_id = a.group_id AND gm1.user_id = a.giver_id
         JOIN group_members gm2 ON gm2.group_id = a.group_id AND gm2.user_id = a.receiver_id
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
         JOIN group_members gm1 ON gm1.group_id = a.group_id AND gm1.user_id = a.giver_id
         JOIN group_members gm2 ON gm2.group_id = a.group_id AND gm2.user_id = a.receiver_id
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

  registerWrappedRoutes(app, db, requireAuth, notifier);
  registerGiftIdeaRoutes(app, db, requireAuth, config.ai);
  registerLinkPreviewRoute(app, requireAuth);
  registerCorporateRoutes(app, db, requireAuth);
  registerPoolRoutes(app, db, requireAuth);
  registerAvatarRoute(app, db);

  return app;
}
