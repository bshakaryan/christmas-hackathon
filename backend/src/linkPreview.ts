import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import zlib from 'node:zlib';
import type { Express, RequestHandler } from 'express';
import { z } from 'zod';

// Подтягиваем название / фото / цену товара по ссылке (Open Graph + JSON-LD).
// Сервер ходит в интернет по ссылке пользователя, поэтому закрываем SSRF:
// только http(s), никаких внутренних адресов, свои редиректы, таймаут и лимит размера.

const MAX_BYTES = 1_000_000;
const TIMEOUT_MS = 6000;
const MAX_REDIRECTS = 3;

export function isPrivateAddress(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    );
  }
  const v6 = ip.toLowerCase();
  if (v6.startsWith('::ffff:')) return isPrivateAddress(v6.slice(7));
  return v6 === '::' || v6 === '::1' || v6.startsWith('fc') || v6.startsWith('fd') || v6.startsWith('fe80');
}

// lookup, который не даёт подключиться к приватному IP даже если DNS «перепривяжут»
// между проверкой и запросом — проверка идёт прямо в момент соединения.
export function safeLookup(
  hostname: string,
  options: dns.LookupOptions,
  callback: (err: Error | null, address: string | dns.LookupAddress[], family?: number) => void,
) {
  dns.lookup(hostname, { all: true }, (err, addresses) => {
    if (err) return callback(err, '');
    if (!addresses.length || addresses.some((a) => isPrivateAddress(a.address))) {
      return callback(new Error('blocked address'), '');
    }
    if (options.all) callback(null, addresses);
    else callback(null, addresses[0].address, addresses[0].family);
  });
}

export function checkUrl(raw: string): URL {
  const url = new URL(raw);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('bad protocol');
  if (url.username || url.password) throw new Error('credentials in url');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('blocked host');
  }
  if (net.isIP(host) && isPrivateAddress(host)) throw new Error('blocked address');
  return url;
}

function download(url: URL, redirectsLeft = MAX_REDIRECTS): Promise<{ html: string; finalUrl: URL }> {
  return new Promise((resolve, reject) => {
    const client = url.protocol === 'https:' ? https : http;
    const req = client.request(
      url,
      {
        method: 'GET',
        lookup: safeLookup as never,
        timeout: TIMEOUT_MS,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; SecretSantaBot/1.0)',
          Accept: 'text/html,application/xhtml+xml',
          'Accept-Language': 'ru,en;q=0.8',
          'Accept-Encoding': 'gzip, deflate, br',
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          if (redirectsLeft === 0) return reject(new Error('too many redirects'));
          try {
            const next = checkUrl(new URL(res.headers.location, url).toString());
            download(next, redirectsLeft - 1).then(resolve, reject);
          } catch (err) {
            reject(err);
          }
          return;
        }
        if (status >= 400) {
          res.resume();
          return reject(new Error(`status ${status}`));
        }
        const type = String(res.headers['content-type'] || '');
        if (type && !type.includes('html')) {
          res.resume();
          return reject(new Error('not html'));
        }

        const encoding = String(res.headers['content-encoding'] || '');
        const stream =
          encoding === 'gzip'
            ? res.pipe(zlib.createGunzip())
            : encoding === 'deflate'
              ? res.pipe(zlib.createInflate())
              : encoding === 'br'
                ? res.pipe(zlib.createBrotliDecompress())
                : res;

        const chunks: Buffer[] = [];
        let size = 0;
        stream.on('data', (chunk: Buffer) => {
          size += chunk.length;
          // для мета-тегов хватает начала страницы, остальное не качаем
          if (size > MAX_BYTES) {
            req.destroy();
            resolve({ html: Buffer.concat(chunks).toString('utf8'), finalUrl: url });
            return;
          }
          chunks.push(chunk);
        });
        stream.on('end', () => resolve({ html: Buffer.concat(chunks).toString('utf8'), finalUrl: url }));
        stream.on('error', reject);
      },
    );
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    req.end();
  });
}

