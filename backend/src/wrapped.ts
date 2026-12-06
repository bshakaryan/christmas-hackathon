import type { Express, RequestHandler } from 'express';
import type { Db } from './db.js';
import { z } from 'zod';
import type { AuthedRequest } from './auth.js';
import { getGroup, getMemberRole, hasFinishedGuessing } from './access.js';
import type { NotificationService } from './telegramBot.js';

// «Santa Wrapped» — получатель по подсказкам угадывает своего Санту.
// Подсказки и имя Санты отдаются строго по одной, чтобы через API
// нельзя было подсмотреть ответ заранее.

const MAX_ATTEMPTS = 3;

interface AssignmentRow {
  id: string;
  giver_id: string;
  bought_at: string | null;
  santa_letter: string | null;
  gift_title: string | null;
}

interface GuessRow {
  guesses: string;
  solved: number;
  finished_at: string | null;
}

type Clue =
  | { kind: 'fact'; text: string }
  | { kind: 'messages'; value: number }
  | { kind: 'bought'; value: number }
  | { kind: 'initial'; value: string };

function buildClues(db: Db, groupId: string, giftDate: string, a: AssignmentRow): Clue[] {
  const clues: Clue[] = [];

  const facts = db
    .prepare('SELECT fact1, fact2, fact3 FROM santa_facts WHERE group_id = ? AND user_id = ?')
    .get(groupId, a.giver_id) as { fact1: string; fact2: string; fact3: string } | undefined;
  if (facts) {
    for (const text of [facts.fact1, facts.fact2, facts.fact3]) {
      if (text.trim()) clues.push({ kind: 'fact', text: text.trim() });
    }
  }

  // если Санта поленился написать факты — добираем подсказки из того, что знаем
  const { cnt } = db
    .prepare('SELECT COUNT(*) as cnt FROM anonymous_messages WHERE assignment_id = ? AND sender_id = ?')
    .get(a.id, a.giver_id) as { cnt: number };
  if (cnt > 0) clues.push({ kind: 'messages', value: cnt });

  if (a.bought_at) {
    const days = Math.max(
      0,
      Math.round((new Date(giftDate).getTime() - new Date(a.bought_at).getTime()) / 86_400_000),
    );
    clues.push({ kind: 'bought', value: days });
  }

  const giver = db.prepare('SELECT name FROM users WHERE id = ?').get(a.giver_id) as { name: string };
  clues.push({ kind: 'initial', value: giver.name.trim().charAt(0).toUpperCase() });

  return clues.slice(0, MAX_ATTEMPTS);
}

function readGuesses(db: Db, groupId: string, userId: string) {
  const row = db
    .prepare('SELECT guesses, solved, finished_at FROM santa_guesses WHERE group_id = ? AND user_id = ?')
    .get(groupId, userId) as GuessRow | undefined;
  return {
    guesses: row ? (JSON.parse(row.guesses) as string[]) : [],
    solved: row?.solved === 1,
    finished: Boolean(row?.finished_at),
  };
}

function saveGuesses(
  db: Db,
  groupId: string,
  userId: string,
  guesses: string[],
  solved: boolean,
  finished: boolean,
) {
  db.prepare(
    `INSERT INTO santa_guesses (group_id, user_id, guesses, solved, finished_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (group_id, user_id) DO UPDATE SET
       guesses = excluded.guesses, solved = excluded.solved, finished_at = excluded.finished_at`,
  ).run(
    groupId,
    userId,
    JSON.stringify(guesses),
    solved ? 1 : 0,
    finished ? new Date().toISOString() : null,
  );
}

