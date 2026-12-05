import { createDatabase } from './db.js';
import { ensureDemoSeed, DEMO_ACCOUNTS, DEMO_INVITE_CODE } from './seed.js';

// С TURSO_DATABASE_URL / TURSO_AUTH_TOKEN сид попадёт прямо в облачную базу
const tursoUrl = process.env.TURSO_DATABASE_URL;
const dbPath = process.env.DB_PATH || (tursoUrl ? './data/turso-replica.db' : './data/secret-santa.db');
const db = createDatabase(
  dbPath,
  tursoUrl ? { url: tursoUrl, authToken: process.env.TURSO_AUTH_TOKEN || '' } : undefined,
);
const res = ensureDemoSeed(db);
const where = tursoUrl ? 'Turso' : dbPath;

console.log(
  res.seeded
    ? `✅ Created demo group (${DEMO_INVITE_CODE}) with ${DEMO_ACCOUNTS.length} accounts in ${where}`
    : `ℹ️ Demo group (${DEMO_INVITE_CODE}) already exists in ${where}`,
);
for (const acc of DEMO_ACCOUNTS) {
  console.log(`   - ${acc.name}: telegram id ${acc.telegramId}`);
}
