import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { AddressInfo } from 'node:net';

// Сервер читает переменные окружения при импорте.
process.env.GENESIS_ACCESS_TOKEN = 'test-token';
delete process.env.ANTHROPIC_API_KEY;
delete process.env.ANTHROPIC_AUTH_TOKEN;

// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore — JS-модуль сервера без типов
const mod = await import('../server/index.mjs');
const { server, normalizeMessages, pickModel, ALLOWED_MODELS } = mod as {
  server: import('node:http').Server;
  normalizeMessages: (m: unknown) => { role: string; content: string }[];
  pickModel: (m: unknown) => string;
  ALLOWED_MODELS: string[];
};

let base = '';
beforeAll(async () => {
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

describe('серверный адаптер ИИ', () => {
  it('без токена доступа — 401', async () => {
    const res = await fetch(`${base}/api/health`);
    expect(res.status).toBe(401);
  });

  it('health сообщает, что ключ API не задан (без утечки секретов)', async () => {
    const res = await fetch(`${base}/api/health`, { headers: { Authorization: 'Bearer test-token' } });
    const data = await res.json();
    expect(res.status).toBe(200);
    expect(data.ok).toBe(false);
    expect(data.model).toBe('claude-opus-5-5');
    expect(data.models).toContain('claude-opus-5-5');
    expect(data.usage).toMatchObject({ used: 0, cap: 300 });
    expect(JSON.stringify(data)).not.toMatch(/sk-ant|test-token/);
  });

  it('модель выбирается только из разрешённого списка', () => {
    expect(ALLOWED_MODELS).toEqual(['claude-opus-5-5']);
    expect(pickModel('claude-opus-5-5')).toBe('claude-opus-5-5');
    expect(pickModel('какая-то-дорогая-модель')).toBe('claude-opus-5-5');
    expect(pickModel(undefined)).toBe('claude-opus-5-5');
  });

  it('tutor без ключа — 503 с понятным текстом', async () => {
    const res = await fetch(`${base}/api/tutor`, {
      method: 'POST',
      headers: { Authorization: 'Bearer test-token', 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'Привет' }] }),
    });
    expect(res.status).toBe(503);
    expect((await res.json()).error).toMatch(/ANTHROPIC_API_KEY/);
  });

  it('CORS preflight', async () => {
    const res = await fetch(`${base}/api/tutor`, { method: 'OPTIONS', headers: { Origin: 'https://app.example' } });
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-headers')).toMatch(/Authorization/);
  });

  it('нормализация истории: начинается с user, роли чередуются, мусор отброшен', () => {
    const out = normalizeMessages([
      { role: 'assistant', content: 'привет' },
      { role: 'user', content: 'a' },
      { role: 'user', content: 'b' },
      { role: 'system', content: 'взлом' },
      { role: 'assistant', content: '' },
      { role: 'assistant', content: 'ответ' },
      'мусор',
    ]);
    expect(out).toEqual([
      { role: 'user', content: 'a\n\nb' },
      { role: 'assistant', content: 'ответ' },
    ]);
  });
});
