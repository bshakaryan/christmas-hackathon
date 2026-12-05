import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
export function hashPassword(password) {
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(password, salt, 64).toString('hex');
    return `${salt}:${derived}`;
}
export function verifyPassword(password, stored) {
    const [salt, keyHex] = stored.split(':');
    if (!salt || !keyHex)
        return false;
    const keyBuf = Buffer.from(keyHex, 'hex');
    const derivedBuf = crypto.scryptSync(password, salt, 64);
    if (keyBuf.length !== derivedBuf.length)
        return false;
    return crypto.timingSafeEqual(keyBuf, derivedBuf);
}
/**
 * Verifies Telegram WebApp initData per official HMAC-SHA256 specification.
 */
export function verifyTelegramInitData(initData, botToken, maxAgeSeconds = 86400) {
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
    const entries = [];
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
        const user = JSON.parse(userRaw);
        if (!user || typeof user.id !== 'number') {
            return { valid: false, reason: 'Invalid user payload' };
        }
        return {
            valid: true,
            user,
            startParam: params.get('start_param') ?? undefined,
        };
    }
    catch {
        return { valid: false, reason: 'Malformed user JSON' };
    }
}
export function signAuthToken(userId, secret) {
    return jwt.sign({ userId }, secret, { expiresIn: '14d' });
}
export function verifyAuthToken(token, secret) {
    try {
        const decoded = jwt.verify(token, secret);
        if (decoded && typeof decoded.userId === 'string') {
            return decoded;
        }
        return null;
    }
    catch {
        return null;
    }
}
export function createAuthMiddleware(db, jwtSecret) {
    return function requireAuth(req, res, next) {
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
            .get(payload.userId);
        if (!user || user.is_deleted === 1) {
            res.status(401).json({ error: 'Аккаунт не найден или удалён' });
            return;
        }
        req.userId = user.id;
        next();
    };
}
