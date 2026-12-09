import { describe, it, expect } from 'vitest';
import { schedule, newSrs, isDue, gradeFromScore, DAY_MS } from '../src/core/learning/srs';
import { masteryState, understandingScore } from '../src/core/learning/mastery';
import { createEmptyMemory } from '../src/core/memory/defaults';
import {
  recordQuiz,
  recordAnswer,
  recordQuestion,
  recommend,
  nextPlanDay,
  isPlanDayDone,
  dueCards,
  gradeCard,
  moveDay,
  missionKey,
  currentProgramDay,
  plural,
} from '../src/core/learning/engine';
import { LESSON_BY_ID } from '../src/content/lessons';

const T0 = new Date('2026-12-09T10:00:00Z');
const days = (n: number) => new Date(T0.getTime() + n * DAY_MS);

function answersFor(lessonId: string, correctCount: number) {
  const quiz = LESSON_BY_ID[lessonId].quiz;
  return quiz.map((q, i) => ({ questionId: q.id, chosen: i < correctCount ? q.correct : (q.correct + 1) % q.options.length }));
}

describe('интервальное повторение (SM-2)', () => {
  it('интервалы растут: 1 → 3 → ×ease', () => {
    let s = schedule(newSrs(), 2, T0);
    expect(s.intervalDays).toBe(1);
    s = schedule(s, 2, days(1));
    expect(s.intervalDays).toBe(3);
    s = schedule(s, 2, days(4));
    expect(s.intervalDays).toBeGreaterThanOrEqual(7);
  });

  it('ошибка сбрасывает интервал и снижает лёгкость', () => {
    let s = schedule(newSrs(), 3, T0);
    s = schedule(s, 3, days(1));
    const lapsed = schedule(s, 0, days(4));
    expect(lapsed.intervalDays).toBe(1);
    expect(lapsed.reps).toBe(0);
    expect(lapsed.lapses).toBe(1);
    expect(lapsed.ease).toBeLessThan(s.ease);
    expect(lapsed.ease).toBeGreaterThanOrEqual(1.3);
  });

  it('isDue учитывает дату', () => {
    const s = schedule(newSrs(), 2, T0);
    expect(isDue(s, T0)).toBe(false);
    expect(isDue(s, days(1.01))).toBe(true);
  });

  it('оценка по доле правильных ответов', () => {
    expect(gradeFromScore(0.4)).toBe(0);
    expect(gradeFromScore(0.75)).toBe(1);
    expect(gradeFromScore(0.8)).toBe(2);
    expect(gradeFromScore(1)).toBe(3);
  });
});

