import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { EventEmitter } from 'node:events';
import type { Express } from 'express';
import { createDatabase } from '../src/db.js';
import { createApp } from '../src/app.js';
import { verifyTelegramInitData } from '../src/auth.js';
import { ensureDemoSeed, DEMO_ACCOUNTS, DEMO_INVITE_CODE } from '../src/seed.js';
import type { NotificationService } from '../src/telegramBot.js';

async function invokeApp(
  app: Express,
  urlPath: string,
  options: { method?: string; body?: string; token?: string } = {},
): Promise<{ status: number; json: Record<string, unknown> }> {
  const buf = options.body ? Buffer.from(options.body, 'utf8') : null;
  const req = Object.assign(Readable.from(buf ? [buf] : []), {
    method: options.method || 'GET',
    url: urlPath,
    originalUrl: urlPath,
    headers: {
      host: 'localhost',
      'content-type': 'application/json',
      ...(buf ? { 'content-length': String(buf.length) } : {}),
      ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
    },
    socket: { remoteAddress: '127.0.0.1' },
    connection: { remoteAddress: '127.0.0.1' },
  });

  const chunks: Buffer[] = [];
  const resHeaders = new Map<string, string | string[]>();
  const res = Object.assign(new EventEmitter(), {
    statusCode: 200,
    headersSent: false,
    locals: {},
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    setHeader(k: string, v: string | string[]) {
      resHeaders.set(k.toLowerCase(), v);
      return this;
    },
    getHeader(k: string) {
      return resHeaders.get(k.toLowerCase());
    },
    removeHeader(k: string) {
      resHeaders.delete(k.toLowerCase());
    },
    writeHead(code: number, headers?: Record<string, string | string[]>) {
      this.statusCode = code;
      if (headers) {
        for (const [k, v] of Object.entries(headers)) resHeaders.set(k.toLowerCase(), v);
      }
      this.headersSent = true;
      return this;
    },
    write(chunk: Buffer | string) {
      chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
      return true;
    },
    end(chunk?: Buffer | string) {
      if (chunk) {
        chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
      }
      this.headersSent = true;
      res.emit('finish');
      return this;
    },
  });

  await new Promise<void>((resolve, reject) => {
    res.on('finish', () => resolve());
    res.on('error', reject);
    (app as unknown as (rq: unknown, rs: unknown, next: (err?: unknown) => void) => void)(
      req,
      res,
      (err?: unknown) => {
        if (err) reject(err);
        else resolve();
      },
    );
  });

  const bodyStr = Buffer.concat(chunks).toString('utf8');
  const json = bodyStr ? (JSON.parse(bodyStr) as Record<string, unknown>) : {};
  return { status: res.statusCode, json };
}

function createTestHarness(allowDevAuth = true) {
  const db = createDatabase(':memory:');
  const notifications: Array<{ userId: string; type: string; title: string; body: string }> = [];
  const notifier: NotificationService = {
    async notifyUser(params) {
      notifications.push(params);
      db.prepare(
        `INSERT INTO notifications (id, user_id, group_id, type, title, body, is_read, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?)`,
      ).run(
        crypto.randomUUID(),
        params.userId,
        params.groupId ?? null,
        params.type,
        params.title,
        params.body,
        new Date().toISOString(),
      );
    },
    async stop() {},
  };

  const app = createApp(db, notifier, {
    jwtSecret: 'test-jwt-secret',
    allowDevAuth,
  });

  return { app, db, notifications };
}

