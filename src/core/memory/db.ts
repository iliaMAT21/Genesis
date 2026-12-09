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
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(database) {
        if (!database.objectStoreNames.contains('memory')) database.createObjectStore('memory');
        if (!database.objectStoreNames.contains('backups')) database.createObjectStore('backups', { autoIncrement: true });
      },
    });
  }
  return dbPromise;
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
    return await loadFromIdb();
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

async function loadFromIdb(): Promise<Memory> {
  const d = await db();
  const raw = await d.get('memory', MAIN_KEY);
  if (!raw) {
    const fresh = createEmptyMemory();
    await d.put('memory', fresh, MAIN_KEY);
    return fresh;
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

export async function saveMemory(memory: Memory): Promise<void> {
  if (readOnlyReason) return;
  if (storageMode === 'localstorage') return localStorage.setItem(LS_KEY, JSON.stringify(memory));
  if (storageMode === 'session') {
    sessionCopy = memory;
    return;
  }
  const d = await db();
  await d.put('memory', memory, MAIN_KEY);
}

export async function backupMemory(memory: Memory, reason: string): Promise<void> {
  if (storageMode !== 'indexeddb') return;
  const d = await db();
  await d.add('backups', { date: new Date().toISOString(), reason, memory });
  await trimBackups(d);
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
export function __resetDbConnection() {
  dbPromise = null;
  storageMode = 'indexeddb';
  readOnlyReason = null;
}
