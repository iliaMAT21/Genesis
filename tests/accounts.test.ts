import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import type { AddressInfo } from 'node:net';
import { createEmptyMemory } from '../src/core/memory/defaults';
import { mergeMemory } from '../src/core/sync/merge';
import { recordQuestion } from '../src/core/learning/engine';
import { register, login, logout, serverInfo, syncWithAccount, deleteAccount, changePassword, AccountError } from '../src/core/sync/account';
import type { AccountSettings, Memory } from '../src/core/memory/schema';

// Сервер читает переменные окружения при импорте.
process.env.GENESIS_ACCESS_TOKEN = 'owner-token';
process.env.GENESIS_REGISTRATION = 'invite';
process.env.GENESIS_INVITE_CODE = 'космос';
process.env.GENESIS_USAGE_FILE = `${process.env.TMPDIR || '/tmp'}/genesis-usage-acc-${process.pid}.json`;
delete process.env.ANTHROPIC_API_KEY;
delete process.env.ANTHROPIC_AUTH_TOKEN;

/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-ignore — JS-модули сервера без типов
const mod = await import('../server/index.mjs');
// @ts-ignore
const { createMemoryStore } = await import('../server/store/memory.mjs');
// @ts-ignore
const acc = await import('../server/accounts.mjs');
/* eslint-enable @typescript-eslint/ban-ts-comment */
const { server, setStore, _resetRateLimit } = mod as {
  server: import('node:http').Server;
  setStore: (s: unknown) => Promise<void>;
  _resetRateLimit: () => void;
};
const { hashPassword, verifyPassword, normalizeLogin, registrationMode, _resetAttempts } = acc as {
  hashPassword: (p: string) => Promise<string>;
  verifyPassword: (p: string, h: string) => Promise<boolean>;
  normalizeLogin: (l: string) => string | null;
  registrationMode: (env: Record<string, string>) => string;
  _resetAttempts: () => void;
};

let base = '';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let store: any;
beforeAll(async () => {
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));
beforeEach(async () => {
  store = createMemoryStore();
  await setStore(store);
  _resetAttempts();
  _resetRateLimit();
});

const device = (q: string): Memory => {
  const m = createEmptyMemory();
  m.profile.onboarded = true;
  recordQuestion(m, q);
  return m;
};

const accOf = (token: string, loginName = 'ilya'): AccountSettings => ({
  server: base,
  login: loginName,
  token,
  rev: 0,
});

