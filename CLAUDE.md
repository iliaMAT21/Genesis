# CLAUDE.md — контекст разработки GENESIS

Персональное образовательное PWA для iPhone. Пользователь пишет по-русски — интерфейс, контент, документация и комментарии в коде на русском.

## Команды
- `npm run dev` — разработка; `npm test` — vitest (73 теста); `npm run typecheck`; `npm run build`.
- `npm run check:mobile` — Playwright на экране 393×852 @3x: скриншоты в `mobile-shots/`, ошибки консоли, горизонтальный скролл, кнопки < 30px, офлайн. Нужен Chrome (`CHROME_PATH`).
- `npm run icons` — PNG-иконки из `public/icons/icon.svg`.
- Сервер ИИ: `cd server && npm install && node index.mjs` (env — `server/.env.example`).

## Архитектура
- `src/core/` — чистая логика без React; тестируется напрямую. Движок (`learning/engine.ts`) — функции-мутаторы черновика памяти; `MemoryProvider.update(fn)` клонирует, применяет, сохраняет.
- `src/content/` — статичный контент. Новый урок: файл в `content/lessons/`, добавить в `lessons/index.ts`, указать `lessonId` у темы в `disciplines.ts`. `tests/content.test.ts` проверит структуру (8 вопросов, hook первым, explain уровня core, claim, widget, connections, ≥4 вопросов теста, ≥3 источников, валидные ссылки).
- Блоки урока имеют `level`: core (5 мин) / standard (10–20 мин) / deep (60 мин) — `MODE_INFO` в `core/types.ts`.
- Вопросы теста: у неверных вариантов `misconception` (идёт в память), у вопроса `gapTopic` → микроурок (должен существовать урок с этим `topicId`).
- Память — один документ в IndexedDB (`core/memory/db.ts`); схема `core/memory/schema.ts`. Меняя схему, увеличить `MEMORY_SCHEMA_VERSION` и дописать `migrateMemory`.
- Маршруты — hash (`ui/router.ts`).
- Service worker — `src/sw-template.js`, список файлов подставляет плагин в `vite.config.ts`.

## Правила проекта
- Ключи API никогда не в клиенте. ИИ только через `server/`.
- Демо-режим всегда помечается «не ИИ». Не выдавать демо-логику за ИИ.
- Освоение — только по доказательствам (см. LEARNING_METHOD.md). Не засчитывать прочтение.
- Личные данные: всё свободное текстовое — через `sanitizeForStorage` до сохранения/отправки.
- Факты в уроках проверять; неуверенное — помечать гипотезой или убирать. Источники — реальные, без выдуманных URL.
- Платные сервисы и публикация (GitHub, хостинг) — только с разрешения владельца.
- Модель ИИ по умолчанию `claude-opus-5-5` (env `GENESIS_MODEL`), вызовы через `@anthropic-ai/sdk`, адаптивное мышление, server-side fallbacks.

## Состояние
См. CHANGELOG.md и ROADMAP.md. Следующее по приоритету — генерация уроков ИИ для дней-миссий и проверка объяснений ИИ.
