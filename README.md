# Secret Santa — Telegram Mini App 🎅🎄

Веб-приложение и Telegram Mini App для анонимного обмена новогодними подарками («Тайный Санта»), собранное по дизайн-системе Telegram Mini Apps UI Kit / Telegram iOS UI Kit.

## Возможности

### Основной функционал (MVP)
- **Регистрация и вход**: через Telegram Mini App (`initData` HMAC-SHA256) либо по номеру телефона / email и паролю (солёный `scrypt`), профиль с именем и загрузкой аватара.
- **Группы**: создание с названием, обложкой, бюджетом (`₸`, `₽`, `$`, `€`), датами жеребьёвки и вручения; вступление по 6-значному коду или ссылке-приглашению; участие в нескольких группах.
- **Вишлист**: позиции с названием, размером, комментарием и ссылкой на товар + отдельный блок **«Что точно не дарить»**.
- **Серверная жеребьёвка с исключениями**:
  - каждый дарит ровно одному и получает ровно от одного, никто не дарит себе;
  - организатор задаёт пары-исключения (семья / пара);
  - если с исключениями жеребьёвка невозможна — возвращается понятное сообщение об ошибке;
  - поддерживается ручной запуск и автоматическая жеребьёвка по расписанию в назначенную дату.
- **Строгая анонимность**: пары не передаются через API никому (включая организатора) до официального раскрытия.
- **Анонимный чат**: отдельные анонимные ветки между дарителем и получателем с маскировкой отправителя на сервере.
- **Статусы и прогресс**: «подарок куплен» и «подарок получен», агрегированный прогресс группы для организатора без имён пар.
- **Уведомления**: лента уведомлений в приложении + отправка сообщений через Telegram Bot (`grammy`).
- **Удаление аккаунта**: полное удаление/анонимизация персональных данных (`DELETE /api/auth/me`).

### Бонусные функции
- **Telegram Mini App + Telegram Bot** (`/start` с WebApp-кнопкой и deep-link `startapp` для входа в группу).
- **Раскрытие пар** в день вручения с анимацией, списком пар и формой благодарности с фото подарка.

## Стек
- **Frontend**: React 19, TypeScript, Vite, Telegram WebApp API, Lucide Icons
- **Backend**: Node.js, Express 5, TypeScript, SQLite (`node:sqlite`), `grammy`, `jsonwebtoken`, `zod`

## Production database

The original Render free service wrote SQLite to `backend/data/secret-santa.db` on an ephemeral filesystem. Render removes that file on restart or deploy. The Blueprint now uses a paid web service with a 1 GB persistent disk at `/var/data` and sets `DB_PATH=/var/data/secret-santa.db`. Production startup requires an absolute `DB_PATH` and `JWT_SECRET`. Demo data is seeded only outside production. Schema changes use `CREATE TABLE IF NOT EXISTS`; existing rows are never reset.

**Before applying the Blueprint to an existing service:** copy the current SQLite database from the *running* service, if it is accessible. Render Free has no Shell/SSH, and changing the plan triggers a deploy that can discard its temporary database. Do not make that change until a backup or recovery path is confirmed. Use SQLite's `VACUUM INTO` or an equivalent consistent backup, and keep it outside the repository. Check `PRAGMA integrity_check` and row counts for `users`, `groups`, `group_members`, `wishlist_items`, `assignments`, `anonymous_messages`, and gift status columns (`bought_at`, `received_at`). Pause writes during the cutover. Restore the backup to `/var/data/secret-santa.db` before accepting traffic, then check the counts and `PRAGMA foreign_key_check`. A database already lost in an earlier free-tier deploy cannot be recovered from this repository. SQLite's `*.db`, `*.db-wal`, and `*.db-shm` files and credentials are ignored by Git. See [MVP checkpoint and Render steps](docs/mvp-checkpoint.md).

After deployment, create a test group with a wish and message, perform a draw and mark a gift status, restart or redeploy the service, and verify the same records and statuses. This live check requires access to the Render service and has not been run locally. Maintain separate off-service backups: a persistent disk protects against redeploys, but it is not a substitute for backups.

At current listed prices, the Render starter service is about **$7/month** plus **$0.25/month** for 1 GB of disk. [Render pricing](https://render.com/pricing) and [disk limitations](https://render.com/docs/disks) should be checked before purchase. The disk permits one service instance and causes a short interruption during deploys. An external PostgreSQL database is an alternative: [Neon Free](https://neon.com/pricing) currently offers 1 GB per project with compute limits, while [Supabase Free](https://supabase.com/pricing) offers 500 MB and pauses after inactivity; Supabase Pro starts at $25/month. PostgreSQL would require replacing `node:sqlite` queries, transactions and migrations with a PostgreSQL driver, translating the schema, and validating a full data export/import and rollback. For this MVP, the Render disk is the smaller and safer change. Do not switch engines until the existing database is backed up and a tested migration plan is ready.

## Быстрый старт

1. Скопируйте переменные окружения:
   ```bash
   cp .env.example .env
   ```
   При желании вставьте `BOT_TOKEN` от `@BotFather` и публичный HTTPS `WEBAPP_URL` для работы Telegram-бота и Mini App внутри Telegram.

2. Установите зависимости:
   ```bash
   npm install --prefix backend
   npm install --prefix frontend
   ```

3. Запустите тесты алгоритма жеребьёвки и API (включая проверки анонимности):
   ```bash
   npm --prefix backend test
   ```

4. Запустите в режиме разработки (фронтенд `:5173`, бэкенд `:3001`):
   ```bash
   npm run dev
   ```
   При первом запуске бэкенда автоматически создаётся тестовая группа **Astana IT University** (код входа **`AITU26`**) с 4 участниками и заполненными вишлистами (пароль для всех: `password123`):
   - `alina@santa.test` — Алина (Организатор)
   - `kirill@santa.test` — Кирилл Стрельцов
   - `diana@santa.test` — Диана
   - `timur@santa.test` — Тимур

   Также можно запустить сид отдельно: `npm --prefix backend run seed`.

5. Продакшн-сборка и запуск единым сервером:
   ```bash
   npm --prefix frontend run build
   npm --prefix backend run build
   npm --prefix backend start
   ```
