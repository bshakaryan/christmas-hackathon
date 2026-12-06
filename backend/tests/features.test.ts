import test from 'node:test';
import assert from 'node:assert/strict';
import { createDatabase } from '../src/db.js';
import { parseParticipantsCsv } from '../src/corporate.js';
import { extractProduct, isPrivateAddress } from '../src/linkPreview.js';
import { createTestHarness, invokeApp, registerUsers } from './helpers.js';

type Harness = ReturnType<typeof createTestHarness>;

async function makeGroup(h: Harness, token: string, giftInHours = 2) {
  const res = await invokeApp(h.app, '/api/groups', {
    method: 'POST',
    token,
    body: JSON.stringify({
      name: 'Семья',
      budget: 10000,
      currency: '₸',
      drawDate: new Date(Date.now() - 86_400_000).toISOString(),
      giftDate: new Date(Date.now() + giftInHours * 3_600_000).toISOString(),
    }),
  });
  return res.json.group as { id: string; inviteCode: string };
}

async function join(h: Harness, code: string, tokens: string[]) {
  for (const token of tokens) {
    await invokeApp(h.app, '/api/groups/join', { method: 'POST', token, body: JSON.stringify({ inviteCode: code }) });
  }
}

async function addWish(h: Harness, token: string, title: string) {
  const res = await invokeApp(h.app, '/api/wishlist', { method: 'POST', token, body: JSON.stringify({ title }) });
  return (res.json.item as { id: string }).id;
}

async function findSantaOf(h: Harness, groupId: string, receiverId: string, users: Array<{ token: string; id: string }>) {
  for (const u of users) {
    const a = await invokeApp(h.app, `/api/groups/${groupId}/my-assignment`, { token: u.token });
    if ((a.json.assignment as { recipient: { id: string } }).recipient.id === receiverId) return u;
  }
  throw new Error('santa not found');
}

test('wishlist is private by default and shared per group', async () => {
  const h = createTestHarness();
  const [org, bob, carol] = await registerUsers(h.app, ['Org', 'Bob', 'Carol']);
  const family = await makeGroup(h, org.token);
  const work = await makeGroup(h, org.token);
  await join(h, family.inviteCode, [bob.token, carol.token]);
  await join(h, work.inviteCode, [bob.token, carol.token]);

  const book = await addWish(h, bob.token, 'Книга');
  const perfume = await addWish(h, bob.token, 'Парфюм');
  await addWish(h, bob.token, 'Секретный подарок');

  // Book is shared with both groups, perfume — only with family
  await invokeApp(h.app, `/api/groups/${family.id}/my-wishlist`, {
    method: 'PUT',
    token: bob.token,
    body: JSON.stringify({ itemIds: [book, perfume, book], avoidNote: 'Без сладкого' }),
  });
  await invokeApp(h.app, `/api/groups/${work.id}/my-wishlist`, {
    method: 'PUT',
    token: bob.token,
    body: JSON.stringify({ itemIds: [book] }),
  });

  // can't share someone else's item
  const carolItem = await addWish(h, carol.token, 'Носки');
  const stolen = await invokeApp(h.app, `/api/groups/${work.id}/my-wishlist`, {
    method: 'PUT',
    token: bob.token,
    body: JSON.stringify({ itemIds: [carolItem] }),
  });
  assert.equal(stolen.status, 403);

  const mine = await invokeApp(h.app, '/api/wishlist', { token: bob.token });
  const bookRow = (mine.json.items as Array<{ id: string; groups: unknown[] }>).find((i) => i.id === book)!;
  assert.equal(bookRow.groups.length, 2);

  for (const g of [family, work]) {
    await invokeApp(h.app, `/api/groups/${g.id}/draw`, { method: 'POST', token: org.token });
  }

  const familySanta = await findSantaOf(h, family.id, bob.id, [org, carol]);
  const familyView = await invokeApp(h.app, `/api/groups/${family.id}/my-assignment`, { token: familySanta.token });
  const familyRecipient = (familyView.json.assignment as {
    recipient: { wishlist: Array<{ title: string }>; avoidNote: string };
  }).recipient;
  assert.deepEqual(familyRecipient.wishlist.map((w) => w.title).sort(), ['Книга', 'Парфюм']);
  assert.equal(familyRecipient.avoidNote, 'Без сладкого');

  const workSanta = await findSantaOf(h, work.id, bob.id, [org, carol]);
  const workView = await invokeApp(h.app, `/api/groups/${work.id}/my-assignment`, { token: workSanta.token });
  const workTitles = (workView.json.assignment as { recipient: { wishlist: Array<{ title: string }> } }).recipient
    .wishlist.map((w) => w.title);
  assert.deepEqual(workTitles, ['Книга']);
  assert.ok(!JSON.stringify(workView.json).includes('Секретный подарок'));

  // removing from one group keeps the item and the other group's link
  await invokeApp(h.app, `/api/groups/${family.id}/my-wishlist`, {
    method: 'PUT',
    token: bob.token,
    body: JSON.stringify({ itemIds: [perfume] }),
  });
  const afterUnshare = await invokeApp(h.app, `/api/groups/${work.id}/my-assignment`, { token: workSanta.token });
  assert.equal((afterUnshare.json.assignment as { recipient: { wishlist: unknown[] } }).recipient.wishlist.length, 1);

  // deleting the item cleans up every group link
  await invokeApp(h.app, `/api/wishlist/${book}`, { method: 'DELETE', token: bob.token });
  const links = h.db.prepare('SELECT COUNT(*) as cnt FROM group_wishlist_items WHERE item_id = ?').get(book) as {
    cnt: number;
  };
  assert.equal(links.cnt, 0);
});

