import { openDB, type IDBPDatabase } from 'idb';
import { MEMORY_SCHEMA_VERSION, type Memory } from './schema';
import { createEmptyMemory } from './defaults';
import { migrateMemory } from './io';

/**
 * Хранилище памяти в IndexedDB.
 *  store "memory"  — один документ "main" (вся память ученика, обычно < 1 МБ).
 *  store "backups" — автоматические снимки перед импортом/сбросом (храним последние 5).
 * Данные никогда не покидают устройство, кроме явного экспорта и (по согласию) сводки для ИИ.
 */
const DB_NAME = 'genesis';
const DB_VERSION = 1;
const MAIN_KEY = 'main';

let dbPromise: Promise<IDBPDatabase> | null = null;

function db(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    const p = openDB(DB_NAME, DB_VERSION, {
      upgrade(database) {
        if (!database.objectStoreNames.contains('memory')) database.createObjectStore('memory');
        if (!database.objectStoreNames.contains('backups')) database.createObjectStore('backups', { autoIncrement: true });
      },
      // iOS иногда рвёт соединение с IndexedDB, пока приложение в фоне
      // («Connection to Indexed Database server lost»). Тогда открываем заново при следующем обращении.
      terminated() {
        if (dbPromise === p) dbPromise = null;
      },
    });
    dbPromise = p;
    p.catch(() => {
      if (dbPromise === p) dbPromise = null;
    });
  }
  return dbPromise;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Повторить действие с IndexedDB, переоткрыв соединение: сбои на iOS обычно временные. */
async function withRetry<T>(fn: (d: IDBPDatabase) => Promise<T>, attempts = 3): Promise<T> {
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn(await db());
    } catch (e) {
      last = e;
      dbPromise = null;
      if (i < attempts - 1) await sleep(150 * (i + 1));
    }
  }
  throw last;
}

/* ── Зеркало в localStorage ──
 * Каждое сохранение сразу и синхронно пишет копию памяти в localStorage. Если iOS закроет приложение
 * раньше, чем IndexedDB успеет записать, или база окажется пустой/недоступной при следующем запуске,
 * память восстановится из зеркала. При загрузке берётся более полная и свежая из двух копий. */
function writeMirror(memory: Memory) {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(memory));
  } catch {
    /* нет места или localStorage недоступен — IndexedDB остаётся основным хранилищем */
  }
}

