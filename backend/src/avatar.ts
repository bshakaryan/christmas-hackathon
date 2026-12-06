import http from 'node:http';
import https from 'node:https';
import type { Express } from 'express';
import type { Db } from './db.js';
import { checkUrl, safeLookup } from './linkPreview.js';

const MAX_AVATAR_BYTES = 2_000_000;

// Финальная сцена рисует аватар Санты на canvas и пишет из него видео.
// Картинка с чужого домена (t.me/i/userpic/...) «испортит» canvas и запись упадёт,
// поэтому отдаём аватар со своего адреса.
export function registerAvatarRoute(app: Express, db: Db) {
  app.get('/api/users/:id/avatar', async (req, res) => {
    const row = db.prepare('SELECT avatar_url FROM users WHERE id = ?').get(String(req.params.id)) as
      | { avatar_url: string }
      | undefined;
    const avatar = row?.avatar_url || '/assets/figma/dino_avatar.png';

    if (avatar.startsWith('/')) {
      res.redirect(avatar);
      return;
    }

    const dataUrl = avatar.match(/^data:(image\/(?:png|jpeg|webp|gif));base64,(.+)$/);
    if (dataUrl) {
      res.set('Cache-Control', 'private, max-age=600').type(dataUrl[1]).send(Buffer.from(dataUrl[2], 'base64'));
      return;
    }

    try {
      const { type, body } = await fetchImage(avatar);
      res.set('Cache-Control', 'private, max-age=3600').type(type).send(body);
    } catch {
      res.redirect('/assets/figma/dino_avatar.png');
    }
  });
}

function fetchImage(raw: string): Promise<{ type: string; body: Buffer }> {
  return new Promise((resolve, reject) => {
    const url = checkUrl(raw);
    const lib = url.protocol === 'https:' ? https : http;
    const req = lib.get(url, { lookup: safeLookup, timeout: 5000 }, (resp) => {
      const type = String(resp.headers['content-type'] || '');
      if (resp.statusCode !== 200 || !type.startsWith('image/')) {
        resp.resume();
        reject(new Error(`bad response ${resp.statusCode} ${type}`));
        return;
      }
      const chunks: Buffer[] = [];
      let size = 0;
      resp.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > MAX_AVATAR_BYTES) {
          req.destroy(new Error('too large'));
          return;
        }
        chunks.push(chunk);
      });
      resp.on('end', () => resolve({ type, body: Buffer.concat(chunks) }));
      resp.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });
}
