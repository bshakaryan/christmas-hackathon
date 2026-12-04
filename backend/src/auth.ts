import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { Request, Response, NextFunction } from 'express';
import type { DatabaseSync } from 'node:sqlite';

export interface TelegramInitUser {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, keyHex] = stored.split(':');
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

/**
 * Verifies Telegram WebApp initData per official HMAC-SHA256 specification.
 */
export function verifyTelegramInitData(
  initData: string,
  botToken: string,
  maxAgeSeconds = 86400,
): { valid: true; user: TelegramInitUser; startParam?: string } | { valid: false; reason: string } {
  if (!initData || !botToken) {
    return { valid: false, reason: 'Missing initData or botToken' };
  }

  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) {
    return { valid: false, reason: 'Missing hash' };
  }

  const authDateRaw = params.get('auth_date');
  if (authDateRaw) {
    const authDate = Number(authDateRaw);
    const nowSec = Math.floor(Date.now() / 1000);
    if (!Number.isFinite(authDate) || nowSec - authDate > maxAgeSeconds) {
      return { valid: false, reason: 'initData expired' };
    }
  }

  const entries: string[] = [];
  params.forEach((value, key) => {
    if (key !== 'hash') {
      entries.push(`${key}=${value}`);
    }
  });
  entries.sort((a, b) => a.localeCompare(b));
  const dataCheckString = entries.join('\n');

  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const computedHash = crypto
    .createHmac('sha256', secretKey)
    .update(dataCheckString)
    .digest('hex');

  const a = Buffer.from(computedHash, 'hex');
  const b = Buffer.from(hash, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false, reason: 'Invalid initData signature' };
  }

  const userRaw = params.get('user');
  if (!userRaw) {
    return { valid: false, reason: 'Missing user payload' };
  }

  try {
    const user = JSON.parse(userRaw) as TelegramInitUser;
    if (!user || typeof user.id !== 'number') {
      return { valid: false, reason: 'Invalid user payload' };
    }
    return {
      valid: true,
      user,
      startParam: params.get('start_param') ?? undefined,
    };
  } catch {
    return { valid: false, reason: 'Malformed user JSON' };
  }
}

export interface AuthTokenPayload {
  userId: string;
}

export function signAuthToken(userId: string, secret: string): string {
  return jwt.sign({ userId } satisfies AuthTokenPayload, secret, { expiresIn: '14d' });
}

export function verifyAuthToken(token: string, secret: string): AuthTokenPayload | null {
  try {
    const decoded = jwt.verify(token, secret) as AuthTokenPayload;
    if (decoded && typeof decoded.userId === 'string') {
      return decoded;
    }
    return null;
  } catch {
    return null;
  }
}

export interface AuthedRequest extends Request {
  userId?: string;
}

export function createAuthMiddleware(db: DatabaseSync, jwtSecret: string) {
  return function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
    const header = req.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : null;
    if (!token) {
      res.status(401).json({ error: 'Требуется авторизация' });
      return;
    }
    const payload = verifyAuthToken(token, jwtSecret);
    if (!payload) {
      res.status(401).json({ error: 'Недействительный или истекший токен' });
      return;
    }
    const user = db
      .prepare('SELECT id, is_deleted FROM users WHERE id = ?')
      .get(payload.userId) as { id: string; is_deleted: number } | undefined;

    if (!user || user.is_deleted === 1) {
      res.status(401).json({ error: 'Аккаунт не найден или удалён' });
      return;
    }

    req.userId = user.id;
    next();
  };
}
