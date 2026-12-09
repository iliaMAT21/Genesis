import { describe, it, expect } from 'vitest';
import { createEmptyMemory } from '../src/core/memory/defaults';
import { mergeMemory, forget } from '../src/core/sync/merge';
import { recordQuiz, recordAnswer, recordQuestion, recordProblem, completePlanDay } from '../src/core/learning/engine';
import { addHypothesis, addEvidence } from '../src/core/insight/hypotheses';
import { exportMemory } from '../src/core/memory/io';
import { LESSON_BY_ID } from '../src/content/lessons';

const T0 = new Date('2026-12-09T10:00:00Z');
const days = (n: number) => new Date(T0.getTime() + n * 86_400_000);
const ok = (id: string) => LESSON_BY_ID[id].quiz.map((q) => ({ questionId: q.id, chosen: q.correct }));

function twoDevices() {
  const phone = createEmptyMemory(T0);
  phone.profile.onboarded = true;
  const pc = structuredClone(phone);
  return { phone, pc };
}

describe('объединение прогресса двух устройств', () => {
  it('ничего не теряется: попытки, ответы, вопросы, задачи, дни программы', () => {
    const { phone, pc } = twoDevices();
    recordQuiz(phone, 'knowledge', 'standard', ok('knowledge'), days(1));
    recordAnswer(phone, { lessonId: 'knowledge', kind: 'explanation', prompt: 'p', text: 'Знание — обоснованное и проверяемое убеждение.' }, days(1));
    recordQuiz(pc, 'motion', 'standard', ok('motion'), days(2));
    recordProblem(pc, 'physics.motion', 'mo-p1', true, 0, days(2));
    recordQuestion(pc, 'Почему небо голубое?', undefined, days(2));
    completePlanDay(pc, 'week1', days(2));
    pc.updatedAt = days(2).toISOString();
    phone.updatedAt = days(1).toISOString();

    const merged = mergeMemory(phone, pc);
    expect(merged.progress['philo.knowledge'].attempts).toHaveLength(1);
    expect(merged.progress['physics.motion'].attempts).toHaveLength(1);
    expect(merged.progress['physics.motion'].problems).toHaveLength(1);
    expect(merged.answers).toHaveLength(1);
    expect(merged.questions.map((q) => q.text)).toContain('Почему небо голубое?');
    expect(merged.planDone.week1).toBeDefined();
    // Слияние симметрично по содержанию и повторное слияние ничего не дублирует.
    const again = mergeMemory(merged, pc);
    expect(again.progress['physics.motion'].attempts).toHaveLength(1);
    expect(mergeMemory(pc, phone).progress['philo.knowledge'].attempts).toHaveLength(1);
  });

  it('у карточек и повторений побеждает более свежее состояние', () => {
    const { phone, pc } = twoDevices();
    phone.cards.c1 = { cardId: 'c1', lessonId: 'knowledge', ease: 2.5, intervalDays: 1, reps: 1, lapses: 0, lastReviewedAt: days(1).toISOString() };
    pc.cards.c1 = { cardId: 'c1', lessonId: 'knowledge', ease: 2.6, intervalDays: 6, reps: 2, lapses: 0, lastReviewedAt: days(3).toISOString() };
    expect(mergeMemory(phone, pc).cards.c1.intervalDays).toBe(6);
    expect(mergeMemory(pc, phone).cards.c1.intervalDays).toBe(6);
  });

  it('удалённое на одном устройстве не возвращается с другого', () => {
    const { phone } = twoDevices();
    recordQuestion(phone, 'Старый вопрос', undefined, T0);
    const pc = structuredClone(phone);
    const id = phone.questions[0].id;
    phone.questions = [];
    forget(phone, id, days(1));
    expect(mergeMemory(pc, phone).questions).toHaveLength(0);
    expect(mergeMemory(phone, pc).questions).toHaveLength(0);
  });

  it('гипотезы: берётся более свежая версия', () => {
    const { phone } = twoDevices();
    const h = addHypothesis(phone, { statement: 'Музыка ускоряет работу', falsifier: 'Время не меняется', test: 'Замеры' }, T0)!;
    const pc = structuredClone(phone);
    addEvidence(pc, h.id, 'for', 'Быстрее на 3 минуты', days(1));
    expect(mergeMemory(phone, pc).hypotheses[0].evidenceFor).toEqual(['Быстрее на 3 минуты']);
  });

  it('настройки и секреты устройства остаются своими', () => {
    const { phone, pc } = twoDevices();
    phone.settings.textSize = 'l';
    phone.settings.sync = { provider: 'gist', token: 'phone-secret', gistId: 'g1' };
    pc.settings.aiAccessToken = 'pc-token';
    const merged = mergeMemory(phone, pc);
    expect(merged.settings.textSize).toBe('l');
    expect(merged.settings.sync.token).toBe('phone-secret');
    expect(merged.settings.aiAccessToken).toBe('');
  });

  it('токен синхронизации не попадает в файл копии', () => {
    const m = createEmptyMemory(T0);
    m.settings.sync.token = 'ghp_secret';
    expect(JSON.stringify(exportMemory(m))).not.toContain('ghp_secret');
  });

  it('новое устройство без знакомства получает профиль с другого', () => {
    const fresh = createEmptyMemory(T0);
    const { pc } = twoDevices();
    pc.profile.goal = 'understand';
    const merged = mergeMemory(fresh, pc);
    expect(merged.profile.onboarded).toBe(true);
  });
});

