import { MEMORY_SCHEMA_VERSION, type Memory } from './schema';
import { createEmptyMemory } from './defaults';

/**
 * Экспорт / импорт памяти в JSON.
 * Формат файла: { app: "GENESIS", kind: "memory-export", exportedAt, schemaVersion, memory }.
 */
export interface MemoryExport {
  app: 'GENESIS';
  kind: 'memory-export';
  exportedAt: string;
  schemaVersion: number;
  memory: Memory;
}

export function exportMemory(memory: Memory, opts: { includeChat?: boolean } = {}): MemoryExport {
  const copy: Memory = structuredClone(memory);
  // Токен доступа к серверу — это секрет, в экспорт не попадает.
  copy.settings.aiAccessToken = '';
  if (opts.includeChat === false) copy.chat = [];
  return {
    app: 'GENESIS',
    kind: 'memory-export',
    exportedAt: new Date().toISOString(),
    schemaVersion: MEMORY_SCHEMA_VERSION,
    memory: copy,
  };
}

export class ImportError extends Error {}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Проверяет и приводит импортируемый JSON к текущей схеме. Бросает ImportError с понятным текстом. */
export function parseImport(json: string): Memory {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new ImportError('Файл не является корректным JSON.');
  }
  if (!isObj(data)) throw new ImportError('Ожидался объект JSON.');
  const payload = data.kind === 'memory-export' ? data.memory : data;
  if (!isObj(payload)) throw new ImportError('В файле нет раздела memory.');
  if (typeof payload.schemaVersion === 'number' && payload.schemaVersion > MEMORY_SCHEMA_VERSION) {
    throw new ImportError(`Файл создан более новой версией GENESIS (схема ${payload.schemaVersion}). Обновите приложение.`);
  }
  if (!isObj(payload.profile)) throw new ImportError('В памяти отсутствует профиль ученика.');
  return migrateMemory(payload);
}

/**
 * Миграция и «починка» памяти: недостающие поля берутся из пустой памяти,
 * типы проверяются поверхностно. Неизвестные поля отбрасываются.
 */
export function migrateMemory(raw: unknown): Memory {
  const base = createEmptyMemory();
  if (!isObj(raw)) return base;
  const r = raw as Partial<Memory> & Record<string, unknown>;

  const arr = <T>(v: unknown, fallback: T[]): T[] => (Array.isArray(v) ? (v as T[]) : fallback);
  const rec = <T>(v: unknown, fallback: Record<string, T>): Record<string, T> => (isObj(v) ? (v as Record<string, T>) : fallback);

  const memory: Memory = {
    schemaVersion: MEMORY_SCHEMA_VERSION,
    profile: { ...base.profile, ...(isObj(r.profile) ? r.profile : {}) },
    consent: { ...base.consent, ...(isObj(r.consent) ? r.consent : {}) },
    settings: { ...base.settings, ...(isObj(r.settings) ? r.settings : {}) },
    progress: rec(r.progress, base.progress),
    cards: rec(r.cards, base.cards),
    misconceptions: arr(r.misconceptions, base.misconceptions),
    gaps: arr(r.gaps, base.gaps),
    questions: arr(r.questions, base.questions),
    answers: arr(r.answers, base.answers),
    unfinished: rec(r.unfinished, base.unfinished),
    plan: arr(r.plan, base.plan).length ? arr(r.plan, base.plan) : base.plan,
    planHistory: arr(r.planHistory, base.planHistory),
    chat: arr(r.chat, base.chat),
    log: arr(r.log, base.log),
    game: {
      blitz: arr(isObj(r.game) ? (r.game as Record<string, unknown>).blitz : undefined, []),
      riddles: arr(isObj(r.game) ? (r.game as Record<string, unknown>).riddles : undefined, []),
      labs: arr(isObj(r.game) ? (r.game as Record<string, unknown>).labs : undefined, []),
    },
  };

  // Нормализация прогресса: у каждой темы должны быть все поля.
  for (const [id, p] of Object.entries(memory.progress)) {
    memory.progress[id] = {
      topicId: id,
      attempts: Array.isArray(p.attempts) ? p.attempts : [],
      explanations: Number(p.explanations) || 0,
      tasksDone: Number(p.tasksDone) || 0,
      deepDone: !!p.deepDone,
      altExplanationsShown: Number(p.altExplanationsShown) || 0,
      srs: { ease: 2.5, intervalDays: 0, reps: 0, lapses: 0, ...(isObj(p.srs) ? p.srs : {}) },
      startedAt: p.startedAt,
      lastStudiedAt: p.lastStudiedAt,
    };
  }
  // Устаревшая настройка озвучки (до 0.1.1) больше не используется.
  delete (memory.settings as unknown as Record<string, unknown>).voiceRate;
  // Если имя хранить запрещено — удаляем его даже из импортированных данных.
  if (!memory.consent.storeName) delete memory.profile.name;
  return memory;
}

export function downloadJson(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
