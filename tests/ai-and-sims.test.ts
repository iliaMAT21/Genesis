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
    expect(r.text).toMatch(/Локальный режим \(это не ИИ\)/);
    expect(['math', 'geometry']).toContain(r.lessonId);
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

  it('без адреса сервера — локальный, с адресом и режимом ИИ — удалённый ИИ', () => {
    const m = createEmptyMemory();
    expect(createTutor(m.settings).kind).toBe('demo');
    m.settings.aiServerUrl = 'https://ai.example.com';
    // Адрес сам по себе не включает ИИ: нужен явный выбор режима.
    expect(createTutor(m.settings).kind).toBe('demo');
    m.settings.mentorMode = 'ai';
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

/* ───────── 1.0: режимы ЛОКАЛЬНЫЙ / ИИ ───────── */
import { aiAvailability, FallbackTutor, monthlyAiRequests, type TutorProvider } from '../src/core/ai/tutor';
import { migrateMemory } from '../src/core/memory/io';
import { recordQuiz } from '../src/core/learning/engine';
import { LESSON_BY_ID as LESSONS } from '../src/content/lessons';

describe('режимы наставника', () => {
  const now = new Date('2026-12-09T10:00:00Z');

  it('по умолчанию — локальный режим, ИИ только при выборе, адресе и неисчерпанном лимите', () => {
    const m = createEmptyMemory(now);
    expect(m.settings.mentorMode).toBe('local');
    expect(createTutor(m.settings, [], now).kind).toBe('demo');
    m.settings.mentorMode = 'ai';
    expect(aiAvailability(m.settings, [], now).reason).toMatch(/адрес/);
    m.settings.aiServerUrl = 'https://ai.example';
    expect(createTutor(m.settings, [], now).kind).toBe('remote');
    m.settings.aiMonthlyRequestLimit = 2;
    const usage = [
      { date: '2026-12-01T00:00:00Z', intent: 'chat', ok: true },
      { date: '2026-12-02T00:00:00Z', intent: 'chat', ok: false },
      { date: '2026-11-30T00:00:00Z', intent: 'chat', ok: true },
    ];
    expect(monthlyAiRequests(usage, now)).toBe(2);
    expect(aiAvailability(m.settings, usage, now)).toMatchObject({ ai: false });
    expect(createTutor(m.settings, usage, now).kind).toBe('demo');
  });

  it('при ошибке сервера — автоматический локальный ответ с пометкой «не ИИ»', async () => {
    const broken: TutorProvider = { kind: 'remote', reply: async () => Promise.reject(new Error('HTTP 502')) };
    const r = await new FallbackTutor(broken).reply([{ id: '1', role: 'user', text: 'Почему Луна не падает на Землю?', date: '' }], null);
    expect(r.demo).toBe(true);
    expect(r.fallbackReason).toBe('HTTP 502');
    expect(r.text).toMatch(/локальном режиме/);
    expect(r.text).toMatch(/не ИИ/);
  });

  it('ИИ-сервер не ответил вовремя → локальный ответ с понятной причиной', async () => {
    const slow: TutorProvider = {
      kind: 'remote',
      reply: async () => {
        throw Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' });
      },
    };
    const r = await new FallbackTutor(slow).reply([{ id: '1', role: 'user', text: 'Что такое гравитация?', date: '' }], null);
    expect(r.demo).toBe(true);
    expect(r.fallbackReason).toBe('сервер не ответил вовремя');
  });

  it('старые настройки: если был указан сервер, остаётся режим ИИ', () => {
    const old = JSON.parse(JSON.stringify(createEmptyMemory(now)));
    delete old.settings.mentorMode;
    old.settings.aiServerUrl = 'https://ai.example';
    expect(migrateMemory(old).settings.mentorMode).toBe('ai');
    old.settings.aiServerUrl = '';
    expect(migrateMemory(old).settings.mentorMode).toBe('local');
  });

  it('ИИ получает минимальный срез памяти', () => {
    const m = createEmptyMemory(now);
    for (const id of ['knowledge', 'logic', 'math', 'motion', 'stars']) recordQuiz(m, id, 'standard', LESSONS[id].quiz.map((q) => ({ questionId: q.id, chosen: q.correct })), now);
    for (let i = 0; i < 6; i++) m.questions.push({ id: `q${i}`, text: `вопрос ${i}`, askedAt: '', status: 'open' });
    const full = buildTutorContext(m, { id: 'motion', title: 'Движение' }, now);
    const min = buildTutorContext(m, { id: 'motion', title: 'Движение' }, now, { minimal: true });
    expect(full.topics.length).toBe(5);
    expect(min.topics.map((t) => t.id)).toContain('physics.motion');
    expect(min.topics.map((t) => t.id)).not.toContain('astro.stars');
    expect(min.recentQuestions).toHaveLength(3);
    expect(JSON.stringify(min)).not.toMatch(/aiAccessToken|chat/);
  });
});
