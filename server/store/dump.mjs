/**
 * Формат выгрузки всех аккаунтов — для переезда между базами любого типа.
 * Это обычный JSON: аккаунты (с хэшем пароля, не с паролем), память каждого ученика, расходы на ИИ по месяцам.
 * Сессии не выгружаются: после переезда все просто войдут заново.
 *
 * {
 *   "format": "genesis-accounts", "version": 1, "exportedAt": "...",
 *   "users": [{ "id", "login", "passHash", "role", "createdAt",
 *               "memory": { "doc": {...}, "rev": 3, "updatedAt": "..." } | null,
 *               "usage": [{ "month": "2026-12", "requests": 10, "spentUsd": 0.31 }] }],
 *   "serverUsage": [{ "month", "requests", "spentUsd" }]
 * }
 */
export const DUMP_FORMAT = 'genesis-accounts';
export const DUMP_VERSION = 1;

export function checkDump(dump) {
  if (!dump || dump.format !== DUMP_FORMAT) throw new Error('Это не выгрузка аккаунтов GENESIS.');
  if (dump.version > DUMP_VERSION) throw new Error(`Выгрузка сделана более новой версией сервера (${dump.version}). Обнови сервер.`);
  if (!Array.isArray(dump.users)) throw new Error('В выгрузке нет списка аккаунтов.');
  for (const u of dump.users) {
    if (!u || typeof u.id !== 'string' || typeof u.login !== 'string' || typeof u.passHash !== 'string') throw new Error('Повреждённая запись аккаунта в выгрузке.');
  }
}
