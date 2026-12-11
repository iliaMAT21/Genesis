/**
 * Загрузить аккаунты из JSON-выгрузки в базу (новую или ту же). Существующие записи с теми же id обновляются,
 * остальные не трогаются — повторный запуск безопасен.
 *
 *   DATABASE_URL=postgres://новая-база node tools/import-accounts.mjs accounts.json
 *
 * Таблицы в новой базе создаются сами. После загрузки поменяй DATABASE_URL на сервере (Render → Environment).
 */
import { readFileSync } from 'node:fs';
import { createStoreFromEnv } from '../store/index.mjs';

const file = process.argv[2];
if (!file) {
  console.error('Укажи файл: node tools/import-accounts.mjs accounts.json');
  process.exit(1);
}
const store = await createStoreFromEnv();
if (!store) {
  console.error('Не задан DATABASE_URL (или GENESIS_DATA_FILE) — некуда загружать.');
  process.exit(1);
}
const dump = JSON.parse(readFileSync(file, 'utf8'));
const r = await store.restore(dump);
await store.close();
console.log(`Готово: загружено аккаунтов — ${r.users}.`);
