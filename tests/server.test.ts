import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { AddressInfo } from 'node:net';

// Сервер читает переменные окружения при импорте.
process.env.GENESIS_ACCESS_TOKEN = 'test-token';
process.env.GENESIS_USAGE_FILE = `${process.env.TMPDIR || '/tmp'}/genesis-usage-test-${process.pid}.json`;
delete process.env.ANTHROPIC_API_KEY;
delete process.env.ANTHROPIC_AUTH_TOKEN;

// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore — JS-модуль сервера без типов
const mod = await import('../server/index.mjs');
const { server, normalizeMessages, pickModel, ALLOWED_MODELS, estimateCostUsd, limitReason, _setSpentForTest } = mod as {
  server: import('node:http').Server;
  estimateCostUsd: (model: string, u: Record<string, number>) => number;
  limitReason: () => string | null;
  _setSpentForTest: (usd: number) => void;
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
    expect(data.usage).toMatchObject({ used: 0, cap: 300, spentUsd: 0, budgetUsd: 5 });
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

  it('токен с пробелами и переносом строки (копирование с телефона) принимается', async () => {
    const res = await fetch(`${base}/api/health`, { headers: { Authorization: 'Bearer  test- token ' } });
    expect(res.status).toBe(200);
  });

  it('неверный токен — 401 с понятной причиной, без раскрытия токена', async () => {
    const res = await fetch(`${base}/api/health`, { headers: { Authorization: 'Bearer abc' } });
    expect(res.status).toBe(401);
    const err = (await res.json()).error as string;
    expect(err).toMatch(/прислано символов: 3, ожидается: 10/);
    expect(err).not.toMatch(/test-token/);
  });

  it('/healthz отвечает без токена и ничего не раскрывает', async () => {
    const res = await fetch(`${base}/healthz`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it('оценка стоимости по токенам: Opus 5.5 — $4/$20 за млн, кэш дешевле, неизвестная модель — по максимуму', () => {
    expect(estimateCostUsd('claude-opus-5-5', { input_tokens: 1_000_000, output_tokens: 0 })).toBeCloseTo(4);
    expect(estimateCostUsd('claude-opus-5-5', { input_tokens: 0, output_tokens: 1_000_000 })).toBeCloseTo(20);
    expect(estimateCostUsd('claude-opus-5-5', { cache_read_input_tokens: 1_000_000 })).toBeCloseTo(0.4);
    expect(estimateCostUsd('неизвестная', { output_tokens: 1_000_000 })).toBeCloseTo(25);
  });

  it('месячный бюджет в долларах: после $5 сервер отказывает, приложение уйдёт в локальный режим', () => {
    expect(limitReason()).toBeNull();
    _setSpentForTest(5.01);
    expect(limitReason()).toMatch(/бюджет/);
    _setSpentForTest(0);
    expect(limitReason()).toBeNull();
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
