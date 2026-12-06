import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { EventEmitter } from 'node:events';
import type { Express } from 'express';
import { createDatabase } from '../src/db.js';
import { createApp, type AppConfig } from '../src/app.js';
import type { NotificationService } from '../src/telegramBot.js';

export async function invokeApp(
  app: Express,
  urlPath: string,
  options: { method?: string; body?: string; token?: string; headers?: Record<string, string> } = {},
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
      ...(options.headers || {}),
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
      this.emit('finish');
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

export function createTestHarness(extra: Partial<AppConfig> = {}) {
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
    allowDevAuth: true,
    ...extra,
  });

  return { app, db, notifications };
}

export async function registerUsers(app: Express, names: string[], idBase = 1000) {
  const users: Array<{ id: string; token: string; name: string }> = [];
  for (const [idx, name] of names.entries()) {
    const reg = await invokeApp(app, '/api/auth/telegram', {
      method: 'POST',
      body: JSON.stringify({ devUser: { telegramId: String(idBase + idx), name, username: name.toLowerCase() } }),
    });
    users.push({ id: (reg.json.user as { id: string }).id, token: reg.json.token as string, name });
  }
  return users;
}
