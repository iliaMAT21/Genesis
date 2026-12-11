/**
 * Выбор хранилища аккаунтов по переменным окружения.
 *   DATABASE_URL       — PostgreSQL (Neon, Supabase, Render Postgres, свой сервер…). Основной вариант.
 *   GENESIS_DATA_FILE  — JSON-файл на диске сервера (только для запуска на своём компьютере).
 *   ни того, ни другого — аккаунты выключены, приложение работает как раньше (данные только на устройстве).
 *
 * Чтобы добавить базу другого типа (MySQL, MongoDB, Firestore…), достаточно написать модуль
 * с теми же методами, что в store/memory.mjs, и выбрать его здесь. Остальной сервер не меняется.
 */
import { createMemoryStore } from './memory.mjs';

export async function createStoreFromEnv(env = process.env) {
  if (env.DATABASE_URL) {
    const { createPostgresStore } = await import('./postgres.mjs');
    const store = await createPostgresStore(env.DATABASE_URL);
    await store.init();
    return store;
  }
  if (env.GENESIS_DATA_FILE) {
    const store = createMemoryStore({ file: env.GENESIS_DATA_FILE });
    await store.init();
    return store;
  }
  return null;
}

export { createMemoryStore };
