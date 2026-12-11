import type { Memory } from '../memory/schema';
import { masteryState, understandingScore, MASTERY_LABEL } from '../learning/mastery';
import { TOPIC_BY_ID, DISCIPLINE_BY_ID } from '../../content/disciplines';
import { redactSensitive } from '../memory/privacy';
import { dueTopics, nextPlanDay } from '../learning/engine';
import { GOAL_BY_ID, LEVEL_BY_ID } from '../personal';
import { LESSON_BY_ID } from '../../content/lessons';
import type { ScreenInfo } from './screen';
import { portrait } from '../learner/strategy';

/**
 * Сводка профиля для ИИ-наставника. Отправляется на ВАШ сервер только при consent.shareProfileWithAI.
 * Не содержит имени (если не разрешено), токенов, чувствительных данных.
 * Это и есть «долговременная память» ИИ: при каждом запросе наставник получает актуальную выжимку.
 */
export interface TutorContext {
  learner: {
    name?: string;
    interests: string[];
    preferredStyles: string[];
    goal?: string;
    startLevel?: string;
  };
  topics: { id: string; title: string; state: string; understanding: number }[];
  openMisconceptions: string[];
  gaps: string[];
  recentQuestions: string[];
  dueForReview: string[];
  nextStep?: string;
  currentLesson?: { id: string; title: string };
  /** Что сейчас на экране ученика (наставник вызван с этого экрана). */
  screen?: ScreenInfo;
  /** Портрет обучения: как этому человеку лучше подавать материал. */
  learning?: {
    strategy?: { summary: string; mentorNote: string; source: string };
    measured: string[];
    self: string[];
    hypotheses: string[];
    rejected: string[];
  };
}

/** Только срез экрана — когда ученик не разрешил передавать сводку прогресса. */
export function screenOnlyContext(screen: ScreenInfo): TutorContext {
  return { learner: { interests: [], preferredStyles: [] }, topics: [], openMisconceptions: [], gaps: [], recentQuestions: [], dueForReview: [], screen };
}

/**
 * minimal — только нужный срез: текущая тема с её предпосылками и связями, темы к повторению и слабые места.
 * Без истории ответов, без переписки, без полного списка тем.
 */
export function buildTutorContext(m: Memory, currentLesson?: { id: string; title: string }, now: Date = new Date(), opts: { minimal?: boolean } = {}): TutorContext {
  const lessonTopic = currentLesson ? LESSON_BY_ID[currentLesson.id]?.topicId : undefined;
  const focus = new Set<string>();
  if (lessonTopic) {
    focus.add(lessonTopic);
    for (const p of TOPIC_BY_ID[lessonTopic]?.prerequisites ?? []) focus.add(p);
    for (const r of TOPIC_BY_ID[lessonTopic]?.related ?? []) focus.add(r);
  }
  for (const id of dueTopics(m, now)) focus.add(id);
  for (const g of m.gaps) if (!g.resolved) focus.add(g.topicId);
  const topics = Object.values(m.progress)
    .filter((p) => !opts.minimal || focus.has(p.topicId))
    .map((p) => ({
      id: p.topicId,
      title: TOPIC_BY_ID[p.topicId]?.title ?? p.topicId,
      state: MASTERY_LABEL[masteryState(p, now)],
      understanding: understandingScore(p, now),
    }))
    .slice(0, opts.minimal ? 12 : 40);

  const clean = (s: string) => (m.consent.storeSensitive ? s : redactSensitive(s).text);
  const next = nextPlanDay(m, now);

  return {
    learner: {
      name: m.consent.storeName ? m.profile.name : undefined,
      interests: m.profile.interests.map((d) => DISCIPLINE_BY_ID[d as keyof typeof DISCIPLINE_BY_ID]?.title ?? d),
      preferredStyles: m.profile.preferredStyles,
      goal: m.profile.goal ? `${GOAL_BY_ID[m.profile.goal]?.label} (акцент: ${GOAL_BY_ID[m.profile.goal]?.focus})` : undefined,
      startLevel: m.profile.startLevel ? `${LEVEL_BY_ID[m.profile.startLevel]?.label}: ${LEVEL_BY_ID[m.profile.startLevel]?.hint}` : undefined,
    },
    topics,
    openMisconceptions: m.misconceptions.filter((x) => !x.resolved).slice(-10).map((x) => x.text),
    gaps: m.gaps.filter((g) => !g.resolved).map((g) => TOPIC_BY_ID[g.topicId]?.title ?? g.topicId),
    recentQuestions: m.questions.slice(opts.minimal ? -3 : -8).map((q) => clean(q.text)),
    dueForReview: dueTopics(m, now).map((id) => TOPIC_BY_ID[id]?.title ?? id),
    nextStep: next ? `День ${next.day}: ${next.title}` : undefined,
    currentLesson,
    learning: learningContext(m, now, clean),
  };
}

function learningContext(m: Memory, now: Date, clean: (s: string) => string): TutorContext['learning'] {
  const p = portrait(m, now);
  const s = m.learner.strategy;
  if (!s && !p.measured.length && !p.self.length) return undefined;
  return {
    strategy: s ? { summary: s.summary, mentorNote: s.mentorNote, source: s.source } : undefined,
    measured: p.measured.map((n) => n.text),
    self: p.self.map((n) => clean(n.text)).slice(-8),
    hypotheses: p.hypotheses.filter((n) => !n.rejected).map((n) => n.text),
    rejected: p.hypotheses.filter((n) => n.rejected).map((n) => n.text),
  };
}
