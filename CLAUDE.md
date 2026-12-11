# CLAUDE.md — контекст разработки GENESIS

Персональное образовательное PWA для iPhone. Пользователь пишет по-русски — интерфейс, контент, документация и комментарии в коде на русском.

## Команды
- `npm run dev` — разработка; `npm test` — vitest (188 тестов; ещё 6 на PostgreSQL при `GENESIS_TEST_DATABASE_URL`); `npm run check:full` — все экраны и кнопки на телефоне и компьютере; `npm run typecheck`; `npm run build`.
- `npm run check:mobile` — Playwright на экране 393×852 @3x: скриншоты в `mobile-shots/`, ошибки консоли, горизонтальный скролл, кнопки < 30px, офлайн. Нужен Chrome (`CHROME_PATH`).
- `npm run icons` — PNG-иконки из `public/icons/icon.svg`.
- Сервер ИИ: `cd server && npm install && node index.mjs` (env — `server/.env.example`).

## Архитектура
- `src/core/` — чистая логика без React; тестируется напрямую. Движок (`learning/engine.ts`) — функции-мутаторы черновика памяти; `MemoryProvider.update(fn)` клонирует, применяет, сохраняет.
- Содержимое — данные в `content/` (корень репо): `graph.json` (темы), `lessons/*.json` (уроки), `facts.json`, `program.json`. Загружает `src/content/registry.ts` (там же `validatePack`/`validateLesson`). Новый урок: JSON в `content/lessons/` + `lessonId` у темы в `graph.json`. Тесты проверят структуру. Пакеты знаний (`genesis-content`) — `src/content/packs.ts`.
- Документы: `docs/` (план, философия, инструкции ИИ, подключение ИИ, отчёт о тестах). Личный профиль в репозиторий не класть.
- Блоки урока имеют `level`: core (5 мин) / standard (10–20 мин) / deep (60 мин) — `MODE_INFO` в `core/types.ts`.
- Игрового режима нет — игровая форма внутри уроков: блок `challenge` («Сделай сам»: догадка → цель в модели → почему), `features/lesson/ChallengeView.tsx`. Модель сообщает событие через `useGoalReport` (`lab/widgets/goal.ts`), `target` блока — это событие. Без очков и слова «игра».
- Вопросы теста: у неверных вариантов `misconception` (идёт в память), у вопроса `gapTopic` → микроурок (должен существовать урок с этим `topicId`).
- Память — один документ в IndexedDB (`core/memory/db.ts`); схема `core/memory/schema.ts`. Меняя схему, увеличить `MEMORY_SCHEMA_VERSION` и дописать `migrateMemory`.
- Путь (1.2): `program.json` → `stages` (4 этапа) и `days[].why` («почему сейчас»), логика — `src/content/path.ts`. Новый день программы — обязательно с `why` и в `dayIds` этапа (тест проверит). Принцип UI: на «Сегодня» один шаг; второстепенное — свёрнуто или в «Профиле» (`ui/sections.ts`: `LEARN`). Вкладок четыре: Сегодня, Карта, Профиль (учёба и память), Настройки (служебное: ИИ, синхронизация, копии, вид, приватность — `features/profile/Settings.tsx`). Разделы в Профиле и Настройках — строки `Fold` (`ui/components.tsx`) в `card group`, раскрываются на месте.
- Маршруты — hash (`ui/router.ts`). На ширине ≥1000px — боковое меню (`Sidebar` в App.tsx), нижние вкладки скрыты.
- Наставник на любом экране: `MentorDock` (кнопка ✦ + окно на весь экран; голос — `ui/voice.ts`, озвучка только по кнопке) в App.tsx; экран сообщает, что на нём, через `useScreenInfo` (`ui/screenContext.ts`), описание блоков — `core/ai/screen.ts`. Правильный ответ в срез — только после попытки ученика. Позвать наставника с вопросом из кода — `openMentor({ question, intent })`.
- Подстройка под человека (1.3): `core/learner/` — `sessions.ts` (время на блоках, что открыто, дошёл ли до конца), `portrait.ts` (только измеренное), `intake.ts` (знакомство без ИИ), `strategy.ts` (подстройка подачи: длина, порядок блоков `arrangeBlocks`, практика, история, темп; закреплённые человеком поля не трогать). ИИ — `core/ai/adapt.ts` → `/api/adapt` (structured outputs, `ADAPT_SCHEMA` в `server/prompt.mjs`), ответ всегда через `sanitizeStrategy`. Автоматически — `ui/useAutoAdapt.ts` (после знакомства и каждые 3 урока). Экраны: `features/learner/Intake.tsx`, `Portrait.tsx` («Как я учусь»). Темы, проверки и освоение подстройка НЕ меняет. Портрет: measured / self / hypothesis — не смешивать, никаких диагнозов.
- Аккаунты: `server/accounts.mjs`, хранилища `server/store/` (postgres / memory / file — одинаковые методы, `tests/store-contract.test.ts`), выгрузка `server/tools/*-accounts.mjs`; клиент `core/sync/account.ts`, `features/profile/AccountSettings.tsx`. Документ — `docs/ACCOUNTS.md`. База — любой PostgreSQL (сейчас Neon).
- Синхронизация: `core/sync/merge.ts` (объединение без потерь, tombstones — удаляя запись, вызывать `forget`), `core/sync/gist.ts` (секретный gist), оркестрация в `ui/MemoryContext.tsx`.
- Service worker — `src/sw-template.js`, список файлов подставляет плагин в `vite.config.ts`.

## Правила проекта
- Ключи API никогда не в клиенте. ИИ только через `server/`.
- Демо-режим всегда помечается «не ИИ». Не выдавать демо-логику за ИИ.
- Освоение — только по доказательствам (см. LEARNING_METHOD.md, docs/LEARNING_PHILOSOPHY.md: пять уровней). Не засчитывать прочтение и свободный текст сам по себе.
- Приложение обязано работать без ИИ: режим «Локальный» по умолчанию, ИИ только по явному выбору, при ошибке — автопереход.
- Личные данные: всё свободное текстовое — через `sanitizeForStorage` до сохранения/отправки.
- Факты в уроках проверять; неуверенное — помечать гипотезой или убирать. Источники — реальные, без выдуманных URL.
- Платные сервисы и публикация (GitHub, хостинг) — только с разрешения владельца.
- Модель ИИ по умолчанию `claude-opus-5-5` (env `GENESIS_MODEL`), вызовы через `@anthropic-ai/sdk`, адаптивное мышление, server-side fallbacks.

## Состояние
См. CHANGELOG.md и ROADMAP.md. 1.0 готова. Дальше: экспертная проверка уроков (статус verified), проверка свободных ответов ИИ (aiReview pending), разбиение бандла.