export function registerWrappedRoutes(
  app: Express,
  db: Db,
  requireAuth: RequestHandler,
  notifier: NotificationService,
) {
  // --- секретные факты о себе (станут подсказками для получателя) ---
  app.get('/api/groups/:id/facts', requireAuth, (req: AuthedRequest, res) => {
    const groupId = String(req.params.id);
    if (!getMemberRole(db, groupId, req.userId!)) {
      res.status(403).json({ error: 'Нет доступа к группе' });
      return;
    }
    const row = db
      .prepare('SELECT fact1, fact2, fact3 FROM santa_facts WHERE group_id = ? AND user_id = ?')
      .get(groupId, req.userId!) as { fact1: string; fact2: string; fact3: string } | undefined;
    res.json({ facts: row ? [row.fact1, row.fact2, row.fact3] : ['', '', ''] });
  });

  app.put('/api/groups/:id/facts', requireAuth, (req: AuthedRequest, res) => {
    const groupId = String(req.params.id);
    const group = getGroup(db, groupId);
    if (!group || !getMemberRole(db, groupId, req.userId!)) {
      res.status(403).json({ error: 'Нет доступа к группе' });
      return;
    }
    if (group.status === 'revealed') {
      res.status(409).json({ error: 'Игра уже началась — факты менять нельзя' });
      return;
    }
    const parsed = z
      .object({ facts: z.array(z.string().trim().max(200)).length(3) })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Нужно три факта, до 200 символов каждый' });
      return;
    }
    const [f1, f2, f3] = parsed.data.facts;
    db.prepare(
      `INSERT INTO santa_facts (group_id, user_id, fact1, fact2, fact3, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (group_id, user_id) DO UPDATE SET
         fact1 = excluded.fact1, fact2 = excluded.fact2, fact3 = excluded.fact3,
         updated_at = excluded.updated_at`,
    ).run(groupId, req.userId!, f1, f2, f3, new Date().toISOString());
    res.json({ facts: parsed.data.facts });
  });

  // --- секретное письмо от Санты, откроется получателю после угадывания ---
  app.put('/api/groups/:id/letter', requireAuth, (req: AuthedRequest, res) => {
    const groupId = String(req.params.id);
    const group = getGroup(db, groupId);
    const parsed = z.object({ text: z.string().max(2000) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Письмо слишком длинное' });
      return;
    }
    if (!group || group.status !== 'drawn') {
      res.status(409).json({ error: 'Письмо можно писать только между жеребьёвкой и раскрытием' });
      return;
    }
    const info = db
      .prepare('UPDATE assignments SET santa_letter = ? WHERE group_id = ? AND giver_id = ?')
      .run(parsed.data.text.trim(), groupId, req.userId!);
    if (info.changes === 0) {
      res.status(404).json({ error: 'Назначение не найдено' });
      return;
    }
    res.json({ ok: true });
  });

  function loadGame(groupId: string, userId: string) {
    const group = getGroup(db, groupId);
    if (!group || !getMemberRole(db, groupId, userId)) {
      return { ok: false as const, status: 403, message: 'Нет доступа к группе' };
    }
    if (group.status !== 'revealed') {
      return { ok: false as const, status: 403, message: 'Угадывать Санту можно после раскрытия в день вручения' };
    }
    const assignment = db
      .prepare(
        `SELECT id, giver_id, bought_at, santa_letter, gift_title FROM assignments
         WHERE group_id = ? AND receiver_id = ?`,
      )
      .get(groupId, userId) as AssignmentRow | undefined;
    if (!assignment) {
      return { ok: false as const, status: 404, message: 'У вас нет Санты в этой группе' };
    }
    return { ok: true as const, group, assignment };
  }

  function gameState(groupId: string, userId: string, giftDate: string, a: AssignmentRow) {
    const clues = buildClues(db, groupId, giftDate, a);
    const { guesses, solved, finished } = readGuesses(db, groupId, userId);

    const candidates = db
      .prepare(
        `SELECT u.id, u.name, u.avatar_url as avatarUrl
         FROM group_members gm JOIN users u ON u.id = gm.user_id
         WHERE gm.group_id = ? AND gm.user_id != ?
         ORDER BY u.name`,
      )
      .all(groupId, userId);

    const visibleClues = finished ? clues : clues.slice(0, Math.min(guesses.length + 1, clues.length));

    type Santa = { id: string; name: string; avatarUrl: string; character: string | null };
    let santa: Santa | null = null;
    let scene = null;
    if (finished) {
      const row = db
        .prepare('SELECT id, name, avatar_url as avatarUrl, character FROM users WHERE id = ?')
        .get(a.giver_id) as Santa | undefined;
      santa = row ?? null;
      const me = db.prepare('SELECT name FROM users WHERE id = ?').get(userId) as { name: string };
      const group = db.prepare('SELECT name FROM groups WHERE id = ?').get(groupId) as { name: string };
      // всё для финальной сцены: кто, кому, что и в какой группе
      scene = {
        santaName: row?.name ?? '',
        santaAvatar: row ? `/api/users/${row.id}/avatar` : null,
        character: row?.character ?? null,
        recipientName: me.name,
        giftTitle: a.gift_title ?? '',
        groupName: group.name,
      };
    }

    return {
      maxAttempts: MAX_ATTEMPTS,
      totalClues: clues.length,
      clues: visibleClues,
      candidates,
      guesses,
      solved,
      finished,
      santa,
      scene,
      letter: finished ? a.santa_letter || '' : null,
    };
  }

  app.get('/api/groups/:id/wrapped', requireAuth, (req: AuthedRequest, res) => {
    const groupId = String(req.params.id);
    const game = loadGame(groupId, req.userId!);
    if (!game.ok) {
      res.status(game.status).json({ error: game.message });
      return;
    }
    res.json(gameState(groupId, req.userId!, game.group.gift_date, game.assignment));
  });

  app.post('/api/groups/:id/wrapped/guess', requireAuth, (req: AuthedRequest, res) => {
    const groupId = String(req.params.id);
    const userId = req.userId!;
    const game = loadGame(groupId, userId);
    if (!game.ok) {
      res.status(game.status).json({ error: game.message });
      return;
    }

    const parsed = z.object({ suspectId: z.string().min(1) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Выберите подозреваемого' });
      return;
    }
    const { suspectId } = parsed.data;
    const current = readGuesses(db, groupId, userId);

    if (current.finished) {
      res.status(409).json({ error: 'Вы уже узнали своего Санту' });
      return;
    }
    if (suspectId === userId || !getMemberRole(db, groupId, suspectId)) {
      res.status(400).json({ error: 'Такого участника нет в группе' });
      return;
    }
    if (current.guesses.includes(suspectId)) {
      res.status(400).json({ error: 'Этого участника вы уже называли' });
      return;
    }

    const guesses = [...current.guesses, suspectId];
    const correct = suspectId === game.assignment.giver_id;
    const finished = correct || guesses.length >= MAX_ATTEMPTS;
    saveGuesses(db, groupId, userId, guesses, correct, finished);

    if (finished) {
      const receiver = db.prepare('SELECT name FROM users WHERE id = ?').get(userId) as { name: string };
      void notifier.notifyUser({
        userId: game.assignment.giver_id,
        groupId,
        type: 'reveal',
        title: correct ? '🕵️ Вас вычислили!' : '🥷 Вас не угадали',
        body: correct
          ? `${receiver.name} угадал(а), что вы его Тайный Санта, с ${guesses.length}-й попытки.`
          : `${receiver.name} так и не догадался(ась), кто был Сантой. Мастер маскировки!`,
      });
    }

    res.json({
      correct,
      ...gameState(groupId, userId, game.group.gift_date, game.assignment),
    });
  });

  // кнопка «просто покажи» — когда играть не хочется
  app.post('/api/groups/:id/wrapped/give-up', requireAuth, (req: AuthedRequest, res) => {
    const groupId = String(req.params.id);
    const game = loadGame(groupId, req.userId!);
    if (!game.ok) {
      res.status(game.status).json({ error: game.message });
      return;
    }
    const current = readGuesses(db, groupId, req.userId!);
    if (!current.finished) {
      saveGuesses(db, groupId, req.userId!, current.guesses, false, true);
    }
    res.json(gameState(groupId, req.userId!, game.group.gift_date, game.assignment));
  });

  // --- итоги группы и шуточные награды ---
  app.get('/api/groups/:id/summary', requireAuth, (req: AuthedRequest, res) => {
    const groupId = String(req.params.id);
    const group = getGroup(db, groupId);
    if (!group || !getMemberRole(db, groupId, req.userId!)) {
      res.status(403).json({ error: 'Нет доступа к группе' });
      return;
    }
    if (group.status !== 'revealed' || !hasFinishedGuessing(db, groupId, req.userId!)) {
      res.status(403).json({ error: 'Итоги откроются после того, как вы узнаете своего Санту' });
      return;
    }
    res.json(buildSummary(db, groupId));
  });
}

interface SummaryAssignment {
  giver_id: string;
  receiver_id: string;
  bought_at: string | null;
  received_at: string | null;
  santa_letter: string | null;
  thank_you_text: string | null;
  guesses: string | null;
  solved: number | null;
  finished_at: string | null;
  santa_messages: number;
}

export function buildSummary(db: Db, groupId: string) {
  const rows = db
    .prepare(
      `SELECT a.giver_id, a.receiver_id, a.bought_at, a.received_at, a.santa_letter, a.thank_you_text,
              sg.guesses, sg.solved, sg.finished_at,
              (SELECT COUNT(*) FROM anonymous_messages m
               WHERE m.assignment_id = a.id AND m.sender_id = a.giver_id) as santa_messages
       FROM assignments a
       LEFT JOIN santa_guesses sg ON sg.group_id = a.group_id AND sg.user_id = a.receiver_id
       WHERE a.group_id = ?`,
    )
    .all(groupId) as unknown as SummaryAssignment[];

  const { messages } = db
    .prepare('SELECT COUNT(*) as messages FROM anonymous_messages WHERE group_id = ?')
    .get(groupId) as { messages: number };

  const users = new Map(
    (
      db
        .prepare(
          `SELECT u.id, u.name, u.avatar_url as avatarUrl FROM group_members gm
           JOIN users u ON u.id = gm.user_id WHERE gm.group_id = ?`,
        )
        .all(groupId) as Array<{ id: string; name: string; avatarUrl: string }>
    ).map((u) => [u.id, u]),
  );
  const person = (id: string) => users.get(id) ?? { id, name: '—', avatarUrl: '/assets/figma/dino_avatar.png' };

  const attemptsOf = (r: SummaryAssignment) => (r.guesses ? (JSON.parse(r.guesses) as string[]).length : 0);
  const played = rows.filter((r) => r.finished_at);
  const solved = played.filter((r) => r.solved === 1);

  const awards: Array<{ code: string; people: Array<{ id: string; name: string; avatarUrl: string }> }> = [];

  const sherlocks = solved.filter((r) => attemptsOf(r) === 1).map((r) => person(r.receiver_id));
  if (sherlocks.length) awards.push({ code: 'sherlock', people: sherlocks });

  const disguised = played
    .filter((r) => r.solved !== 1 && attemptsOf(r) >= MAX_ATTEMPTS)
    .map((r) => person(r.giver_id));
  if (disguised.length) awards.push({ code: 'disguise', people: disguised });

  const bought = rows.filter((r) => r.bought_at).sort((a, b) => a.bought_at!.localeCompare(b.bought_at!));
  if (bought.length) awards.push({ code: 'fastest', people: [person(bought[0].giver_id)] });

  const chatty = [...rows].sort((a, b) => b.santa_messages - a.santa_messages)[0];
  if (chatty && chatty.santa_messages > 0) {
    awards.push({ code: 'chatty', people: [person(chatty.giver_id)] });
  }

  const poets = rows.filter((r) => r.santa_letter && r.santa_letter.length >= 200);
  if (poets.length) awards.push({ code: 'poet', people: poets.map((r) => person(r.giver_id)) });

  return {
    members: users.size,
    gifts: rows.length,
    bought: bought.length,
    received: rows.filter((r) => r.received_at).length,
    messages,
    letters: rows.filter((r) => r.santa_letter).length,
    thanks: rows.filter((r) => r.thank_you_text).length,
    played: played.length,
    solved: solved.length,
    firstTry: sherlocks.length,
    awards,
  };
}
