import type { Memory, InstalledPack } from '../core/memory/schema';
import { installPack, removePack, validatePack, type ContentPack } from './registry';

/**
 * Пакеты знаний: темы и уроки, добавленные без изменения кода (файл JSON формата genesis-content).
 * Хранятся в памяти ученика (IndexedDB), у каждого — история версий для отката.
 * Структурная проверка не равна научной: статус материала показывается в уроке.
 */

export function loadInstalledPacks(m: Memory): string[] {
  const errors: string[] = [];
  for (const p of m.contentPacks) {
    if (!p.enabled) continue;
    try {
      const pack = JSON.parse(p.json) as ContentPack;
      const e = validatePack(pack);
      if (e.length) errors.push(`${p.title}: ${e[0]}`);
      else installPack(pack);
    } catch {
      errors.push(`${p.title}: файл пакета повреждён.`);
    }
  }
  return errors;
}

/** Установить или обновить пакет. Возвращает ошибки проверки (пусто — успех). */
export function installPackFromJson(m: Memory, json: string, now: Date = new Date()): { errors: string[]; pack?: ContentPack } {
  let pack: ContentPack;
  try {
    pack = JSON.parse(json);
  } catch {
    return { errors: ['Файл не является корректным JSON.'] };
  }
  const errors = validatePack(pack);
  if (errors.length) return { errors };
  delete m.tombstones[`pack:${pack.id}`];
  const existing = m.contentPacks.find((p) => p.id === pack.id);
  const text = JSON.stringify(pack);
  if (existing) {
    existing.history.unshift({ version: existing.version, installedAt: existing.installedAt, json: existing.json });
    existing.history = existing.history.slice(0, 5);
    Object.assign(existing, { title: pack.title, version: pack.version, installedAt: now.toISOString(), json: text, enabled: true });
  } else {
    const entry: InstalledPack = { id: pack.id, title: pack.title, version: pack.version, installedAt: now.toISOString(), enabled: true, history: [], json: text };
    m.contentPacks.push(entry);
  }
  installPack(pack);
  m.planHistory.push({ date: now.toISOString(), description: `Подключён пакет знаний «${pack.title}» v${pack.version}.`, source: 'user' });
  return { errors: [], pack };
}

/** Откат к предыдущей версии пакета. */
export function rollbackPack(m: Memory, id: string, now: Date = new Date()): boolean {
  const p = m.contentPacks.find((x) => x.id === id);
  const prev = p?.history.shift();
  if (!p || !prev) return false;
  p.version = prev.version;
  p.json = prev.json;
  p.installedAt = now.toISOString();
  if (p.enabled) installPack(JSON.parse(prev.json));
  m.planHistory.push({ date: now.toISOString(), description: `Пакет «${p.title}» откатан к версии ${prev.version}.`, source: 'user' });
  return true;
}

export function setPackEnabled(m: Memory, id: string, enabled: boolean) {
  const p = m.contentPacks.find((x) => x.id === id);
  if (!p) return;
  p.enabled = enabled;
  if (enabled) installPack(JSON.parse(p.json));
  else removePack(id);
}

/** Удаление пакета не трогает прогресс: ответы и попытки по его темам остаются в памяти. */
export function deletePack(m: Memory, id: string, now: Date = new Date()) {
  const p = m.contentPacks.find((x) => x.id === id);
  if (!p) return;
  removePack(id);
  m.contentPacks = m.contentPacks.filter((x) => x.id !== id);
  m.tombstones[`pack:${id}`] = now.toISOString();
  m.planHistory.push({ date: now.toISOString(), description: `Пакет «${p.title}» отключён и удалён (прогресс по его темам сохранён).`, source: 'user' });
}