test('verifies Telegram initData HMAC-SHA256 signature accurately', () => {
  const botToken = '123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11';
  const authDate = Math.floor(Date.now() / 1000);
  const userJson = JSON.stringify({ id: 999001, first_name: 'Alice', username: 'alice' });
  const pairs = [`auth_date=${authDate}`, `user=${userJson}`].sort();
  const dataCheckString = pairs.join('\n');
  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const hash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');

  const initData = `auth_date=${authDate}&user=${encodeURIComponent(userJson)}&hash=${hash}`;
  const valid = verifyTelegramInitData(initData, botToken);
  assert.equal(valid.valid, true);
  if (valid.valid) {
    assert.equal(valid.user.id, 999001);
  }

  const tampered = verifyTelegramInitData(initData.replace('Alice', 'Mallory'), botToken);
  assert.equal(tampered.valid, false);
});

test('full MVP flow: auth, group, exclusions, draw, strict anonymity, chat, statuses, reveal, account delete', async () => {
  const { app, db, notifications } = createTestHarness();

  // 1. Register 4 users via Telegram auth
  const users: Array<{ id: string; token: string; name: string }> = [];
  for (const [idx, name] of ['Organizer', 'Bob', 'Carol', 'Dave'].entries()) {
    const reg = await invokeApp(app, '/api/auth/telegram', {
      method: 'POST',
      body: JSON.stringify({
        devUser: {
          telegramId: String(1000 + idx),
          name,
        },
      }),
    });
    assert.equal(reg.status, 200);
    users.push({
      id: (reg.json.user as { id: string }).id,
      token: reg.json.token as string,
      name,
    });
  }

  const [org, bob, carol, dave] = users;

  // 2. Organizer creates group
  const created = await invokeApp(app, '/api/groups', {
    method: 'POST',
    token: org.token,
    body: JSON.stringify({
      name: 'Astana IT University',
      budget: 5000,
      currency: '₸',
      drawDate: '2026-12-23T12:00:00.000Z',
      giftDate: '2026-12-31T18:00:00.000Z',
    }),
  });
  assert.equal(created.status, 201);
  const group = created.json.group as { id: string; inviteCode: string };

  // Invalid invite code returns 404 with clear error
  const badJoin = await invokeApp(app, '/api/groups/join', {
    method: 'POST',
    token: bob.token,
    body: JSON.stringify({ inviteCode: 'BAD999' }),
  });
  assert.equal(badJoin.status, 404);
  assert.ok(typeof badJoin.json.error === 'string' && badJoin.json.error.length > 0);

  // 3. Others join via invite code
  for (const u of [bob, carol, dave]) {
    const joined = await invokeApp(app, '/api/groups/join', {
      method: 'POST',
      token: u.token,
      body: JSON.stringify({ inviteCode: group.inviteCode }),
    });
    assert.equal(joined.status, 201);
  }

  // 4. Bob adds wishlist item + avoid note
  await invokeApp(app, '/api/wishlist', {
    method: 'POST',
    token: bob.token,
    body: JSON.stringify({
      title: 'Механическая клавиатура',
      comment: 'Тихие свитчи',
      link: 'https://kaspi.kz',
    }),
  });
  await invokeApp(app, '/api/wishlist/avoid', {
    method: 'PUT',
    token: bob.token,
    body: JSON.stringify({ avoidNote: 'Без сладкого' }),
  });

  // 5. Organizer adds exclusion between Organizer and Bob
  const exRes = await invokeApp(app, `/api/groups/${group.id}/exclusions`, {
    method: 'POST',
    token: org.token,
    body: JSON.stringify({ userAId: org.id, userBId: bob.id }),
  });
  assert.equal(exRes.status, 201);

  // 6. Organizer runs draw
  const drawRes = await invokeApp(app, `/api/groups/${group.id}/draw`, {
    method: 'POST',
    token: org.token,
  });
  assert.equal(drawRes.status, 200);

  // 7. Verify strict anonymity: organizer's GET /groups/:id does NOT expose pairs
  const groupDetail = await invokeApp(app, `/api/groups/${group.id}`, {
    token: org.token,
  });
  assert.equal(groupDetail.status, 200);
  assert.equal('assignments' in groupDetail.json, false);
  assert.equal((groupDetail.json.progress as { total: number }).total, 4);

  // Organizer's assignment must NOT be Bob (because of exclusion!)
  const orgAssign = await invokeApp(app, `/api/groups/${group.id}/my-assignment`, {
    token: org.token,
  });
  assert.equal(orgAssign.status, 200);
  const orgRecipient = (orgAssign.json.assignment as { recipient: { id: string } }).recipient;
  assert.notEqual(orgRecipient.id, org.id);
  assert.notEqual(orgRecipient.id, bob.id);

  // Reveal endpoint MUST return 403 before reveal
  const earlyReveal = await invokeApp(app, `/api/groups/${group.id}/reveal`, {
    token: org.token,
  });
  assert.equal(earlyReveal.status, 403);

  // 8. Find who got Bob and test anonymous chat & statuses
  let bobSantaToken = '';
  for (const u of [carol, dave]) {
    const a = await invokeApp(app, `/api/groups/${group.id}/my-assignment`, { token: u.token });
    if ((a.json.assignment as { recipient: { id: string } }).recipient.id === bob.id) {
      bobSantaToken = u.token;
    }
  }
  assert.ok(bobSantaToken, 'Someone must have drawn Bob');

  // Santa writes to Bob anonymously
  const msgRes = await invokeApp(app, `/api/groups/${group.id}/chat/to-recipient`, {
    method: 'POST',
    token: bobSantaToken,
    body: JSON.stringify({ text: 'Привет! Какой размер футболки?' }),
  });
  assert.equal(msgRes.status, 201);

  const santaToRecipientNotif = notifications.find(
    (n) => n.userId === bob.id && n.type === 'message'
  );
  assert.ok(santaToRecipientNotif);
  assert.equal(santaToRecipientNotif.title, '🎅 Новое сообщение');
  assert.equal(
    santaToRecipientNotif.body,
    'Тайный Санта\nГруппа: Astana IT University\nСообщение: Привет! Какой размер футболки?'
  );

  // Bob replies to Santa -> Santa receives structured notification with recipient name
  const replyRes = await invokeApp(app, `/api/groups/${group.id}/chat/from-santa`, {
    method: 'POST',
    token: bob.token,
    body: JSON.stringify({ text: 'Размер M, спасибо!' }),
  });
  assert.equal(replyRes.status, 201);

  const recipientToSantaNotif = notifications.find(
    (n) => n.userId !== bob.id && n.type === 'message'
  );
  assert.ok(recipientToSantaNotif);
  assert.equal(recipientToSantaNotif.title, '💬 Новое сообщение');
  assert.equal(
    recipientToSantaNotif.body,
    'Получатель: Bob\nГруппа: Astana IT University\nСообщение: Размер M, спасибо!'
  );

  // Bob reads from-santa chat: sender identity and avatar MUST be masked!
  const bobInbox = await invokeApp(app, `/api/groups/${group.id}/chat/from-santa`, {
    token: bob.token,
  });
  assert.equal(bobInbox.status, 200);
  assert.equal(bobInbox.json.peerAvatar, null);
  const msgs = bobInbox.json.messages as Array<{
    text: string;
    isMine: boolean;
    senderLabel: string;
    sender_id?: string;
  }>;
  assert.equal(msgs.length, 2);
  assert.equal(msgs[0].senderLabel, 'Тайный Санта');
  assert.equal(msgs[0].isMine, false);
  assert.equal('sender_id' in msgs[0], false);
  assert.equal(msgs[1].isMine, true);
  assert.equal('sender_id' in msgs[1], false);

  // Santa marks bought, Bob sees it without knowing Santa's ID
  await invokeApp(app, `/api/groups/${group.id}/mark-bought`, {
    method: 'POST',
    token: bobSantaToken,
  });
  const bobSantaStatus = await invokeApp(app, `/api/groups/${group.id}/my-santa-status`, {
    token: bob.token,
  });
  assert.equal(bobSantaStatus.status, 200);
  const statusObj = bobSantaStatus.json.santaStatus as Record<string, unknown>;
  assert.ok(statusObj.boughtAt);
  assert.equal('giver_id' in statusObj, false);

  // Bob marks received
  await invokeApp(app, `/api/groups/${group.id}/mark-received`, {
    method: 'POST',
    token: bob.token,
  });

  // 9. Organizer unlocks reveal -> pairs & thank you work
  const prematureReveal = await invokeApp(app, `/api/groups/${group.id}/reveal`, {
    method: 'POST', token: org.token,
  });
  assert.equal(prematureReveal.status, 403);
  const nonOrganizerReveal = await invokeApp(app, `/api/groups/${group.id}/reveal`, {
    method: 'POST', token: bob.token,
  });
  assert.equal(nonOrganizerReveal.status, 403);
  db.prepare('UPDATE groups SET gift_date = ? WHERE id = ?')
    .run(new Date(Date.now() - 1000).toISOString(), group.id);
  const revUnlock = await invokeApp(app, `/api/groups/${group.id}/reveal`, {
    method: 'POST',
    token: org.token,
  });
  assert.equal(revUnlock.status, 200);

  const revList = await invokeApp(app, `/api/groups/${group.id}/reveal`, {
    token: bob.token,
  });
  assert.equal(revList.status, 200);
  assert.equal((revList.json.pairs as unknown[]).length, 4);

  // 10. Account deletion works
  const delRes = await invokeApp(app, '/api/auth/me', {
    method: 'DELETE',
    token: dave.token,
  });
  assert.equal(delRes.status, 200);
  const afterDel = await invokeApp(app, '/api/auth/me', { token: dave.token });
  assert.equal(afterDel.status, 401);
});