describe('аккаунты: сервер', () => {
  it('пароль хранится как хэш scrypt и проверяется', async () => {
    const h = await hashPassword('очень-секретно');
    expect(h).toMatch(/^scrypt\$/);
    expect(h).not.toMatch(/очень/);
    expect(await verifyPassword('очень-секретно', h)).toBe(true);
    expect(await verifyPassword('не тот', h)).toBe(false);
  });

  it('логин нормализуется; режим регистрации без кода — закрыта', () => {
    expect(normalizeLogin('  Ilya.Kradko@Mail.ru ')).toBe('ilya.kradko@mail.ru');
    expect(normalizeLogin('я')).toBeNull();
    expect(registrationMode({ GENESIS_REGISTRATION: 'invite' })).toBe('closed');
    expect(registrationMode({ GENESIS_REGISTRATION: 'open' })).toBe('open');
  });

  it('/api/info без входа: аккаунты включены, регистрация по приглашению', async () => {
    expect(await serverInfo(base)).toEqual({
      accounts: true,
      registration: 'invite',
      ai: false,
    });
  });

  it('регистрация только с верным кодом; первый аккаунт — владелец; логин уникален', async () => {
    await expect(register(base, 'ilya', 'пароль-123', 'не тот')).rejects.toThrow(/код приглашения/);
    const r = await register(base, 'Ilya', 'пароль-123', 'космос');
    expect(r.token).toMatch(/^gs_/);
    expect(r.user).toMatchObject({ login: 'ilya', role: 'owner' });
    await expect(register(base, 'ilya', 'другой-пароль', 'космос')).rejects.toThrow(/занят/);
    const second = await register(base, 'friend', 'пароль-456', 'космос');
    expect(second.user.role).toBe('student');
    // В базе — только хэш токена и пароля.
    const dump = JSON.stringify(await store.dump());
    expect(dump).not.toMatch(/пароль-123|gs_/);
  });

  it('вход: неверный пароль — 401, после 10 попыток — 429', async () => {
    await register(base, 'ilya', 'пароль-123', 'космос');
    await expect(login(base, 'ilya', 'неверный')).rejects.toMatchObject({
      status: 401,
    });
    for (let i = 0; i < 9; i++) await login(base, 'ilya', 'неверный').catch(() => undefined);
    await expect(login(base, 'ilya', 'пароль-123')).rejects.toMatchObject({
      status: 429,
    });
  });

  it('токен входа открывает ИИ-методы; после выхода — нет', async () => {
    const { token } = await register(base, 'ilya', 'пароль-123', 'космос');
    const h = await fetch(`${base}/api/health`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(h.status).toBe(200);
    const t = await fetch(`${base}/api/tutor`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'привет' }] }),
    });
    expect(t.status).toBe(503); // ключа API в тестах нет — но доступ пропущен
    const a = await fetch(`${base}/api/adapt`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ portrait: {} }),
    });
    expect(a.status).toBe(503);
    await logout(accOf(token));
    const after = await fetch(`${base}/api/health`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(after.status).toBe(401);
    expect((await after.json()).error).toMatch(/Войди заново/);
    const fake = await fetch(`${base}/api/health`, {
      headers: { Authorization: 'Bearer gs_fake' },
    });
    expect(fake.status).toBe(401);
  });

  it('владелец с паролем сервера работает как раньше', async () => {
    const h = await fetch(`${base}/api/health`, {
      headers: { Authorization: 'Bearer owner-token' },
    });
    expect(h.status).toBe(200);
    expect((await h.json()).accounts).toBe(true);
  });

  it('смена пароля выкидывает старые входы; удаление аккаунта требует пароль', async () => {
    const { token } = await register(base, 'ilya', 'пароль-123', 'космос');
    const { token: t2 } = await changePassword(accOf(token), 'пароль-123', 'новый-пароль');
    expect(
      (
        await fetch(`${base}/api/account/me`, {
          headers: { Authorization: `Bearer ${token}` },
        })
      ).status,
    ).toBe(401);
    expect(
      (
        await fetch(`${base}/api/account/me`, {
          headers: { Authorization: `Bearer ${t2}` },
        })
      ).status,
    ).toBe(200);
    await expect(login(base, 'ilya', 'новый-пароль')).resolves.toBeTruthy();
    await expect(deleteAccount(accOf(t2), 'не тот')).rejects.toBeInstanceOf(AccountError);
    await deleteAccount(accOf(t2), 'новый-пароль');
    await expect(login(base, 'ilya', 'новый-пароль')).rejects.toMatchObject({
      status: 401,
    });
    expect(await store.countUsers()).toBe(0);
  });
});

