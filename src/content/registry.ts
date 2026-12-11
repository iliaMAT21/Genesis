import type { ContentStatus, Discipline, DisciplineId, Lesson, PlanDay, Topic } from '../core/types';
import type { DailyFact } from './factsType';
import graphJson from '../../content/graph.json';
import factsJson from '../../content/facts.json';
import programJson from '../../content/program.json';

/**
 * Реестр образовательного содержимого.
 *
 * Всё содержание GENESIS — данные, а не код: папка content/ в корне репозитория
 * (граф знаний, уроки, факты, программа) плюс пакеты, которые ученик устанавливает
 * в приложении (Настройки → Пакеты знаний). Чтобы добавить тему или урок, достаточно
 * JSON-файла: код менять не нужно. Перед подключением всё проходит validatePack().
 */

/* ── Форматы данных ── */

export interface TopicData {
  id: string;
  discipline: DisciplineId;
  title: string;
  summary: string;
  difficulty: 1 | 2 | 3;
  prerequisites: string[];
  related?: string[];
  subtopics?: string[];
  goals?: string[];
  masteryCriteria?: string[];
  lessonId?: string;
  contentVersion?: number;
  status?: ContentStatus;
}

export interface ContentPack {
  format: 'genesis-content';
  /** Версия формата пакета. */
  formatVersion: 1;
  id: string;
  title: string;
  /** Версия содержимого пакета: растёт при каждом изменении. */
  version: number;
  description?: string;
  /** Кто подготовил: человек, ИИ-наставник и т. п. */
  author?: string;
  disciplines?: Discipline[];
  topics?: TopicData[];
  lessons?: Lesson[];
}

const DISCIPLINE_IDS: DisciplineId[] = ['math', 'physics', 'astro', 'bio', 'neuro', 'psych', 'philo', 'strategy', 'eng', 'cs', 'history', 'econ'];

function toTopic(t: TopicData, pack: string): Topic {
  return {
    id: t.id,
    discipline: t.discipline,
    title: t.title,
    summary: t.summary,
    prerequisites: [...t.prerequisites],
    subtopics: (t.subtopics ?? []).map((s, i) => ({ id: `${t.id}#${i}`, title: s })),
    level: t.difficulty,
    lessonId: t.lessonId,
    related: t.related ?? [],
    goals: t.goals ?? [],
    masteryCriteria: t.masteryCriteria,
    contentVersion: t.contentVersion ?? 1,
    status: t.status ?? 'draft',
    pack,
  };
}

/* ── Встроенное содержимое ── */

type GraphFile = { disciplines: Discipline[]; topics: TopicData[] };
const graph = graphJson as unknown as GraphFile;

const lessonModules = import.meta.glob<{ default: Lesson }>('../../content/lessons/*.json', { eager: true });

export const DISCIPLINES: Discipline[] = [...graph.disciplines];
export const TOPICS: Topic[] = graph.topics.map((t) => toTopic(t, 'core'));
export const ALL_LESSONS: Lesson[] = Object.values(lessonModules).map((m) => ({ ...(m.default as Lesson), pack: 'core' }));
export const FACTS: DailyFact[] = factsJson as DailyFact[];

/** Шаблон программы: дни 1–30 (см. content/program.json). */
export const PROGRAM_TEMPLATE: PlanDay[] = (programJson as { days: (PlanDay & { why?: string })[] }).days.map(({ why: _why, ...d }) => d);

/** Этап пути: крупный шаг с ясным вопросом и причиной, зачем он нужен. */
export interface PathStage {
  id: string;
  title: string;
  /** Главный вопрос этапа. */
  question: string;
  /** Почему этап стоит здесь, а не раньше или позже. */
  why: string;
  dayIds: string[];
}

/** Этапы пути (content/program.json → stages). */
export const PATH_STAGES: PathStage[] = (programJson as { stages?: PathStage[] }).stages ?? [];
/** «Почему именно это сегодня» для каждого дня программы, по id дня. */
export const DAY_WHY: Record<string, string> = Object.fromEntries((programJson as { days: { id: string; why?: string }[] }).days.filter((d) => d.why).map((d) => [d.id, d.why as string]));