test('demo seed creates 4 accounts and Astana IT University group (AITU26) idempotently', async () => {
  const db = createDatabase(':memory:');
  const first = ensureDemoSeed(db);
  assert.equal(first.seeded, true);

  const second = ensureDemoSeed(db);
  assert.equal(second.seeded, false);
  assert.equal(second.groupId, first.groupId);

  const notifier: NotificationService = {
    async notifyUser() {},
    async stop() {},
  };
  const app = createApp(db, notifier, {
    jwtSecret: 'test-jwt-secret',
    allowDevAuth: true,
  });

  const login = await invokeApp(app, '/api/auth/telegram', {
    method: 'POST',
    body: JSON.stringify({
      devUser: {
        telegramId: DEMO_ACCOUNTS[0].telegramId,
        name: DEMO_ACCOUNTS[0].name,
      },
    }),
  });
  assert.equal(login.status, 200);
  const orgToken = login.json.token as string;

  const detail = await invokeApp(app, `/api/groups/${first.groupId}`, { token: orgToken });
  assert.equal(detail.status, 200);
  assert.equal((detail.json.members as unknown[]).length, 4);
  assert.equal((detail.json.group as { inviteCode: string }).inviteCode, DEMO_INVITE_CODE);

  // Organizer can immediately run draw on the seeded 4-account group
  const drawRes = await invokeApp(app, `/api/groups/${first.groupId}/draw`, {
    method: 'POST',
    token: orgToken,
  });
  assert.equal(drawRes.status, 200);

  // Supports cropped custom cover data URLs larger than 500 bytes
  const customCover = `data:image/jpeg;base64,${'A'.repeat(2048)}`;
  const customGroup = await invokeApp(app, '/api/groups', {
    method: 'POST',
    token: orgToken,
    body: JSON.stringify({
      name: 'Custom Cover Club',
      budget: 3000,
      currency: '₸',
      drawDate: '2026-12-23T12:00:00.000Z',
      giftDate: '2026-12-31T18:00:00.000Z',
      coverUrl: customCover,
    }),
  });
  assert.equal(customGroup.status, 201);
  assert.equal((customGroup.json.group as { coverUrl: string }).coverUrl, customCover);
});

