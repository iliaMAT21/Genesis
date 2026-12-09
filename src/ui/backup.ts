import type { Memory } from '../core/memory/schema';
import { exportMemory } from '../core/memory/io';
import { saveJsonFile } from './share';

/** Резервная копия памяти в файл (через меню «Поделиться» на iPhone). Отмечает дату копии. */
export async function exportBackup(memory: Memory, update: (fn: (m: Memory) => void) => void, toast: (t: string) => void, includeChat = true) {
  const name = `genesis-backup-${new Date().toISOString().slice(0, 10)}.json`;
  const res = await saveJsonFile(name, exportMemory(memory, { includeChat }));
  if (res === 'cancelled') return toast('Копия не сохранена.');
  update((m) => void (m.settings.lastExportAt = new Date().toISOString()));
  toast(res === 'shared' ? 'Копия передана. Выбери «Сохранить в Файлы», чтобы она пережила удаление приложения.' : `Файл ${name} скачан.`);
}