test('only organizer removes participants and only before the draw', async () => {
  const h = createTestHarness();
  const [org, bob, carol, dave] = await registerUsers(h.app, ['Org', 'Bob', 'Carol', 'Dave']);
  const group = await makeGroup(h, org.token);
  await join(h, group.inviteCode, [bob.token, carol.token, dave.token]);

  await invokeApp(h.app, `/api/groups/${group.id}/exclusions`, {
    method: 'POST',
    token: org.token,
    body: JSON.stringify({ userAId: bob.id, userBId: carol.id }),
  });
  const bobItem = await addWish(h, bob.token, 'Шарф');
  await invokeApp(h.app, `/api/groups/${group.id}/my-wishlist`, {
    method: 'PUT',
    token: bob.token,
    body: JSON.stringify({ itemIds: [bobItem] }),
  });

  const byMember = await invokeApp(h.app, `/api/groups/${group.id}/members/${dave.id}`, {
    method: 'DELETE',
    token: carol.token,
  });
  assert.equal(byMember.status, 403);

  const self = await invokeApp(h.app, `/api/groups/${group.id}/members/${org.id}`, {
    method: 'DELETE',
    token: org.token,
  });
  assert.equal(self.status, 400);

  const removed = await invokeApp(h.app, `/api/groups/${group.id}/members/${bob.id}`, {
    method: 'DELETE',
    token: org.token,
  });
  assert.equal(removed.status, 200);

  const detail = await invokeApp(h.app, `/api/groups/${group.id}`, { token: org.token });
  assert.equal((detail.json.members as unknown[]).length, 3);
  assert.equal((detail.json.exclusions as unknown[]).length, 0);

  // account and personal wishlist stay
  const bobWishlist = await invokeApp(h.app, '/api/wishlist', { token: bob.token });
  assert.equal((bobWishlist.json.items as unknown[]).length, 1);

  await invokeApp(h.app, `/api/groups/${group.id}/draw`, { method: 'POST', token: org.token });
  const afterDraw = await invokeApp(h.app, `/api/groups/${group.id}/members/${dave.id}`, {
    method: 'DELETE',
    token: org.token,
  });
  assert.equal(afterDraw.status, 409);
});

test('pairs cannot be revealed before the gift day', async () => {
  const h = createTestHarness();
  const [org, bob, carol] = await registerUsers(h.app, ['Org', 'Bob', 'Carol']);
  const group = await makeGroup(h, org.token, 24 * 10);
  await join(h, group.inviteCode, [bob.token, carol.token]);
  await invokeApp(h.app, `/api/groups/${group.id}/draw`, { method: 'POST', token: org.token });

  const early = await invokeApp(h.app, `/api/groups/${group.id}/reveal`, { method: 'POST', token: org.token });
  assert.equal(early.status, 403);
  const wrapped = await invokeApp(h.app, `/api/groups/${group.id}/wrapped`, { token: bob.token });
  assert.equal(wrapped.status, 403);
});

