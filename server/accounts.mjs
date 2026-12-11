/**
 * Аккаунты GENESIS: регистрация, вход, хранение памяти ученика на сервере.
 *
 * Безопасность:
 *  - пароль хранится только как хэш scrypt с солью (встроенный node:crypto, без сторонних библиотек);
 *  - токен входа случайный (32 байта), в базе лежит только его SHA-256 — утечка базы не даёт войти;
 *  - регистрация по коду приглашения (GENESIS_REGISTRATION=invite + GENESIS_INVITE_CODE), открытая или закрытая;
 *  - ограничение попыток входа: 10 за 15 минут на пару «IP + логин».
 */
import { randomBytes, scrypt as scryptCb, timingSafeEqual, createHash, randomUUID } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCb);
const N = 16384;
const R = 8;
const P = 1;
const KEYLEN = 32;
export const SESSION_DAYS = 180;
export const TOKEN_PREFIX = 'gs_';

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, KEYLEN, { N, r: R, p: P });
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(password, stored) {
  const [alg, n, r, p, saltB64, keyB64] = String(stored).split('$');
  if (alg !== 'scrypt') return false;
  const want = Buffer.from(keyB64, 'base64');
  const got = await scrypt(password, Buffer.from(saltB64, 'base64'), want.length, { N: Number(n), r: Number(r), p: Number(p) });
  return got.length === want.length && timingSafeEqual(got, want);
}

export const hashToken = (token) => createHash('sha256').update(token).digest('hex');

/** Логин: 3–40 символов, латиница, цифры и . _ - @ (можно email). Регистр не важен. */
export function normalizeLogin(raw) {
  const login = String(raw ?? '').trim().toLowerCase();
  if (!/^[a-z0-9._@-]{3,40}$/.test(login)) return null;
  return login;
}

export function passwordProblem(pw) {
  if (typeof pw !== 'string' || pw.length < 8) return 'Пароль — минимум 8 символов.';
  if (pw.length > 200) return 'Слишком длинный пароль.';
  return null;
}

/** Режим регистрации из окружения. invite без кода = закрыта. */
export function registrationMode(env = process.env) {
  const mode = (env.GENESIS_REGISTRATION || 'invite').toLowerCase();
  if (mode === 'open') return 'open';
  if (mode === 'closed') return 'closed';
  return env.GENESIS_INVITE_CODE ? 'invite' : 'closed';
}

function sameText(a, b) {
  const x = Buffer.from(String(a ?? '').trim());
  const y = Buffer.from(String(b ?? '').trim());
  return x.length === y.length && timingSafeEqual(x, y);
}

const attempts = new Map();
function tooManyAttempts(key) {
  const now = Date.now();
  const arr = (attempts.get(key) || []).filter((t) => now - t < 15 * 60_000);
  attempts.set(key, arr);
  return arr.length >= 10;
}
function noteAttempt(key) {
  attempts.set(key, [...(attempts.get(key) || []), Date.now()]);
}
export function _resetAttempts() {
  attempts.clear();
}

async function newSession(store, userId) {
  const token = TOKEN_PREFIX + randomBytes(32).toString('base64url');
  const now = new Date();
  await store.createSession({ tokenHash: hashToken(token), userId, createdAt: now.toISOString(), expiresAt: new Date(now.getTime() + SESSION_DAYS * 86400_000).toISOString() });
  return token;
}

/** Пользователь по токену из заголовка (или null). Просроченная сессия удаляется. */
export async function userFromToken(store, token) {
  if (!store || !token || !token.startsWith(TOKEN_PREFIX)) return null;
  const s = await store.getSession(hashToken(token));
  if (!s) return null;
  if (new Date(s.expiresAt).getTime() < Date.now()) {
    await store.deleteSession(s.tokenHash);
    return null;
  }
  return store.getUser(s.userId);
}

const publicUser = (u) => ({ id: u.id, login: u.login, role: u.role, createdAt: u.createdAt });

/**
 * Обработчики /api/account/*. Возвращают { status, body }.
 * ctx: { store, env, ip, user (если вошёл), token }
 */
