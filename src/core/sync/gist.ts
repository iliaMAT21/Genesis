import type { Memory } from '../memory/schema';
import { exportMemory, parseImport } from '../memory/io';

/**
 * Синхронизация через секретный gist в GitHub-аккаунте ученика.
 * Бесплатно, без своего сервера. Токен (право только «gist») хранится лишь на устройстве и не попадает в копии.
 * В gist лежит та же резервная копия, что и при экспорте в файл (с контрольной суммой, без токенов).
 */
export const GIST_FILE = 'genesis-memory.json';
export const GIST_DESCRIPTION = 'GENESIS — синхронизация прогресса (не удалять)';
const API = 'https://api.github.com';

type Fetch = typeof fetch;

export class SyncError extends Error {}

function headers(token: string) {
  return { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' };
}

async function call(f: Fetch, token: string, path: string, init: RequestInit = {}) {
  let res: Response;
  try {
    res = await f(API + path, { ...init, headers: { ...headers(token), ...(init.headers ?? {}) } });
  } catch {
    throw new SyncError('Нет связи с GitHub. Прогресс сохранён на устройстве, синхронизация повторится позже.');
  }
  if (res.status === 401) throw new SyncError('GitHub не принял токен: он неверный или истёк. Создай новый токен с правом gist.');
  if (res.status === 403 || res.status === 404) throw new SyncError(`GitHub отказал (код ${res.status}). Проверь, что у токена есть право gist.`);
  if (!res.ok) throw new SyncError(`GitHub ответил ошибкой ${res.status}.`);
  return res.json();
}

/** Найти gist GENESIS: по сохранённому id или по описанию среди gist-ов пользователя. */
export async function findGist(token: string, gistId: string | undefined, f: Fetch = fetch): Promise<string | undefined> {
  if (gistId) return gistId;
  for (let page = 1; page <= 5; page++) {
    const list = (await call(f, token, `/gists?per_page=100&page=${page}`)) as { id: string; description: string | null; files: Record<string, unknown> }[];
    const hit = list.find((g) => g.files?.[GIST_FILE] && g.description === GIST_DESCRIPTION);
    if (hit) return hit.id;
    if (list.length < 100) break;
  }
  return undefined;
}

/** Скачать память из gist (или undefined, если gist пустой). */
export async function pullGist(token: string, gistId: string, f: Fetch = fetch): Promise<Memory | undefined> {
  const g = (await call(f, token, `/gists/${gistId}`)) as { files: Record<string, { content?: string; truncated?: boolean; raw_url?: string }> };
  const file = g.files?.[GIST_FILE];
  if (!file) return undefined;
  let text = file.content ?? '';
  // Большие файлы GitHub отдаёт обрезанными — тогда читаем полный текст по raw_url.
  if (file.truncated && file.raw_url) {
    try {
      text = await (await f(file.raw_url)).text();
    } catch {
      throw new SyncError('Не удалось скачать полную копию из GitHub.');
    }
  }
  if (!text.trim()) return undefined;
  return parseImport(text);
}

/** Записать память в gist; создаёт секретный gist, если его ещё нет. Возвращает id. */
export async function pushGist(token: string, gistId: string | undefined, memory: Memory, includeChat: boolean, f: Fetch = fetch): Promise<string> {
  const content = JSON.stringify(exportMemory(memory, { includeChat }));
  const body = { description: GIST_DESCRIPTION, files: { [GIST_FILE]: { content } } };
  if (gistId) {
    await call(f, token, `/gists/${gistId}`, { method: 'PATCH', body: JSON.stringify(body) });
    return gistId;
  }
  const created = (await call(f, token, '/gists', { method: 'POST', body: JSON.stringify({ ...body, public: false }) })) as { id: string };
  return created.id;
}

/**
 * Полный цикл: найти gist → скачать → объединить (через mergeIn, чтобы учесть изменения, сделанные во время загрузки) → загрузить.
 */
export async function syncWithGist(
  token: string,
  gistId: string | undefined,
  mergeIn: (remote: Memory | undefined) => Memory,
  includeChat: (m: Memory) => boolean,
  f: Fetch = fetch,
): Promise<{ gistId: string; merged: Memory; pulled: boolean }> {
  if (!token.trim()) throw new SyncError('Нет токена GitHub.');
  const id = await findGist(token, gistId, f);
  const remote = id ? await pullGist(token, id, f) : undefined;
  const merged = mergeIn(remote);
  const newId = await pushGist(token, id, merged, includeChat(merged), f);
  return { gistId: newId, merged, pulled: !!remote };
}