test('santa wrapped: clues one by one, three attempts, letter after reveal', async () => {
  const h = createTestHarness();
  const users = await registerUsers(h.app, ['Org', 'Bob', 'Carol', 'Dave', 'Eve']);
  const [org, bob] = users;
  const group = await makeGroup(h, org.token);
  await join(h, group.inviteCode, users.slice(1).map((u) => u.token));

  for (const u of users) {
    await invokeApp(h.app, `/api/groups/${group.id}/facts`, {
      method: 'PUT',
      token: u.token,
      body: JSON.stringify({ facts: [`${u.name} fact 1`, `${u.name} fact 2`, ''] }),
    });
  }
  await invokeApp(h.app, `/api/groups/${group.id}/draw`, { method: 'POST', token: org.token });

  const santa = await findSantaOf(h, group.id, bob.id, users.filter((u) => u.id !== bob.id));
  await invokeApp(h.app, `/api/groups/${group.id}/letter`, {
    method: 'PUT',
    token: santa.token,
    body: JSON.stringify({ text: 'С Новым годом!' }),
  });

  // nobody can start the game before the organizer reveals
  const tooEarly = await invokeApp(h.app, `/api/groups/${group.id}/wrapped`, { token: bob.token });
  assert.equal(tooEarly.status, 403);

  await invokeApp(h.app, `/api/groups/${group.id}/reveal`, { method: 'POST', token: org.token });

  const start = await invokeApp(h.app, `/api/groups/${group.id}/wrapped`, { token: bob.token });
  assert.equal(start.status, 200);
  assert.equal((start.json.clues as unknown[]).length, 1);
  assert.equal(start.json.santa, null);
  assert.equal(start.json.letter, null);
  assert.ok(!JSON.stringify(start.json).includes(`"giverId"`));
  assert.equal((start.json.clues as Array<{ text: string }>)[0].text, `${santa.name} fact 1`);

  const wrong = users.filter((u) => u.id !== bob.id && u.id !== santa.id);
  const first = await invokeApp(h.app, `/api/groups/${group.id}/wrapped/guess`, {
    method: 'POST',
    token: bob.token,
    body: JSON.stringify({ suspectId: wrong[0].id }),
  });
  assert.equal(first.json.correct, false);
  assert.equal((first.json.clues as unknown[]).length, 2);

  const repeat = await invokeApp(h.app, `/api/groups/${group.id}/wrapped/guess`, {
    method: 'POST',
    token: bob.token,
    body: JSON.stringify({ suspectId: wrong[0].id }),
  });
  assert.equal(repeat.status, 400);

  // full pair list stays closed while Bob is still playing
  const listWhilePlaying = await invokeApp(h.app, `/api/groups/${group.id}/reveal`, { token: bob.token });
  assert.equal(listWhilePlaying.status, 403);

  const hit = await invokeApp(h.app, `/api/groups/${group.id}/wrapped/guess`, {
    method: 'POST',
    token: bob.token,
    body: JSON.stringify({ suspectId: santa.id }),
  });
  assert.equal(hit.json.correct, true);
  assert.equal(hit.json.finished, true);
  assert.equal((hit.json.santa as { id: string }).id, santa.id);
  assert.equal(hit.json.letter, 'С Новым годом!');

  const summary = await invokeApp(h.app, `/api/groups/${group.id}/summary`, { token: bob.token });
  assert.equal(summary.status, 200);
  assert.equal(summary.json.solved, 1);
  assert.equal(summary.json.letters, 1);

  const othersSummary = await invokeApp(h.app, `/api/groups/${group.id}/summary`, { token: santa.token });
  assert.equal(othersSummary.status, 403);
});

