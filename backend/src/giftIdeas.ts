import type { Express, RequestHandler } from 'express';
import type { Db } from './db.js';
import { z } from 'zod';
import type { AuthedRequest } from './auth.js';

// Elf AI — подсказка подарка для Санты. Работает с любым OpenAI-совместимым API
// (OpenAI, OpenRouter, локальный vLLM и т.д.), ключ берётся из переменных окружения.

export interface AiConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
}

export function aiConfigFromEnv(env: NodeJS.ProcessEnv): AiConfig | undefined {
  if (!env.AI_API_KEY) return undefined;
  return {
    apiKey: env.AI_API_KEY,
    baseUrl: (env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, ''),
    model: env.AI_MODEL || 'gpt-4o-mini',
  };
}

const ideaSchema = z.object({
  title: z.string().min(1).max(120),
  price: z.string().max(60).optional().default(''),
  why: z.string().max(400).optional().default(''),
});

const LANGUAGES: Record<string, string> = { ru: 'Russian', en: 'English', kk: 'Kazakh' };

export function registerGiftIdeaRoutes(
  app: Express,
  db: Db,
  requireAuth: RequestHandler,
  ai: AiConfig | undefined,
) {
  app.post('/api/groups/:id/gift-ideas', requireAuth, async (req: AuthedRequest, res) => {
    if (!ai) {
      res.status(503).json({ error: 'Elf AI пока не подключён: администратор не указал AI_API_KEY' });
      return;
    }

    const groupId = String(req.params.id);
    const body = z
      .object({ interests: z.string().max(500).optional(), lang: z.string().optional() })
      .safeParse(req.body ?? {});
    const interests = body.success ? body.data.interests?.trim() || '' : '';
    const lang = LANGUAGES[(body.success && body.data.lang) || 'ru'] ?? 'Russian';

    const assignment = db
      .prepare(
        `SELECT a.receiver_id, g.budget, g.currency,
                COALESCE(gm.avoid_note, u.avoid_note) as avoid
         FROM assignments a
         JOIN groups g ON g.id = a.group_id
         JOIN users u ON u.id = a.receiver_id
         LEFT JOIN group_members gm ON gm.group_id = a.group_id AND gm.user_id = a.receiver_id
         WHERE a.group_id = ? AND a.giver_id = ?`,
      )
      .get(groupId, req.userId!) as
      | { receiver_id: string; budget: number; currency: string; avoid: string }
      | undefined;

    if (!assignment) {
      res.status(404).json({ error: 'Подсказки доступны после жеребьёвки' });
      return;
    }

    // В модель уходит только то, что Санта и так видит: открытый для группы вишлист,
    // «что не дарить» и бюджет. Имя получателя не передаём.
    const wishes = db
      .prepare(
        `SELECT w.title, w.size_note, w.comment FROM wishlist_items w
         JOIN group_wishlist_items gwi ON gwi.item_id = w.id AND gwi.group_id = ?
         WHERE w.user_id = ?`,
      )
      .all(groupId, assignment.receiver_id) as Array<{ title: string; size_note: string; comment: string }>;

    const wishText = wishes.length
      ? wishes.map((w) => `- ${[w.title, w.size_note, w.comment].filter(Boolean).join('; ')}`).join('\n')
      : '(вишлист пуст)';

    const prompt = [
      `Budget: ${assignment.budget} ${assignment.currency}`,
      `Wishlist:\n${wishText}`,
      `Do NOT gift: ${assignment.avoid || 'no restrictions'}`,
      interests ? `What the Santa knows about the person: ${interests}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20_000);

    try {
      const response = await fetch(`${ai.baseUrl}/chat/completions`, {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ai.apiKey}` },
        body: JSON.stringify({
          model: ai.model,
          temperature: 0.8,
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'system',
              content:
                `You help a Secret Santa pick a New Year gift. Suggest 3-5 concrete gift ideas that fit the budget ` +
                `and never contradict the "do not gift" list. Prices are rough estimates in the given currency, ` +
                `do not invent shop names or links. Answer in ${lang}. ` +
                `Return JSON: {"ideas":[{"title":"...","price":"...","why":"one sentence"}]}`,
            },
            { role: 'user', content: prompt },
          ],
        }),
      });

      if (!response.ok) {
        console.warn('[Elf AI] provider error', response.status);
        res.status(502).json({ error: 'Эльф сейчас занят, попробуйте чуть позже' });
        return;
      }

      const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
      const content = data.choices?.[0]?.message?.content ?? '{}';
      const parsed = z.object({ ideas: z.array(ideaSchema) }).safeParse(JSON.parse(content));
      if (!parsed.success || parsed.data.ideas.length === 0) {
        res.status(502).json({ error: 'Эльф ответил что-то непонятное, попробуйте ещё раз' });
        return;
      }
      res.json({ ideas: parsed.data.ideas.slice(0, 5) });
    } catch (err) {
      console.warn('[Elf AI] request failed:', (err as Error).message);
      res.status(502).json({ error: 'Не удалось связаться с Elf AI' });
    } finally {
      clearTimeout(timer);
    }
  });
}
