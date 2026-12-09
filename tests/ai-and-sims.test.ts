import { describe, it, expect, vi, afterEach } from 'vitest';
import { DemoTutor, RemoteTutor, createTutor, searchLessons, stems } from '../src/core/ai/tutor';
import { buildTutorContext } from '../src/core/ai/context';
import { createEmptyMemory } from '../src/core/memory/defaults';
import { recordQuestion } from '../src/core/learning/engine';
import { simulateCannon, nextGeneration, contrast } from '../src/features/lab/widgets/canvasWidgets';

afterEach(() => vi.unstubAllGlobals());

describe('демо-наставник (не ИИ)', () => {
  it('находит фрагмент урока и честно помечает ответ как демо', async () => {
    const r = await new DemoTutor().reply([{ id: '1', role: 'user', text: 'Как Эратосфен измерил окружность Земли?', date: '' }], null);
    expect(r.demo).toBe(true);
    expect(r.text).toMatch(/Демо-режим \(это не ИИ\)/);
    expect(r.lessonId).toBe('math');
  });

  it('если ответа нет — признаёт это и не выдумывает', async () => {
    const r = await new DemoTutor().reply([{ id: '1', role: 'user', text: 'Какой рецепт борща?', date: '' }], null);
    expect(r.demo).toBe(true);
    expect(r.text).toMatch(/не нашёл/);
  });

  it('поиск по стемам', () => {
    expect(stems('Нейроны, нейрон, нейронная')).toEqual(['нейро', 'нейро', 'нейро']);
    expect(searchLessons('нейроны мозга')[0].lesson.id).toBe('brain');
  });

  it('без адреса сервера — демо, с адресом — удалённый ИИ', () => {
    const m = createEmptyMemory();
    expect(createTutor(m.settings).kind).toBe('demo');
    m.settings.aiServerUrl = 'https://ai.example.com';
    expect(createTutor(m.settings).kind).toBe('remote');
  });
});

describe('удалённый наставник', () => {
  it('отправляет историю, контекст и токен на /api/tutor; ключа API в запросе нет', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ reply: 'Привет!' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const t = new RemoteTutor({ aiServerUrl: 'https://ai.example.com/', aiAccessToken: 'tok' });
    const r = await t.reply([{ id: '1', role: 'user', text: 'Вопрос', date: '' }], null, 'check-understanding');
    expect(r).toEqual({ text: 'Привет!', demo: false });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://ai.example.com/api/tutor');
    expect(init.headers.Authorization).toBe('Bearer tok');
    const body = JSON.parse(init.body);
    expect(body.intent).toBe('check-understanding');
    expect(body.messages).toEqual([{ role: 'user', content: 'Вопрос' }]);
    expect(init.body).not.toMatch(/sk-ant/);
  });

  it('передаёт понятную ошибку сервера', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: 'Неверный токен доступа.' }), { status: 401 })));
    await expect(new RemoteTutor({ aiServerUrl: 'https://x', aiAccessToken: '' }).reply([{ id: '1', role: 'user', text: 'a', date: '' }], null)).rejects.toThrow('Неверный токен');
  });
});

describe('контекст для ИИ (долговременная память)', () => {
  it('содержит прогресс и вопросы, но не имя без согласия и не личные данные', () => {
    const m = createEmptyMemory();
    m.profile.name = 'Тест';
    m.consent.storeName = false;
    recordQuestion(m, 'Почему небо синее? пиши на me@mail.ru', 'physics.light');
    const ctx = buildTutorContext(m);
    expect(ctx.learner.name).toBeUndefined();
    expect(ctx.recentQuestions[0]).toContain('Почему небо синее');
    expect(JSON.stringify(ctx)).not.toContain('me@mail.ru');
    expect(ctx.nextStep).toMatch(/День 1/);
  });
});

describe('симуляции лаборатории', () => {
  it('пушка Ньютона: падение, орбита, побег', () => {
    expect(simulateCannon(4).result.outcome).toBe('crash');
    expect(simulateCannon(7.8).result.outcome).toBe('orbit');
    expect(simulateCannon(11.5).result.outcome).toBe('escape');
  });

  it('естественный отбор: потомки похожи на выживших', () => {
    let seed = 1;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const survivors = [{ hue: 30, light: 32 }];
    const kids = nextGeneration(survivors, 50, rnd);
    expect(kids).toHaveLength(50);
    for (const k of kids) expect(Math.abs(k.hue - 30)).toBeLessThanOrEqual(12);
    expect(contrast({ hue: 30, light: 32 })).toBe(0);
    expect(contrast({ hue: 210, light: 70 })).toBeGreaterThan(0.8);
    expect(nextGeneration([], 10)).toEqual([]);
  });
});
