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