export async function handleAccount(path, method, body, ctx) {
  const { store, env = process.env, ip = '?' } = ctx;
  if (!store) return { status: 503, body: { error: 'Аккаунты на этом сервере не включены (нет базы данных).' } };

  if (path === '/api/account/register' && method === 'POST') {
    const mode = registrationMode(env);
    if (mode === 'closed') return { status: 403, body: { error: 'Регистрация закрыта.' } };
    if (mode === 'invite' && !sameText(body.invite, env.GENESIS_INVITE_CODE)) return { status: 403, body: { error: 'Неверный код приглашения.' } };
    const login = normalizeLogin(body.login);
    if (!login) return { status: 400, body: { error: 'Логин: от 3 до 40 символов — латинские буквы, цифры, точка, дефис, подчёркивание или @.' } };
    const pwErr = passwordProblem(body.password);
    if (pwErr) return { status: 400, body: { error: pwErr } };
    const key = `reg|${ip}`;
    if (tooManyAttempts(key)) return { status: 429, body: { error: 'Слишком много попыток. Подожди 15 минут.' } };
    noteAttempt(key);
    const role = (await store.countUsers()) === 0 ? 'owner' : 'student';
    const user = { id: randomUUID(), login, passHash: await hashPassword(body.password), role, createdAt: new Date().toISOString() };
    try {
      await store.createUser(user);
    } catch (e) {
      if (e?.code === 'exists') return { status: 409, body: { error: 'Такой логин уже занят.' } };
      throw e;
    }
    return { status: 200, body: { token: await newSession(store, user.id), user: publicUser(user) } };
  }

  if (path === '/api/account/login' && method === 'POST') {
    const login = normalizeLogin(body.login);
    const key = `login|${ip}|${login}`;
    if (tooManyAttempts(key)) return { status: 429, body: { error: 'Слишком много попыток входа. Подожди 15 минут.' } };
    const user = login ? await store.findUserByLogin(login) : null;
    const ok = user && typeof body.password === 'string' && (await verifyPassword(body.password, user.passHash));
    if (!ok) {
      noteAttempt(key);
      return { status: 401, body: { error: 'Неверный логин или пароль.' } };
    }
    return { status: 200, body: { token: await newSession(store, user.id), user: publicUser(user) } };
  }

  // Дальше — только для вошедших.
  const user = ctx.user;
  if (!user) return { status: 401, body: { error: 'Нужно войти в аккаунт заново.' } };

  if (path === '/api/account/me' && method === 'GET') {
    const mem = await store.getMemory(user.id);
    return { status: 200, body: { user: publicUser(user), memory: mem ? { rev: mem.rev, updatedAt: mem.updatedAt } : null } };
  }
  if (path === '/api/account/logout' && method === 'POST') {
    await store.deleteSession(hashToken(ctx.token));
    return { status: 200, body: { ok: true } };
  }
  if (path === '/api/account/memory' && method === 'GET') {
    const mem = await store.getMemory(user.id);
    return { status: 200, body: mem ?? { doc: null, rev: 0 } };
  }
  if (path === '/api/account/memory' && method === 'PUT') {
    if (!body.doc || typeof body.doc !== 'object') return { status: 400, body: { error: 'Нет данных для сохранения.' } };
    const r = await store.putMemory(user.id, body.doc, Number(body.rev) || 0);
    if (!r.ok) return { status: 409, body: { error: 'На сервере более новая версия — объедини и повтори.', current: r.current ?? { doc: null, rev: 0 } } };
    return { status: 200, body: { rev: r.rev } };
  }
  if (path === '/api/account/password' && method === 'POST') {
    if (!(await verifyPassword(String(body.oldPassword ?? ''), user.passHash))) return { status: 401, body: { error: 'Старый пароль неверный.' } };
    const pwErr = passwordProblem(body.newPassword);
    if (pwErr) return { status: 400, body: { error: pwErr } };
    const passHash = await hashPassword(body.newPassword);
    // Перезаписываем пользователя через restore-совместимый путь: удалить сессии, обновить хэш.
    await store.deleteUserSessions(user.id);
    await updatePassword(store, user, passHash);
    return { status: 200, body: { token: await newSession(store, user.id) } };
  }
  if (path === '/api/account' && method === 'DELETE') {
    if (!(await verifyPassword(String(body.password ?? ''), user.passHash))) return { status: 401, body: { error: 'Пароль неверный.' } };
    await store.deleteUser(user.id);
    return { status: 200, body: { ok: true } };
  }
  return { status: 404, body: { error: 'Нет такого метода.' } };
}

/** Смена пароля через общий для всех хранилищ restore (upsert одной записи, память не трогаем). */
async function updatePassword(store, user, passHash) {
  await store.restore({ format: 'genesis-accounts', version: 1, users: [{ ...user, passHash, memory: null, usage: [] }] });
}
