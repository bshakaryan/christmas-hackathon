<div align="center">

# Secret Santa

**Тайный Санта, после которого хочется устроить его ещё раз.**<br>
Жеребьёвка, вишлисты и анонимный чат прямо в Telegram, а в финале — Santa Wrapped: угадай своего Санту, прочитай его письмо и посмотри, как его персонаж кладёт твой подарок под ёлку.

👉 **Запуск в Telegram:** [@terricon_secret_santa_bot](https://t.me/terricon_secret_santa_bot) · [Открыть Mini App напрямую](https://t.me/terricon_secret_santa_bot/tssb)

[![Telegram Bot](https://img.shields.io/badge/TELEGRAM-@terricon__secret__santa__bot-2aabee?style=for-the-badge&logo=telegram&logoColor=white&labelColor=555)](https://t.me/terricon_secret_santa_bot)
[![Demo](https://img.shields.io/badge/TRY_IT-90_SECONDS-1d3a5c?style=for-the-badge&labelColor=555)](#попробовать-за-90-секунд)
[![Jury](https://img.shields.io/badge/JURY-GUIDE-6b2d5c?style=for-the-badge&labelColor=555)](#для-жюри)

![tests](https://img.shields.io/badge/tests-28_passing-2e8b57)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-1d3a5c)
![React](https://img.shields.io/badge/React-19-1d3a5c)
![Telegram](https://img.shields.io/badge/Telegram-Mini_App-2aabee)
![AI](https://img.shields.io/badge/works_without_AI-yes-2e8b57)
![languages](https://img.shields.io/badge/languages-RU_%C2%B7_KZ_%C2%B7_EN-e2332b)
![licence](https://img.shields.io/badge/licence-MIT-6b2d5c)

<img src="docs/scene.gif" width="300" alt="Финальная сцена Santa Wrapped: персонаж Санты кладёт подарок под ёлку">

<sub>Финальная сцена собирается на телефоне под каждую пару: имя Санты, его персонаж, подарок из вишлиста и название группы на гирлянде.</sub>

<br><br>

<img src="docs/hero.png" alt="Экраны приложения" width="100%">

</div>

---

## Для жюри

Основной вход — через Telegram-бота: [t.me/terricon_secret_santa_bot](https://t.me/terricon_secret_santa_bot) (или сразу в Mini App: [t.me/terricon_secret_santa_bot/tssb](https://t.me/terricon_secret_santa_bot/tssb)). Для быстрой проверки в браузере есть демо-вход: локально он включён сам, на сервере — переменными `ALLOW_DEV_AUTH=true` и `SEED_DEMO=true`. На экране входа появятся кнопки **Алина (организатор) / Кирилл / Диана / Тимур**, группа **Astana IT University** уже создана.

## Скриншоты

| | |
|---|---|
| ![Группы](docs/screenshots/groups.png) | ![Группа](docs/screenshots/group.png) |
| **Группы** — свои команды, роли, даты | **Группа** — участники, вишлист, складчина, Elf AI |
| ![Выбор подарка](docs/screenshots/gift-pick.png) | ![Персонажи](docs/screenshots/characters.png) |
| **«Подарок куплен»** — выбор позиции из вишлиста | **Мой персонаж** — 6 героев для финальной сцены |
| ![Wrapped](docs/screenshots/wrapped-intro.png) | ![Подсказка](docs/screenshots/wrapped-clue.png) |
| **Santa Wrapped** — «It's time» | **Угадай Санту** — 3 попытки, подсказки |
| ![Раскрытие](docs/screenshots/wrapped-reveal.png) | ![Письмо](docs/screenshots/wrapped-letter.png) |
| **Раскрытие** | **Письмо от Санты** — почерком, в конверте |
| ![Сцена](docs/screenshots/wrapped-scene.png) | ![Group Wrapped](docs/screenshots/group-wrapped.png) |
| **Финальная сцена** — персонаж кладёт подарок, гирлянда с названием группы, можно сохранить видео | **Group Wrapped** — итоги группы и награды |

---

## Попробовать за 90 секунд

1. Запустить локально (см. ниже) и открыть http://localhost:3001.
2. Войти как **Алина (организатор)** → **Группы → Astana IT University** → провести жеребьёвку.
3. Войти как **Тимур** → **Профиль** → выбрать персонажа → в группе нажать **«Подарок куплен»** и выбрать позицию из вишлиста.
4. Войти под подопечным Тимура → в группе открыть **Santa Wrapped**.
5. Угадать Санту (или сдаться) → раскрытие → письмо → **финальная сцена** → «Сохранить видео».

## Как это работает

```mermaid
flowchart LR
    A[Создать группу] --> B[Пригласить по ссылке / CSV]
    B --> C[Вишлисты и секретные факты]
    C --> D[Жеребьёвка]
    D --> E[Анонимный чат с подопечным]
    E --> F[Подарок куплен → выбор из вишлиста]
    F --> G[День вручения]
    G --> H[Santa Wrapped: угадай Санту]
    H --> I[Раскрытие и письмо]
    I --> J[Сцена: персонаж Санты кладёт подарок под ёлку]
    J --> K[Group Wrapped и награды]
```

Пары не видны никому до дня вручения, включая организатора. Раскрытие открывается только после своей игры в угадайку — так интрига не ломается от чужих спойлеров.

## Что реально работает

- **Группы и роли** — организатор, участники, удаление участников с каскадом, смена дат с уведомлением в бот.
- **Проверка дат** — жеребьёвка не в прошлом, вручение строго позже жеребьёвки.
- **Жеребьёвка** — без пар «сам себе», с учётом исключений; отмена до вручения.
- **Вишлисты по группам** — один общий список, участник сам выбирает, какие позиции видит Санта в каждой группе.
- **Подарок по ссылке** — по URL магазина подтягиваются название, цена и картинка (с защитой от SSRF).
- **Анонимный чат** Санта ↔ подопечный.
- **Адресные напоминания** — только тем, кто не купил или не получил подарок.
- **Santa Wrapped** — подсказки из секретных фактов, 3 попытки, письмо Санты, финальная сцена с персонажем и запись видео (MediaRecorder + музыка).
- **Group Wrapped** — статистика группы и награды: Шерлок, Мастер маскировки, Самый быстрый, Болтун, Поэт.
- **Elf AI** — идеи подарков по вишлисту и фактам (имя получателя в модель не передаётся).
- **Складчина** — общий подарок без раскрытия вкладчиков.
- **Корпоративный импорт** — участники из CSV, автопривязка приглашений при входе.
- **Благодарность с фото** и отметка «Подарок получен».
- **Локализация** — русский, казахский, английский.
- **Telegram-бот** — уведомления о жеребьёвке, датах, напоминаниях.

## Тесты

```bash
npm test --prefix backend
```

| Набор | Тестов | Что проверяет |
|---|---|---|
| `draw.test.ts` | 10 | алгоритм жеребьёвки, исключения, запрет взаимных 2-циклов и циклов на себя |
| `api.test.ts` | 3 | авторизация, создание групп, базовый сценарий |
| `features.test.ts` | 15 | вишлисты по группам, удаление участников, выход и удаление группы, запрет раннего раскрытия, Wrapped и награды, складчина, CSV, превью ссылок, миграции, отмена жеребьёвки, даты, сцена и персонаж |
| **Всего** | **28** | **28 pass** |

## Запуск локально

```bash
npm install --prefix backend
npm install --prefix frontend
cp .env.example backend/.env      # BOT_TOKEN и AI_API_KEY можно оставить пустыми
                                  # ALLOW_EARLY_REVEAL=true — чтобы не ждать дня вручения
npm run build
npm start                         # демо-данные и демо-вход включены вне production
```

Открыть http://localhost:3001 и войти через демо-кнопки. Для разработки фронтенда — `npm run dev --prefix frontend`.

## Зависимости и сервисы

- **Backend** — Node 22, Express 5, TypeScript, zod, JWT, grammY.
- **База** — libSQL: локально SQLite-файл, в продакшене Turso (embedded replica), данные не пропадают при перезапуске Render.
- **Frontend** — React 19, Vite, Telegram WebApp API, lucide-react, Canvas 2D для сцены.
- **Шрифты** — Inter, Unbounded, Caveat (через @fontsource, без внешних CDN).
- **ИИ** — любой OpenAI-совместимый API; по умолчанию Groq (`openai/gpt-oss-120b`, бесплатный тариф).
- **Хостинг** — Render free, конфиг в `render.yaml`.

Переменные окружения описаны в `.env.example`. Секреты в репозитории не хранятся.

## Ограничения

- Бесплатный Render засыпает после 15 минут простоя — первый запрос идёт до 50 секунд.
- Сохранение видео зависит от WebView: в Telegram на iOS MediaRecorder может быть недоступен, тогда кнопка скрыта, а сцена проигрывается в приложении.
- Elf AI работает только при заданном `AI_API_KEY`.
- `ALLOW_EARLY_REVEAL` нужен только для демо — в обычном режиме раскрытие доступно в день вручения.

## Лицензия

MIT
