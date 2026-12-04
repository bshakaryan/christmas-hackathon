import { createDatabase } from './db.js';
import { ensureDemoSeed, DEMO_ACCOUNTS, DEMO_INVITE_CODE } from './seed.js';

const dbPath = process.env.DB_PATH || './data/secret-santa.db';
const db = createDatabase(dbPath);
const res = ensureDemoSeed(db);

console.log(
  res.seeded
    ? `✅ Created demo group (${DEMO_INVITE_CODE}) with ${DEMO_ACCOUNTS.length} accounts in ${dbPath}`
    : `ℹ️ Demo group (${DEMO_INVITE_CODE}) already exists in ${dbPath}`,
);
for (const acc of DEMO_ACCOUNTS) {
  console.log(`   - ${acc.name}: ${acc.email} / ${acc.password}`);
}