test('development Telegram identity is rejected when development auth is disabled', async () => {
  const { app } = createTestHarness(false);
  const result = await invokeApp(app, '/api/auth/telegram', {
    method: 'POST',
    body: JSON.stringify({ devUser: { telegramId: '123', name: 'Unverified' } }),
  });
  assert.equal(result.status, 401);
});

test('existing SQLite data survives schema migration and database reopen', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'santa-db-'));
  const file = path.join(dir, 'santa.db');
  try {
    let db = createDatabase(file);
    db.exec('DROP TABLE group_avoid_notes; DROP TABLE group_wishlist_items;');
    const now = new Date().toISOString();

    for (const id of ['organizer', 'recipient']) {
      db.prepare('INSERT INTO users (id, name, created_at) VALUES (?, ?, ?)').run(id, id, now);
    }
    db.prepare(`INSERT INTO groups (id, name, draw_date, gift_date, invite_code, organizer_id, created_at)
      VALUES ('group', 'Kept group', ?, ?, 'KEEP26', 'organizer', ?)`).run(now, now, now);
    for (const id of ['organizer', 'recipient']) {
      db.prepare('INSERT INTO group_members (group_id, user_id, joined_at) VALUES (?, ?, ?)').run('group', id, now);
    }
    db.prepare(`INSERT INTO wishlist_items (id, user_id, title, created_at)
      VALUES ('wish', 'recipient', 'Kept wish', ?)`).run(now);
    db.prepare(`INSERT INTO assignments (id, group_id, giver_id, receiver_id, bought_at, received_at, created_at)
      VALUES ('assignment', 'group', 'organizer', 'recipient', ?, ?, ?)`).run(now, now, now);
    db.prepare(`INSERT INTO anonymous_messages (id, assignment_id, group_id, sender_id, text, created_at)
      VALUES ('message', 'assignment', 'group', 'organizer', 'Kept message', ?)`).run(now);
    db.close();

    db = createDatabase(file);
    const counts = {
      users: 2,
      groups: 1,
      group_members: 2,
      wishlist_items: 1,
      assignments: 1,
      anonymous_messages: 1,
    };
    for (const [table, expected] of Object.entries(counts)) {
      const row = db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as { count: number };
      assert.equal(row.count, expected, table);
    }
    const assignment = db.prepare('SELECT bought_at, received_at FROM assignments').get() as {
      bought_at: string;
      received_at: string;
    };
    assert.equal(assignment.bought_at, now);
    assert.equal(assignment.received_at, now);
    assert.equal(
      (db.prepare('SELECT COUNT(*) AS count FROM group_wishlist_items').get() as { count: number }).count,
      0,
    );
    db.prepare('INSERT INTO group_wishlist_items (group_id, item_id, user_id) VALUES (?, ?, ?)')
      .run('group', 'wish', 'recipient');
    db.prepare('INSERT INTO group_avoid_notes (group_id, user_id, avoid_note) VALUES (?, ?, ?)')
      .run('group', 'recipient', 'No sweets');
    db.close();

    db = createDatabase(file);
    const shared = db.prepare('SELECT COUNT(*) AS count FROM group_wishlist_items').get() as {
      count: number;
    };
    const note = db.prepare('SELECT avoid_note FROM group_avoid_notes').get() as {
      avoid_note: string;
    };
    assert.equal(shared.count, 1);
    assert.equal(note.avoid_note, 'No sweets');
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
    db.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('group sharing is private, group scoped, and member removal cleans only that membership', async () => {
  const { app, db } = createTestHarness();
  const people: Array<{ id: string; token: string }> = [];
  for (const name of ['Organizer', 'Recipient', 'Other', 'Fourth']) {
    const result = await invokeApp(app, '/api/auth/telegram', {
      method: 'POST',
      body: JSON.stringify({ devUser: { telegramId: `privacy-${name}`, name } }),
    });
    people.push({ id: (result.json.user as { id: string }).id, token: result.json.token as string });
  }
  const [organizer, recipient, other, fourth] = people;

  const createGroup = async (name: string) => {
    const result = await invokeApp(app, '/api/groups', {
      method: 'POST',
      token: organizer.token,
      body: JSON.stringify({
        name,
        budget: 5000,
        currency: '₸',
        drawDate: '2026-12-23T12:00:00.000Z',
        giftDate: '2026-12-31T18:00:00.000Z',
      }),
    });
    assert.equal(result.status, 201);
    return result.json.group as { id: string; inviteCode: string };
  };
  const groupA = await createGroup('A');
  const groupB = await createGroup('B');

  for (const person of [recipient, other, fourth]) {
    for (const group of [groupA, groupB]) {
      const joined = await invokeApp(app, '/api/groups/join', {
        method: 'POST',
        token: person.token,
        body: JSON.stringify({ inviteCode: group.inviteCode }),
      });
      assert.equal(joined.status, 201);
    }
  }

  const addWish = async (title: string) => {
    const result = await invokeApp(app, '/api/wishlist', {
      method: 'POST',
      token: recipient.token,
      body: JSON.stringify({ title }),
    });
    assert.equal(result.status, 201);
    return (result.json.item as { id: string }).id;
  };
  const privateWish = await addWish('Private secret');
  const sharedWish = await addWish('Shared gift');

  const share = (groupId: string, itemId: string, token: string) => invokeApp(
    app,
    `/api/groups/${groupId}/my-wishlist/${itemId}`,
    { method: 'PUT', token },
  );
  assert.equal((await share(groupA.id, privateWish, other.token)).status, 404);
  assert.equal((await share(groupA.id, sharedWish, recipient.token)).status, 200);
  assert.equal((await share(groupB.id, sharedWish, recipient.token)).status, 200);

  const mine = await invokeApp(app, '/api/wishlist', { token: recipient.token });
  const sharedItem = (mine.json.items as Array<{ id: string; groups: unknown[] }>).find(
    (item) => item.id === sharedWish,
  );
  assert.equal(sharedItem?.groups.length, 2);

  const otherWishlist = await invokeApp(app, `/api/groups/${groupA.id}/my-wishlist`, {
    token: other.token,
  });
  assert.deepEqual(otherWishlist.json.items, []);

  for (const [group, note] of [[groupA, 'No sweets'], [groupB, 'No books']] as const) {
    const updated = await invokeApp(app, `/api/groups/${group.id}/my-avoid`, {
      method: 'PUT',
      token: recipient.token,
      body: JSON.stringify({ avoidNote: note }),
    });
    assert.equal(updated.status, 200);

    const wishlist = await invokeApp(app, `/api/groups/${group.id}/my-wishlist`, {
      token: recipient.token,
    });
    assert.equal(wishlist.json.avoidNote, note);
  }

  const otherWish = await invokeApp(app, '/api/wishlist', {
    method: 'POST',
    token: other.token,
    body: JSON.stringify({ title: 'Other gift' }),
  });
  const otherWishId = (otherWish.json.item as { id: string }).id;
  assert.equal((await share(groupA.id, otherWishId, other.token)).status, 200);
  assert.equal((await share(groupB.id, otherWishId, other.token)).status, 200);
  const otherAvoid = await invokeApp(app, `/api/groups/${groupA.id}/my-avoid`, {
    method: 'PUT',
    token: other.token,
    body: JSON.stringify({ avoidNote: 'Other note' }),
  });
  assert.equal(otherAvoid.status, 200);

  const removeMember = (targetId: string, token: string) => invokeApp(
    app,
    `/api/groups/${groupA.id}/members/${targetId}`,
    { method: 'DELETE', token },
  );
  assert.equal((await removeMember(recipient.id, other.token)).status, 403);
  assert.equal((await removeMember(organizer.id, organizer.token)).status, 403);
  assert.equal((await removeMember(other.id, organizer.token)).status, 200);

  assert.equal((await invokeApp(app, `/api/groups/${groupA.id}`, { token: other.token })).status, 403);
  assert.equal((await invokeApp(app, `/api/groups/${groupB.id}`, { token: other.token })).status, 200);
  const oldShare = db.prepare('SELECT 1 FROM group_wishlist_items WHERE group_id = ? AND user_id = ?')
    .get(groupA.id, other.id);
  const oldNote = db.prepare('SELECT 1 FROM group_avoid_notes WHERE group_id = ? AND user_id = ?')
    .get(groupA.id, other.id);
  assert.equal(oldShare, undefined);
  assert.equal(oldNote, undefined);

  const otherGroupWishlist = await invokeApp(app, `/api/groups/${groupB.id}/my-wishlist`, {
    token: other.token,
  });
  assert.equal(otherGroupWishlist.json.avoidNote, '');
  const otherPersonal = await invokeApp(app, '/api/wishlist', { token: other.token });
  const remainingWish = (otherPersonal.json.items as Array<{ id: string; groups: unknown[] }>)[0];
  assert.equal(remainingWish.id, otherWishId);
  assert.equal(remainingWish.groups.length, 1);

  const drawA = await invokeApp(app, `/api/groups/${groupA.id}/draw`, {
    method: 'POST',
    token: organizer.token,
  });
  assert.equal(drawA.status, 200);
  assert.equal((await removeMember(recipient.id, organizer.token)).status, 409);

  async function checkSantaView(groupId: string, peopleInGroup: typeof people, avoidNote: string) {
    let foundRecipient = false;
    for (const person of peopleInGroup) {
      const result = await invokeApp(app, `/api/groups/${groupId}/my-assignment`, {
        token: person.token,
      });
      const target = (result.json.assignment as {
        recipient: { id: string; wishlist: Array<{ title: string }>; avoidNote: string };
      }).recipient;
      if (target.id === recipient.id) {
        foundRecipient = true;
        assert.deepEqual(target.wishlist.map((item) => item.title), ['Shared gift']);
        assert.equal(target.avoidNote, avoidNote);
      }
    }
    assert.equal(foundRecipient, true);
  }

  await checkSantaView(groupA.id, [organizer, recipient, fourth], 'No sweets');
  const drawB = await invokeApp(app, `/api/groups/${groupB.id}/draw`, {
    method: 'POST',
    token: organizer.token,
  });
  assert.equal(drawB.status, 200);
  await checkSantaView(groupB.id, [organizer, other, fourth], 'No books');

  const unshared = await invokeApp(app, `/api/groups/${groupA.id}/my-wishlist/${sharedWish}`, {
    method: 'DELETE',
    token: recipient.token,
  });
  assert.equal(unshared.status, 200);
  const afterUnshare = await invokeApp(app, '/api/wishlist', { token: recipient.token });
  const remainingSharedItem = (afterUnshare.json.items as Array<{ id: string; groups: unknown[] }>).find(
    (item) => item.id === sharedWish,
  );
  assert.equal(remainingSharedItem?.groups.length, 1);

  const deleted = await invokeApp(app, `/api/wishlist/${sharedWish}`, {
    method: 'DELETE',
    token: recipient.token,
  });
  assert.equal(deleted.status, 200);
  const afterDelete = await invokeApp(app, `/api/groups/${groupB.id}/my-wishlist`, {
    token: recipient.token,
  });
  assert.equal((afterDelete.json.items as Array<{ id: string }>).some((item) => item.id === sharedWish), false);
  assert.equal(db.prepare('SELECT 1 FROM group_wishlist_items WHERE item_id = ?').get(sharedWish), undefined);
});
