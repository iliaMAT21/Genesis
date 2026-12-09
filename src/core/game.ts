import type { Memory } from './memory/schema';
import { masteryState } from './learning/mastery';
import { INTRO_MODULE } from '../content/lessons';

/**
 * Игровой слой GENESIS. Всё считается из уже записанных действий, поэтому опыт нельзя «накрутить»
 * отдельно от учёбы и он не расходится с памятью. На освоение тем игра не влияет:
 * освоение считается только по доказательствам (см. LEARNING_METHOD.md).
 */

export const XP = {
  quizAttempt: 20,
  correctAnswer: 5,
  explanation: 30,
  task: 20,
  review: 10,
  blitzPoint: 3,
  riddleTried: 5,
  riddleCorrect: 15,
  lab: 10,
  quest: 25,
} as const;

/** Дата в местном времени, YYYY-MM-DD. */
export function dayKey(d: Date | string): string {
  const x = typeof d === 'string' ? new Date(d) : d;
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}

const isToday = (iso: string | undefined, now: Date) => !!iso && dayKey(iso) === dayKey(now);

/* ── Звания ── */
export const RANKS = [
  { xp: 0, title: 'Кадет' },
  { xp: 100, title: 'Наблюдатель' },
  { xp: 250, title: 'Исследователь' },
  { xp: 500, title: 'Навигатор' },
  { xp: 850, title: 'Астроном' },
  { xp: 1300, title: 'Первооткрыватель' },
  { xp: 1900, title: 'Учёный' },
  { xp: 2700, title: 'Магистр' },
  { xp: 3700, title: 'Архитектор миров' },
  { xp: 5000, title: 'Хранитель знаний' },
];

export interface LevelInfo {
  level: number;
  title: string;
  xp: number;
  /** Опыт внутри текущего уровня и сколько нужно до следующего. */
  into: number;
  need: number;
  nextTitle?: string;
}

export function levelInfo(xp: number): LevelInfo {
  let i = 0;
  while (i + 1 < RANKS.length && xp >= RANKS[i + 1].xp) i++;
  const next = RANKS[i + 1];
  return {
    level: i + 1,
    title: RANKS[i].title,
    xp,
    into: xp - RANKS[i].xp,
    need: next ? next.xp - RANKS[i].xp : 0,
    nextTitle: next?.title,
  };
}

/* ── Дни активности и серия ── */
export function activityDays(m: Memory): Set<string> {
  const days = new Set<string>();
  for (const p of Object.values(m.progress)) for (const a of p.attempts) days.add(dayKey(a.date));
  for (const a of m.answers) days.add(dayKey(a.date));
  for (const c of Object.values(m.cards)) if (c.lastReviewedAt) days.add(dayKey(c.lastReviewedAt));
  for (const b of m.game.blitz) days.add(dayKey(b.date));
  for (const r of m.game.riddles) days.add(dayKey(r.date));
  for (const l of m.game.labs) days.add(dayKey(l.date));
  return days;
}

/** Серия дней подряд. Если сегодня ещё ничего не сделано, серия не сгорает до конца дня. */
export function streak(m: Memory, now: Date = new Date()): { days: number; todayDone: boolean } {
  const days = activityDays(m);
  const todayDone = days.has(dayKey(now));
  const d = new Date(now);
  if (!todayDone) d.setDate(d.getDate() - 1);
  let n = 0;
  while (days.has(dayKey(d))) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return { days: n, todayDone };
}