test('gift pools are hidden from the recipient and do not expose contributors', async () => {
  const h = createTestHarness();
  const [org, bob, carol] = await registerUsers(h.app, ['Org', 'Bob', 'Carol']);
  const group = await makeGroup(h, org.token);
  await join(h, group.inviteCode, [bob.token, carol.token]);

  const created = await invokeApp(h.app, `/api/groups/${group.id}/pools`, {
    method: 'POST',
    token: org.token,
    body: JSON.stringify({ title: 'Наушники', targetAmount: 30000, forUserId: bob.id }),
  });
  assert.equal(created.status, 201);
  const poolId = (created.json.pools as Array<{ id: string }>)[0].id;

  await invokeApp(h.app, `/api/groups/${group.id}/pools/${poolId}/contribution`, {
    method: 'PUT',
    token: carol.token,
    body: JSON.stringify({ amount: 5000, paid: true }),
  });

  const forBob = await invokeApp(h.app, `/api/groups/${group.id}/pools`, { token: bob.token });
  assert.equal((forBob.json.pools as unknown[]).length, 0);

  const forCarol = await invokeApp(h.app, `/api/groups/${group.id}/pools`, { token: carol.token });
  const pool = (forCarol.json.pools as Array<Record<string, unknown>>)[0];
  assert.equal(pool.paid, 5000);
  assert.equal(pool.isMine, false);
  assert.ok(!JSON.stringify(pool).includes(org.id));

  const sneaky = await invokeApp(h.app, `/api/groups/${group.id}/pools/${poolId}/contribution`, {
    method: 'PUT',
    token: bob.token,
    body: JSON.stringify({ amount: 100 }),
  });
  assert.equal(sneaky.status, 404);
});

test('corporate CSV import keeps a waiting list and matches people on join', async () => {
  const parsed = parseParticipantsCsv('Имя;Контакт\nАйгерим;@aigerim_k\nБорис;boris@corp.kz\nБез контакта;\nДубль;@AIGERIM_K');
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.errors.length, 2);

  const h = createTestHarness();
  const [org] = await registerUsers(h.app, ['Org']);
  const group = await makeGroup(h, org.token);

  const imported = await invokeApp(h.app, `/api/groups/${group.id}/invites/import`, {
    method: 'POST',
    token: org.token,
    body: JSON.stringify({ csv: 'name,contact\nCarol,@carol\nZed,zed@corp.kz' }),
  });
  assert.equal(imported.json.added, 2);
  assert.equal(imported.json.joinedCount, 0);

  const [carol] = await registerUsers(h.app, ['Carol'], 5000);
  await join(h, group.inviteCode, [carol.token]);

  const list = await invokeApp(h.app, `/api/groups/${group.id}/invites`, { token: org.token });
  assert.equal(list.json.joinedCount, 1);

  const notOrganizer = await invokeApp(h.app, `/api/groups/${group.id}/invites`, { token: carol.token });
  assert.equal(notOrganizer.status, 403);
});

test('link preview: blocks private addresses and reads product meta', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.0.10', '172.20.0.1', '169.254.169.254', '::1', '::ffff:127.0.0.1']) {
    assert.equal(isPrivateAddress(ip), true, ip);
  }
  assert.equal(isPrivateAddress('8.8.8.8'), false);

  const html = `<html><head>
    <meta property="og:title" content="Наушники Sony WH-1000XM5 &amp; чехол">
    <meta property="og:image" content="/img/sony.jpg">
    <script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Sony WH-1000XM5",
      "offers":{"@type":"Offer","price":"149990","priceCurrency":"KZT"}}</script>
  </head></html>`;
  const product = extractProduct(html, new URL('https://shop.kz/p/1'));
  assert.equal(product.title, 'Sony WH-1000XM5');
  assert.equal(product.imageUrl, 'https://shop.kz/img/sony.jpg');
  assert.equal(product.price, '149990 KZT');
});

test('migrations are additive and survive reopening the same database file', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'santa-')), 'test.db');

  const first = createDatabase(file);
  first.prepare(`INSERT INTO users (id, name, created_at) VALUES ('u1', 'Alina', '2026-01-01')`).run();
  first.close();

  const second = createDatabase(file);
  const row = second.prepare('SELECT name FROM users WHERE id = ?').get('u1') as { name: string };
  assert.equal(row.name, 'Alina');
  second.close();
});

