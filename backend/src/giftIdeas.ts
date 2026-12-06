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

type LangCode = 'ru' | 'en' | 'kk';

const LANGUAGES: Record<LangCode, string> = { ru: 'Russian', en: 'English', kk: 'Kazakh' };

interface IdeaTemplate {
  keywords: string[];
  avoidKeywords: string[];
  ideas: Record<LangCode, Array<{ title: string; why: string; ratio: number }>>;
}

const CURATED_CATALOG: IdeaTemplate[] = [
  {
    keywords: ['кофе', 'чай', 'coffee', 'tea', 'латте', 'матча', 'шәй'],
    avoidKeywords: ['кофе', 'coffee', 'кофеин', 'caffeine', 'сладк', 'sweet'],
    ideas: {
      ru: [
        { title: 'Термокружка с двойными стенками', why: 'Держит напиток горячим в дороге и на учёбе.', ratio: 0.7 },
        { title: 'Набор спешелти-кофе или листового чая', why: 'Уютный зимний подарок, который точно не запылится.', ratio: 0.6 },
      ],
      en: [
        { title: 'Double-wall insulated travel mug', why: 'Keeps coffee or tea hot during busy mornings.', ratio: 0.7 },
        { title: 'Specialty coffee beans or loose-leaf tea set', why: 'A cozy seasonal treat that fits daily rituals.', ratio: 0.6 },
      ],
      kk: [
        { title: 'Қос қабырғалы термокружка', why: 'Жолда және сабақта сусынды жылы сақтайды.', ratio: 0.7 },
        { title: 'Арнайы кофе немесе жапырақты шай жинағы', why: 'Қысқы кештерге жайлы әрі пайдалы сыйлық.', ratio: 0.6 },
      ],
    },
  },
  {
    keywords: ['книг', 'чит', 'book', 'read', 'кітап', 'комикс', 'манга'],
    avoidKeywords: ['книг', 'book', 'кітап'],
    ideas: {
      ru: [
        { title: 'Книга по интересам + металлическая закладка', why: 'Универсальный подарок с тёплым личным штрихом.', ratio: 0.75 },
        { title: 'Лампа-прищепка для чтения в темноте', why: 'Удобно читать перед сном, не мешая другим.', ratio: 0.6 },
      ],
      en: [
        { title: 'Paperback bestseller + metal bookmark', why: 'Thoughtful reading gift with a personal touch.', ratio: 0.75 },
        { title: 'Clip-on warm LED reading light', why: 'Great for cozy late-night reading sessions.', ratio: 0.6 },
      ],
      kk: [
        { title: 'Қызықты кітап + металл бетбелгі', why: 'Ойластырылған әрі жылы естелік сыйлық.', ratio: 0.75 },
        { title: 'Оқуға арналған жылы жарықты қыстырғыш шам', why: 'Кешке көзді шаршатпай оқуға өте ыңғайлы.', ratio: 0.6 },
      ],
    },
  },
  {
    keywords: ['игр', 'пк', 'гейм', 'tech', 'game', 'gaming', 'гаджет', 'код', 'программ'],
    avoidKeywords: ['техник', 'гаджет', 'electronics'],
    ideas: {
      ru: [
        { title: 'Большой коврик для рабочего стола', why: 'Обновляет рабочее место и выглядит аккуратно.', ratio: 0.65 },
        { title: 'Магнитный органайзер для кабелей или подставка для наушников', why: 'Наводит порядок на столе за пару секунд.', ratio: 0.75 },
      ],
      en: [
        { title: 'Minimalist oversized desk mat', why: 'Instantly upgrades a gaming or study desk.', ratio: 0.65 },
        { title: 'Aluminum headset stand or cable organizer', why: 'Keeps desk gear neat and within reach.', ratio: 0.75 },
      ],
      kk: [
        { title: 'Үстелге арналған үлкен минималистік төсеніш', why: 'Жұмыс орнын сәнді әрі ыңғайлы етеді.', ratio: 0.65 },
        { title: 'Құлаққап тұғыры немесе кабель органайзері', why: 'Үстелдегі тәртіпті сақтауға таптырмас зат.', ratio: 0.75 },
      ],
    },
  },
  {
    keywords: ['спорт', 'фитнес', 'бег', 'зал', 'sport', 'gym', 'run', 'йога'],
    avoidKeywords: ['спорт', 'sport'],
    ideas: {
      ru: [
        { title: 'Спортивная бутылка для воды (BPA-free)', why: 'Практично для тренировок, прогулок и офиса.', ratio: 0.55 },
        { title: 'Набор фитнес-резинок или ролик для восстановления', why: 'Компактный инвентарь, который всегда пригодится.', ratio: 0.75 },
      ],
      en: [
        { title: 'Leak-proof sports water bottle', why: 'Practical everyday essential for workouts and walks.', ratio: 0.55 },
        { title: 'Resistance bands set or massage roller', why: 'Compact recovery gear useful at home or the gym.', ratio: 0.75 },
      ],
      kk: [
        { title: 'Спорттық су бөтелкесі', why: 'Жаттығу мен серуендеуге күнделікті ыңғайлы.', ratio: 0.55 },
        { title: 'Фитнес-резеңке жинағы немесе массаж ролигі', why: 'Үйде де, залда да қолдануға ыңғайлы.', ratio: 0.75 },
      ],
    },
  },
  {
    keywords: ['дом', 'уют', 'свеч', 'плед', 'home', 'cozy', 'music', 'музык', 'арт', 'рис'],
    avoidKeywords: ['свеч', 'candle', 'парфюм', 'аромат', 'scent'],
    ideas: {
      ru: [
        { title: 'Мягкий флисовый плед в нейтральном оттенке', why: 'Создаёт новогодний уют без привязки к размеру одежды.', ratio: 0.85 },
        { title: 'Беспроводной мини-ночник или гирлянда-штора', why: 'Добавляет тёплый атмосферный свет в комнату.', ratio: 0.7 },
      ],
      en: [
        { title: 'Soft neutral throw blanket', why: 'Creates instant winter coziness without worrying about sizing.', ratio: 0.85 },
        { title: 'Warm ambient night lamp or fairy lights', why: 'Brings soft festive warmth to any room.', ratio: 0.7 },
      ],
      kk: [
        { title: 'Жұмсақ жылы жамылғы (плед)', why: 'Өлшем таңдауды қажет етпейтін жайлы қысқы сыйлық.', ratio: 0.85 },
        { title: 'Жылы жарықты шағын түнгі шам', why: 'Бөлмеге ерекше мерекелік атмосфера сыйлайды.', ratio: 0.7 },
      ],
    },
  },
];

