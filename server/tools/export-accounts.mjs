/**
 * Выгрузить все аккаунты GENESIS в JSON-файл (для переезда на другую базу или резервной копии).
 *
 *   DATABASE_URL=postgres://… node tools/export-accounts.mjs accounts.json
 *   GENESIS_DATA_FILE=data.json node tools/export-accounts.mjs accounts.json
 *
 * В файле — хэши паролей и память учеников: храни его как секрет и не клади в публичный репозиторий.
 */
import { writeFileSync } from 'node:fs';
import { createStoreFromEnv } from '../store/index.mjs';

const out = process.argv[2];
if (!out) {
  console.error('Укажи файл: node tools/export-accounts.mjs accounts.json');
  process.exit(1);
}
const store = await createStoreFromEnv();
if (!store) {
  console.error('Не задан DATABASE_URL (или GENESIS_DATA_FILE) — нечего выгружать.');
  process.exit(1);
}
const dump = await store.dump();
writeFileSync(out, JSON.stringify(dump, null, 2), { mode: 0o600 });
await store.close();
console.log(`Готово: ${dump.users.length} аккаунтов → ${out}`);
