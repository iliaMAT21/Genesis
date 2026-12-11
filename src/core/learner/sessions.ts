import type { LessonMode } from '../types';
import type { LessonSession, Memory } from '../memory/schema';

/**
 * Наблюдение за тем, КАК человек учится: время на блоках, что открывает по желанию, доходит ли до конца.
 * Это сырые данные для портрета (core/learner/portrait.ts). На освоение тем они не влияют:
 * освоение — только по доказательствам (проверки, задачи, объяснения).
 */

/** Больше 10 минут на одном блоке — скорее всего человек отвлёкся; считаем как 10 минут. */
export const MAX_BLOCK_MS = 10 * 60_000;
const MAX_SESSIONS = 200;

function newId(now: Date) {
  return `s-${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/** Начать попытку урока. Возвращает id попытки. */
export function startSession(m: Memory, lessonId: string, mode: LessonMode, now: Date = new Date()): string {
  const s: LessonSession = {
    id: newId(now),
    date: now.toISOString(),
    lessonId,
    mode,
    blocks: [],
    peeks: [],
    finished: false,
    updatedAt: now.toISOString(),
  };
  m.learner.sessions.push(s);
  if (m.learner.sessions.length > MAX_SESSIONS) m.learner.sessions.splice(0, m.learner.sessions.length - MAX_SESSIONS);
  return s.id;
}

function find(m: Memory, id: string) {
  return m.learner.sessions.find((s) => s.id === id);
}

/** Блок пройден: тип блока и сколько времени на нём провёл человек. */
export function recordBlockTime(m: Memory, sessionId: string, type: string, ms: number, now: Date = new Date()) {
  const s = find(m, sessionId);
  if (!s) return;
  s.blocks.push({
    type,
    ms: Math.max(0, Math.min(MAX_BLOCK_MS, Math.round(ms))),
  });
  s.updatedAt = now.toISOString();
}

/** Открыл что-то необязательное (историю, доп. вопросы, другое объяснение). */
export function recordPeek(m: Memory, sessionId: string | undefined, what: string, now: Date = new Date()) {
  const s = sessionId ? find(m, sessionId) : [...m.learner.sessions].reverse()[0];
  if (!s || s.peeks.includes(what)) return;
  s.peeks.push(what);
  s.updatedAt = now.toISOString();
}

export function finishSession(m: Memory, sessionId: string, quiz: { correct: number; total: number }, now: Date = new Date()) {
  const s = find(m, sessionId);
  if (!s) return;
  s.finished = true;
  s.quiz = quiz;
  s.updatedAt = now.toISOString();
}

/** Сколько уроков завершено после последней подстройки. */
export function finishedSinceAdapt(m: Memory): number {
  const since = m.learner.lastAdaptAt ?? '';
  return m.learner.sessions.filter((s) => s.finished && s.updatedAt > since).length;
}
