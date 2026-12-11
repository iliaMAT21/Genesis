/**
 * Хранилище аккаунтов в PostgreSQL. Работает с любым PostgreSQL 12+: Neon, Supabase, Render Postgres,
 * Amazon RDS, свой сервер. Переезд между ними: поменять DATABASE_URL и перенести данные
 * (pg_dump/pg_restore или выгрузка tools/export-accounts.mjs → tools/import-accounts.mjs). См. docs/ACCOUNTS.md.
 *
 * Только стандартные типы (TEXT, INTEGER, DOUBLE PRECISION, TIMESTAMPTZ, JSONB), без расширений.
 * Схема создаётся и обновляется сама при старте (таблица genesis_meta хранит её версию).
 */
import { DUMP_FORMAT, DUMP_VERSION, checkDump } from './dump.mjs';

/** Миграции схемы по порядку. Новую — только дописывать в конец, старые не менять. */
export const MIGRATIONS = [
  `CREATE TABLE IF NOT EXISTS genesis_users (
     id TEXT PRIMARY KEY,
     login TEXT NOT NULL UNIQUE,
     pass_hash TEXT NOT NULL,
     role TEXT NOT NULL DEFAULT 'student',
     created_at TIMESTAMPTZ NOT NULL
   );
   CREATE TABLE IF NOT EXISTS genesis_sessions (
     token_hash TEXT PRIMARY KEY,
     user_id TEXT NOT NULL REFERENCES genesis_users(id) ON DELETE CASCADE,
     created_at TIMESTAMPTZ NOT NULL,
     expires_at TIMESTAMPTZ NOT NULL
   );
   CREATE INDEX IF NOT EXISTS genesis_sessions_user ON genesis_sessions(user_id);
   CREATE TABLE IF NOT EXISTS genesis_memories (
     user_id TEXT PRIMARY KEY REFERENCES genesis_users(id) ON DELETE CASCADE,
     doc JSONB NOT NULL,
     rev INTEGER NOT NULL,
     updated_at TIMESTAMPTZ NOT NULL
   );
   CREATE TABLE IF NOT EXISTS genesis_usage (
     owner TEXT NOT NULL,
     month TEXT NOT NULL,
     requests INTEGER NOT NULL DEFAULT 0,
     spent_usd DOUBLE PRECISION NOT NULL DEFAULT 0,
     PRIMARY KEY (owner, month)
   );`,
];

