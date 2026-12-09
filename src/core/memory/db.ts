import { openDB, type IDBPDatabase } from 'idb';
import type { Memory } from './schema';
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
  return migrateMemory(raw);
}

export async function saveMemory(memory: Memory): Promise<void> {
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
  const keys = await d.getAllKeys('backups');
  const excess = keys.length - 5;
  for (let i = 0; i < excess; i++) await d.delete('backups', keys[i]);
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
}
