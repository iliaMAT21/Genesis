import type { AccountSettings, Memory } from '../memory/schema';
import { exportMemory, migrateMemory, ImportError } from '../memory/io';
import { MEMORY_SCHEMA_VERSION } from '../memory/schema';

/**
 * Аккаунт на сервере GENESIS: вход по логину и паролю, память хранится в базе сервера
 * и объединяется с памятью устройства без потерь (core/sync/merge.ts).
 * Пароль не хранится нигде на устройстве — только токен входа, и он не попадает в резервные копии.
 */
type Fetch = typeof fetch;

export class AccountError extends Error {
  constructor(
    message: string,
    readonly status = 0,
  ) {
    super(message);
  }
}

const base = (url: string) => url.trim().replace(/\/+$/, '');

async function call<T>(f: Fetch, url: string, path: string, init: RequestInit & { token?: string } = {}): Promise<T> {
  const { token, ...rest } = init;
  let res: Response;
  try {
    res = await f(base(url) + path, {
      ...rest,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(rest.headers ?? {}),
      },
    });
  } catch {
    throw new AccountError('Нет связи с сервером GENESIS. Прогресс сохранён на устройстве, синхронизация повторится позже.');
  }
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    /* не JSON */
  }
  if (!res.ok) {
    const msg = (data as { error?: string } | null)?.error;
    throw Object.assign(new AccountError(msg || `Сервер ответил ошибкой ${res.status}.`, res.status), { data });
  }
  return data as T;
}

export interface ServerInfo {
  accounts: boolean;
  registration: 'open' | 'invite' | 'closed';
  ai: boolean;
}

export function serverInfo(url: string, f: Fetch = fetch): Promise<ServerInfo> {
  return call<ServerInfo>(f, url, '/api/info');
}

export interface AuthResult {
  token: string;
  user: { id: string; login: string; role: string };
}

export function register(url: string, login: string, password: string, invite: string, f: Fetch = fetch) {
  return call<AuthResult>(f, url, '/api/account/register', {
    method: 'POST',
    body: JSON.stringify({ login, password, invite }),
  });
}

export function login(url: string, loginName: string, password: string, f: Fetch = fetch) {
  return call<AuthResult>(f, url, '/api/account/login', {
    method: 'POST',
    body: JSON.stringify({ login: loginName, password }),
  });
}

export function logout(acc: AccountSettings, f: Fetch = fetch) {
  return call<{ ok: boolean }>(f, acc.server, '/api/account/logout', {
    method: 'POST',
    token: acc.token,
    body: '{}',
  });
}

export function changePassword(acc: AccountSettings, oldPassword: string, newPassword: string, f: Fetch = fetch) {
  return call<{ token: string }>(f, acc.server, '/api/account/password', {
    method: 'POST',
    token: acc.token,
    body: JSON.stringify({ oldPassword, newPassword }),
  });
}

export function deleteAccount(acc: AccountSettings, password: string, f: Fetch = fetch) {
  return call<{ ok: boolean }>(f, acc.server, '/api/account', {
    method: 'DELETE',
    token: acc.token,
    body: JSON.stringify({ password }),
  });
}

interface Stored {
  doc: unknown;
  rev: number;
}

/**
 * Память из базы. Контрольную сумму здесь не сверяем: PostgreSQL (JSONB) хранит ключи в своём порядке,
 * и сумма по тексту изменилась бы. Целостность обеспечивает сама база; версия схемы проверяется.
 */
export function toMemory(doc: unknown): Memory | undefined {
  if (!doc || typeof doc !== 'object') return undefined;
  const d = doc as Record<string, unknown>;
  const payload = (d.kind === 'memory-export' ? d.memory : d) as Record<string, unknown> | undefined;
  if (!payload || typeof payload !== 'object' || typeof payload.profile !== 'object') return undefined;
  if (typeof payload.schemaVersion === 'number' && payload.schemaVersion > MEMORY_SCHEMA_VERSION) {
    throw new ImportError(`Память в аккаунте записана более новой версией GENESIS (схема ${payload.schemaVersion}). Обнови приложение.`);
  }
  return migrateMemory(payload);
}

/**
 * Полный цикл: скачать память аккаунта → объединить → записать.
 * Если за это время другое устройство успело записать свою версию (конфликт 409), объединяем ещё раз с ней.
 */
export async function syncWithAccount(
  acc: AccountSettings,
  mergeIn: (remote: Memory | undefined) => Memory,
  includeChat: (m: Memory) => boolean,
  f: Fetch = fetch,
): Promise<{ merged: Memory; rev: number; pulled: boolean }> {
  if (!acc.token) throw new AccountError('Нужно войти в аккаунт.');
  let remote = await call<Stored>(f, acc.server, '/api/account/memory', {
    token: acc.token,
  });
  const pulled = !!remote.doc;
  for (let attempt = 0; attempt < 3; attempt++) {
    const merged = mergeIn(toMemory(remote.doc));
    try {
      const r = await call<{ rev: number }>(f, acc.server, '/api/account/memory', {
        method: 'PUT',
        token: acc.token,
        body: JSON.stringify({
          rev: remote.rev,
          doc: exportMemory(merged, { includeChat: includeChat(merged) }),
        }),
      });
      return { merged, rev: r.rev, pulled };
    } catch (e) {
      const cur = (e as { data?: { current?: Stored } }).data?.current;
      if (e instanceof AccountError && e.status === 409 && cur) {
        remote = cur;
        continue;
      }
      throw e;
    }
  }
  throw new AccountError('Не удалось сохранить: память одновременно меняется на другом устройстве. Повтори позже.');
}
