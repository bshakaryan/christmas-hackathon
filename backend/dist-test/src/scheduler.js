import crypto from 'node:crypto';
import { runSecretSantaDraw } from './draw.js';
export function executeDrawForGroup(db, groupId, notifier) {
    const group = db
        .prepare('SELECT id, name, status FROM groups WHERE id = ?')
        .get(groupId);
    if (!group) {
        return { ok: false, error: 'Группа не найдена' };
    }
    if (group.status !== 'open') {
        return { ok: false, error: 'Жеребьёвка в этой группе уже проведена' };
    }
    const members = db
        .prepare('SELECT user_id FROM group_members WHERE group_id = ?')
        .all(groupId);
    const exclusions = db
        .prepare('SELECT user_a_id, user_b_id FROM exclusions WHERE group_id = ?')
        .all(groupId);
    const drawRes = runSecretSantaDraw(members.map((m) => m.user_id), exclusions.map((e) => ({ userAId: e.user_a_id, userBId: e.user_b_id, bidirectional: true })));
    if (!drawRes.ok) {
        return { ok: false, error: drawRes.error };
    }
    const now = new Date().toISOString();
    db.exec('BEGIN');
    try {
        const insert = db.prepare(`INSERT INTO assignments (id, group_id, giver_id, receiver_id, created_at)
       VALUES (?, ?, ?, ?, ?)`);
        for (const pair of drawRes.assignments) {
            insert.run(crypto.randomUUID(), groupId, pair.giverId, pair.receiverId, now);
        }
        db.prepare("UPDATE groups SET status = 'drawn' WHERE id = ?").run(groupId);
        db.exec('COMMIT');
    }
    catch (err) {
        db.exec('ROLLBACK');
        throw err;
    }
    for (const m of members) {
        void notifier.notifyUser({
            userId: m.user_id,
            groupId,
            type: 'draw',
            title: '🎲 Жеребьёвка завершена',
            body: `Группа: ${group.name}\nСтатус: Получатель уже выбран — откройте приложение, чтобы увидеть его вишлист.`,
        });
    }
    return { ok: true };
}
export function startScheduler(db, notifier) {
    async function tick() {
        const now = Date.now();
        const nowIso = new Date(now).toISOString();
        const dueDrawGroups = db
            .prepare("SELECT id FROM groups WHERE status = 'open' AND auto_draw = 1 AND draw_date <= ?")
            .all(nowIso);
        for (const g of dueDrawGroups) {
            const countRow = db
                .prepare('SELECT COUNT(*) as cnt FROM group_members WHERE group_id = ?')
                .get(g.id);
            if (countRow.cnt >= 3) {
                executeDrawForGroup(db, g.id, notifier);
            }
        }
        const soonIso = new Date(now + 24 * 60 * 60 * 1000).toISOString();
        const reminderGroups = db
            .prepare("SELECT id, name, gift_date FROM groups WHERE status = 'drawn' AND reminder_sent = 0 AND gift_date <= ? AND gift_date >= ?")
            .all(soonIso, nowIso);
        for (const g of reminderGroups) {
            db.prepare('UPDATE groups SET reminder_sent = 1 WHERE id = ?').run(g.id);
            const members = db
                .prepare('SELECT user_id FROM group_members WHERE group_id = ?')
                .all(g.id);
            for (const m of members) {
                await notifier.notifyUser({
                    userId: m.user_id,
                    groupId: g.id,
                    type: 'reminder',
                    title: '⏰ Скоро вручение подарков',
                    body: `Группа: ${g.name}\nНапоминание: До обмена подарками осталось меньше суток. Проверьте статус подарка!`,
                });
            }
        }
    }
    const timer = setInterval(() => {
        tick().catch((err) => console.error('[Scheduler] Error:', err));
    }, 30_000);
    return () => clearInterval(timer);
}