export const TOPIC_BY_ID: Record<string, Topic> = {};
export const DISCIPLINE_BY_ID = {} as Record<DisciplineId, Discipline>;
export const LESSON_BY_ID: Record<string, Lesson> = {};
export const LESSON_BY_TOPIC: Record<string, Lesson> = {};

function reindex() {
  for (const k of Object.keys(TOPIC_BY_ID)) delete TOPIC_BY_ID[k];
  for (const k of Object.keys(LESSON_BY_ID)) delete LESSON_BY_ID[k];
  for (const k of Object.keys(LESSON_BY_TOPIC)) delete LESSON_BY_TOPIC[k];
  for (const d of DISCIPLINES) DISCIPLINE_BY_ID[d.id] = d;
  for (const t of TOPICS) TOPIC_BY_ID[t.id] = t;
  for (const l of ALL_LESSONS) {
    LESSON_BY_ID[l.id] = l;
    LESSON_BY_TOPIC[l.topicId] = l;
  }
}
reindex();

/* ── Проверка ── */

/** Цикл в обязательных предпосылках: возвращает путь цикла или null. */
export function findPrerequisiteCycle(topics: { id: string; prerequisites: string[] }[]): string[] | null {
  const byId = new Map(topics.map((t) => [t.id, t]));
  const state = new Map<string, 1 | 2>();
  let cycle: string[] | null = null;
  const visit = (id: string, path: string[]) => {
    if (cycle || state.get(id) === 2) return;
    if (state.get(id) === 1) {
      cycle = [...path.slice(path.indexOf(id)), id];
      return;
    }
    state.set(id, 1);
    for (const p of byId.get(id)?.prerequisites ?? []) visit(p, [...path, id]);
    state.set(id, 2);
  };
  for (const t of topics) visit(t.id, []);
  return cycle;
}

/**
 * Проверка пакета вместе с уже подключённым содержимым: структура, ссылки, циклы.
 * Структурная проверка не доказывает научную верность — за неё отвечает поле status.
 */
export function validatePack(
  pack: unknown,
  base: { topics: Topic[]; lessons: Lesson[] } = {
    topics: TOPICS,
    lessons: ALL_LESSONS,
  },
): string[] {
  const errors: string[] = [];
  const p = pack as Partial<ContentPack>;
  if (!p || typeof p !== 'object') return ['Файл не похож на пакет содержимого.'];
  if (p.format !== 'genesis-content') errors.push('Поле format должно быть "genesis-content".');
  if (p.formatVersion !== 1) errors.push('Поддерживается formatVersion 1.');
  if (!p.id || !/^[a-z0-9-]+$/.test(p.id)) errors.push('id пакета: латиница, цифры и дефис.');
  if (p.id === 'core') errors.push('id "core" зарезервирован встроенным содержимым.');
  if (typeof p.version !== 'number') errors.push('version должна быть числом.');
  if (!p.title) errors.push('Нет title.');

  const own = new Set((p.topics ?? []).map((t) => t.id));
  const baseTopics = base.topics.filter((t) => t.pack !== p.id);
  const known = new Set([...baseTopics.map((t) => t.id), ...own]);
  for (const t of p.topics ?? []) {
    if (!t.id || !/^[a-z]+\.[a-z0-9-]+$/.test(t.id)) errors.push(`Тема ${t.id}: id вида «дисциплина.тема».`);
    if (baseTopics.some((x) => x.id === t.id)) errors.push(`Тема ${t.id} уже есть в другом пакете.`);
    if (!DISCIPLINE_IDS.includes(t.discipline) && !(p.disciplines ?? []).some((d) => d.id === t.discipline)) errors.push(`Тема ${t.id}: неизвестная дисциплина ${t.discipline}.`);
    if (!t.title || !t.summary) errors.push(`Тема ${t.id}: нужны title и summary.`);
    if (![1, 2, 3].includes(t.difficulty)) errors.push(`Тема ${t.id}: difficulty 1–3.`);
    for (const pr of t.prerequisites ?? []) if (!known.has(pr)) errors.push(`Тема ${t.id}: неизвестная предпосылка ${pr}.`);
  }
  const cycle = findPrerequisiteCycle([
    ...baseTopics,
    ...(p.topics ?? []).map((t) => ({
      id: t.id,
      prerequisites: t.prerequisites ?? [],
    })),
  ]);
  if (cycle) errors.push(`Цикл в предпосылках: ${cycle.join(' → ')}.`);

  const qIds = new Set(base.lessons.filter((l) => l.pack !== p.id).flatMap((l) => [...l.quiz.map((q) => q.id), ...l.blocks.flatMap((b) => (b.type === 'check' ? [b.question.id] : []))]));
  for (const l of p.lessons ?? []) errors.push(...validateLesson(l, known, qIds));
  return errors;
}

