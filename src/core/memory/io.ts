import { MEMORY_SCHEMA_VERSION, type Memory } from './schema';
import { createEmptyMemory } from './defaults';
import { initialPlan, PROGRAM_VERSION } from '../../content/program';

/**
 * Экспорт / импорт памяти в JSON.
 * Формат файла: { app: "GENESIS", kind: "memory-export", exportedAt, schemaVersion, memory }.
 */
export interface MemoryExport {
  app: 'GENESIS';
  kind: 'memory-export';
  /** Версия формата файла резервной копии. */
  backupFormat: 1;
  exportedAt: string;
  schemaVersion: number;
  /** Контрольная сумма содержимого memory: обнаруживает повреждение файла. */
  checksum: string;
  /** Короткая сводка для проверки «на глаз». */
  summary: { topics: number; answers: number; questions: number; cards: number };
  memory: Memory;
}

/** FNV-1a (32 бита) по строке: быстрая проверка целостности, не криптографическая защита. */
export function checksumOf(value: unknown): string {
  const s = JSON.stringify(value);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function exportMemory(memory: Memory, opts: { includeChat?: boolean } = {}): MemoryExport {
  const copy: Memory = structuredClone(memory);
  // Токен доступа к серверу — это секрет, в экспорт не попадает.
  copy.settings.aiAccessToken = '';
  copy.settings.sync = { ...copy.settings.sync, token: '' };
  if (copy.settings.account) copy.settings.account = { ...copy.settings.account, token: '' };
  if (opts.includeChat === false) copy.chat = [];
  return {
    app: 'GENESIS',
    kind: 'memory-export',
    backupFormat: 1,
    exportedAt: new Date().toISOString(),
    schemaVersion: MEMORY_SCHEMA_VERSION,
    checksum: checksumOf(copy),
    summary: { topics: Object.keys(copy.progress).length, answers: copy.answers.length, questions: copy.questions.length, cards: Object.keys(copy.cards).length },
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
  if (data.kind === 'memory-export' && typeof data.checksum === 'string' && checksumOf(payload) !== data.checksum) {
    throw new ImportError('Контрольная сумма не совпадает: файл повреждён или изменён вручную. Импорт остановлен, текущая память не тронута.');
  }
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
/** Схема 4: портрет ученика. В старых копиях его нет — начинаем с пустого. */
function migrateLearner(raw: unknown): Memory['learner'] {
  const l = isObj(raw) ? (raw as Record<string, unknown>) : {};
  const arr = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
  return {
    sessions: arr(l.sessions),
    intake: arr(l.intake),
    notes: arr(l.notes),
    strategyHistory: arr(l.strategyHistory),
    locked: arr<string>(l.locked).filter((x) => typeof x === 'string'),
    intakeDone: typeof l.intakeDone === 'string' ? l.intakeDone : undefined,
    intakeSkipped: l.intakeSkipped === true ? true : undefined,
    intakeBy: l.intakeBy === 'ai' || l.intakeBy === 'local' ? l.intakeBy : undefined,
    strategy: isObj(l.strategy) ? (l.strategy as unknown as Memory['learner']['strategy']) : undefined,
    lastAdaptAt: typeof l.lastAdaptAt === 'string' ? l.lastAdaptAt : undefined,
    chosenMode: typeof l.chosenMode === 'string' ? (l.chosenMode as Memory['learner']['chosenMode']) : undefined,
    chosenStyles: Array.isArray(l.chosenStyles) ? (l.chosenStyles as Memory['learner']['chosenStyles']) : undefined,
  };
}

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
    planDone: rec(r.planDone, {}),
    programVersion: typeof r.programVersion === 'number' ? r.programVersion : 1,
    hypotheses: arr(r.hypotheses, []),
    aiUsage: arr(r.aiUsage, []),
    contentPacks: arr(r.contentPacks, []),
    diagnostics: arr(r.diagnostics, []),
    updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : new Date(0).toISOString(),
    tombstones: rec(r.tombstones, {}),
    learner: migrateLearner(r.learner),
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
      problems: Array.isArray(p.problems) ? p.problems : [],
      synthesis: Array.isArray(p.synthesis) ? p.synthesis : [],
    };
  }

  // Программа старого формата (до 1.0, без id дней) заменяется новой. Пройденные уроки
  // засчитываются автоматически: выполнение дня считается по прогрессу тем.
  if (memory.programVersion < PROGRAM_VERSION || memory.plan.some((d) => !d.id)) {
    memory.plan = initialPlan();
    memory.programVersion = PROGRAM_VERSION;
    memory.planHistory.push({ date: new Date().toISOString(), description: 'Программа обновлена до GENESIS 1.0: 30 полноценных дней с уроками, проектами недели и итоговой диагностикой. Пройденные уроки сохранены.', source: 'system' });
  }
  // До 1.0 режима не было: ИИ работал, если указан адрес сервера. Сохраняем это поведение.
  if (!(isObj(r.settings) && 'mentorMode' in r.settings)) memory.settings.mentorMode = memory.settings.aiServerUrl.trim() ? 'ai' : 'local';
  memory.settings.sync = { ...base.settings.sync, ...(isObj(memory.settings.sync) ? memory.settings.sync : {}) };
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
