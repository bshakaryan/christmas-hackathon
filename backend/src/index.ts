import path from 'node:path';
import express from 'express';
import fs from 'node:fs';
import { createDatabase } from './db.js';
import { createNotificationService } from './telegramBot.js';
import { createApp } from './app.js';
import { startScheduler } from './scheduler.js';
import { ensureDemoSeed } from './seed.js';

const PORT = Number(process.env.PORT || 3001);
const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-in-production';
const BOT_TOKEN = process.env.BOT_TOKEN || '';
const WEBAPP_URL =
  process.env.WEBAPP_URL || process.env.RENDER_EXTERNAL_URL || 'http://localhost:5173';

const backendRoot = path.resolve(import.meta.dirname, '..');
const rawDbPath = process.env.DB_PATH || './data/secret-santa.db';
if (process.env.NODE_ENV === 'production') {
  if (!process.env.DB_PATH || !path.isAbsolute(process.env.DB_PATH)) {
    throw new Error('Production requires an absolute DB_PATH on persistent storage');
  }
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET === 'dev-secret-change-in-production') {
    throw new Error('Production requires JWT_SECRET');
  }
}
const DB_PATH =
  rawDbPath === ':memory:' || path.isAbsolute(rawDbPath)
    ? rawDbPath
    : path.resolve(backendRoot, rawDbPath);

const ALLOW_DEV_AUTH = process.env.NODE_ENV !== 'production' && process.env.ALLOW_DEV_AUTH !== 'false';

const db = createDatabase(DB_PATH);
if (process.env.NODE_ENV !== 'production' && process.env.SEED_DEMO !== 'false') {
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