test('organizer can cancel the draw before reveal; received implies bought; targeted reminders', async () => {
  const h = createTestHarness();
  const users = await registerUsers(h.app, ['Org', 'Bob', 'Carol']);
  const [org, bob] = users;
  const group = await makeGroup(h, org.token, 24 * 10);
  await join(h, group.inviteCode, users.slice(1).map((u) => u.token));
  await invokeApp(h.app, `/api/groups/${group.id}/draw`, { method: 'POST', token: org.token });

  // Bob отмечает «получен», хотя Санта не нажал «куплен»
  await invokeApp(h.app, `/api/groups/${group.id}/mark-received`, { method: 'POST', token: bob.token });
  const detail = await invokeApp(h.app, `/api/groups/${group.id}`, { token: org.token });
  const progress = detail.json.progress as { boughtCount: number; receivedCount: number };
  assert.equal(progress.receivedCount, 1);
  assert.equal(progress.boughtCount, 1);

  h.notifications.length = 0;
  const reminder = await invokeApp(h.app, `/api/groups/${group.id}/send-reminder`, {
    method: 'POST',
    token: org.token,
  });
  assert.equal(reminder.json.notBought, 2);
  assert.equal(h.notifications.length, 2);
  assert.ok(h.notifications.every((n) => n.title.includes('не куплен')));

  const santa = await findSantaOf(h, group.id, bob.id, users.filter((u) => u.id !== bob.id));
  await invokeApp(h.app, `/api/groups/${group.id}/chat/to-recipient`, {
    method: 'POST',
    token: santa.token,
    body: JSON.stringify({ text: 'привет' }),
  });

  const byMember = await invokeApp(h.app, `/api/groups/${group.id}/draw/cancel`, { method: 'POST', token: bob.token });
  assert.equal(byMember.status, 403);

  const cancelled = await invokeApp(h.app, `/api/groups/${group.id}/draw/cancel`, { method: 'POST', token: org.token });
  assert.equal(cancelled.status, 200);
  const after = await invokeApp(h.app, `/api/groups/${group.id}`, { token: org.token });
  assert.equal((after.json.group as { status: string }).status, 'open');
  const left = h.db.prepare('SELECT COUNT(*) as cnt FROM anonymous_messages WHERE group_id = ?').get(group.id) as {
    cnt: number;
  };
  assert.equal(left.cnt, 0);
  const noAssignment = await invokeApp(h.app, `/api/groups/${group.id}/my-assignment`, { token: bob.token });
  assert.equal(noAssignment.status, 404);

  // можно провести заново
  const again = await invokeApp(h.app, `/api/groups/${group.id}/draw`, { method: 'POST', token: org.token });
  assert.equal(again.status, 200);
});

test('organizer moves the gift date to today and can reveal', async () => {
  const h = createTestHarness();
  const users = await registerUsers(h.app, ['Org', 'Bob', 'Carol']);
  const [org, bob] = users;
  const group = await makeGroup(h, org.token, 24 * 10);
  await join(h, group.inviteCode, users.slice(1).map((u) => u.token));
  await invokeApp(h.app, `/api/groups/${group.id}/draw`, { method: 'POST', token: org.token });

  const early = await invokeApp(h.app, `/api/groups/${group.id}/reveal`, { method: 'POST', token: org.token });
  assert.equal(early.status, 403);

  const notOrganizer = await invokeApp(h.app, `/api/groups/${group.id}`, {
    method: 'PATCH',
    token: bob.token,
    body: JSON.stringify({ giftDate: new Date().toISOString() }),
  });
  assert.equal(notOrganizer.status, 403);

  const moved = await invokeApp(h.app, `/api/groups/${group.id}`, {
    method: 'PATCH',
    token: org.token,
    body: JSON.stringify({ giftDate: new Date().toISOString() }),
  });
  assert.equal(moved.status, 200);

  const reveal = await invokeApp(h.app, `/api/groups/${group.id}/reveal`, { method: 'POST', token: org.token });
  assert.equal(reveal.status, 200);
});