describe('модель освоения — только по доказательствам', () => {
  it('прочитанный урок без теста не считается освоенным', () => {
    const m = createEmptyMemory(T0);
    m.progress['philo.knowledge'] = { topicId: 'philo.knowledge', startedAt: T0.toISOString(), attempts: [], explanations: 0, tasksDone: 0, deepDone: false, altExplanationsShown: 0, srs: newSrs() };
    expect(masteryState(m.progress['philo.knowledge'], T0)).toBe('started');
  });

  it('тест ≥80% без объяснения своими словами → «Начато»', () => {
    const m = createEmptyMemory(T0);
    const out = recordQuiz(m, 'knowledge', 'standard', answersFor('knowledge', 5), T0);
    expect(out.passed).toBe(true);
    expect(out.stateAfter).toBe('started');
  });

  it('тест ≥80% + объяснение → «Освоено», затем «Нужно повторить» по сроку', () => {
    const m = createEmptyMemory(T0);
    recordAnswer(m, { lessonId: 'knowledge', kind: 'explanation', prompt: 'p', text: 'Знание требует обоснования и проверки, а уверенность может быть и у заблуждающегося человека.', keyIdeasCovered: 2, keyIdeasTotal: 3 }, T0);
    const out = recordQuiz(m, 'knowledge', 'standard', answersFor('knowledge', 4), T0);
    expect(out.stateAfter).toBe('mastered');
    expect(masteryState(m.progress['philo.knowledge'], days(2))).toBe('review');
  });

  it('отписка не засчитывается как объяснение', () => {
    const m = createEmptyMemory(T0);
    recordAnswer(m, { lessonId: 'knowledge', kind: 'explanation', prompt: 'p', text: 'не знаю', keyIdeasCovered: 0, keyIdeasTotal: 3 }, T0);
    expect(m.progress['philo.knowledge'].explanations).toBe(0);
    recordAnswer(m, { lessonId: 'knowledge', kind: 'explanation', prompt: 'p', text: 'Длинный текст, но ключевые идеи не отмечены, поэтому не засчитано как понимание.', keyIdeasCovered: 1, keyIdeasTotal: 3 }, T0);
    expect(m.progress['philo.knowledge'].explanations).toBe(0);
  });

  it('продвинутый уровень требует долговременных повторений и практики', () => {
    const m = createEmptyMemory(T0);
    recordAnswer(m, { lessonId: 'math', kind: 'explanation', prompt: 'p', text: 'Математика возникла из практических задач, а абстракция позволяет переносить формулы.', keyIdeasCovered: 3, keyIdeasTotal: 3 }, T0);
    recordAnswer(m, { lessonId: 'math', kind: 'task', prompt: 'p', text: 'Оценка: около трёх миллиардов ударов сердца.' }, T0);
    recordQuiz(m, 'math', 'deep', answersFor('math', 4), T0);
    const p = m.progress['math.what'];
    let t = T0;
    for (let i = 0; i < 4; i++) {
      t = new Date(p.srs.due!);
      recordQuiz(m, 'math', 'quick', answersFor('math', 4), t, { isReview: true });
    }
    expect(p.srs.intervalDays).toBeGreaterThanOrEqual(7);
    expect(masteryState(p, new Date(t.getTime() + 1000))).toBe('advanced');
    expect(understandingScore(p, new Date(t.getTime() + 1000))).toBeGreaterThan(0.8);
  });
});