describe('аккаунты: синхронизация устройств', () => {
  it('телефон и компьютер объединяются через аккаунт без потерь', async () => {
    const { token } = await register(base, 'ilya', 'пароль-123', 'космос');
    let phone = device('вопрос с телефона');
    let laptop = device('вопрос с компьютера');

    const r1 = await syncWithAccount(
      accOf(token),
      (remote) => (remote ? mergeMemory(phone, remote) : phone),
      () => true,
    );
    expect(r1.pulled).toBe(false);
    expect(r1.rev).toBe(1);
    phone = r1.merged;

    const r2 = await syncWithAccount(
      accOf(token),
      (remote) => (remote ? mergeMemory(laptop, remote) : laptop),
      () => true,
    );
    expect(r2.pulled).toBe(true);
    laptop = r2.merged;
    expect(laptop.questions.map((q) => q.text).sort()).toEqual(['вопрос с компьютера', 'вопрос с телефона']);

    const r3 = await syncWithAccount(
      { ...accOf(token), rev: r1.rev },
      (remote) => (remote ? mergeMemory(phone, remote) : phone),
      () => true,
    );
    expect(r3.merged.questions).toHaveLength(2);
    expect(r3.rev).toBe(3);
  });

  it('конфликт версий: если другое устройство успело записать, объединяем ещё раз', async () => {
    const { token } = await register(base, 'ilya', 'пароль-123', 'космос');
    const user = await store.findUserByLogin('ilya');
    const a = device('A');
    let first = true;
    const res = await syncWithAccount(
      accOf(token),
      (remote) => {
        // Пока «телефон» объединял, «компьютер» записал свою версию.
        if (first) {
          first = false;
          void store.putMemory(user.id, { kind: 'memory-export', memory: device('B') }, 0);
        }
        return remote ? mergeMemory(a, remote) : a;
      },
      () => true,
    );
    expect(res.merged.questions.map((q) => q.text).sort()).toEqual(['A', 'B']);
  });

  it('чужая память недоступна: у каждого аккаунта своя', async () => {
    const one = await register(base, 'ilya', 'пароль-123', 'космос');
    const two = await register(base, 'friend', 'пароль-456', 'космос');
    await syncWithAccount(
      accOf(one.token),
      () => device('секрет Ильи'),
      () => true,
    );
    const r = await syncWithAccount(
      accOf(two.token, 'friend'),
      (remote) => (remote ? mergeMemory(device('мой'), remote) : device('мой')),
      () => true,
    );
    expect(r.pulled).toBe(false);
    expect(r.merged.questions.map((q) => q.text)).toEqual(['мой']);
  });
});

describe('переезд между базами', () => {
  it('выгрузка из одной базы загружается в другую: вход и память на месте', async () => {
    const { token } = await register(base, 'ilya', 'пароль-123', 'космос');
    await syncWithAccount(
      accOf(token),
      () => device('мой прогресс'),
      () => true,
    );
    const dump = await store.dump();
    expect(dump.format).toBe('genesis-accounts');

    const other = createMemoryStore();
    await other.restore(JSON.parse(JSON.stringify(dump)));
    await setStore(other);
    const r = await login(base, 'ilya', 'пароль-123');
    const synced = await syncWithAccount(
      accOf(r.token),
      (remote) => remote!,
      () => true,
    );
    expect(synced.merged.questions.map((q) => q.text)).toEqual(['мой прогресс']);
    // Повторная загрузка безопасна.
    await expect(other.restore(dump)).resolves.toEqual({ users: 1 });
    await expect(other.restore({ format: 'что-то другое' })).rejects.toThrow(/не выгрузка/);
  });
});

const PG = process.env.GENESIS_TEST_DATABASE_URL;
describe.skipIf(!PG)('аккаунты на настоящем PostgreSQL', () => {
  it('регистрация, синхронизация двух устройств и конфликт — через JSONB (порядок ключей меняется)', async () => {
    // @ts-ignore — JS-модуль сервера без типов
    const { createPostgresStore } = await import('../server/store/postgres.mjs');
    const pg = await createPostgresStore(PG);
    await pg.init();
    await setStore(pg);
    const name = `e2e${Date.now()}`;
    const { token } = await register(base, name, 'пароль-123', 'космос');
    const phone = device('вопрос с телефона');
    phone.learner.intake.push({
      q: 'Как тебе проще?',
      a: 'Сначала попробовать',
      date: new Date().toISOString(),
    });
    await syncWithAccount(
      accOf(token, name),
      () => phone,
      () => true,
    );
    const r = await syncWithAccount(
      accOf(token, name),
      (remote) => mergeMemory(device('вопрос с компьютера'), remote!),
      () => true,
    );
    expect(r.pulled).toBe(true);
    expect(r.merged.questions.map((q) => q.text).sort()).toEqual(['вопрос с компьютера', 'вопрос с телефона']);
    expect(r.merged.learner.intake[0].a).toBe('Сначала попробовать');
    const user = await pg.findUserByLogin(name);
    await pg.deleteUser(user.id);
    await pg.close();
  });
});