function decodeEntities(text: string) {
  return text
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .trim();
}

function readMeta(html: string) {
  const meta = new Map<string, string>();
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const key = /(?:property|name|itemprop)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]?.toLowerCase();
    const content = /content\s*=\s*"([^"]*)"|content\s*=\s*'([^']*)'/i.exec(tag);
    if (key && content && !meta.has(key)) meta.set(key, decodeEntities(content[1] ?? content[2] ?? ''));
  }
  return meta;
}

interface JsonLdProduct {
  name?: string;
  image?: string | string[] | { url?: string };
  offers?: { price?: string | number; lowPrice?: string | number; priceCurrency?: string } | Array<{
    price?: string | number;
    priceCurrency?: string;
  }>;
}

function findProduct(node: unknown): JsonLdProduct | null {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findProduct(child);
      if (found) return found;
    }
    return null;
  }
  const obj = node as Record<string, unknown>;
  const type = obj['@type'];
  if (type === 'Product' || (Array.isArray(type) && type.includes('Product'))) return obj as JsonLdProduct;
  return findProduct(obj['@graph']);
}

function readJsonLd(html: string): JsonLdProduct | null {
  const blocks = html.match(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi) ?? [];
  for (const block of blocks) {
    const json = block.replace(/^<script[^>]*>/i, '').replace(/<\/script>$/i, '');
    try {
      const product = findProduct(JSON.parse(json));
      if (product) return product;
    } catch {
      // битый JSON-LD на сайтах — обычное дело
    }
  }
  return null;
}

export function extractProduct(html: string, pageUrl: URL) {
  const meta = readMeta(html);
  const product = readJsonLd(html);

  const offer = Array.isArray(product?.offers) ? product?.offers[0] : product?.offers;
  const rawImage = Array.isArray(product?.image)
    ? product?.image[0]
    : typeof product?.image === 'object'
      ? product?.image?.url
      : product?.image;

  const title =
    product?.name ||
    meta.get('og:title') ||
    meta.get('twitter:title') ||
    decodeEntities(/<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1] ?? '');

  const image = rawImage || meta.get('og:image') || meta.get('twitter:image') || '';

  const amount =
    offer?.price ??
    (offer as { lowPrice?: string | number } | undefined)?.lowPrice ??
    meta.get('product:price:amount') ??
    meta.get('og:price:amount') ??
    meta.get('price');
  const currency =
    offer?.priceCurrency || meta.get('product:price:currency') || meta.get('og:price:currency') || '';

  let imageUrl = '';
  if (image) {
    try {
      const resolved = new URL(image, pageUrl);
      if (resolved.protocol === 'https:' || resolved.protocol === 'http:') imageUrl = resolved.toString();
    } catch {
      imageUrl = '';
    }
  }

  return {
    title: String(title).slice(0, 160),
    imageUrl,
    price: amount !== undefined && amount !== '' ? `${amount} ${currency}`.trim() : '',
  };
}

export function registerLinkPreviewRoute(app: Express, requireAuth: RequestHandler) {
  app.post('/api/wishlist/preview-link', requireAuth, async (req, res) => {
    const parsed = z.object({ url: z.string().trim().min(4).max(1000) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Вставьте ссылку на товар' });
      return;
    }

    let url: URL;
    try {
      const raw = parsed.data.url;
      url = checkUrl(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    } catch {
      res.status(400).json({ error: 'Эту ссылку открыть нельзя' });
      return;
    }

    try {
      const { html, finalUrl } = await download(url);
      const product = extractProduct(html, finalUrl);
      if (!product.title && !product.imageUrl) {
        res.status(422).json({ error: 'Сайт не отдал данные о товаре — заполните вручную' });
        return;
      }
      res.json({ preview: product });
    } catch (err) {
      console.warn('[preview-link]', url.hostname, (err as Error).message);
      res.status(422).json({ error: 'Не получилось открыть страницу — заполните вручную' });
    }
  });
}