export function validateLesson(l: Lesson, knownTopics: Set<string>, usedQuestionIds: Set<string> = new Set()): string[] {
  const e: string[] = [];
  const at = `Урок ${l?.id ?? '?'}`;
  if (!l || !l.id || !l.title) return [`${at}: нет id или title.`];
  if (!knownTopics.has(l.topicId)) e.push(`${at}: неизвестная тема ${l.topicId}.`);
  if (!Array.isArray(l.blocks) || !l.blocks.length) e.push(`${at}: нет блоков.`);
  else {
    if (l.blocks[0].type !== 'hook') e.push(`${at}: первым должен идти блок hook (сначала интерес).`);
    if (!l.blocks.some((b) => b.type === 'explain' && b.level === 'core')) e.push(`${at}: нужен блок explain уровня core.`);
  }
  if (!Array.isArray(l.quiz) || l.quiz.length < 3) e.push(`${at}: в проверке нужно не меньше 3 вопросов.`);
  const qs = [...(l.quiz ?? []), ...(l.blocks ?? []).flatMap((b) => (b.type === 'check' ? [b.question] : []))];
  for (const q of qs) {
    if (usedQuestionIds.has(q.id)) e.push(`${at}: повторяется id вопроса ${q.id}.`);
    usedQuestionIds.add(q.id);
    if (!(q.correct >= 0 && q.correct < q.options.length)) e.push(`${at}: у вопроса ${q.id} неверный индекс ответа.`);
    if (q.options.some((o) => !o.feedback)) e.push(`${at}: у вопроса ${q.id} нет пояснений к вариантам.`);
  }
  for (const b of l.blocks ?? []) {
    if (b.type === 'problem' && !(typeof b.answer === 'number' && b.tolerance >= 0)) e.push(`${at}: у задачи «${b.title}» нужен числовой ответ и допуск.`);
    if (b.type === 'challenge') {
      if (!b.id || !b.widget || !b.target || !b.goal || !b.why) e.push(`${at}: у блока «Сделай сам» нужны id, widget, target, goal и why.`);
      if (b.predict && !(b.predict.correct >= 0 && b.predict.correct < b.predict.options.length)) e.push(`${at}: у предположения ${b.id} неверный индекс ответа.`);
    }
  }
  if (!Array.isArray(l.sources) || l.sources.length < 2) e.push(`${at}: нужно не меньше 2 источников.`);
  for (const s of l.sources ?? []) if (s.url && !s.url.startsWith('https://')) e.push(`${at}: ссылка источника должна быть https.`);
  return e;
}

/* ── Подключение пакетов ── */

/** Подключить пакет (после validatePack). Повторное подключение того же id заменяет прежнюю версию. */
export function installPack(pack: ContentPack) {
  removePack(pack.id);
  for (const d of pack.disciplines ?? []) if (!DISCIPLINES.some((x) => x.id === d.id)) DISCIPLINES.push(d);
  for (const t of pack.topics ?? []) TOPICS.push(toTopic(t, pack.id));
  for (const l of pack.lessons ?? []) ALL_LESSONS.push({ ...l, pack: pack.id });
  reindex();
}

export function removePack(id: string) {
  if (id === 'core') return;
  for (let i = TOPICS.length - 1; i >= 0; i--) if (TOPICS[i].pack === id) TOPICS.splice(i, 1);
  for (let i = ALL_LESSONS.length - 1; i >= 0; i--) if (ALL_LESSONS[i].pack === id) ALL_LESSONS.splice(i, 1);
  reindex();
}
