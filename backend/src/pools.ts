import crypto from 'node:crypto';
import type { Express, RequestHandler } from 'express';
import type { Db } from './db.js';
import { z } from 'zod';
import type { AuthedRequest } from './auth.js';
import { getMemberRole } from './access.js';

// Складчина на крупный подарок. Реальных платежей нет — только кто сколько
// обещал и отметил ли, что перевёл. Имён вкладчиков и автора сбора не показываем:
// иначе по сбору «для Боба» можно вычислить его Санту.

interface PoolRow {
  id: string;
  title: string;
  target_amount: number;
  created_by: string;
  hidden_from: string | null;
  for_name: string | null;
  pledged: number;
  paid_sum: number;
  contributors: number;
  my_amount: number | null;
  my_paid: number | null;
}

export function registerPoolRoutes(app: Express, db: Db, requireAuth: RequestHandler) {
  function visiblePools(groupId: string, userId: string) {
    const rows = db
      .prepare(
        `SELECT p.id, p.title, p.target_amount, p.created_by, p.hidden_from, u.name as for_name,
                COALESCE(SUM(c.amount), 0) as pledged,
                COALESCE(SUM(CASE WHEN c.paid = 1 THEN c.amount ELSE 0 END), 0) as paid_sum,
                COUNT(c.user_id) as contributors,
                (SELECT amount FROM pool_contributions WHERE pool_id = p.id AND user_id = ?) as my_amount,
                (SELECT paid FROM pool_contributions WHERE pool_id = p.id AND user_id = ?) as my_paid
         FROM gift_pools p
         LEFT JOIN users u ON u.id = p.hidden_from
         LEFT JOIN pool_contributions c ON c.pool_id = p.id
         WHERE p.group_id = ? AND (p.hidden_from IS NULL OR p.hidden_from != ?)
         GROUP BY p.id
         ORDER BY p.created_at DESC`,
      )
      .all(userId, userId, groupId, userId) as unknown as PoolRow[];

    return rows.map((p) => ({
      id: p.id,
      title: p.title,
      targetAmount: p.target_amount,
      forName: p.for_name,
      pledged: p.pledged,
      paid: p.paid_sum,
      contributors: p.contributors,
      isMine: p.created_by === userId,
      myContribution: p.my_amount === null ? null : { amount: p.my_amount, paid: p.my_paid === 1 },
    }));
  }

  function canSeePool(poolId: string, groupId: string, userId: string) {
    const pool = db
      .prepare('SELECT id, created_by, hidden_from FROM gift_pools WHERE id = ? AND group_id = ?')
      .get(poolId, groupId) as { id: string; created_by: string; hidden_from: string | null } | undefined;
    if (!pool || pool.hidden_from === userId) return null;
    return pool;
  }

  app.get('/api/groups/:id/pools', requireAuth, (req: AuthedRequest, res) => {
    const groupId = String(req.params.id);
    if (!getMemberRole(db, groupId, req.userId!)) {
      res.status(403).json({ error: 'Нет доступа к группе' });
      return;
    }
    res.json({ pools: visiblePools(groupId, req.userId!) });
  });

  app.post('/api/groups/:id/pools', requireAuth, (req: AuthedRequest, res) => {
    const groupId = String(req.params.id);
    if (!getMemberRole(db, groupId, req.userId!)) {
      res.status(403).json({ error: 'Нет доступа к группе' });
      return;
    }
    const parsed = z
      .object({
        title: z.string().trim().min(1).max(120),
        targetAmount: z.number().int().min(1).max(100_000_000),
        forUserId: z.string().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Укажите, на что собираем, и сумму' });
      return;
    }
    const { title, targetAmount, forUserId } = parsed.data;
    if (forUserId && (forUserId === req.userId || !getMemberRole(db, groupId, forUserId))) {
      res.status(400).json({ error: 'Получатель должен быть другим участником группы' });
      return;
    }

    db.prepare(
      `INSERT INTO gift_pools (id, group_id, created_by, title, target_amount, hidden_from, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(crypto.randomUUID(), groupId, req.userId!, title, targetAmount, forUserId ?? null, new Date().toISOString());

    res.status(201).json({ pools: visiblePools(groupId, req.userId!) });
  });

  app.put('/api/groups/:id/pools/:poolId/contribution', requireAuth, (req: AuthedRequest, res) => {
    const groupId = String(req.params.id);
    const poolId = String(req.params.poolId);
    if (!getMemberRole(db, groupId, req.userId!) || !canSeePool(poolId, groupId, req.userId!)) {
      res.status(404).json({ error: 'Сбор не найден' });
      return;
    }
    const parsed = z
      .object({ amount: z.number().int().min(0).max(100_000_000), paid: z.boolean().optional() })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Некорректная сумма' });
      return;
    }

    if (parsed.data.amount === 0) {
      db.prepare('DELETE FROM pool_contributions WHERE pool_id = ? AND user_id = ?').run(poolId, req.userId!);
    } else {
      db.prepare(
        `INSERT INTO pool_contributions (pool_id, user_id, amount, paid, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (pool_id, user_id) DO UPDATE SET
           amount = excluded.amount, paid = excluded.paid, updated_at = excluded.updated_at`,
      ).run(poolId, req.userId!, parsed.data.amount, parsed.data.paid ? 1 : 0, new Date().toISOString());
    }
    res.json({ pools: visiblePools(groupId, req.userId!) });
  });

  app.delete('/api/groups/:id/pools/:poolId', requireAuth, (req: AuthedRequest, res) => {
    const groupId = String(req.params.id);
    const pool = canSeePool(String(req.params.poolId), groupId, req.userId!);
    if (!pool || pool.created_by !== req.userId) {
      res.status(403).json({ error: 'Удалить сбор может только тот, кто его создал' });
      return;
    }
    db.prepare('DELETE FROM pool_contributions WHERE pool_id = ?').run(pool.id);
    db.prepare('DELETE FROM gift_pools WHERE id = ?').run(pool.id);
    res.json({ pools: visiblePools(groupId, req.userId!) });
  });
}
