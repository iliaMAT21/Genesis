import type { SrsState } from '../memory/schema';

/**
 * Интервальное повторение — упрощённый SM-2 (Wozniak, 1987).
 * Оценка: 0 — «не помню», 1 — «трудно», 2 — «помню», 3 — «легко».
 * Интервалы: 1 день → 3 дня → интервал × ease. Ошибка сбрасывает интервал на 1 день.
 */
export type Grade = 0 | 1 | 2 | 3;

export const DAY_MS = 24 * 60 * 60 * 1000;

export function newSrs(): SrsState {
  return { ease: 2.5, intervalDays: 0, reps: 0, lapses: 0 };
}

export function schedule(state: SrsState, grade: Grade, now: Date = new Date()): SrsState {
  let { ease, intervalDays, reps, lapses } = state;

  if (grade === 0) {
    reps = 0;
    lapses += 1;
    intervalDays = 1;
    ease = Math.max(1.3, ease - 0.2);
  } else {
    reps += 1;
    if (reps === 1) intervalDays = 1;
    else if (reps === 2) intervalDays = 3;
    else intervalDays = Math.round(intervalDays * ease * (grade === 1 ? 0.6 : grade === 3 ? 1.3 : 1));
    // Корректировка лёгкости (SM-2: q от 0 до 5 → здесь от 0 до 3).
    const q = grade + 2; // 1 → 3, 2 → 4, 3 → 5
    ease = Math.max(1.3, ease + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)));
    intervalDays = Math.max(1, Math.min(intervalDays, 365));
  }

  return {
    ease: Math.round(ease * 100) / 100,
    intervalDays,
    reps,
    lapses,
    due: new Date(now.getTime() + intervalDays * DAY_MS).toISOString(),
    lastReviewedAt: now.toISOString(),
  };
}

export function isDue(state: SrsState, now: Date = new Date()): boolean {
  return !!state.due && new Date(state.due).getTime() <= now.getTime();
}

/** Перевод доли правильных ответов в оценку для SRS. */
export function gradeFromScore(score: number): Grade {
  if (score < 0.6) return 0;
  if (score < 0.8) return 1;
  if (score < 1) return 2;
  return 3;
}