const GENERAL_IDEAS: Record<LangCode, Array<{ title: string; why: string; ratio: number; tags: string[] }>> = {
  ru: [
    { title: 'Тёплый шерстяной шарф или уютный плед', why: 'Зимний подарок без риска ошибиться с размером.', ratio: 0.85, tags: ['одежд', 'шерст'] },
    { title: 'Компактный внешний аккумулятор (Power Bank)', why: 'Всегда выручает в дороге и учёбе.', ratio: 0.9, tags: ['техник', 'гаджет'] },
    { title: 'Стильный термос или кружка с крышкой', why: 'Пригодится каждый день зимой на прогулке и на работе.', ratio: 0.65, tags: ['посуд'] },
    { title: 'Настольная карточная игра для компании', why: 'Дарит эмоции и отлично подходит для праздников.', ratio: 0.7, tags: ['игр'] },
    { title: 'Красивый ежедневник + хорошая гелевая ручка', why: 'Приятный аксессуар для планов на новый год.', ratio: 0.5, tags: ['канцел'] },
  ],
  en: [
    { title: 'Cozy winter scarf or soft throw blanket', why: 'Warm seasonal gift with zero sizing guesswork.', ratio: 0.85, tags: ['cloth', 'wool'] },
    { title: 'Slim portable power bank', why: 'Everyday lifesaver on the go, at work, or on campus.', ratio: 0.9, tags: ['tech'] },
    { title: 'Insulated tumbler with lid', why: 'Useful all winter long for warm drinks anywhere.', ratio: 0.65, tags: ['mug'] },
    { title: 'Compact party card game', why: 'Fun gift to enjoy right away during holiday gatherings.', ratio: 0.7, tags: ['game'] },
    { title: 'Minimalist hardcover notebook & pen set', why: 'Clean everyday companion for New Year goals.', ratio: 0.5, tags: ['stationery'] },
  ],
  kk: [
    { title: 'Жылы қысқы шарф немесе жұмсақ плед', why: 'Өлшемнен қателесу қаупі жоқ жайлы сыйлық.', ratio: 0.85, tags: ['киім'] },
    { title: 'Ықшам сыртқы аккумулятор (Power Bank)', why: 'Жолда, оқуда және жұмыста әрдайым қажет.', ratio: 0.9, tags: ['техник'] },
    { title: 'Қақпағы бар сәнді термокружка', why: 'Қыста ыстық сусын үшін күнделікті таптырмас зат.', ratio: 0.65, tags: ['ыдыс'] },
    { title: 'Достармен ойнайтын үстел карта ойыны', why: 'Мерекеде көңілді уақыт өткізуге тамаша себеп.', ratio: 0.7, tags: ['ойын'] },
    { title: 'Сәнді күнделік пен сапалы қалам жинағы', why: 'Жаңа жылдық жоспарлар үшін әдемі сыйлық.', ratio: 0.5, tags: ['кеңсе'] },
  ],
};