function readMirror(): Record<string, unknown> | null {
  try {
    const raw = localStorage.getItem(LS_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/** Какая из двух копий памяти лучше: пройденное знакомство важнее, затем — более позднее изменение. */
export function pickFresher<T extends { profile?: { onboarded?: boolean }; updatedAt?: string }>(a: T | null | undefined, b: T | null | undefined): T | null {
  if (!a) return b ?? null;
  if (!b) return a;
  const ao = !!a.profile?.onboarded;
  const bo = !!b.profile?.onboarded;
  if (ao !== bo) return ao ? a : b;
  return (b.updatedAt ?? '') > (a.updatedAt ?? '') ? b : a;
}

/**
 * Запасное хранилище: если IndexedDB недоступна (приватный режим, встроенный просмотрщик),
 * память пишется в localStorage, а если нет и его — живёт только до закрытия (storageMode = 'session').
 */
const LS_KEY = 'genesis-memory';
export let storageMode: 'indexeddb' | 'localstorage' | 'session' = 'indexeddb';
let sessionCopy: Memory | null = null;

function lsAvailable(): boolean {
  try {
    localStorage.setItem('genesis-probe', '1');
    localStorage.removeItem('genesis-probe');
    return true;
  } catch {
    return false;
  }
}

export async function loadMemory(): Promise<Memory> {
  try {
    return await withRetry(loadFromIdb);
  } catch {
    if (lsAvailable()) {
      storageMode = 'localstorage';
      const raw = localStorage.getItem(LS_KEY);
      return raw ? migrateMemory(JSON.parse(raw)) : createEmptyMemory();
    }
    storageMode = 'session';
    return (sessionCopy ??= createEmptyMemory());
  }
}

async function loadFromIdb(d: IDBPDatabase): Promise<Memory> {
  const stored = await d.get('memory', MAIN_KEY);
  const mirror = readMirror();
  const raw = pickFresher(stored, mirror);
  if (!raw) {
    const fresh = createEmptyMemory();
    await d.put('memory', fresh, MAIN_KEY);
    writeMirror(fresh);
    return fresh;
  }
  if (raw !== stored) {
    // В базе нет памяти или она старее зеркала (запись не успела завершиться) — восстанавливаем из зеркала.
    // Прежнее содержимое базы сохраняем в резервных копиях.
    if (stored) {
      await d.add('backups', { date: new Date().toISOString(), reason: 'Перед восстановлением из запасной копии', memory: stored });
      await trimBackups(d);
    }
    await d.put('memory', raw, MAIN_KEY);
  }
  const fromVersion = typeof raw.schemaVersion === 'number' ? raw.schemaVersion : 0;
  if (fromVersion > MEMORY_SCHEMA_VERSION) {
    // Открыта старая версия приложения (например, из кэша), а данные уже новее.
    // Ничего не перезаписываем: иначе можно потерять поля, о которых старая версия не знает.
    readOnlyReason = `Данные созданы более новой версией GENESIS (схема ${fromVersion}). Закрой и снова открой приложение, чтобы обновиться. До этого изменения не сохраняются.`;
    return migrateMemory(raw);
  }
  if (fromVersion < MEMORY_SCHEMA_VERSION) {
    // Перед миграцией схемы сохраняем исходный документ целиком: откат возможен из «Резервных копий».
    await d.add('backups', { date: new Date().toISOString(), reason: `Перед обновлением схемы ${fromVersion} → ${MEMORY_SCHEMA_VERSION}`, memory: raw });
    await trimBackups(d);
    const migrated = migrateMemory(raw);
    await d.put('memory', migrated, MAIN_KEY);
    return migrated;
  }
  return migrateMemory(raw);
}

/** Причина, по которой сохранение отключено (защита от перезаписи более новых данных). */
export let readOnlyReason: string | null = null;

const KEEP_BACKUPS = 8;
async function trimBackups(d: IDBPDatabase) {
  const keys = await d.getAllKeys('backups');
  const excess = keys.length - KEEP_BACKUPS;
  for (let i = 0; i < excess; i++) await d.delete('backups', keys[i]);
}

/** Еженедельный автоматический снимок внутри устройства (защищает от ошибок, но не от удаления приложения). */
export async function weeklySnapshot(memory: Memory, now: Date = new Date()): Promise<boolean> {
  if (storageMode !== 'indexeddb' || readOnlyReason) return false;
  const d = await db();
  const values: { date: string; reason: string }[] = await d.getAll('backups');
  const lastWeekly = values.filter((v) => v.reason === 'Еженедельный снимок').map((v) => v.date).sort().pop();
  if (lastWeekly && now.getTime() - new Date(lastWeekly).getTime() < 7 * 86_400_000) return false;
  if (!Object.keys(memory.progress).length) return false;
  await d.add('backups', { date: now.toISOString(), reason: 'Еженедельный снимок', memory });
  await trimBackups(d);
  return true;
}

/** Синхронная часть сохранения: зеркало в localStorage. Вызывается сразу при каждом изменении. */
export function saveMirrorNow(memory: Memory): void {
  if (readOnlyReason || storageMode === 'session') return;
  writeMirror(memory);
}

export async function saveMemory(memory: Memory): Promise<void> {
  if (readOnlyReason) return;
  if (storageMode === 'session') {
    sessionCopy = memory;
    return;
  }
  writeMirror(memory);
  if (storageMode === 'localstorage') return;
  await withRetry((d) => d.put('memory', memory, MAIN_KEY));
}

/** Сведения о хранилище — для раздела «Настройки → Резервная копия»: помогают понять, почему данные могли пропасть. */
export interface StorageInfo {
  mode: 'indexeddb' | 'localstorage' | 'session';
  persisted: boolean | null;
  standalone: boolean;
}
export async function storageInfo(): Promise<StorageInfo> {
  let persisted: boolean | null = null;
  try {
    persisted = (await navigator.storage?.persisted?.()) ?? null;
  } catch {
    persisted = null;
  }
  const standalone =
    (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches) ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return { mode: storageMode, persisted, standalone };
}

export async function backupMemory(memory: Memory, reason: string): Promise<void> {
  if (storageMode !== 'indexeddb') return;
  await withRetry(async (d) => {
    await d.add('backups', { date: new Date().toISOString(), reason, memory });
    await trimBackups(d);
  });
}

export async function listBackups(): Promise<{ key: IDBValidKey; date: string; reason: string }[]> {
  if (storageMode !== 'indexeddb') return [];
  const d = await db();
  const keys = await d.getAllKeys('backups');
  const values = await d.getAll('backups');
  return values.map((v, i) => ({ key: keys[i], date: v.date, reason: v.reason })).reverse();
}

export async function restoreBackup(key: IDBValidKey): Promise<Memory | null> {
  const d = await db();
  const v = await d.get('backups', key);
  return v ? migrateMemory(v.memory) : null;
}

/** Только для тестов. */
export function __resetDbConnection(keepMirror = false) {
  dbPromise = null;
  if (!keepMirror) {
    try {
      localStorage.removeItem(LS_KEY);
    } catch {
      /* нет localStorage */
    }
  }
  storageMode = 'indexeddb';
  readOnlyReason = null;
}
