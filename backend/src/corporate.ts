import crypto from 'node:crypto';
import type { Express, RequestHandler } from 'express';
import type { Db } from './db.js';
import { z } from 'zod';
import type { AuthedRequest } from './auth.js';
import { getGroup } from './access.js';

// Корпоративный режим: организатор загружает CSV со списком сотрудников.
// Аккаунты мы за людей не создаём — это список «кого ждём». Когда человек сам
// заходит по коду группы, мы находим его в списке по Telegram-нику или почте.

const MAX_ROWS = 500;

export function normalizeContact(raw: string): string | null {
  const value = raw.trim().toLowerCase();
  if (!value) return null;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return value;
  const nick = value.replace(/^@/, '').replace(/^https?:\/\/t\.me\//, '');
  if (/^[a-z0-9_]{4,32}$/.test(nick)) return `@${nick}`;
  return null;
}

export interface ParsedRow {
  name: string;
  contact: string;
}

export function parseParticipantsCsv(csv: string) {
  const lines = csv.replace(/^﻿/, '').split(/\r?\n/).map((l) => l.trim());
  const rows: ParsedRow[] = [];
  const errors: Array<{ line: number; reason: string }> = [];
  const seen = new Set<string>();

  lines.forEach((line, idx) => {
    if (!line) return;
    const cells = line.split(line.includes(';') ? ';' : ',').map((c) => c.trim().replace(/^"|"$/g, ''));
    // строка заголовка («Имя;Контакт» и т.п.) — пропускаем
    const looksLikeHeader = /name|имя|аты|contact|контакт|email|telegram/i.test(line) && !line.includes('@');
    if (idx === 0 && looksLikeHeader) return;
    const [name, contactRaw = ''] = cells;
    const contact = normalizeContact(contactRaw);
    if (!name) {
      errors.push({ line: idx + 1, reason: 'нет имени' });
    } else if (!contact) {
      errors.push({ line: idx + 1, reason: 'нужен email или @ник в Telegram' });
    } else if (seen.has(contact)) {
      errors.push({ line: idx + 1, reason: 'повтор' });
    } else {
      seen.add(contact);
      rows.push({ name: name.slice(0, 80), contact });
    }
  });

  return { rows: rows.slice(0, MAX_ROWS), errors, truncated: rows.length > MAX_ROWS };
}

export function matchInviteOnJoin(db: Db, groupId: string, userId: string) {
  const user = db.prepare('SELECT username, email FROM users WHERE id = ?').get(userId) as
    | { username: string | null; email: string | null }
    | undefined;
  if (!user) return;
  const contacts = [user.username ? `@${user.username.toLowerCase()}` : null, user.email?.toLowerCase()].filter(
    Boolean,
  );
  for (const contact of contacts) {
    db.prepare(
      `UPDATE group_invites SET joined_user_id = ?
       WHERE group_id = ? AND contact = ? AND joined_user_id IS NULL`,
    ).run(userId, groupId, contact as string);
  }
}

export function registerCorporateRoutes(app: Express, db: Db, requireAuth: RequestHandler) {
  function organizerGroup(groupId: string, userId: string) {
    const group = getGroup(db, groupId);
    if (!group) return null;
    return group.organizer_id === userId ? group : null;
  }

  function listInvites(groupId: string) {
    const invites = db
      .prepare(
        `SELECT i.id, i.name, i.contact, i.joined_user_id as joinedUserId
         FROM group_invites i WHERE i.group_id = ? ORDER BY i.joined_user_id IS NOT NULL, i.name`,
      )
      .all(groupId) as Array<{ id: string; name: string; contact: string; joinedUserId: string | null }>;
    return {
      invites: invites.map((i) => ({ ...i, joined: Boolean(i.joinedUserId) })),
      joinedCount: invites.filter((i) => i.joinedUserId).length,
    };
  }

  app.get('/api/groups/:id/invites', requireAuth, (req: AuthedRequest, res) => {
    const groupId = String(req.params.id);
    if (!organizerGroup(groupId, req.userId!)) {
      res.status(403).json({ error: 'Список приглашённых видит только организатор' });
      return;
    }
    res.json(listInvites(groupId));
  });

  app.post('/api/groups/:id/invites/import', requireAuth, (req: AuthedRequest, res) => {
    const groupId = String(req.params.id);
    const group = organizerGroup(groupId, req.userId!);
    if (!group) {
      res.status(403).json({ error: 'Импортировать участников может только организатор' });
      return;
    }
    if (group.status !== 'open') {
      res.status(409).json({ error: 'После жеребьёвки новых участников добавить нельзя' });
      return;
    }

    const parsed = z.object({ csv: z.string().min(1).max(200_000) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Файл пустой или слишком большой' });
      return;
    }

    const { rows, errors, truncated } = parseParticipantsCsv(parsed.data.csv);
    const insert = db.prepare(
      `INSERT OR IGNORE INTO group_invites (id, group_id, name, contact, created_at)
       VALUES (?, ?, ?, ?, ?)`,
    );
    const now = new Date().toISOString();
    let added = 0;

    db.exec('BEGIN');
    try {
      for (const row of rows) {
        added += Number(insert.run(crypto.randomUUID(), groupId, row.name, row.contact, now).changes);
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    // вдруг кто-то из списка уже вступил раньше импорта
    const members = db.prepare('SELECT user_id FROM group_members WHERE group_id = ?').all(groupId) as Array<{
      user_id: string;
    }>;
    for (const m of members) matchInviteOnJoin(db, groupId, m.user_id);

    res.json({
      added,
      duplicates: rows.length - added,
      errors: errors.slice(0, 20),
      truncated,
      ...listInvites(groupId),
    });
  });

  app.delete('/api/groups/:id/invites/:inviteId', requireAuth, (req: AuthedRequest, res) => {
    const groupId = String(req.params.id);
    if (!organizerGroup(groupId, req.userId!)) {
      res.status(403).json({ error: 'Только организатор может менять список' });
      return;
    }
    db.prepare('DELETE FROM group_invites WHERE id = ? AND group_id = ?').run(String(req.params.inviteId), groupId);
    res.json(listInvites(groupId));
  });
}
