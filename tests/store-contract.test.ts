import { describe, it, expect, beforeAll, afterAll } from 'vitest';

/**
 * Одинаковое поведение всех хранилищ аккаунтов. Новое хранилище (другая база) должно пройти эти же проверки —
 * тогда остальной сервер с ним заработает без изменений.
 * PostgreSQL проверяется, если задан GENESIS_TEST_DATABASE_URL (например, локальная база или ветка Neon).
 */
/* eslint-disable @typescript-eslint/ban-ts-comment, @typescript-eslint/no-explicit-any */
// @ts-ignore
const { createMemoryStore } = await import('../server/store/memory.mjs');
// @ts-ignore
const { createPostgresStore } = await import('../server/store/postgres.mjs');

const PG = process.env.GENESIS_TEST_DATABASE_URL;

const factories: [string, () => Promise<any>, boolean][] = [
  ['память', async () => createMemoryStore(), true],
  [
    'PostgreSQL',
    async () => {
      const s = await createPostgresStore(PG);
      await s.init();
      await s.init(); // повторный запуск миграций безопасен
      return s;
    },
    !!PG,
  ],
];

for (const [name, make, enabled] of factories) {
  describe.skipIf(!enabled)(`хранилище аккаунтов: ${name}`, () => {
    let s: any;
    const id = () => `u-${Math.random().toString(36).slice(2)}`;
    beforeAll(async () => {
      s = await make();
    });
    afterAll(async () => {
      await s?.close();
    });

    it('пользователи: создание, поиск, уникальный логин', async () => {
      const u = {
        id: id(),
        login: `l${Date.now()}${Math.random().toString(36).slice(2, 6)}`,
        passHash: 'scrypt$x',
        role: 'student',
        createdAt: new Date().toISOString(),
      };
      await s.createUser(u);
      expect((await s.findUserByLogin(u.login))?.id).toBe(u.id);
      expect((await s.getUser(u.id))?.login).toBe(u.login);
      await expect(s.createUser({ ...u, id: id() })).rejects.toMatchObject({
        code: 'exists',
      });
    });

    it('сессии и удаление пользователя со всеми данными', async () => {
      const u = {
        id: id(),
        login: `d${Math.random().toString(36).slice(2, 10)}`,
        passHash: 'h',
        role: 'student',
        createdAt: new Date().toISOString(),
      };
      await s.createUser(u);
      await s.createSession({
        tokenHash: `t-${u.id}`,
        userId: u.id,
        createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 1e6).toISOString(),
      });
      expect((await s.getSession(`t-${u.id}`))?.userId).toBe(u.id);
      await s.putMemory(u.id, { a: 1 }, 0);
      await s.addUsage(u.id, '2026-12', 0.5);
      await s.deleteUser(u.id);
      expect(await s.getUser(u.id)).toBeNull();
      expect(await s.getSession(`t-${u.id}`)).toBeNull();
      expect(await s.getMemory(u.id)).toBeNull();
      expect((await s.getUsage(u.id, '2026-12')).requests).toBe(0);
    });

    it('память: версии и конфликт при устаревшей версии', async () => {
      const u = {
        id: id(),
        login: `m${Math.random().toString(36).slice(2, 10)}`,
        passHash: 'h',
        role: 'student',
        createdAt: new Date().toISOString(),
      };
      await s.createUser(u);
      expect(await s.getMemory(u.id)).toBeNull();
      expect(await s.putMemory(u.id, { v: 1, текст: 'привет' }, 0)).toEqual({
        ok: true,
        rev: 1,
      });
      expect(await s.putMemory(u.id, { v: 2 }, 1)).toEqual({
        ok: true,
        rev: 2,
      });
      const stale = await s.putMemory(u.id, { v: 3 }, 1);
      expect(stale.ok).toBe(false);
      expect(stale.current.doc).toEqual({ v: 2 });
      const zero = await s.putMemory(u.id, { v: 4 }, 0);
      expect(zero.ok).toBe(false);
      expect((await s.getMemory(u.id)).rev).toBe(2);
    });

    it('расходы складываются по месяцам', async () => {
      const owner = id();
      await s.addUsage(owner, '2026-12', 0.1);
      await s.addUsage(owner, '2026-12', 0.2);
      const u = await s.getUsage(owner, '2026-12');
      expect(u.requests).toBe(2);
      expect(u.spentUsd).toBeCloseTo(0.3);
    });

    it('выгрузка → загрузка: тот же формат у всех хранилищ, переезд в память и обратно', async () => {
      const u = {
        id: id(),
        login: `x${Math.random().toString(36).slice(2, 10)}`,
        passHash: 'scrypt$1',
        role: 'owner',
        createdAt: new Date().toISOString(),
      };
      await s.createUser(u);
      await s.putMemory(u.id, { kind: 'memory-export', memory: { profile: { onboarded: true } } }, 0);
      await s.addUsage(u.id, '2026-11', 1.5);
      const dump = await s.dump();
      expect(dump.format).toBe('genesis-accounts');
      const mine = dump.users.find((x: any) => x.id === u.id);
      expect(mine).toMatchObject({
        login: u.login,
        passHash: 'scrypt$1',
        role: 'owner',
      });
      expect(mine.memory.doc.memory.profile.onboarded).toBe(true);
      expect(mine.usage).toEqual([{ month: '2026-11', requests: 1, spentUsd: 1.5 }]);

      // В другое хранилище (другую «базу») — и обратно.
      const other = createMemoryStore();
      await other.restore(JSON.parse(JSON.stringify(dump)));
      expect((await other.findUserByLogin(u.login))?.passHash).toBe('scrypt$1');
      const back = await other.dump();
      await s.restore(back);
      expect((await s.getMemory(u.id)).doc.memory.profile.onboarded).toBe(true);
    });
  });
}