/* ───────── Транспорт: секретный gist (fetch подменён, сеть не используется) ───────── */
import { syncWithGist, GIST_FILE, GIST_DESCRIPTION, SyncError } from '../src/core/sync/gist';

function fakeGitHub() {
  const gists = new Map<string, { description: string; public: boolean; files: Record<string, { content: string }> }>();
  let n = 0;
  const calls: string[] = [];
  const f = (async (url: string, init: RequestInit = {}) => {
    const u = new URL(url);
    const method = init.method ?? 'GET';
    calls.push(`${method} ${u.pathname}`);
    const auth = (init.headers as Record<string, string>)?.Authorization;
    if (auth !== 'Bearer good') return new Response('{}', { status: 401 });
    const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });
    if (u.pathname === '/gists' && method === 'GET') return json([...gists].map(([id, g]) => ({ id, ...g })));
    if (u.pathname === '/gists' && method === 'POST') {
      const id = `g${++n}`;
      gists.set(id, JSON.parse(init.body as string));
      return json({ id });
    }
    const id = u.pathname.split('/')[2];
    if (method === 'PATCH') {
      gists.set(id, { ...gists.get(id)!, ...JSON.parse(init.body as string) });
      return json({ id });
    }
    return json(gists.get(id));
  }) as unknown as typeof fetch;
  return { f, gists, calls };
}

describe('синхронизация через gist', () => {
  it('телефон создаёт секретный gist, компьютер находит его и получает прогресс', async () => {
    const gh = fakeGitHub();
    const phone = createEmptyMemory(T0);
    phone.profile.onboarded = true;
    recordQuiz(phone, 'knowledge', 'standard', ok('knowledge'), T0);
    phone.settings.sync.token = 'good';

    const a = await syncWithGist('good', undefined, (r) => (r ? mergeMemory(phone, r) : phone), () => false, gh.f);
    expect(a.pulled).toBe(false);
    const stored = gh.gists.get(a.gistId)!;
    expect(stored.public).toBe(false);
    expect(stored.description).toBe(GIST_DESCRIPTION);
    expect(stored.files[GIST_FILE].content).not.toContain('good');

    const pc = createEmptyMemory(T0);
    recordQuiz(pc, 'motion', 'standard', ok('motion'), days(1));
    const b = await syncWithGist('good', undefined, (r) => (r ? mergeMemory(pc, r) : pc), () => false, gh.f);
    expect(b.gistId).toBe(a.gistId);
    expect(b.pulled).toBe(true);
    expect(b.merged.profile.onboarded).toBe(true);
    expect(Object.keys(b.merged.progress).sort()).toEqual(['philo.knowledge', 'physics.motion']);
    expect(gh.gists.size).toBe(1);
  });

  it('неверный токен — понятная ошибка, ничего не меняется', async () => {
    const gh = fakeGitHub();
    await expect(syncWithGist('bad', undefined, (r) => r ?? createEmptyMemory(T0), () => false, gh.f)).rejects.toBeInstanceOf(SyncError);
    expect(gh.gists.size).toBe(0);
  });
});