function formatEstPrice(budget: number, currency: string, ratio: number): string {
  if (!budget || budget <= 0) return `0 ${currency}`;
  const raw = Math.max(1, Math.round(budget * ratio));
  const step = budget >= 5000 ? 500 : budget >= 500 ? 100 : 1;
  const rounded = Math.max(step, Math.round(raw / step) * step);
  return `~${rounded.toLocaleString('en-US')} ${currency}`;
}

function buildFallbackIdeas(params: {
  budget: number;
  currency: string;
  wishes: Array<{ title: string; size_note: string; comment: string }>;
  avoid: string;
  interests: string;
  lang: LangCode;
}) {
  const { budget, currency, wishes, avoid, interests, lang } = params;
  const avoidLower = avoid.toLowerCase();
  const contextText = `${interests} ${wishes.map((w) => `${w.title} ${w.size_note} ${w.comment}`).join(' ')}`.toLowerCase();

  const picked: Array<{ title: string; price: string; why: string }> = [];

  if (wishes.length > 0) {
    const firstWish = wishes[0];
    const wishLabel = firstWish.title.trim();
    picked.push({
      title:
        lang === 'en'
          ? `Gift inspired by “${wishLabel}”`
          : lang === 'kk'
            ? `«${wishLabel}» тілегіне сай сыйлық`
            : `Подарок по вишлисту: «${wishLabel}»`,
      price: formatEstPrice(budget, currency, 0.9),
      why:
        lang === 'en'
          ? 'Directly matches an item your recipient added to this group wishlist.'
          : lang === 'kk'
            ? 'Алушы осы топтың тілектер тізіміне қосқан нұсқасына дәл сәйкес келеді.'
            : 'Точно совпадает с тем, что получатель добавил в вишлист группы.',
    });
  }

  for (const cat of CURATED_CATALOG) {
    const blocked = cat.avoidKeywords.some((kw) => avoidLower.includes(kw));
    if (blocked) continue;
    const matched = cat.keywords.some((kw) => contextText.includes(kw));
    if (matched) {
      for (const item of cat.ideas[lang]) {
        if (!picked.some((p) => p.title === item.title)) {
          picked.push({
            title: item.title,
            price: formatEstPrice(budget, currency, item.ratio),
            why: item.why,
          });
        }
      }
    }
  }

  for (const gen of GENERAL_IDEAS[lang]) {
    if (picked.length >= 4) break;
    const blocked = gen.tags.some((t) => avoidLower.includes(t));
    if (blocked || picked.some((p) => p.title === gen.title)) continue;
    picked.push({
      title: gen.title,
      price: formatEstPrice(budget, currency, gen.ratio),
      why: gen.why,
    });
  }

  return picked.slice(0, 4);
}

export function registerGiftIdeaRoutes(
  app: Express,
  db: Db,
  requireAuth: RequestHandler,
  ai: AiConfig | undefined,
) {
  app.post('/api/groups/:id/gift-ideas', requireAuth, async (req: AuthedRequest, res) => {
    const groupId = String(req.params.id);
    const body = z
      .object({ interests: z.string().max(500).optional(), lang: z.string().optional() })
      .safeParse(req.body ?? {});
    const interests = body.success ? body.data.interests?.trim() || '' : '';
    const langRaw = (body.success && body.data.lang) || 'ru';
    const langCode: LangCode = langRaw === 'en' || langRaw === 'kk' ? langRaw : 'ru';
    const lang = LANGUAGES[langCode];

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

    if (!ai) {
      res.json({
        ideas: buildFallbackIdeas({
          budget: assignment.budget,
          currency: assignment.currency,
          wishes,
          avoid: assignment.avoid || '',
          interests,
          lang: langCode,
        }),
      });
      return;
    }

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
        res.json({
          ideas: buildFallbackIdeas({
            budget: assignment.budget,
            currency: assignment.currency,
            wishes,
            avoid: assignment.avoid || '',
            interests,
            lang: langCode,
          }),
        });
        return;
      }

      const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
      const content = data.choices?.[0]?.message?.content ?? '{}';
      const parsed = z.object({ ideas: z.array(ideaSchema) }).safeParse(JSON.parse(content));
      if (!parsed.success || parsed.data.ideas.length === 0) {
        res.json({
          ideas: buildFallbackIdeas({
            budget: assignment.budget,
            currency: assignment.currency,
            wishes,
            avoid: assignment.avoid || '',
            interests,
            lang: langCode,
          }),
        });
        return;
      }
      res.json({ ideas: parsed.data.ideas.slice(0, 5) });
    } catch (err) {
      console.warn('[Elf AI] request failed:', (err as Error).message);
      res.json({
        ideas: buildFallbackIdeas({
          budget: assignment.budget,
          currency: assignment.currency,
          wishes,
          avoid: assignment.avoid || '',
          interests,
          lang: langCode,
        }),
      });
    } finally {
      clearTimeout(timer);
    }
  });
}
