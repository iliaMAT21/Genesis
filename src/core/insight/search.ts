import { TOPICS, TOPIC_BY_ID } from '../../content/disciplines';
import { LESSON_BY_TOPIC } from '../../content/lessons';
import type { Memory } from '../memory/schema';
import { masteryState } from '../learning/mastery';
import type { Topic } from '../types';

/**
 * «Мой вопрос»: локальный поиск по темам без ИИ.
 * Простые основы слов (первые 5 букв), сравнение с названием, описанием, подтемами и целями темы.
 */
const STOP = new Set(['что', 'такое', 'почему', 'зачем', 'когда', 'какой', 'какая', 'какие', 'этот', 'если', 'как', 'чтобы', 'можно', 'нужно', 'есть', 'меня', 'объясни', 'расскажи', 'вообще', 'который', 'которые', 'где', 'кто', 'работает', 'устроен', 'устроено']);

export function wordStems(text: string): string[] {
  return (text.toLowerCase().replace(/ё/g, 'е').match(/[\p{L}\d]+/gu) ?? []).filter((w) => w.length >= 3 && !STOP.has(w)).map((w) => w.slice(0, 5));
}

export interface TopicHit {
  topic: Topic;
  score: number;
  hasLesson: boolean;
}

export function searchTopics(query: string, limit = 5): TopicHit[] {
  const q = [...new Set(wordStems(query))];
  if (!q.length) return [];
  return TOPICS.map((t) => {
    const title = new Set(wordStems(t.title));
    const body = new Set(wordStems([t.summary, ...t.subtopics.map((s) => s.title), ...t.goals].join(' ')));
    // Совпадение в названии весит больше, чем в описании.
    const matched = q.filter((w) => title.has(w) || body.has(w)).length;
    const score = q.reduce((s, w) => s + (title.has(w) ? 3 : body.has(w) ? 1 : 0), 0);
    return { topic: t, score, matched, hasLesson: !!LESSON_BY_TOPIC[t.id] };
  })
    // Одно случайное совпадение не в счёт: нужно покрыть хотя бы половину слов (короткий вопрос — целиком).
    .filter((h) => h.matched >= (q.length <= 2 ? q.length : Math.ceil(q.length / 2)))
    .map(({ matched: _m, ...h }) => h)
    .sort((a, b) => b.score - a.score || Number(b.hasLesson) - Number(a.hasLesson))
    .slice(0, limit);
}

/**
 * Маршрут к теме: все неосвоенные предпосылки (рекурсивно) в порядке изучения, затем сама тема.
 * Порядок — топологический: каждая тема идёт после своих предпосылок.
 */
export function routeTo(m: Memory, topicId: string, now: Date = new Date()): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const visit = (id: string) => {
    if (seen.has(id)) return;
    seen.add(id);
    const t = TOPIC_BY_ID[id];
    if (!t) return;
    for (const p of t.prerequisites) visit(p);
    const st = masteryState(m.progress[id], now);
    if (id === topicId || !['mastered', 'advanced', 'review'].includes(st)) out.push(id);
  };
  visit(topicId);
  return out;
}
