/**
 * Хранилище аккаунтов в памяти процесса (по желанию — с записью в JSON-файл).
 * Для тестов и запуска на своём компьютере. На хостинге без постоянного диска (Render Free)
 * файл стирается при перезапуске — там нужен PostgreSQL (store/postgres.mjs).
 *
 * Интерфейс одинаковый у всех хранилищ (см. store/index.mjs): сервер не знает, где лежат данные.
 */
import { readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs';
import { DUMP_FORMAT, DUMP_VERSION, checkDump } from './dump.mjs';

export function createMemoryStore({ file } = {}) {
  /** @type {{users: Map<string, any>, sessions: Map<string, any>, memories: Map<string, any>, usage: Map<string, any>}} */
  const db = { users: new Map(), sessions: new Map(), memories: new Map(), usage: new Map() };

  const save = () => {
    if (!file) return;
    const data = JSON.stringify({ users: [...db.users.values()], sessions: [...db.sessions.values()], memories: [...db.memories.entries()], usage: [...db.usage.entries()] });
    writeFileSync(file + '.tmp', data);
    renameSync(file + '.tmp', file);
  };
  if (file && existsSync(file)) {
    const raw = JSON.parse(readFileSync(file, 'utf8'));
    for (const u of raw.users ?? []) db.users.set(u.id, u);
    for (const s of raw.sessions ?? []) db.sessions.set(s.tokenHash, s);
    for (const [k, v] of raw.memories ?? []) db.memories.set(k, v);
    for (const [k, v] of raw.usage ?? []) db.usage.set(k, v);
  }

  const byLogin = (login) => [...db.users.values()].find((u) => u.login === login);

  return {
    kind: file ? 'file' : 'memory',
    async init() {},
    async close() {},
    async createUser(user) {
      if (byLogin(user.login)) throw Object.assign(new Error('exists'), { code: 'exists' });
      db.users.set(user.id, { ...user });
      save();
      return user;
    },
    async findUserByLogin(login) {
      return byLogin(login) ?? null;
    },
    async getUser(id) {
      return db.users.get(id) ?? null;
    },
    async countUsers() {
      return db.users.size;
    },
    async deleteUser(id) {
      db.users.delete(id);
      db.memories.delete(id);
      for (const [k, s] of db.sessions) if (s.userId === id) db.sessions.delete(k);
      for (const k of db.usage.keys()) if (k.startsWith(id + '|')) db.usage.delete(k);
      save();
    },
    async createSession(s) {
      db.sessions.set(s.tokenHash, { ...s });
      save();
    },
    async getSession(tokenHash) {
      return db.sessions.get(tokenHash) ?? null;
    },
    async deleteSession(tokenHash) {
      db.sessions.delete(tokenHash);
      save();
    },
    async deleteUserSessions(userId) {
      for (const [k, s] of db.sessions) if (s.userId === userId) db.sessions.delete(k);
      save();
    },
    async getMemory(userId) {
      return db.memories.get(userId) ?? null;
    },
    /** Записать, только если на сервере всё ещё версия baseRev (иначе — конфликт, клиент объединит и повторит). */
    async putMemory(userId, doc, baseRev) {
      const cur = db.memories.get(userId);
      if ((cur?.rev ?? 0) !== (baseRev ?? 0)) return { ok: false, current: cur ?? null };
      const next = { doc, rev: (cur?.rev ?? 0) + 1, updatedAt: new Date().toISOString() };
      db.memories.set(userId, next);
      save();
      return { ok: true, rev: next.rev };
    },
    async getUsage(userId, month) {
      return db.usage.get(`${userId}|${month}`) ?? { requests: 0, spentUsd: 0 };
    },
    async addUsage(userId, month, spentUsd) {
      const k = `${userId}|${month}`;
      const cur = db.usage.get(k) ?? { requests: 0, spentUsd: 0 };
      db.usage.set(k, { requests: cur.requests + 1, spentUsd: cur.spentUsd + spentUsd });
      save();
    },
    async dump() {
      const users = [...db.users.values()].map((u) => ({
        ...u,
        memory: db.memories.get(u.id) ?? null,
        usage: [...db.usage.entries()].filter(([k]) => k.startsWith(u.id + '|')).map(([k, v]) => ({ month: k.split('|')[1], ...v })),
      }));
      const server = [...db.usage.entries()].filter(([k]) => k.startsWith('__server__|')).map(([k, v]) => ({ month: k.split('|')[1], ...v }));
      return { format: DUMP_FORMAT, version: DUMP_VERSION, exportedAt: new Date().toISOString(), users, serverUsage: server };
    },
    async restore(dump) {
      checkDump(dump);
      for (const u of dump.users) {
        const { memory, usage, ...user } = u;
        if ([...db.users.values()].some((x) => x.login === user.login && x.id !== user.id)) throw new Error(`Логин ${user.login} уже занят другим аккаунтом.`);
        db.users.set(user.id, user);
        if (memory) db.memories.set(user.id, memory);
        for (const x of usage ?? []) db.usage.set(`${user.id}|${x.month}`, { requests: x.requests, spentUsd: x.spentUsd });
      }
      for (const x of dump.serverUsage ?? []) db.usage.set(`__server__|${x.month}`, { requests: x.requests, spentUsd: x.spentUsd });
      save();
      return { users: dump.users.length };
    },
  };
}
