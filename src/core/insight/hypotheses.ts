import type { Hypothesis, Memory } from '../memory/schema';
import { sanitizeForStorage } from '../memory/privacy';
import { uid } from '../learning/engine';

/** Режим гипотез: собственные предположения ученика с условием опровержения и доказательствами «за» и «против». */
const clean = (m: Memory, s: string) => sanitizeForStorage(s.trim(), m.consent.storeSensitive).text.slice(0, 1000);

export function addHypothesis(m: Memory, input: { statement: string; falsifier: string; test: string; topicId?: string }, now: Date = new Date()): Hypothesis | null {
  const statement = clean(m, input.statement);
  if (statement.length < 5) return null;
  const h: Hypothesis = {
    id: uid('hyp'),
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    statement,
    falsifier: clean(m, input.falsifier),
    test: clean(m, input.test),
    evidenceFor: [],
    evidenceAgainst: [],
    status: 'open',
    topicId: input.topicId,
  };
  m.hypotheses.push(h);
  return h;
}

export function addEvidence(m: Memory, id: string, side: 'for' | 'against', text: string, now: Date = new Date()) {
  const h = m.hypotheses.find((x) => x.id === id);
  const t = clean(m, text);
  if (!h || !t) return;
  (side === 'for' ? h.evidenceFor : h.evidenceAgainst).push(t);
  h.updatedAt = now.toISOString();
}

export function setHypothesisStatus(m: Memory, id: string, status: Hypothesis['status'], now: Date = new Date()) {
  const h = m.hypotheses.find((x) => x.id === id);
  if (!h) return;
  h.status = status;
  h.updatedAt = now.toISOString();
}

/**
 * Локальная проверка качества формулировки (без ИИ): эвристики, а не оценка истинности.
 * Возвращает замечания, которые помогают сделать гипотезу проверяемой.
 */
export function hypothesisChecks(h: { statement: string; falsifier: string; test: string }): string[] {
  const notes: string[] = [];
  const s = h.statement.toLowerCase();
  if (h.falsifier.trim().length < 10) notes.push('Не указано, что опровергло бы гипотезу. Без этого её нельзя проверить (принцип фальсифицируемости).');
  if (h.test.trim().length < 10) notes.push('Не указан способ проверки: наблюдение, опыт или данные.');
  if (/всегда|никогда|все |никто/.test(s)) notes.push('Слова «всегда/никогда/все» делают утверждение очень сильным: одного контрпримера хватит, чтобы его опровергнуть. Так и задумано?');
  if (/потому что|из-за|вызывает|влияет/.test(s)) notes.push('Это причинное утверждение. Подумай: не может ли связь быть просто совпадением (корреляцией) или следствием третьего фактора?');
  if (/наверное|может быть|возможно|иногда/.test(s)) notes.push('Размытые слова («возможно», «иногда») затрудняют проверку: при каком результате ты признаешь, что гипотеза неверна?');
  return notes;
}

export const STATUS_LABEL: Record<Hypothesis['status'], string> = {
  open: 'Проверяется',
  supported: 'Подтверждается данными',
  refuted: 'Опровергнута',
  revised: 'Переформулирована',
};
