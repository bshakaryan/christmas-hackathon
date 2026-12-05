import crypto from 'node:crypto';
import type { Db } from './db.js';
import { hashPassword } from './auth.js';

export const DEMO_INVITE_CODE = 'AITU26';

export const DEMO_ACCOUNTS = [
  {
    id: 'demo-user-alina',
    telegramId: '900001',
    email: 'alina@santa.test',
    password: 'password123',
    name: 'Алина (Организатор)',
    avatarUrl: '/assets/figma/dino_avatar.png',
    avoidNote: 'Без сладкого и ароматических свечей',
    wishlist: [
      {
        title: 'Термокружка Stanley',
        sizeNote: '0.47 л, белая',
        comment: 'Чтобы брать кофе на пары',
        link: 'https://kaspi.kz',
      },
      {
        title: 'Настольная лампа с тёплым светом',
        sizeNote: 'USB-C',
        comment: 'Для вечерней учёбы',
        link: '',
      },
    ],
  },
  {
    id: 'demo-user-kirill',
    telegramId: '900002',
    email: 'kirill@santa.test',
    password: 'password123',
    name: 'Кирилл Стрельцов',
    avatarUrl: '/assets/figma/dino_avatar.png',
    avoidNote: 'Аллергия на цитрусовые, не дарить кружки',
    wishlist: [
      {
        title: 'Коврик для мыши XL',
        sizeNote: '900×400 мм, чёрный',
        comment: 'Минималистичный без рисунков',
        link: 'https://kaspi.kz',
      },
      {
        title: 'Книга «Чистый код»',
        sizeNote: 'Твёрдый переплёт',
        comment: 'Можно на русском или английском',
        link: '',
      },
    ],
  },
  {
    id: 'demo-user-diana',
    telegramId: '900003',
    email: 'diana@santa.test',
    password: 'password123',
    name: 'Диана',
    avatarUrl: '/assets/figma/fstik_santa.png',
    avoidNote: 'Не ношу шерсть',
    wishlist: [
      {
        title: 'Плед с рукавами',
        sizeNote: 'Серый или тёмно-синий',
        comment: 'Самый мягкий и тёплый',
        link: '',
      },
      {
        title: 'Набор стикеров и скетчбук',
        sizeNote: 'А5, плотная бумага',
        comment: 'Для заметок',
        link: '',
      },
    ],
  },
  {
    id: 'demo-user-timur',
    telegramId: '900004',
    email: 'timur@santa.test',
    password: 'password123',
    name: 'Тимур',
    avatarUrl: '/assets/figma/dino_avatar.png',
    avoidNote: 'Без сувенирных статуэток',
    wishlist: [
      {
        title: 'Беспроводная зарядка 3-в-1',
        sizeNote: 'Чёрная',
        comment: 'Для телефона и наушников',
        link: 'https://kaspi.kz',
      },
      {
        title: 'Худи оверсайз',
        sizeNote: 'Размер L',
        comment: 'Тёмный цвет',
        link: '',
      },
    ],
  },
] as const;

/**
 * Idempotently creates the demo group ("Astana IT University", code AITU26)
 * with 4 ready-to-test participant accounts if it does not already exist.
 */
export function ensureDemoSeed(db: Db): { seeded: boolean; groupId: string } {
  const existingGroup = db
    .prepare('SELECT id FROM groups WHERE invite_code = ?')
    .get(DEMO_INVITE_CODE) as { id: string } | undefined;

  if (existingGroup) {
    return { seeded: false, groupId: existingGroup.id };
  }

  const now = new Date().toISOString();
  const groupId = 'demo-group-aitu';

  // демо-вишлисты сразу открываем для демо-группы, чтобы жюри не настраивало это вручную
  const sharedItems: string[] = [];

  db.exec('BEGIN');
  try {
    for (const acc of DEMO_ACCOUNTS) {
      const existingUser = db
        .prepare('SELECT id FROM users WHERE email = ? OR id = ?')
        .get(acc.email, acc.id) as { id: string } | undefined;

      if (!existingUser) {
        db.prepare(
          `INSERT INTO users (id, telegram_id, email, password_hash, name, avatar_url, avoid_note, is_onboarded, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`,
        ).run(
          acc.id,
          acc.telegramId,
          acc.email,
          hashPassword(acc.password),
          acc.name,
          acc.avatarUrl,
          acc.avoidNote,
          now,
        );

        for (const item of acc.wishlist) {
          const itemId = crypto.randomUUID();
          sharedItems.push(itemId);
          db.prepare(
            `INSERT INTO wishlist_items (id, user_id, title, comment, link, size_note, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
          ).run(
            itemId,
            acc.id,
            item.title,
            item.comment,
            item.link,
            item.sizeNote,
            now,
          );
        }
      }
    }

    db.prepare(
      `INSERT INTO groups (id, name, cover_url, budget, currency, draw_date, gift_date, invite_code, organizer_id, auto_draw, status, created_at)
       VALUES (?, ?, '/assets/figma/card_cover.png', 5000, '₸', ?, ?, ?, ?, 0, 'open', ?)`,
    ).run(
      groupId,
      'Astana IT University',
      '2026-12-23T12:00:00.000Z',
      '2026-12-31T18:00:00.000Z',
      DEMO_INVITE_CODE,
      DEMO_ACCOUNTS[0].id,
      now,
    );

    for (const [idx, acc] of DEMO_ACCOUNTS.entries()) {
      db.prepare(
        `INSERT OR IGNORE INTO group_members (group_id, user_id, role, joined_at)
         VALUES (?, ?, ?, ?)`,
      ).run(groupId, acc.id, idx === 0 ? 'organizer' : 'member', now);
    }

    for (const itemId of sharedItems) {
      db.prepare('INSERT INTO group_wishlist_items (group_id, item_id, added_at) VALUES (?, ?, ?)').run(
        groupId,
        itemId,
        now,
      );
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return { seeded: true, groupId };
}