export function bestStreak(m: Memory): number {
  const sorted = [...activityDays(m)].sort();
  let best = 0;
  let run = 0;
  let prev: Date | null = null;
  for (const k of sorted) {
    const d = new Date(`${k}T12:00:00`);
    run = prev && Math.round((d.getTime() - prev.getTime()) / 86_400_000) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  return best;
}

/* ── Задания дня ── */
export type QuestId = 'lesson' | 'explain' | 'riddle' | 'blitz' | 'review' | 'lab';

export interface Quest {
  id: QuestId;
  title: string;
  hint: string;
  done: boolean;
  /** Куда ведёт кнопка. */
  route: string;
}

function questDone(id: QuestId, m: Memory, now: Date): boolean {
  switch (id) {
    case 'lesson':
      return Object.values(m.progress).some((p) => p.attempts.some((a) => isToday(a.date, now)));
    case 'explain':
      return m.answers.some((a) => a.kind === 'explanation' && isToday(a.date, now));
    case 'riddle':
      return m.game.riddles.some((r) => isToday(r.date, now));
    case 'blitz':
      return m.game.blitz.some((b) => isToday(b.date, now) && b.score >= 5);
    case 'review':
      return Object.values(m.cards).some((c) => isToday(c.lastReviewedAt, now));
    case 'lab':
      return m.game.labs.some((l) => isToday(l.date, now));
  }
}

const QUEST_TEXT: Record<QuestId, { title: string; hint: string; route: string }> = {
  lesson: { title: 'Пройди урок до проверки', hint: 'любой длины', route: 'today' },
  explain: { title: 'Объясни тему своими словами', hint: 'внутри урока', route: 'today' },
  riddle: { title: 'Разгадай загадку дня', hint: 'на главном экране', route: 'today' },
  blitz: { title: 'Набери 5 очков в блице', hint: '60 секунд', route: 'blitz' },
  review: { title: 'Повтори карточки', hint: '2–3 минуты', route: 'review' },
  lab: { title: 'Проведи эксперимент', hint: 'в лаборатории', route: 'lab' },
};

/** Простой детерминированный генератор: одно и то же число для одного дня. */
export function daySeed(now: Date, salt = 0): number {
  const k = dayKey(now);
  let h = 2166136261 ^ salt;
  for (let i = 0; i < k.length; i++) h = Math.imul(h ^ k.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Три задания на день: урок есть всегда, остальные два меняются. Повторение — только если есть что повторять. */
export function dailyQuests(m: Memory, now: Date = new Date()): Quest[] {
  // Повторение попадает в задания, только когда карточки уже есть (после первого урока).
  const hasCards = Object.keys(m.cards).length > 0;
  const pool: QuestId[] = ['explain', 'riddle', 'blitz', 'lab', ...(hasCards ? (['review'] as QuestId[]) : [])];
  const seed = daySeed(now, 7);
  const a = pool[seed % pool.length];
  const rest = pool.filter((x) => x !== a);
  const b = rest[Math.floor(seed / 7) % rest.length];
  return (['lesson', a, b] as QuestId[]).map((id) => ({ id, ...QUEST_TEXT[id], done: questDone(id, m, now) }));
}

/** Сколько заданий было выполнено за всё время (по дням активности). */
function questsCompletedAllTime(m: Memory): number {
  let n = 0;
  for (const k of activityDays(m)) {
    const d = new Date(`${k}T12:00:00`);
    n += dailyQuests(m, d).filter((q) => q.done).length;
  }
  return n;
}

/* ── Опыт ── */
export function totalXp(m: Memory): number {
  let xp = 0;
  for (const p of Object.values(m.progress)) {
    for (const a of p.attempts) xp += XP.quizAttempt + a.correct * XP.correctAnswer;
  }
  for (const a of m.answers) xp += a.kind === 'explanation' ? XP.explanation : XP.task;
  for (const c of Object.values(m.cards)) xp += (c.reps + c.lapses) * XP.review;
  for (const b of m.game.blitz) xp += b.score * XP.blitzPoint;
  for (const r of m.game.riddles) xp += XP.riddleTried + (r.correct ? XP.riddleCorrect : 0);
  const labDays = new Set(m.game.labs.map((l) => `${dayKey(l.date)}:${l.widget}`));
  xp += labDays.size * XP.lab;
  xp += questsCompletedAllTime(m) * XP.quest;
  return xp;
}

/* ── Награды ── */
export interface Achievement {
  id: string;
  icon: string;
  title: string;
  hint: string;
  got: boolean;
}

export function achievements(m: Memory, now: Date = new Date()): Achievement[] {
  const attempts = Object.values(m.progress).flatMap((p) => p.attempts);
  const states = Object.values(m.progress).map((p) => masteryState(p, now));
  const bestBlitz = Math.max(0, ...m.game.blitz.map((b) => b.score));
  const xp = totalXp(m);
  const list: Omit<Achievement, 'got'>[] = [];
  const got: boolean[] = [];
  const add = (a: Omit<Achievement, 'got'>, ok: boolean) => {
    list.push(a);
    got.push(ok);
  };
  add({ id: 'first-lesson', icon: '🚀', title: 'Первый старт', hint: 'Пройди первый урок до проверки' }, attempts.length > 0);
  add({ id: 'first-explain', icon: '✍️', title: 'Своими словами', hint: 'Сохрани первое объяснение' }, m.answers.some((a) => a.kind === 'explanation'));
  add({ id: 'perfect', icon: '🎯', title: 'В яблочко', hint: 'Ответь на все вопросы проверки без ошибок' }, attempts.some((a) => a.total > 0 && a.correct === a.total));
  add({ id: 'mastered', icon: '⭐', title: 'Первая звезда', hint: 'Освой первую тему' }, states.some((s) => s === 'mastered' || s === 'advanced'));
  add({ id: 'streak3', icon: '🔥', title: 'Три дня подряд', hint: 'Занимайся 3 дня подряд' }, bestStreak(m) >= 3);
  add({ id: 'streak7', icon: '☄️', title: 'Неделя на орбите', hint: 'Занимайся 7 дней подряд' }, bestStreak(m) >= 7);
  add({ id: 'blitz10', icon: '⚡', title: 'Молния', hint: 'Набери 10 очков в блице' }, bestBlitz >= 10);
  add({ id: 'riddles5', icon: '🧩', title: 'Разгадчик', hint: 'Разгадай 5 загадок дня' }, m.game.riddles.filter((r) => r.correct).length >= 5);
  add({ id: 'labs5', icon: '⚗️', title: 'Экспериментатор', hint: 'Проведи 5 разных экспериментов' }, new Set(m.game.labs.map((l) => l.widget)).size >= 5);
  add({ id: 'curious', icon: '❓', title: 'Почемучка', hint: 'Задай наставнику 5 своих вопросов' }, m.questions.length >= 5);
  add({ id: 'intro', icon: '🌌', title: 'Фундамент заложен', hint: 'Начни все уроки вводного модуля' }, INTRO_MODULE.every((l) => (m.progress[l.topicId]?.attempts.length ?? 0) > 0));
  add({ id: 'level5', icon: '🪐', title: 'Астроном', hint: 'Достигни 5-го уровня' }, levelInfo(xp).level >= 5);
  return list.map((a, i) => ({ ...a, got: got[i] }));
}
