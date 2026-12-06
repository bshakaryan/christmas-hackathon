import { Bot, InlineKeyboard } from 'grammy';
import type { Db } from './db.js';
import crypto from 'node:crypto';

export interface NotificationService {
  notifyUser(params: {
    userId: string;
    groupId?: string;
    type: 'draw' | 'message' | 'reminder' | 'reveal' | 'system';
    title: string;
    body: string;
  }): Promise<void>;
  stop(): Promise<void>;
  // имя бота узнаём у Telegram, чтобы не зашивать его в код
  botUsername?(): string | null;
  prepareInviteMessage?(params: {
    telegramId: string;
    groupId: string;
    groupName: string;
    inviteCode: string;
    budget: number;
    currency: string;
    drawDate: string;
    giftDate: string;
    miniAppShortName?: string;
  }): Promise<string | null>;
}

const STATUS_LABEL: Record<string, string> = {
  open: '📝 идёт сбор участников',
  drawn: '🎲 жеребьёвка прошла',
  revealed: '🎁 подарки вручены',
};

// Текст, который человек видит в пустом чате ещё до нажатия «Старт»
const BOT_DESCRIPTION =
  '🎅 Тайный Санта для друзей, семьи и команды — прямо в Telegram.\n\n' +
  '• создай группу и позови всех ссылкой\n' +
  '• заполни вишлист — Санта будет знать, что дарить\n' +
  '• жеребьёвка честная: пару видит только даритель\n' +
  '• анонимный чат с получателем\n' +
  '• в день вручения — игра «Угадай Санту»\n\n' +
  'Нажми «Старт», регистрация не нужна.';

const WELCOME =
  '🎄 <b>Привет! Это Тайный Санта.</b>\n\n' +
  'Регистрироваться не нужно — вход через Telegram.\n\n' +
  '<b>Как это работает</b>\n' +
  '1. Создай группу: название, бюджет и даты\n' +
  '2. Отправь ссылку-приглашение друзьям\n' +
  '3. Каждый заполняет вишлист\n' +
  '4. Жеребьёвка — и ты видишь только своего получателя\n' +
  '5. Покупаешь подарок, пишешь ему анонимно, а в день вручения он угадывает, кто его Санта\n\n' +
  'Я буду присылать сюда уведомления: о жеребьёвке, новых сообщениях и дне вручения.';

function escapeHtml(text: string) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function formatDate(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', timeZone: 'Asia/Almaty' });
}