export async function createPostgresStore(connectionString) {
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({
    connectionString,
    max: 5,
    // Бесплатные базы «засыпают»: первое подключение может идти несколько секунд.
    connectionTimeoutMillis: 15_000,
    idleTimeoutMillis: 30_000,
  });
  const q = (text, params) => pool.query(text, params);
  const userRow = (r) => r && { id: r.id, login: r.login, passHash: r.pass_hash, role: r.role, createdAt: new Date(r.created_at).toISOString() };
  const memRow = (r) => r && { doc: r.doc, rev: r.rev, updatedAt: new Date(r.updated_at).toISOString() };

  return {
    kind: 'postgres',
    async init() {
      await q('CREATE TABLE IF NOT EXISTS genesis_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
      const cur = Number((await q("SELECT value FROM genesis_meta WHERE key = 'schema_version'")).rows[0]?.value ?? 0);
      for (let v = cur; v < MIGRATIONS.length; v++) {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          await client.query(MIGRATIONS[v]);
          await client.query(
            "INSERT INTO genesis_meta (key, value) VALUES ('schema_version', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value",
            [String(v + 1)],
          );
          await client.query('COMMIT');
        } catch (e) {
          await client.query('ROLLBACK');
          throw e;
        } finally {
          client.release();
        }
      }
    },
    async close() {
      await pool.end();
    },
    async createUser(u) {
      try {
        await q('INSERT INTO genesis_users (id, login, pass_hash, role, created_at) VALUES ($1, $2, $3, $4, $5)', [u.id, u.login, u.passHash, u.role ?? 'student', u.createdAt]);
      } catch (e) {
        if (e?.code === '23505') throw Object.assign(new Error('exists'), { code: 'exists' });
        throw e;
      }
      return u;
    },
    async findUserByLogin(login) {
      return userRow((await q('SELECT * FROM genesis_users WHERE login = $1', [login])).rows[0]) ?? null;
    },
    async getUser(id) {
      return userRow((await q('SELECT * FROM genesis_users WHERE id = $1', [id])).rows[0]) ?? null;
    },
    async countUsers() {
      return Number((await q('SELECT COUNT(*)::int AS n FROM genesis_users')).rows[0].n);
    },
    async deleteUser(id) {
      await q('DELETE FROM genesis_usage WHERE owner = $1', [id]);
      await q('DELETE FROM genesis_users WHERE id = $1', [id]);
    },
    async createSession(s) {
      await q('INSERT INTO genesis_sessions (token_hash, user_id, created_at, expires_at) VALUES ($1, $2, $3, $4)', [s.tokenHash, s.userId, s.createdAt, s.expiresAt]);
    },
    async getSession(tokenHash) {
      const r = (await q('SELECT * FROM genesis_sessions WHERE token_hash = $1', [tokenHash])).rows[0];
      return r ? { tokenHash: r.token_hash, userId: r.user_id, createdAt: new Date(r.created_at).toISOString(), expiresAt: new Date(r.expires_at).toISOString() } : null;
    },
    async deleteSession(tokenHash) {
      await q('DELETE FROM genesis_sessions WHERE token_hash = $1', [tokenHash]);
    },
    async deleteUserSessions(userId) {
      await q('DELETE FROM genesis_sessions WHERE user_id = $1', [userId]);
    },
    async getMemory(userId) {
      return memRow((await q('SELECT doc, rev, updated_at FROM genesis_memories WHERE user_id = $1', [userId])).rows[0]) ?? null;
    },
    async putMemory(userId, doc, baseRev) {
      const now = new Date().toISOString();
      const json = JSON.stringify(doc);
      // Оптимистическая блокировка: запись проходит, только если версия на сервере не изменилась.
      const r = (baseRev ?? 0) === 0
        ? await q('INSERT INTO genesis_memories (user_id, doc, rev, updated_at) VALUES ($1, $2::jsonb, 1, $3) ON CONFLICT (user_id) DO NOTHING RETURNING rev', [userId, json, now])
        : await q('UPDATE genesis_memories SET doc = $2::jsonb, rev = rev + 1, updated_at = $3 WHERE user_id = $1 AND rev = $4 RETURNING rev', [userId, json, now, baseRev]);
      if (r.rows[0]) return { ok: true, rev: r.rows[0].rev };
      return { ok: false, current: await this.getMemory(userId) };
    },
    async getUsage(owner, month) {
      const r = (await q('SELECT requests, spent_usd FROM genesis_usage WHERE owner = $1 AND month = $2', [owner, month])).rows[0];
      return r ? { requests: r.requests, spentUsd: Number(r.spent_usd) } : { requests: 0, spentUsd: 0 };
    },
    async addUsage(owner, month, spentUsd) {
      await q(
        `INSERT INTO genesis_usage (owner, month, requests, spent_usd) VALUES ($1, $2, 1, $3)
         ON CONFLICT (owner, month) DO UPDATE SET requests = genesis_usage.requests + 1, spent_usd = genesis_usage.spent_usd + EXCLUDED.spent_usd`,
        [owner, month, spentUsd],
      );
    },
    async dump() {
      const users = (await q('SELECT * FROM genesis_users ORDER BY created_at')).rows.map(userRow);
      const mems = new Map((await q('SELECT user_id, doc, rev, updated_at FROM genesis_memories')).rows.map((r) => [r.user_id, memRow(r)]));
      const usage = (await q('SELECT owner, month, requests, spent_usd FROM genesis_usage ORDER BY month')).rows;
      const use = (owner) => usage.filter((u) => u.owner === owner).map((u) => ({ month: u.month, requests: u.requests, spentUsd: Number(u.spent_usd) }));
      return {
        format: DUMP_FORMAT,
        version: DUMP_VERSION,
        exportedAt: new Date().toISOString(),
        users: users.map((u) => ({ ...u, memory: mems.get(u.id) ?? null, usage: use(u.id) })),
        serverUsage: use('__server__'),
      };
    },
    async restore(dump) {
      checkDump(dump);
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        for (const u of dump.users) {
          await client.query(
            `INSERT INTO genesis_users (id, login, pass_hash, role, created_at) VALUES ($1, $2, $3, $4, $5)
             ON CONFLICT (id) DO UPDATE SET login = EXCLUDED.login, pass_hash = EXCLUDED.pass_hash, role = EXCLUDED.role`,
            [u.id, u.login, u.passHash, u.role ?? 'student', u.createdAt ?? new Date().toISOString()],
          );
          if (u.memory)
            await client.query(
              `INSERT INTO genesis_memories (user_id, doc, rev, updated_at) VALUES ($1, $2::jsonb, $3, $4)
               ON CONFLICT (user_id) DO UPDATE SET doc = EXCLUDED.doc, rev = EXCLUDED.rev, updated_at = EXCLUDED.updated_at`,
              [u.id, JSON.stringify(u.memory.doc), u.memory.rev ?? 1, u.memory.updatedAt ?? new Date().toISOString()],
            );
          for (const x of u.usage ?? [])
            await client.query(
              `INSERT INTO genesis_usage (owner, month, requests, spent_usd) VALUES ($1, $2, $3, $4)
               ON CONFLICT (owner, month) DO UPDATE SET requests = EXCLUDED.requests, spent_usd = EXCLUDED.spent_usd`,
              [u.id, x.month, x.requests ?? 0, x.spentUsd ?? 0],
            );
        }
        for (const x of dump.serverUsage ?? [])
          await client.query(
            `INSERT INTO genesis_usage (owner, month, requests, spent_usd) VALUES ('__server__', $1, $2, $3)
             ON CONFLICT (owner, month) DO UPDATE SET requests = EXCLUDED.requests, spent_usd = EXCLUDED.spent_usd`,
            [x.month, x.requests ?? 0, x.spentUsd ?? 0],
          );
        await client.query('COMMIT');
      } catch (e) {
        await client.query('ROLLBACK');
        if (e?.code === '23505') throw new Error('Логин из выгрузки уже занят другим аккаунтом в этой базе.');
        throw e;
      } finally {
        client.release();
      }
      return { users: dump.users.length };
    },
  };
}
