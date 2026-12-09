import type { MasteryState } from '../types';
import type { TopicProgress } from '../memory/schema';
import { isDue } from './srs';

/**
 * Модель освоения. Принцип: прогресс = продемонстрированное понимание, а не прочитанный текст.
 *
 *  unseen   — нет никаких действий.
 *  started  — тема открыта / тест не пройден на ≥80% / нет самостоятельного объяснения.
 *  mastered — тест ≥80% И есть самостоятельное объяснение И срок повторения не наступил.
 *  review   — тема была освоена, но наступил срок повторения или последнее повторение провалено.
 *  advanced — освоено + ≥2 успешных отложенных повторения (интервал ≥7 дней) + глубокое погружение
 *             или практическое задание.
 */
export const PASS_SCORE = 0.8;

export function bestRecentScore(p: TopicProgress, lastN = 3): number {
  const recent = p.attempts.slice(-lastN);
  if (!recent.length) return 0;
  return Math.max(...recent.map((a) => (a.total ? a.correct / a.total : 0)));
}

export function hasPassed(p: TopicProgress): boolean {
  return p.attempts.some((a) => a.total >= 2 && a.correct / a.total >= PASS_SCORE);
}

export function masteryState(p: TopicProgress | undefined, now: Date = new Date()): MasteryState {
  if (!p) return 'unseen';
  const anyActivity = p.startedAt || p.attempts.length || p.explanations || p.tasksDone;
  if (!anyActivity) return 'unseen';

  const passed = hasPassed(p) && p.explanations > 0;
  if (!passed) return 'started';

  const lastAttempt = p.attempts[p.attempts.length - 1];
  const lastFailed = lastAttempt && lastAttempt.total > 0 && lastAttempt.correct / lastAttempt.total < PASS_SCORE;
  if (isDue(p.srs, now) || lastFailed) return 'review';

  const confirmedLongTerm = p.srs.reps >= 3 && p.srs.intervalDays >= 7;
  if (confirmedLongTerm && (p.deepDone || p.tasksDone > 0)) return 'advanced';
  return 'mastered';
}

/** Числовая оценка понимания 0..1 — для колец прогресса. Основана только на доказательствах. */
export function understandingScore(p: TopicProgress | undefined, now: Date = new Date()): number {
  if (!p) return 0;
  const quiz = bestRecentScore(p); // до 0.5
  const explain = Math.min(p.explanations, 2) / 2; // до 0.15
  const practice = Math.min(p.tasksDone, 2) / 2; // до 0.1
  const retention = Math.min(p.srs.reps, 4) / 4; // до 0.25
  let score = quiz * 0.5 + explain * 0.15 + practice * 0.1 + retention * 0.25;
  if (isDue(p.srs, now)) score *= 0.85; // забывание
  return Math.round(Math.min(1, score) * 100) / 100;
}

export const MASTERY_LABEL: Record<MasteryState, string> = {
  unseen: 'Не изучено',
  started: 'Начато',
  review: 'Нужно повторить',
  mastered: 'Освоено',
  advanced: 'Продвинутый уровень',
};

/* ─────────────── Пять уровней интеллектуального освоения ─────────────── */

/**
 * Внутренняя модель оценки (визуальные пять состояний звёзд остаются прежними):
 *  1 Знакомство — тема открыта, понятие узнаётся.
 *  2 Понимание  — тест ≥80% И объяснение своими словами (с самопроверкой по ключевым идеям).
 *  3 Применение — плюс решена задача с числовым ответом (объективная проверка).
 *  4 Перенос    — плюс отложенная проверка ≥80% не раньше чем через 7 дней после первого успеха.
 *  5 Синтез     — плюс тема применена в междисциплинарном проекте (контрольная задача проекта решена).
 * Уровень не перескакивает: каждый следующий требует предыдущих.
 */
export type UnderstandingLevel = 0 | 1 | 2 | 3 | 4 | 5;

export const LEVEL_LABEL: Record<UnderstandingLevel, string> = {
  0: 'Нет данных',
  1: 'Знакомство',
  2: 'Понимание',
  3: 'Применение',
  4: 'Перенос',
  5: 'Синтез',
};

const NEXT_STEP: Record<UnderstandingLevel, string> = {
  0: 'Открой урок темы.',
  1: 'Пройди проверку на 80% и объясни тему своими словами.',
  2: 'Реши задачу с числовым ответом из урока (режим 20 или 60 минут).',
  3: 'Пройди отложенную проверку: она станет доступна через 7 дней после первого успеха.',
  4: 'Примени тему в проекте недели и реши его контрольную задачу.',
  5: 'Высший уровень. Поддерживай его повторениями.',
};

export interface LevelReport {
  level: UnderstandingLevel;
  label: string;
  evidence: string[];
  next: string;
  /** Насколько оценке можно доверять: сколько независимых доказательств за ней стоит. */
  confidence: 'low' | 'medium' | 'high';
}

const WEEK_MS = 7 * 86_400_000;

export function firstPassDate(p: TopicProgress): Date | null {
  const a = p.attempts.find((x) => x.total >= 2 && x.correct / x.total >= PASS_SCORE);
  return a ? new Date(a.date) : null;
}

export function hasDelayedPass(p: TopicProgress): boolean {
  const first = firstPassDate(p);
  if (!first) return false;
  return p.attempts.some((x) => x.total >= 2 && x.correct / x.total >= PASS_SCORE && new Date(x.date).getTime() - first.getTime() >= WEEK_MS);
}

export function understandingLevel(p: TopicProgress | undefined): LevelReport {
  const evidence: string[] = [];
  let level: UnderstandingLevel = 0;
  if (p && (p.startedAt || p.attempts.length || p.explanations || p.tasksDone)) {
    level = 1;
    if (p.attempts.length) evidence.push(`Проверок пройдено: ${p.attempts.length}, лучший результат ${Math.round(bestRecentScore(p, 50) * 100)}%`);
    if (p.explanations) evidence.push(`Объяснений своими словами (с самопроверкой): ${p.explanations}`);
    const solved = (p.problems ?? []).filter((x) => x.correct);
    if (solved.length) evidence.push(`Задач с числовым ответом решено: ${new Set(solved.map((x) => x.id)).size}`);
    if (hasDelayedPass(p)) evidence.push('Отложенная проверка через 7+ дней пройдена');
    if ((p.synthesis ?? []).length) evidence.push(`Применено в проектах: ${p.synthesis.length}`);

    if (hasPassed(p) && p.explanations > 0) {
      level = 2;
      if (solved.length) {
        level = 3;
        if (hasDelayedPass(p)) {
          level = 4;
          if ((p.synthesis ?? []).length) level = 5;
        }
      }
    }
  }
  const pieces = p ? p.attempts.length + p.explanations + (p.problems ?? []).filter((x) => x.correct).length + p.srs.reps + (p.synthesis ?? []).length : 0;
  return {
    level,
    label: LEVEL_LABEL[level],
    evidence,
    next: NEXT_STEP[level],
    confidence: pieces >= 7 ? 'high' : pieces >= 3 ? 'medium' : 'low',
  };
}

export const CONFIDENCE_LABEL = { low: 'мало данных', medium: 'средняя уверенность', high: 'высокая уверенность' } as const;
