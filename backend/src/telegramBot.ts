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
}

export function createNotificationService(
  db: Db,
  botToken?: string,
  webAppUrl?: string,
): NotificationService {
  let bot: Bot | null = null;

  if (botToken && botToken.trim().length > 0) {
    try {
      bot = new Bot(botToken.trim());
      bot.command('start', async (ctx) => {
        const startPayload = ctx.match?.trim();
        const targetUrl =
          webAppUrl && startPayload
            ? `${webAppUrl.replace(/\/$/, '')}?tgWebAppStartParam=${encodeURIComponent(startPayload)}`
            : webAppUrl || 'https://t.me';

        const keyboard = webAppUrl
          ? new InlineKeyboard().webApp('🎅 Открыть Secret Santa', targetUrl)
          : undefined;

        await ctx.reply(
          '🎄 Привет! Это бот «Тайный Санта».\n\nСоздавай группы, делись вишлистом, общайся анонимно и дари новогодние подарки без путаницы!',
          keyboard ? { reply_markup: keyboard } : undefined,
        );
      });

      bot.catch((err) => {
        console.error('[TelegramBot] Error:', err.message);
      });

      if (webAppUrl && webAppUrl.startsWith('https://')) {
        bot.api
          .setChatMenuButton({
            menu_button: {
              type: 'web_app',
              text: '🎅 Secret Santa',
              web_app: { url: webAppUrl },
            },
          })
          .catch((err) => {
            console.warn('[TelegramBot] Could not set menu button:', err?.message ?? err);
          });
      }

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

      if (bot) {
        const row = db
          .prepare('SELECT telegram_id FROM users WHERE id = ? AND is_deleted = 0')
          .get(userId) as { telegram_id: string | null } | undefined;

        if (row?.telegram_id) {
          try {
            const keyboard =
              webAppUrl && webAppUrl.startsWith('https://')
                ? new InlineKeyboard().webApp('🎅 Открыть Secret Santa', webAppUrl)
                : undefined;
            await bot.api.sendMessage(
              row.telegram_id,
              `${title}\n${body}`,
              keyboard ? { reply_markup: keyboard } : undefined,
            );
          } catch (err) {
            console.warn('[TelegramBot] Could not deliver DM:', (err as Error).message);
          }
        }
      }
    },

    async stop() {
      if (bot) {
        await bot.stop();
      }
    },

    botUsername() {
      if (!bot || !bot.isInited()) return null;
      return bot.botInfo.username ?? null;
    },
  };
}
