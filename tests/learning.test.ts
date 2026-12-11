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
  recordProjectCheck,
  completePlanDay,
  parseNumber,
  checkNumeric,
  recordProblem,
  rebalanceAfterBreak,
  todaysReview,
  DAILY_CARD_LIMIT,
  isOptionalReviewDay,
  saveLessonPosition,
} from '../src/core/learning/engine';
import { LESSON_BY_ID, LESSON_BY_TOPIC } from '../src/content/lessons';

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
    m.progress['philo.knowledge'] = { topicId: 'philo.knowledge', startedAt: T0.toISOString(), attempts: [], explanations: 0, tasksDone: 0, deepDone: false, altExplanationsShown: 0, srs: newSrs(), problems: [], synthesis: [] };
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
    // Убираем микроурок из шаблона программы, чтобы проверить именно вставку.
    m.plan = m.plan.filter((d) => d.lessonId !== 'micro-orders');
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

  it('пробел в теме, урок которой уже есть в плане позже, → урок переносится ближе без дублей', () => {
    const m = createEmptyMemory(T0);
    const q = LESSON_BY_ID.math.quiz.find((x) => x.gapTopic === 'math.orders')!;
    const before = m.plan.length;
    const next = nextPlanDay(m, T0)!;
    recordQuiz(m, 'math', 'quick', [{ questionId: q.id, chosen: (q.correct + 1) % 3 }], T0);
    expect(m.plan.length).toBe(before);
    expect(m.plan.filter((d) => d.lessonId === 'micro-orders')).toHaveLength(1);
    expect(m.plan.findIndex((d) => d.lessonId === 'micro-orders')).toBeLessThanOrEqual(m.plan.indexOf(next) + 1);
    expect(m.planHistory.at(-1)?.description).toMatch(/перенес/);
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
    expect(nextPlanDay(m, T0)?.lessonId).toBe(m.plan[1].lessonId);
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
    const mission = { id: 'm-test', day: 0, kind: 'mission' as const, title: 'Миссия', topicIds: ['math.growth'], mission: 'Исследуй' };
    m.plan.push(mission);
    moveDay(m, m.plan.indexOf(mission), 0, T0);
    recordAnswer(m, { lessonId: missionKey(mission.topicIds[0]), kind: 'task', prompt: '', text: 'Мой вывод по миссии: экспонента удваивается.' }, T0);
    expect(isPlanDayDone(m, mission, T0)).toBe(true);
    expect(m.progress[mission.topicIds[0]].tasksDone).toBe(1);
  });

  it('проект недели: засчитывается только явным завершением, контрольная задача даёт синтез', () => {
    const m = createEmptyMemory(T0);
    const project = m.plan.find((d) => d.kind === 'project')!;
    expect(project.check).toBeDefined();
    expect(isPlanDayDone(m, project, T0)).toBe(false);
    recordProjectCheck(m, project.id, false, T0);
    expect(m.progress[project.topicIds[0]].synthesis).toHaveLength(0);
    recordProjectCheck(m, project.id, true, T0);
    for (const t of project.topicIds) expect(m.progress[t].synthesis).toContain(project.id);
    completePlanDay(m, project.id, T0);
    expect(isPlanDayDone(m, project, T0)).toBe(true);
  });

  it('числовые ответы: запятая, пробелы, допуск', () => {
    expect(parseNumber('2,94')).toBe(2.94);
    expect(parseNumber(' 3 000 ')).toBe(3000);
    expect(parseNumber('3e9')).toBe(3e9);
    expect(parseNumber('−5')).toBe(-5);
    expect(parseNumber('abc')).toBeNaN();
    expect(checkNumeric(2.95, 2.94, 0.1)).toBe(true);
    expect(checkNumeric(3.1, 2.94, 0.1)).toBe(false);
    expect(checkNumeric(NaN, 0, 1)).toBe(false);
  });

  it('задача: верное решение — практика, подсмотренное — нет', () => {
    const m = createEmptyMemory(T0);
    recordProblem(m, 'physics.motion', 'mo-p1', false, 2, T0);
    expect(m.progress['physics.motion'].tasksDone).toBe(0);
    recordProblem(m, 'physics.motion', 'mo-p1', true, 0, T0);
    expect(m.progress['physics.motion'].tasksDone).toBe(1);
    expect(m.progress['physics.motion'].problems).toHaveLength(2);
  });

  it('свободный текст помечается «ждёт проверки ИИ»', () => {
    const m = createEmptyMemory(T0);
    recordAnswer(m, { lessonId: 'motion', kind: 'explanation', prompt: 'p', text: 'Сила нужна, чтобы изменить скорость, а не чтобы двигаться.' }, T0);
    expect(m.answers[0].aiReview).toBe('pending');
  });

  it('перерыв без наказания: путь не забивается днями повторения, а порция в день ограничена', () => {
    const m = createEmptyMemory(T0);
    for (const l of ['knowledge', 'logic', 'math']) {
      recordAnswer(m, { lessonId: l, kind: 'explanation', prompt: 'p', text: 'Подробное объяснение своими словами, достаточно длинное для засчёта.', keyIdeasCovered: 3, keyIdeasTotal: 3 }, T0);
      recordQuiz(m, l, 'standard', answersFor(l, 5), T0);
    }
    const before = m.plan.length;
    const later = days(30);
    expect(rebalanceAfterBreak(m, later)).toBeNull();
    expect(m.plan.length).toBe(before);
    // Следующий шаг — новое, а не пройденное.
    expect(nextPlanDay(m, later)?.lessonId).toBe(m.plan[3].lessonId);
    const portion = todaysReview(m, later);
    expect(dueCards(m, later).length).toBeGreaterThan(DAILY_CARD_LIMIT);
    expect(portion.cardIds.length).toBe(DAILY_CARD_LIMIT);
    expect(portion.topicIds.length).toBe(1);
    // Сделал порцию — на сегодня повторений больше нет.
    for (const id of portion.cardIds) gradeCard(m, id, 2, later);
    recordQuiz(m, LESSON_BY_TOPIC[portion.topicIds[0]].id, 'quick', answersFor(LESSON_BY_TOPIC[portion.topicIds[0]].id, 3), later, { isReview: true });
    expect(todaysReview(m, later)).toEqual({ cardIds: [], topicIds: [] });
    expect(todaysReview(m, days(31)).cardIds.length).toBeGreaterThan(0);
  });

  it('старые дни «Повторение после перерыва» убираются из пути', () => {
    const m = createEmptyMemory(T0);
    m.plan.splice(0, 0, { id: 'break-x', day: 0, kind: 'review', title: 'Повторение после перерыва', topicIds: ['philo.knowledge'], addedBy: 'adaptive' });
    const before = m.plan.length;
    expect(rebalanceAfterBreak(m, T0)).not.toBeNull();
    expect(m.plan.length).toBe(before - 1);
    expect(m.plan[0].day).toBe(1);
  });

  it('главный шаг — новое: повторение не встаёт впереди, заглянуть в пройденный урок не значит «продолжить»', () => {
    const m = createEmptyMemory(T0);
    recordAnswer(m, { lessonId: 'knowledge', kind: 'explanation', prompt: 'p', text: 'Знание — обоснованное, проверяемое убеждение, а не просто чувство уверенности в чём-то.', keyIdeasCovered: 3, keyIdeasTotal: 3 }, T0);
    recordQuiz(m, 'knowledge', 'standard', answersFor('knowledge', 5), T0);
    saveLessonPosition(m, 'knowledge', 'standard', 2, days(2));
    const recs = recommend(m, days(2));
    expect(recs[0].kind).toBe('plan');
    expect(recs.some((r) => r.kind === 'continue')).toBe(false);
    const firstReview = recs.findIndex((r) => r.kind.startsWith('review'));
    expect(firstReview).toBeGreaterThan(recs.findIndex((r) => r.kind === 'plan'));
  });

  it('день повторения пройденных тем — по желанию и не задерживает путь', () => {
    const m = createEmptyMemory(T0);
    const review = m.plan.find((d) => d.kind === 'review')!;
    const idx = m.plan.indexOf(review);
    for (const d of m.plan.slice(0, idx)) m.planDone[d.id] = T0.toISOString();
    expect(isOptionalReviewDay(m, review, T0)).toBe(true);
    expect(nextPlanDay(m, T0)?.id).toBe(m.plan[idx + 1].id);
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
