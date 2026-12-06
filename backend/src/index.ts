import path from 'node:path';
import express from 'express';
import fs from 'node:fs';
import { createDatabase } from './db.js';
import { createNotificationService } from './telegramBot.js';
import { createApp } from './app.js';
import { startScheduler } from './scheduler.js';
import { ensureDemoSeed } from './seed.js';
import { aiConfigFromEnv } from './giftIdeas.js';

const isProduction = process.env.NODE_ENV === 'production';

const PORT = Number(process.env.PORT || 3001);
const JWT_SECRET = process.env.JWT_SECRET || (isProduction ? '' : 'dev-secret-change-in-production');
if (!JWT_SECRET || (isProduction && JWT_SECRET.length < 32)) {
  console.error('JWT_SECRET не задан (или короче 32 символов). В production без него не стартуем.');
  process.exit(1);
}
const BOT_TOKEN = process.env.BOT_TOKEN || '';
const WEBAPP_URL =
  process.env.WEBAPP_URL || process.env.RENDER_EXTERNAL_URL || 'http://localhost:5173';

const backendRoot = path.resolve(import.meta.dirname, '..');
// Бесплатный Render стирает файлы при каждом деплое, поэтому в production
// база живёт в Turso (облачный SQLite), а локально лежит только её реплика.
const TURSO_URL = process.env.TURSO_DATABASE_URL || '';
const TURSO_TOKEN = process.env.TURSO_AUTH_TOKEN || '';
if (isProduction && (!TURSO_URL || !TURSO_TOKEN)) {
  console.error('В production нужны TURSO_DATABASE_URL и TURSO_AUTH_TOKEN, иначе данные пропадут после деплоя');
  process.exit(1);
}

// файл реплики Turso и обычная локальная база — разные файлы, их нельзя смешивать
const rawDbPath = process.env.DB_PATH || (TURSO_URL ? './data/turso-replica.db' : './data/secret-santa.db');
const DB_PATH =
  rawDbPath === ':memory:' || path.isAbsolute(rawDbPath)
    ? rawDbPath
    : path.resolve(backendRoot, rawDbPath);

// Тестовый вход без подписи Telegram: локально включён, в production только явно
const ALLOW_DEV_AUTH = isProduction
  ? process.env.ALLOW_DEV_AUTH === 'true'
  : process.env.ALLOW_DEV_AUTH !== 'false';
if (isProduction && ALLOW_DEV_AUTH) {
  console.warn('⚠️  ALLOW_DEV_AUTH=true в production — любой может войти под чужим Telegram ID');
}

const db = createDatabase(
  DB_PATH,
  TURSO_URL ? { url: TURSO_URL, authToken: TURSO_TOKEN } : undefined,
);
console.log(TURSO_URL ? `🗄  Turso replica: ${DB_PATH}` : `🗄  SQLite: ${DB_PATH}`);

const SEED_DEMO = process.env.SEED_DEMO ? process.env.SEED_DEMO === 'true' : !isProduction;
if (SEED_DEMO) {
  const seedInfo = ensureDemoSeed(db);
  if (seedInfo.seeded) {
    console.log('🎄 Seeded demo group "Astana IT University" (code: AITU26) with 4 accounts');
  }
}

const notifier = createNotificationService(db, BOT_TOKEN, WEBAPP_URL);
const app = createApp(db, notifier, {
  jwtSecret: JWT_SECRET,
  botToken: BOT_TOKEN || undefined,
  allowDevAuth: ALLOW_DEV_AUTH,
  allowEarlyReveal: process.env.ALLOW_EARLY_REVEAL === 'true',
  ai: aiConfigFromEnv(process.env),
  miniAppShortName: process.env.MINIAPP_SHORT_NAME || undefined,
});

// Serve built frontend in production regardless of working directory
const frontendCandidates = [
  path.resolve(backendRoot, '../frontend/dist'),
  path.resolve(process.cwd(), 'frontend/dist'),
  path.resolve(process.cwd(), '../frontend/dist'),
];
const frontendDist = frontendCandidates.find((p) => fs.existsSync(p));
if (frontendDist) {
  app.use(express.static(frontendDist));
  app.get('/{*splat}', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(frontendDist, 'index.html'));
  });
}

const stopScheduler = startScheduler(db, notifier);

const server = app.listen(PORT, () => {
  console.log(`🎅 Secret Santa API listening on http://localhost:${PORT}`);
});

async function shutdown() {
  stopScheduler();
  await notifier.stop();
  server.close(() => process.exit(0));
}

process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