test('after an early manual draw the gift day can still be moved before the planned draw date', async () => {
  const h = createTestHarness();
  const users = await registerUsers(h.app, ['Org', 'Bob', 'Carol']);
  const res = await invokeApp(h.app, '/api/groups', {
    method: 'POST',
    token: users[0].token,
    body: JSON.stringify({
      name: 'Early',
      budget: 1000,
      drawDate: new Date(Date.now() + 10 * 86_400_000).toISOString(),
      giftDate: new Date(Date.now() + 20 * 86_400_000).toISOString(),
    }),
  });
  const group = res.json.group as { id: string; inviteCode: string };
  await join(h, group.inviteCode, users.slice(1).map((u) => u.token));
  await invokeApp(h.app, `/api/groups/${group.id}/draw`, { method: 'POST', token: users[0].token });

  const moved = await invokeApp(h.app, `/api/groups/${group.id}`, {
    method: 'PATCH',
    token: users[0].token,
    body: JSON.stringify({ giftDate: new Date().toISOString() }),
  });
  assert.equal(moved.status, 200);
});

test('dates are validated on create and on edit', async () => {
  const h = createTestHarness();
  const [org] = await registerUsers(h.app, ['Org']);
  const day = 86_400_000;
  const create = (drawIn: number, giftIn: number) =>
    invokeApp(h.app, '/api/groups', {
      method: 'POST',
      token: org.token,
      body: JSON.stringify({
        name: 'Dates',
        budget: 1000,
        drawDate: new Date(Date.now() + drawIn * day).toISOString(),
        giftDate: new Date(Date.now() + giftIn * day).toISOString(),
      }),
    });

  // вручение 6-го при жеребьёвке 26-го
  const giftBeforeDraw = await create(20, 0);
  assert.equal(giftBeforeDraw.status, 400);
  assert.match(String(giftBeforeDraw.json.error), /раньше жеребьёвки/);

  assert.equal((await create(-10, 5)).status, 400);

  const ok = await create(5, 10);
  assert.equal(ok.status, 201);
  const groupId = (ok.json.group as { id: string }).id;

  const editBad = await invokeApp(h.app, `/api/groups/${groupId}`, {
    method: 'PATCH',
    token: org.token,
    body: JSON.stringify({ giftDate: new Date(Date.now() + 1 * day).toISOString() }),
  });
  assert.equal(editBad.status, 400);

  const editPast = await invokeApp(h.app, `/api/groups/${groupId}`, {
    method: 'PATCH',
    token: org.token,
    body: JSON.stringify({ giftDate: new Date(Date.now() - 5 * day).toISOString() }),
  });
  assert.equal(editPast.status, 400);
});

test('character and gift title end up in the final scene', async () => {
  const h = createTestHarness();
  const users = await registerUsers(h.app, ['Org', 'Bob', 'Carol']);
  const [org, bob] = users;
  const group = await makeGroup(h, org.token);
  await join(h, group.inviteCode, users.slice(1).map((u) => u.token));
  await invokeApp(h.app, `/api/groups/${group.id}/draw`, { method: 'POST', token: org.token });

  const santa = await findSantaOf(h, group.id, bob.id, users.filter((u) => u.id !== bob.id));
  const badChar = await invokeApp(h.app, '/api/auth/me', {
    method: 'PATCH',
    token: santa.token,
    body: JSON.stringify({ character: 'dragon' }),
  });
  assert.equal(badChar.status, 400);
  await invokeApp(h.app, '/api/auth/me', {
    method: 'PATCH',
    token: santa.token,
    body: JSON.stringify({ character: 'penguin' }),
  });
  await invokeApp(h.app, `/api/groups/${group.id}/mark-bought`, {
    method: 'POST',
    token: santa.token,
    body: JSON.stringify({ giftTitle: 'Плед с рукавами' }),
  });

  await invokeApp(h.app, `/api/groups/${group.id}/reveal`, { method: 'POST', token: org.token });
  const before = await invokeApp(h.app, `/api/groups/${group.id}/wrapped`, { token: bob.token });
  assert.equal(before.json.scene, null);

  const done = await invokeApp(h.app, `/api/groups/${group.id}/wrapped/give-up`, { method: 'POST', token: bob.token });
  const scene = done.json.scene as Record<string, string>;
  assert.equal(scene.character, 'penguin');
  assert.equal(scene.giftTitle, 'Плед с рукавами');
  assert.equal(scene.recipientName, 'Bob');
  assert.equal(scene.groupName, 'Семья');
});

