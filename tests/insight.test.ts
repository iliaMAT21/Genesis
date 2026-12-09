import { describe, it, expect } from 'vitest';
import { createEmptyMemory } from '../src/core/memory/defaults';
import { searchTopics, routeTo } from '../src/core/insight/search';
import { addHypothesis, addEvidence, setHypothesisStatus, hypothesisChecks } from '../src/core/insight/hypotheses';
import { weeklyReport } from '../src/core/insight/report';
import { recordQuiz, recordAnswer, recordProblem } from '../src/core/learning/engine';
import { LESSON_BY_ID } from '../src/content/lessons';
import { TOPIC_BY_ID } from '../src/content/disciplines';

const T0 = new Date('2026-12-09T10:00:00Z');
const days = (n: number) => new Date(T0.getTime() + n * 86_400_000);

describe('«Мой вопрос»: локальный поиск', () => {
  it('находит тему по смыслу вопроса', () => {
    expect(searchTopics('как работает гравитация').map((h) => h.topic.id)).toContain('physics.gravity');
    expect(searchTopics('двоичный код и биты')[0].topic.id).toBe('math.binary');
  });

  it('не выдумывает: пустой результат на постороннее', () => {
    expect(searchTopics('рецепт борща')).toEqual([]);
    expect(searchTopics('')).toEqual([]);
  });

  it('маршрут идёт через неосвоенные предпосылки в правильном порядке', () => {
    const m = createEmptyMemory(T0);
    const route = routeTo(m, 'physics.motion', T0);
    expect(route.at(-1)).toBe('physics.motion');
    // Каждая тема маршрута стоит после своих предпосылок.
    route.forEach((id, i) => {
      for (const p of TOPIC_BY_ID[id].prerequisites) {
        const j = route.indexOf(p);
        if (j >= 0) expect(j).toBeLessThan(i);
      }
    });
    expect(route.length).toBeGreaterThan(1);
  });
});

describe('режим гипотез', () => {
  it('сохраняет гипотезу с фильтром личных данных и ведёт доказательства', () => {
    const m = createEmptyMemory(T0);
    const h = addHypothesis(m, { statement: 'Музыка с быстрым темпом ускоряет мою работу, звони +7 999 123-45-67', falsifier: 'Время задачи не меняется', test: 'Засечь время 5 раз с музыкой и без' }, T0)!;
    expect(h.statement).not.toContain('999');
    addEvidence(m, h.id, 'for', 'В понедельник быстрее на 3 минуты', days(1));
    addEvidence(m, h.id, 'against', 'Во вторник медленнее', days(2));
    setHypothesisStatus(m, h.id, 'revised', days(3));
    expect(m.hypotheses[0]).toMatchObject({ status: 'revised', evidenceFor: ['В понедельник быстрее на 3 минуты'], evidenceAgainst: ['Во вторник медленнее'] });
  });

  it('подсказки о проверяемости: нет условия опровержения, причинность, «всегда»', () => {
    const notes = hypothesisChecks({ statement: 'Кофе всегда вызывает бессонницу', falsifier: '', test: '' }).join(' ');
    expect(notes).toMatch(/опровергло/);
    expect(notes).toMatch(/корреляцией/);
    expect(notes).toMatch(/всегда/);
    expect(hypothesisChecks({ statement: 'Чай охлаждается за 10 минут до 40 градусов', falsifier: 'Через 10 минут температура выше 45 градусов', test: 'Термометр, три замера' })).toEqual([]);
  });
});

describe('недельный отчёт', () => {
  it('считает только действия за 7 дней и не делает выводов о способностях', () => {
    const m = createEmptyMemory(T0);
    const ok = LESSON_BY_ID.motion.quiz.map((q) => ({ questionId: q.id, chosen: q.correct }));
    recordAnswer(m, { lessonId: 'motion', kind: 'explanation', prompt: 'p', text: 'Сила меняет скорость тела, без силы тело движется по инерции.', keyIdeasCovered: 3, keyIdeasTotal: 3 }, days(-20));
    recordQuiz(m, 'motion', 'standard', ok, days(-20));
    const bad = LESSON_BY_ID.energy.quiz.map((q) => ({ questionId: q.id, chosen: (q.correct + 1) % q.options.length }));
    recordQuiz(m, 'energy', 'standard', bad, days(-1));
    recordProblem(m, 'physics.energy', 'en-p1', true, 1, days(-1));
    const r = weeklyReport(m, T0);
    expect(r.quizzes.count).toBe(1);
    expect(r.quizzes.avgPercent).toBe(0);
    expect(r.problems.solved).toBe(1);
    expect(r.weak).toContain('physics.energy');
    expect(r.strong.map((s) => s.topicId)).toContain('physics.motion');
    expect(r.activeDays).toBe(1);
    expect(r.projectDayId).toBeDefined();
    expect(JSON.stringify(r)).not.toMatch(/IQ|талант|способност/i);
  });
});
