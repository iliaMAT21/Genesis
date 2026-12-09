import type { ChoiceQuestion, LessonBlock, PlanDay } from '../types';
import type { Memory } from '../memory/schema';
import { LESSON_BY_ID } from '../../content/lessons';

/** Итоговая диагностика: по одному вопросу из уроков программы + несколько задач с числовым ответом. */
export type DiagnosticItem =
  | { kind: 'choice'; topicId: string; lessonTitle: string; question: ChoiceQuestion }
  | { kind: 'problem'; topicId: string; lessonTitle: string; problem: Extract<LessonBlock, { type: 'problem' }> };

export const DIAGNOSTIC_CHOICES = 12;
export const DIAGNOSTIC_PROBLEMS = 3;

/** Детерминированно: один и тот же план даёт тот же набор (чтобы результат был сравним при повторе). */
export function buildDiagnostic(plan: PlanDay[]): DiagnosticItem[] {
  const lessons = plan
    .filter((d) => (d.kind === 'lesson' || d.kind === 'micro') && d.lessonId && LESSON_BY_ID[d.lessonId])
    .map((d) => LESSON_BY_ID[d.lessonId!])
    .filter((l, i, arr) => arr.findIndex((x) => x.id === l.id) === i);
  const choices: DiagnosticItem[] = spread(lessons, DIAGNOSTIC_CHOICES).map((l, i) => ({
    kind: 'choice',
    topicId: l.topicId,
    lessonTitle: l.title,
    // Берём не первый вопрос урока, а «сдвинутый»: проверка переноса, а не запоминания порядка.
    question: l.quiz[(i + 1) % l.quiz.length],
  }));
  const withProblems = lessons.filter((l) => l.blocks.some((b) => b.type === 'problem'));
  const problems: DiagnosticItem[] = spread(withProblems, DIAGNOSTIC_PROBLEMS).map((l) => ({
    kind: 'problem',
    topicId: l.topicId,
    lessonTitle: l.title,
    problem: l.blocks.find((b): b is Extract<LessonBlock, { type: 'problem' }> => b.type === 'problem')!,
  }));
  return [...choices, ...problems];
}

/** Равномерно выбрать n элементов из списка (сохраняя порядок). */
export function spread<T>(list: T[], n: number): T[] {
  if (list.length <= n) return [...list];
  return Array.from({ length: n }, (_, i) => list[Math.floor((i * list.length) / n)]);
}

export function recordDiagnostic(m: Memory, results: { topicId: string; correct: boolean }[], now: Date = new Date()) {
  const score = results.filter((r) => r.correct).length;
  const weakTopics = [...new Set(results.filter((r) => !r.correct).map((r) => r.topicId))];
  m.diagnostics.push({ date: now.toISOString(), score, total: results.length, weakTopics });
  m.log.push({ date: now.toISOString(), event: `diagnostic:${score}/${results.length}` });
}
