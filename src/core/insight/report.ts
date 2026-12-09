import type { Memory } from '../memory/schema';
import { understandingLevel } from '../learning/mastery';
import { dueTopics, nextPlanDay } from '../learning/engine';
import { TOPIC_BY_ID } from '../../content/disciplines';

/**
 * Недельный отчёт: только факты из памяти. Никаких оценок способностей, IQ и сравнений с другими.
 */
export interface WeeklyReport {
  from: string;
  to: string;
  activeDays: number;
  lessons: number;
  quizzes: { count: number; avgPercent: number | null };
  problems: { solved: number; revealed: number };
  explanations: number;
  newMisconceptions: string[];
  resolvedMisconceptions: number;
  /** Темы с уровнем понимания ≥ 2 (тест ≥ 80% + объяснение). */
  strong: { topicId: string; level: number }[];
  /** Темы, где тест ниже 80% или есть активное заблуждение. */
  weak: string[];
  dueForReview: string[];
  nextStep?: string;
  /** Предложенный междисциплинарный мини-проект недели (id дня программы). */
  projectDayId?: string;
}

const WEEK = 7 * 86_400_000;

export function weeklyReport(m: Memory, now: Date = new Date()): WeeklyReport {
  const from = new Date(now.getTime() - WEEK);
  const inWeek = (iso: string) => {
    const t = new Date(iso).getTime();
    return t >= from.getTime() && t <= now.getTime();
  };
  const progress = Object.values(m.progress);
  const attempts = progress.flatMap((p) => p.attempts.map((a) => ({ ...a, topicId: p.topicId }))).filter((a) => inWeek(a.date));
  const problems = progress.flatMap((p) => p.problems ?? []).filter((x) => inWeek(x.date));
  const days = new Set(m.log.filter((l) => inWeek(l.date)).map((l) => l.date.slice(0, 10)));
  const weak = new Set<string>();
  for (const a of attempts) if (a.correct / a.total < 0.8) weak.add(a.topicId);
  for (const mc of m.misconceptions) if (!mc.resolved) weak.add(mc.topicId);
  const strong = progress
    .map((p) => ({ topicId: p.topicId, level: understandingLevel(p).level }))
    .filter((x) => x.level >= 2)
    .sort((a, b) => b.level - a.level);
  for (const s of strong) if (attempts.some((a) => a.topicId === s.topicId && a.correct / a.total >= 0.8)) weak.delete(s.topicId);
  const next = nextPlanDay(m, now);
  const project = m.plan.find((d) => d.kind === 'project' && !m.planDone[d.id]);

  return {
    from: from.toISOString(),
    to: now.toISOString(),
    activeDays: days.size,
    lessons: new Set(attempts.map((a) => a.lessonId)).size,
    quizzes: { count: attempts.length, avgPercent: attempts.length ? Math.round((attempts.reduce((s, a) => s + a.correct / a.total, 0) / attempts.length) * 100) : null },
    problems: { solved: problems.filter((p) => p.correct).length, revealed: problems.filter((p) => !p.correct).length },
    explanations: m.answers.filter((a) => a.kind === 'explanation' && inWeek(a.date)).length,
    newMisconceptions: m.misconceptions.filter((mc) => inWeek(mc.firstSeen)).map((mc) => mc.text),
    resolvedMisconceptions: m.misconceptions.filter((mc) => mc.resolved && inWeek(mc.lastSeen)).length,
    strong,
    weak: [...weak].filter((id) => TOPIC_BY_ID[id]),
    dueForReview: dueTopics(m, now),
    nextStep: next ? `День ${next.day}: ${next.title}` : undefined,
    projectDayId: project?.id,
  };
}