export function createNotificationService(
  db: Db,
  botToken?: string,
  webAppUrl?: string,
): NotificationService {
  let bot: Bot | null = null;
  let knownUsername: string | null = process.env.BOT_USERNAME?.trim() || null;
  const canOpenApp = Boolean(webAppUrl && webAppUrl.startsWith('https://'));

  // кнопка, которая открывает Mini App сразу на нужном экране
  function appButton(text: string, startParam?: string) {
    if (!canOpenApp) return undefined;
    const base = webAppUrl!.replace(/\/$/, '');
    const url = startParam ? `${base}?tgWebAppStartParam=${encodeURIComponent(startParam)}` : base;
    return new InlineKeyboard().webApp(text, url);
  }

  function findUserByTelegram(telegramId: number) {
    return db
      .prepare('SELECT id FROM users WHERE telegram_id = ? AND is_deleted = 0')
      .get(String(telegramId)) as { id: string } | undefined;
  }

  if (botToken && botToken.trim().length > 0) {
    try {
      bot = new Bot(botToken.trim());

      bot.command('start', async (ctx) => {
        const payload = ctx.match?.trim() ?? '';
        const joinCode = payload.match(/^join_([A-Za-z0-9]{4,12})$/i)?.[1]?.toUpperCase();

        if (joinCode) {
          const group = db
            .prepare(
              `SELECT g.name, g.budget, g.currency, g.draw_date, g.gift_date, g.status,
                      (SELECT COUNT(*) FROM group_members gm WHERE gm.group_id = g.id) AS members
               FROM groups g WHERE g.invite_code = ?`,
            )
            .get(joinCode) as
            | { name: string; budget: number; currency: string; draw_date: string; gift_date: string; status: string; members: number }
            | undefined;

          if (group && group.status === 'open') {
            await ctx.reply(
              `🎁 <b>Тебя зовут в Тайного Санту «${escapeHtml(group.name)}»</b>\n\n` +
                `👥 Уже участвуют: ${group.members}\n` +
                `💰 Бюджет подарка: ${group.budget} ${group.currency}\n` +
                `🎲 Жеребьёвка: ${formatDate(group.draw_date)}\n` +
                `🎄 Вручение: ${formatDate(group.gift_date)}\n\n` +
                'Нажми кнопку — откроется приложение, и ты сразу попадёшь в группу.',
              { parse_mode: 'HTML', reply_markup: appButton('✨ Вступить в группу', `join_${joinCode}`) },
            );
            return;
          }
          await ctx.reply(
            group
              ? '⛄ В эту группу уже нельзя вступить — жеребьёвка прошла. Попроси организатора создать новую.'
              : '⛄ Приглашение не найдено. Проверь ссылку или попроси организатора прислать новую.',
            { reply_markup: appButton('🎅 Открыть Тайного Санту') },
          );
          return;
        }

        await ctx.reply(WELCOME, {
          parse_mode: 'HTML',
          reply_markup: appButton('🎅 Открыть Тайного Санту'),
        });
      });

      bot.command('help', async (ctx) => {
        await ctx.reply(
          '<b>Команды</b>\n' +
            '/groups — мои группы и что в них происходит\n' +
            '/start — как это работает\n\n' +
            '<b>Частые вопросы</b>\n' +
            '• <i>Видит ли организатор пары?</i> Нет. Пару видит только даритель — даже через API.\n' +
            '• <i>Как не попасть на мужа или жену?</i> Организатор добавляет исключение перед жеребьёвкой.\n' +
            '• <i>Как удалить данные?</i> Профиль → Удалить аккаунт.',
          { parse_mode: 'HTML', reply_markup: appButton('🎅 Открыть приложение') },
        );
      });

      bot.command('groups', async (ctx) => {
        const user = ctx.from ? findUserByTelegram(ctx.from.id) : undefined;
        if (!user) {
          await ctx.reply('Ты ещё не открывал приложение. Нажми кнопку — аккаунт создастся сам.', {
            reply_markup: appButton('🎅 Открыть Тайного Санту'),
          });
          return;
        }

        const groups = db
          .prepare(
            `SELECT g.id, g.name, g.status, g.gift_date, gm.role,
                    (SELECT COUNT(*) FROM group_members x WHERE x.group_id = g.id) AS members,
                    (SELECT COUNT(*) FROM assignments a WHERE a.group_id = g.id AND a.bought_at IS NOT NULL) AS bought
             FROM groups g JOIN group_members gm ON gm.group_id = g.id
             WHERE gm.user_id = ? ORDER BY g.gift_date ASC LIMIT 10`,
          )
          .all(user.id) as Array<{
          id: string;
          name: string;
          status: string;
          gift_date: string;
          role: string;
          members: number;
          bought: number;
        }>;

        if (!groups.length) {
          await ctx.reply('У тебя пока нет групп. Создай свою или вступи по ссылке друга.', {
            reply_markup: appButton('➕ Создать группу'),
          });
          return;
        }

        // только счётчики — никаких пар, даже организатору
        const lines = groups.map((g) => {
          const role = g.role === 'organizer' ? ' · ты организатор' : '';
          const progress = g.status === 'drawn' ? ` · купили ${g.bought}/${g.members}` : '';
          return (
            `<b>${escapeHtml(g.name)}</b>${role}\n` +
            `${STATUS_LABEL[g.status] ?? g.status} · 👥 ${g.members}${progress}\n` +
            `🎄 вручение ${formatDate(g.gift_date)}`
          );
        });

        const keyboard = canOpenApp ? new InlineKeyboard() : undefined;
        if (keyboard) {
          for (const g of groups.slice(0, 5)) {
            keyboard.webApp(g.name.slice(0, 40), `${webAppUrl!.replace(/\/$/, '')}?tgWebAppStartParam=g_${g.id}`).row();
          }
        }
        await ctx.reply(`🎅 <b>Твои группы</b>\n\n${lines.join('\n\n')}`, {
          parse_mode: 'HTML',
          reply_markup: keyboard,
        });
      });

      bot.catch((err) => {
        console.error('[TelegramBot] Error:', err.message);
      });

      // меню, описание и подсказки команд — то, что человек видит до первого сообщения
      void (async () => {
        try {
          const me = await bot!.api.getMe();
          if (me.username) knownUsername = me.username;
          await bot!.api.setMyCommands([
            { command: 'start', description: 'Как это работает' },
            { command: 'groups', description: 'Мои группы' },
            { command: 'help', description: 'Помощь и частые вопросы' },
          ]);
          await bot!.api.setMyDescription(BOT_DESCRIPTION);
          await bot!.api.setMyShortDescription('Тайный Санта в Telegram: жеребьёвка, вишлисты, анонимный чат');
          if (canOpenApp) {
            await bot!.api.setChatMenuButton({
              menu_button: { type: 'web_app', text: '🎅 Открыть', web_app: { url: webAppUrl! } },
            });
          }
        } catch (err) {
          console.warn('[TelegramBot] Could not set bot profile:', (err as Error)?.message ?? err);
        }
      })();

      bot.start().catch((err) => {
        console.error('[TelegramBot] Failed to start polling:', err?.message ?? err);
      });
    } catch (err) {
      console.error('[TelegramBot] Init failed:', err);
      bot = null;
    }
  }

  return {
    async notifyUser({ userId, groupId, type, title, body }) {
      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO notifications (id, user_id, group_id, type, title, body, is_read, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?)`,
      ).run(id, userId, groupId ?? null, type, title, body, now);

      if (!bot) return;
      const row = db
        .prepare('SELECT telegram_id FROM users WHERE id = ? AND is_deleted = 0')
        .get(userId) as { telegram_id: string | null } | undefined;
      if (!row?.telegram_id) return;

      const buttonText: Record<typeof type, string> = {
        draw: '🎁 Узнать, кому я дарю',
        message: '💬 Открыть чат',
        reminder: '🎄 Открыть группу',
        reveal: '🕵️ Угадать Санту',
        system: '🎅 Открыть группу',
      };
      try {
        await bot.api.sendMessage(row.telegram_id, `<b>${escapeHtml(title)}</b>\n${escapeHtml(body)}`, {
          parse_mode: 'HTML',
          reply_markup: appButton(buttonText[type], groupId ? `g_${groupId}` : undefined),
        });
      } catch (err) {
        console.warn('[TelegramBot] Could not deliver DM:', (err as Error).message);
      }
    },

    async stop() {
      if (bot) {
        await bot.stop();
      }
    },

    botUsername() {
      if (knownUsername) return knownUsername;
      if (!bot || !bot.isInited()) return null;
      return bot.botInfo.username ?? null;
    },

    async prepareInviteMessage({
      telegramId,
      groupId,
      groupName,
      inviteCode,
      budget,
      currency,
      drawDate,
      giftDate,
      miniAppShortName,
    }) {
      if (!bot) return null;
      const numericId = Number(telegramId);
      if (!Number.isFinite(numericId) || numericId <= 0) return null;

      try {
        let username = knownUsername || (bot.isInited() ? bot.botInfo.username : null);
        if (!username) {
          const me = await bot.api.getMe();
          username = me.username ?? null;
          if (username) knownUsername = username;
        }
        if (!username) return null;

        const directAppUrl = miniAppShortName
          ? `https://t.me/${username}/${miniAppShortName}?startapp=join_${inviteCode}`
          : `https://t.me/${username}?startapp=join_${inviteCode}`;

        const prepared = await bot.api.savePreparedInlineMessage(
          numericId,
          {
            type: 'article',
            id: `invite-${groupId}-${crypto.randomUUID().slice(0, 8)}`,
            title: `🎁 Приглашение в «${groupName}»`,
            description: `Код входа: ${inviteCode} • Бюджет: ${budget} ${currency}`,
            input_message_content: {
              message_text:
                `🎄 <b>Приглашаю в «Тайный Санта»!</b>\n\n` +
                `🎁 Группа: <b>${escapeHtml(groupName)}</b>\n` +
                `💰 Бюджет: ${budget} ${escapeHtml(currency)}\n` +
                `🎲 Жеребьёвка: ${formatDate(drawDate)}\n` +
                `🎄 Вручение: ${formatDate(giftDate)}\n` +
                `🔑 Код входа: <code>${escapeHtml(inviteCode)}</code>`,
              parse_mode: 'HTML',
            },
            reply_markup: new InlineKeyboard().url('✨ Вступить в группу', directAppUrl),
          },
          {
            allow_user_chats: true,
            allow_bot_chats: true,
            allow_group_chats: true,
            allow_channel_chats: true,
          },
        );
        return prepared.id;
      } catch (err) {
        console.warn('[TelegramBot] savePreparedInlineMessage failed:', (err as Error).message);
        return null;
      }
    },
  };
}