test('leaving a group removes membership and deletes related chats', async () => {
  const h = createTestHarness();
  const [org, bob, carol] = await registerUsers(h.app, ['Org', 'Bob', 'Carol']);
  const group = await makeGroup(h, org.token);
  await join(h, group.inviteCode, [bob.token, carol.token]);
  await invokeApp(h.app, `/api/groups/${group.id}/draw`, { method: 'POST', token: org.token });

  // Bob sends messages in both directions
  await invokeApp(h.app, `/api/groups/${group.id}/chat/to-recipient`, {
    method: 'POST',
    token: bob.token,
    body: JSON.stringify({ text: 'Привет получатель' }),
  });
  await invokeApp(h.app, `/api/groups/${group.id}/chat/from-santa`, {
    method: 'POST',
    token: bob.token,
    body: JSON.stringify({ text: 'Привет Санта' }),
  });

  const chatsBefore = await invokeApp(h.app, '/api/chats', { token: bob.token });
  assert.equal((chatsBefore.json.threads as unknown[]).length, 2);

  // Non-organizer leaves
  const leaveRes = await invokeApp(h.app, `/api/groups/${group.id}/leave`, {
    method: 'POST',
    token: bob.token,
  });
  assert.equal(leaveRes.status, 200);
  assert.equal(leaveRes.json.groupDeleted, false);

  const bobGroups = await invokeApp(h.app, '/api/groups', { token: bob.token });
  assert.equal((bobGroups.json.groups as unknown[]).length, 0);

  const bobChatsAfter = await invokeApp(h.app, '/api/chats', { token: bob.token });
  assert.equal((bobChatsAfter.json.threads as unknown[]).length, 0);

  const msgCount = h.db
    .prepare('SELECT COUNT(*) as cnt FROM anonymous_messages WHERE group_id = ?')
    .get(group.id) as { cnt: number };
  assert.equal(msgCount.cnt, 0);
});

test('only organizer can delete group and deleting removes it and all chats for everyone', async () => {
  const h = createTestHarness();
  const [org, bob, carol] = await registerUsers(h.app, ['Org', 'Bob', 'Carol']);
  const group = await makeGroup(h, org.token);
  await join(h, group.inviteCode, [bob.token, carol.token]);
  await invokeApp(h.app, `/api/groups/${group.id}/draw`, { method: 'POST', token: org.token });

  await invokeApp(h.app, `/api/groups/${group.id}/chat/to-recipient`, {
    method: 'POST',
    token: org.token,
    body: JSON.stringify({ text: 'Сюрприз' }),
  });
  await invokeApp(h.app, `/api/groups/${group.id}/chat/to-recipient`, {
    method: 'POST',
    token: carol.token,
    body: JSON.stringify({ text: 'Скоро вручение' }),
  });

  // Non-organizer cannot delete
  const forbiddenDel = await invokeApp(h.app, `/api/groups/${group.id}`, {
    method: 'DELETE',
    token: bob.token,
  });
  assert.equal(forbiddenDel.status, 403);

  // Organizer deletes the group
  const okDel = await invokeApp(h.app, `/api/groups/${group.id}`, {
    method: 'DELETE',
    token: org.token,
  });
  assert.equal(okDel.status, 200);

  for (const user of [org, bob, carol]) {
    const groupsRes = await invokeApp(h.app, '/api/groups', { token: user.token });
    assert.equal((groupsRes.json.groups as unknown[]).length, 0);

    const chatsRes = await invokeApp(h.app, '/api/chats', { token: user.token });
    assert.equal((chatsRes.json.threads as unknown[]).length, 0);
  }

  const leftMsgs = h.db
    .prepare('SELECT COUNT(*) as cnt FROM anonymous_messages WHERE group_id = ?')
    .get(group.id) as { cnt: number };
  assert.equal(leftMsgs.cnt, 0);
});