describe('адаптивный движок', () => {
  it('ошибка с заблуждением сохраняется и исправляется при верном ответе', () => {
    const m = createEmptyMemory(T0);
    const q = LESSON_BY_ID.physics.quiz[1]; // падение в вакууме
    const wrongIdx = q.options.findIndex((o, i) => i !== q.correct && o.misconception);
    recordQuiz(m, 'physics', 'quick', [{ questionId: q.id, chosen: wrongIdx }], T0);
    expect(m.misconceptions).toHaveLength(1);
    expect(m.misconceptions[0].resolved).toBe(false);
    recordQuiz(m, 'physics', 'quick', [{ questionId: q.id, chosen: q.correct }], days(1));
    expect(m.misconceptions[0].resolved).toBe(true);
  });

  it('пробел в фундаменте → микроурок вставляется в программу и пишется в историю', () => {
    const m = createEmptyMemory(T0);
    const q = LESSON_BY_ID.math.quiz.find((x) => x.gapTopic === 'math.orders')!;
    const before = m.plan.length;
    const out = recordQuiz(m, 'math', 'quick', [{ questionId: q.id, chosen: (q.correct + 1) % 3 }], T0);
    expect(out.gapTopics).toContain('math.orders');
    expect(m.plan.length).toBe(before + 1);
    expect(m.plan.some((d) => d.lessonId === 'micro-orders' && d.addedBy === 'adaptive')).toBe(true);
    expect(m.planHistory.at(-1)?.source).toBe('adaptive');
    // Повторная ошибка не дублирует микроурок.
    recordQuiz(m, 'math', 'quick', [{ questionId: q.id, chosen: (q.correct + 1) % 3 }], days(1));
    expect(m.plan.filter((d) => d.lessonId === 'micro-orders').length).toBe(1);
    // Дни перенумерованы последовательно.
    expect(m.plan.map((d) => d.day)).toEqual(m.plan.map((_, i) => i + 1));
  });

  it('два провала подряд → день повторения другим способом', () => {
    const m = createEmptyMemory(T0);
    recordQuiz(m, 'universe', 'standard', answersFor('universe', 1), T0);
    const out = recordQuiz(m, 'universe', 'standard', answersFor('universe', 1), days(1));
    expect(out.needsAltExplanation).toBe(true);
    expect(m.plan.some((d) => d.kind === 'review' && d.addedBy === 'adaptive' && d.topicIds[0] === 'astro.universe')).toBe(true);
  });

  it('незавершённый урок убирается после проверки; карточки попадают в колоду', () => {
    const m = createEmptyMemory(T0);
    m.unfinished.knowledge = { lessonId: 'knowledge', mode: 'standard', blockIndex: 3, updatedAt: T0.toISOString() };
    recordQuiz(m, 'knowledge', 'standard', answersFor('knowledge', 5), T0);
    expect(m.unfinished.knowledge).toBeUndefined();
    expect(Object.keys(m.cards)).toHaveLength(LESSON_BY_ID.knowledge.cards.length);
    expect(dueCards(m, T0)).toHaveLength(0);
    expect(dueCards(m, days(1.1)).length).toBeGreaterThan(0);
    const id = Object.keys(m.cards)[0];
    gradeCard(m, id, 2, days(1.1));
    expect(m.cards[id].reps).toBe(1);
  });

  it('рекомендации: сначала маршрут, затем повторение по сроку', () => {
    const m = createEmptyMemory(T0);
    expect(recommend(m, T0)[0].kind).toBe('plan');
    expect(nextPlanDay(m, T0)?.lessonId).toBe('knowledge');
    recordAnswer(m, { lessonId: 'knowledge', kind: 'explanation', prompt: 'p', text: 'Знание — обоснованное, проверяемое убеждение, а не просто чувство уверенности в чём-то.', keyIdeasCovered: 3, keyIdeasTotal: 3 }, T0);
    recordQuiz(m, 'knowledge', 'standard', answersFor('knowledge', 5), T0);
    expect(nextPlanDay(m, T0)?.lessonId).toBe('math');
    const later = recommend(m, days(2)).map((r) => r.kind);
    expect(later).toContain('review-cards');
    expect(later).toContain('review-topic');
  });

  it('вопросы ученика сохраняются с фильтром личных данных и формируют интересы', () => {
    const m = createEmptyMemory(T0);
    const r = recordQuestion(m, 'Почему звёзды мерцают? Мой телефон +7 999 123-45-67', 'astro.universe', T0);
    expect(r.redacted).toContain('телефон');
    expect(m.questions[0].text).not.toContain('999');
    expect(m.profile.interests).toContain('astro');
  });

  it('миссии засчитываются по теме, а не по номеру дня', () => {
    const m = createEmptyMemory(T0);
    const mission = m.plan.find((d) => d.kind === 'mission')!;
    moveDay(m, m.plan.indexOf(mission), 0, T0);
    recordAnswer(m, { lessonId: missionKey(mission.topicIds[0]), kind: 'task', prompt: '', text: 'Мой вывод по миссии: экспонента удваивается.' }, T0);
    expect(isPlanDayDone(m, mission, T0)).toBe(true);
    expect(m.progress[mission.topicIds[0]].tasksDone).toBe(1);
  });

  it('номер дня программы', () => {
    const m = createEmptyMemory(T0);
    m.profile.programStart = T0.toISOString();
    expect(currentProgramDay(m, T0)).toBe(1);
    expect(currentProgramDay(m, days(9))).toBe(10);
  });

  it('склонение', () => {
    expect(plural(1, 'карточку', 'карточки', 'карточек')).toBe('карточку');
    expect(plural(3, 'карточку', 'карточки', 'карточек')).toBe('карточки');
    expect(plural(11, 'карточку', 'карточки', 'карточек')).toBe('карточек');
    expect(plural(25, 'карточку', 'карточки', 'карточек')).toBe('карточек');
  });
});
