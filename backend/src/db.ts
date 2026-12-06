import Database from 'libsql';
import fs from 'node:fs';
import path from 'node:path';

export type Db = Database.Database;

export interface RemoteSync {
  url: string;
  authToken: string;
}

// Без remote — обычный локальный файл SQLite (разработка, тесты).
// С remote — embedded replica Turso: чтение из локального файла, запись уходит
// в облако. Бесплатный Render стирает диск при деплое, а данные остаются в Turso
// и заново скачиваются при старте.
export function createDatabase(dbPath: string, remote?: RemoteSync): Db {
  if (dbPath !== ':memory:') {
    const dir = path.dirname(path.resolve(dbPath));
    fs.mkdirSync(dir, { recursive: true });
  }

  let db: Db;
  if (remote) {
    const options = { syncUrl: remote.url, authToken: remote.authToken };
    db = new Database(dbPath, options as Database.Options);
    try {
      db.sync();
    } catch (err) {
      throw new Error(`Не удалось синхронизироваться с Turso (${remote.url}): ${(err as Error).message}`);
    }
  } else {
    db = new Database(dbPath);
    db.exec('PRAGMA journal_mode = WAL;');
  }
  try {
    db.exec('PRAGMA foreign_keys = ON;');
  } catch (err) {
    // на реплике Turso прагма может не примениться — каскады всё равно делаем руками (cleanup.ts)
    console.warn('[db] foreign_keys:', (err as Error).message);
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      telegram_id TEXT UNIQUE,
      username TEXT,
      email TEXT UNIQUE,
      phone TEXT UNIQUE,
      password_hash TEXT,
      name TEXT NOT NULL,
      avatar_url TEXT NOT NULL DEFAULT '/assets/figma/dino_avatar.png',
      avoid_note TEXT NOT NULL DEFAULT '',
      is_onboarded INTEGER NOT NULL DEFAULT 0,
      is_deleted INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS groups (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      cover_url TEXT NOT NULL DEFAULT '/assets/figma/card_cover.png',
      budget INTEGER NOT NULL DEFAULT 5000,
      currency TEXT NOT NULL DEFAULT '₸',
      draw_date TEXT NOT NULL,
      gift_date TEXT NOT NULL,
      invite_code TEXT UNIQUE NOT NULL,
      organizer_id TEXT NOT NULL,
      auto_draw INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'open',
      reminder_sent INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (organizer_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS group_members (
      group_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'member',
      joined_at TEXT NOT NULL,
      PRIMARY KEY (group_id, user_id),
      FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS exclusions (
      id TEXT PRIMARY KEY,
      group_id TEXT NOT NULL,
      user_a_id TEXT NOT NULL,
      user_b_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE,
      FOREIGN KEY (user_a_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (user_b_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS wishlist_items (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      comment TEXT NOT NULL DEFAULT '',
      link TEXT NOT NULL DEFAULT '',
      size_note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS assignments (
      id TEXT PRIMARY KEY,
      group_id TEXT NOT NULL,
      giver_id TEXT NOT NULL,
      receiver_id TEXT NOT NULL,
      bought_at TEXT,
      received_at TEXT,
      thank_you_text TEXT,
      thank_you_photo TEXT,
      created_at TEXT NOT NULL,
      UNIQUE (group_id, giver_id),
      UNIQUE (group_id, receiver_id),
      FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE,
      FOREIGN KEY (giver_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (receiver_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS anonymous_messages (
      id TEXT PRIMARY KEY,
      assignment_id TEXT NOT NULL,
      group_id TEXT NOT NULL,
      sender_id TEXT NOT NULL,
      text TEXT NOT NULL,
      created_at TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (assignment_id) REFERENCES assignments(id) ON DELETE CASCADE,
      FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE,
      FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      group_id TEXT,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_group_members_user ON group_members(user_id);
    CREATE INDEX IF NOT EXISTS idx_wishlist_user ON wishlist_items(user_id);
    CREATE INDEX IF NOT EXISTS idx_messages_assignment ON anonymous_messages(assignment_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at);
  `);

  migrate(db);
  return db;
}

// Всё ниже добавлялось уже после первого деплоя, поэтому только
// CREATE IF NOT EXISTS / ADD COLUMN — существующие данные не трогаем.
function migrate(db: Db) {
  addColumn(db, 'wishlist_items', 'image_url', "TEXT NOT NULL DEFAULT ''");
  addColumn(db, 'wishlist_items', 'price', "TEXT NOT NULL DEFAULT ''");
  addColumn(db, 'group_members', 'avoid_note', 'TEXT');
  addColumn(db, 'assignments', 'santa_letter', 'TEXT');
  addColumn(db, 'assignments', 'gift_title', 'TEXT');
  addColumn(db, 'users', 'character', 'TEXT');

  db.exec(`
    -- какие позиции личного вишлиста видны в конкретной группе
    CREATE TABLE IF NOT EXISTS group_wishlist_items (
      group_id TEXT NOT NULL,
      item_id TEXT NOT NULL,
      added_at TEXT NOT NULL,
      PRIMARY KEY (group_id, item_id),
      FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE,
      FOREIGN KEY (item_id) REFERENCES wishlist_items(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS santa_facts (
      group_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      fact1 TEXT NOT NULL DEFAULT '',
      fact2 TEXT NOT NULL DEFAULT '',
      fact3 TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL,
      PRIMARY KEY (group_id, user_id),
      FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    -- прогресс игры «угадай Санту» у получателя
    CREATE TABLE IF NOT EXISTS santa_guesses (
      group_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      guesses TEXT NOT NULL DEFAULT '[]',
      solved INTEGER NOT NULL DEFAULT 0,
      finished_at TEXT,
      PRIMARY KEY (group_id, user_id),
      FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS group_invites (
      id TEXT PRIMARY KEY,
      group_id TEXT NOT NULL,
      name TEXT NOT NULL,
      contact TEXT NOT NULL,
      joined_user_id TEXT,
      created_at TEXT NOT NULL,
      UNIQUE (group_id, contact),
      FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE,
      FOREIGN KEY (joined_user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS gift_pools (
      id TEXT PRIMARY KEY,
      group_id TEXT NOT NULL,
      created_by TEXT NOT NULL,
      title TEXT NOT NULL,
      target_amount INTEGER NOT NULL,
      hidden_from TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE,
      FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS pool_contributions (
      pool_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      amount INTEGER NOT NULL,
      paid INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (pool_id, user_id),
      FOREIGN KEY (pool_id) REFERENCES gift_pools(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_group_wishlist_item ON group_wishlist_items(item_id);
    CREATE INDEX IF NOT EXISTS idx_pools_group ON gift_pools(group_id);
  `);
}

function addColumn(db: Db, table: string, column: string, ddl: string) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!columns.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl}`);
  }
}
