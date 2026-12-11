import type { ChoiceQuestion, Lesson, LessonMode, MasteryState, PlanDay } from '../types';
import type { Memory, TopicProgress, LearnerQuestion, LearnerAnswer } from '../memory/schema';
import { masteryState, hasPassed, PASS_SCORE } from './mastery';
import { schedule, newSrs, gradeFromScore, isDue, DAY_MS, type Grade } from './srs';
import { sanitizeForStorage } from '../memory/privacy';
import { TOPIC_BY_ID, TOPICS } from '../../content/disciplines';
import { LESSON_BY_ID, LESSON_BY_TOPIC } from '../../content/lessons';

/**
 * Образовательный движок. Все функции — «мутаторы» черновика памяти (draft),
 * который MemoryProvider затем сохраняет. Это упрощает тестирование: на вход — память, на выход — изменённая память.
 */

let idCounter = 0;
export const uid = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(idCounter++).toString(36)}`;

function log(m: Memory, event: string, now: Date) {
  m.log.push({ date: now.toISOString(), event });
  if (m.log.length > 500) m.log.splice(0, m.log.length - 500);
}

export function ensureProgress(m: Memory, topicId: string): TopicProgress {
  if (!m.progress[topicId]) {
    m.progress[topicId] = {
      topicId,
      attempts: [],
      explanations: 0,
      tasksDone: 0,
      deepDone: false,
      altExplanationsShown: 0,
      srs: newSrs(),
      problems: [],
      synthesis: [],
    };
  }
  return m.progress[topicId];
}

export function touchTopic(m: Memory, topicId: string, now: Date = new Date()) {
  const p = ensureProgress(m, topicId);
  p.startedAt ??= now.toISOString();
  p.lastStudiedAt = now.toISOString();
}

/* ─────────────── Незавершённые уроки ─────────────── */

export function saveLessonPosition(m: Memory, lessonId: string, mode: LessonMode, blockIndex: number, now: Date = new Date()) {
  m.unfinished[lessonId] = { lessonId, mode, blockIndex, updatedAt: now.toISOString() };
  const lesson = LESSON_BY_ID[lessonId];
  if (lesson) touchTopic(m, lesson.topicId, now);
}

/* ─────────────── Тесты ─────────────── */

export interface QuizAnswer {
  questionId: string;
  chosen: number;
}

export interface QuizOutcome {
  correct: number;
  total: number;
  score: number;
  passed: boolean;
  wrong: { question: ChoiceQuestion; chosen: number }[];
  newMisconceptions: string[];
  gapTopics: string[];
  needsAltExplanation: boolean;
  stateBefore: MasteryState;
  stateAfter: MasteryState;
  planChanges: string[];
}

function findQuestion(lesson: Lesson, id: string): ChoiceQuestion | undefined {
  return (
    lesson.quiz.find((q) => q.id === id) ??
    lesson.blocks.flatMap((b) => (b.type === 'check' ? [b.question] : [])).find((q) => q.id === id)
  );
}

export function recordQuiz(
  m: Memory,
  lessonId: string,
  mode: LessonMode,
  answers: QuizAnswer[],
  now: Date = new Date(),
  opts: { isReview?: boolean } = {},
): QuizOutcome {
  const lesson = LESSON_BY_ID[lessonId];
  if (!lesson) throw new Error(`Неизвестный урок: ${lessonId}`);
  const p = ensureProgress(m, lesson.topicId);
  const stateBefore = masteryState(p, now);
  touchTopic(m, lesson.topicId, now);

  const wrong: QuizOutcome['wrong'] = [];
  let correct = 0;
  const newMisconceptions: string[] = [];
  const gapTopics = new Set<string>();

  for (const a of answers) {
    const q = findQuestion(lesson, a.questionId);
    if (!q) continue;
    const option = q.options[a.chosen];
    const misId = `${q.id}:${a.chosen}`;
    if (a.chosen === q.correct) {
      correct++;
      // Ошибка исправлена: тот же вопрос теперь отвечен верно.
      for (const mc of m.misconceptions) if (mc.id.startsWith(`${q.id}:`) && !mc.resolved) mc.resolved = true;
    } else {
      wrong.push({ question: q, chosen: a.chosen });
      if (option?.misconception) {
        const existing = m.misconceptions.find((x) => x.id === misId);
        if (existing) {
          existing.count++;
          existing.lastSeen = now.toISOString();
          existing.resolved = false;
        } else {
          m.misconceptions.push({
            id: misId,
            text: option.misconception,
            topicId: lesson.topicId,
            firstSeen: now.toISOString(),
            lastSeen: now.toISOString(),
            count: 1,
            resolved: false,
          });
          newMisconceptions.push(option.misconception);
        }
      }
      if (q.gapTopic && masteryState(m.progress[q.gapTopic], now) !== 'mastered' && masteryState(m.progress[q.gapTopic], now) !== 'advanced') {
        gapTopics.add(q.gapTopic);
      }
    }
  }

  const total = answers.length;
  const score = total ? correct / total : 0;
  const passed = score >= PASS_SCORE;

  p.attempts.push({
    date: now.toISOString(),
    lessonId,
    mode,
    correct,
    total,
    wrongIds: wrong.map((w) => w.question.id),
  });
  if (p.attempts.length > 50) p.attempts.splice(0, p.attempts.length - 50);

  // Интервальное повторение темы.
  const grade: Grade = gradeFromScore(score);
  if (opts.isReview || p.srs.reps > 0) {
    p.srs = schedule(p.srs, grade, now);
  } else if (passed) {
    // Первое успешное прохождение → первое повторение завтра.
    p.srs = schedule(p.srs, grade, now);
  }

  if (mode === 'deep' && passed) p.deepDone = true;

  // Карточки урока попадают в колоду после первого прохождения.
  ensureCards(m, lesson, now);

  // Урок завершён — убираем из незавершённых.
  delete m.unfinished[lessonId];

  const needsAltExplanation = score < 0.6;
  if (needsAltExplanation) p.altExplanationsShown++;

  // Пробелы в фундаменте.
  const planChanges: string[] = [];
  for (const gap of gapTopics) {
    if (!m.gaps.some((g) => g.topicId === gap && !g.resolved)) {
      m.gaps.push({
        topicId: gap,
        reason: `Ошибки в уроке «${lesson.title}» указывают на тему «${TOPIC_BY_ID[gap]?.title ?? gap}».`,
        detectedAt: now.toISOString(),
        resolved: false,
      });
      const change = insertMicroLesson(m, gap, now);
      if (change) planChanges.push(change);
    }
  }
  // Если тема пройдена — связанные пробелы закрываются.
  if (passed) for (const g of m.gaps) if (g.topicId === lesson.topicId) g.resolved = true;

  // Если провалено дважды подряд — добавить день повторения.
  const last2 = p.attempts.slice(-2);
  if (last2.length === 2 && last2.every((a) => a.total && a.correct / a.total < PASS_SCORE)) {
    const change = insertReviewDay(m, lesson.topicId, now);
    if (change) planChanges.push(change);
  }

  const stateAfter = masteryState(p, now);
  log(m, `quiz:${lessonId}:${correct}/${total}`, now);
  if (opts.isReview) log(m, `review-check:${lessonId}`, now);
  m.profile.updatedAt = now.toISOString();

  return { correct, total, score, passed, wrong, newMisconceptions, gapTopics: [...gapTopics], needsAltExplanation, stateBefore, stateAfter, planChanges };
}

/* ─────────────── Ответы, объяснения, вопросы ─────────────── */

export function recordAnswer(
  m: Memory,
  input: { lessonId: string; kind: LearnerAnswer['kind']; prompt: string; text: string; keyIdeasCovered?: number; keyIdeasTotal?: number },
  now: Date = new Date(),
): { redacted: string[] } {
  const lesson = LESSON_BY_ID[input.lessonId];
  const topicId = lesson?.topicId ?? (input.lessonId.startsWith('mission:') ? input.lessonId.slice(8) : undefined);
  const { text, redacted } = sanitizeForStorage(input.text.trim(), m.consent.storeSensitive);
  if (!text) return { redacted };
  // Свободный текст сам по себе не доказывает понимание: помечаем «ждёт проверки ИИ» (если ИИ подключат).
  m.answers.push({ id: uid('ans'), date: now.toISOString(), ...input, text, aiReview: 'pending' });
  if (topicId) {
    const p = ensureProgress(m, topicId);
    touchTopic(m, topicId, now);
    // Объяснение засчитывается, только если ученик отметил хотя бы половину ключевых идей и написал не отписку.
    const meaningful = text.length >= 40 && (input.keyIdeasTotal ? (input.keyIdeasCovered ?? 0) >= Math.ceil(input.keyIdeasTotal / 2) : true);
    if (input.kind === 'explanation' && meaningful) p.explanations++;
    if (input.kind === 'task' && text.length >= 20) p.tasksDone++;
  }
  log(m, `answer:${input.kind}:${input.lessonId}`, now);
  return { redacted };
}

export function recordQuestion(m: Memory, rawText: string, topicId?: string, now: Date = new Date()): { question?: LearnerQuestion; redacted: string[] } {
  const { text, redacted } = sanitizeForStorage(rawText.trim(), m.consent.storeSensitive);
  if (!text) return { redacted };
  const q: LearnerQuestion = { id: uid('q'), text, askedAt: now.toISOString(), topicId, status: 'open' };
  m.questions.push(q);
  // Вопросы ученика формируют интересы.
  if (topicId) {
    const disc = TOPIC_BY_ID[topicId]?.discipline;
    if (disc && !m.profile.interests.includes(disc)) m.profile.interests.push(disc);
  }
  log(m, `question:${topicId ?? 'free'}`, now);
  return { question: q, redacted };
}

/* ─────────────── Карточки ─────────────── */

export function ensureCards(m: Memory, lesson: Lesson, now: Date = new Date()) {
  for (const c of lesson.cards) {
    if (!m.cards[c.id]) {
      m.cards[c.id] = { cardId: c.id, lessonId: lesson.id, ...newSrs(), due: new Date(now.getTime() + DAY_MS).toISOString() };
    }
  }
}

export function gradeCard(m: Memory, cardId: string, grade: Grade, now: Date = new Date()) {
  const c = m.cards[cardId];
  if (!c) return;
  const next = schedule(c, grade, now);
  m.cards[cardId] = { ...c, ...next };
  const lesson = LESSON_BY_ID[c.lessonId];
  if (lesson) touchTopic(m, lesson.topicId, now);
  log(m, `card:${cardId}:${grade}`, now);
}

export function dueCards(m: Memory, now: Date = new Date()) {
  return Object.values(m.cards)
    .filter((c) => isDue(c, now))
    .sort((a, b) => (a.due ?? '').localeCompare(b.due ?? ''));
}

export function dueTopics(m: Memory, now: Date = new Date()): string[] {
  return Object.values(m.progress)
    .filter((p) => masteryState(p, now) === 'review')
    .map((p) => p.topicId);
}

/* ─────────────── Адаптация программы ─────────────── */

/** Ключ ответа на миссию: не зависит от номера дня (дни перенумеровываются при адаптации). */
export const missionKey = (topicId: string) => `mission:${topicId}`;

export function currentProgramDay(m: Memory, now: Date = new Date()): number {
  if (!m.profile.programStart) return 1;
  const start = new Date(m.profile.programStart);
  start.setHours(0, 0, 0, 0);
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  return Math.max(1, Math.floor((today.getTime() - start.getTime()) / DAY_MS) + 1);
}

/** Первый день программы, который ещё не выполнен. Дни-повторения не задерживают путь: пройденное закрепляется короткими вкраплениями (todaysReview). */
export function nextPlanDay(m: Memory, now: Date = new Date()): PlanDay | undefined {
  return m.plan.find((d) => !isPlanDayDone(m, d, now) && !isOptionalReviewDay(m, d, now));
}

/**
 * День повторения уже пройденных тем — по желанию: он открыт в пути, но не стоит на месте «следующего шага».
 * Обязателен только день повторения темы, которую ученик ещё не сдал (два провала подряд): это не повтор, а недоученное.
 */
export function isOptionalReviewDay(m: Memory, d: PlanDay, now: Date = new Date()): boolean {
  if (d.kind !== 'review') return false;
  return d.topicIds.every((id) => {
    const p = m.progress[id];
    // Тему ещё не изучали — повторять нечего; сдана — закрепится вкраплениями.
    return !p || !p.attempts.length || masteryState(p, now) !== 'started' || hasPassed(p);
  });
}

export function isPlanDayDone(m: Memory, d: PlanDay, _now: Date = new Date()): boolean {
  if (m.planDone[d.id]) return true;
  if (d.kind === 'project' || d.kind === 'research' || d.kind === 'checkpoint') return false;
  if (d.kind === 'lesson' || d.kind === 'micro') {
    const p = m.progress[d.topicIds[0]];
    return !!p && p.attempts.length > 0;
  }
  if (d.kind === 'mission') {
    return m.answers.some((a) => a.kind === 'task' && a.lessonId === missionKey(d.topicIds[0]));
  }
  // review: выполнено, если каждая тема дня сдана (≥80%) и последняя проверка не провалена.
  // Объяснение своими словами здесь не требуется: оно нужно для статуса «освоено», а не чтобы идти дальше.
  if (!d.topicIds.length) return false;
  return d.topicIds.every((id) => {
    const p = m.progress[id];
    if (!p || !hasPassed(p)) return false;
    const last = p.attempts[p.attempts.length - 1];
    return !!last && last.total > 0 && last.correct / last.total >= PASS_SCORE;
  });
}

function renumber(plan: PlanDay[]) {
  plan.forEach((d, i) => (d.day = i + 1));
}

function insertAfterNext(m: Memory, day: PlanDay, now: Date) {
  const next = nextPlanDay(m, now);
  const idx = next ? m.plan.indexOf(next) : m.plan.length;
  m.plan.splice(idx, 0, day);
  renumber(m.plan);
}

export function insertMicroLesson(m: Memory, topicId: string, now: Date = new Date()): string | null {
  const lesson = LESSON_BY_TOPIC[topicId];
  if (!lesson) return null;
  const planned = m.plan.find((d) => d.lessonId === lesson.id && !isPlanDayDone(m, d, now));
  if (planned) {
    // Урок уже есть в плане позже — переносим его ближе, а не дублируем.
    const next = nextPlanDay(m, now);
    const target = next ? m.plan.indexOf(next) : 0;
    const from = m.plan.indexOf(planned);
    if (from <= target) return null;
    m.plan.splice(from, 1);
    m.plan.splice(target, 0, planned);
    renumber(m.plan);
    const description = `Урок «${lesson.title}» перенесён ближе: обнаружен пробел в фундаменте.`;
    m.planHistory.push({ date: now.toISOString(), description, source: 'adaptive' });
    return description;
  }
  insertAfterNext(m, { id: uid('micro'), day: 0, kind: 'micro', title: `Микроурок: ${lesson.title}`, topicIds: [topicId], lessonId: lesson.id, addedBy: 'adaptive' }, now);
  const description = `Добавлен микроурок «${lesson.title}»: обнаружен пробел в фундаменте.`;
  m.planHistory.push({ date: now.toISOString(), description, source: 'adaptive' });
  return description;
}

export function insertReviewDay(m: Memory, topicId: string, now: Date = new Date()): string | null {
  if (m.plan.some((d) => d.kind === 'review' && d.addedBy === 'adaptive' && d.topicIds.includes(topicId) && !isPlanDayDone(m, d, now))) return null;
  const title = TOPIC_BY_ID[topicId]?.title ?? topicId;
  insertAfterNext(m, { id: uid('review'), day: 0, kind: 'review', title: `Повторение другим способом: ${title}`, topicIds: [topicId], addedBy: 'adaptive' }, now);
  const description = `Добавлен день повторения темы «${title}»: два теста подряд ниже 80%.`;
  m.planHistory.push({ date: now.toISOString(), description, source: 'adaptive' });
  return description;
}

export function moveDay(m: Memory, from: number, to: number, now: Date = new Date()) {
  const [d] = m.plan.splice(from, 1);
  if (!d) return;
  m.plan.splice(to, 0, d);
  renumber(m.plan);
  m.planHistory.push({ date: now.toISOString(), description: `Ученик переместил «${d.title}» на день ${to + 1}.`, source: 'user' });
}

/** Отметить день программы выполненным (повторение, проект, исследование, диагностика). */
export function completePlanDay(m: Memory, dayId: string, now: Date = new Date()) {
  const d = m.plan.find((x) => x.id === dayId);
  if (!d || m.planDone[dayId]) return;
  m.planDone[dayId] = now.toISOString();
  log(m, `plan-done:${dayId}`, now);
}

/** Задача с числовым ответом: объективная проверка. Возвращает, верен ли ответ. */
export function checkNumeric(value: number, answer: number, tolerance: number): boolean {
  return Number.isFinite(value) && Math.abs(value - answer) <= tolerance;
}

/** Разбор числа из ввода: «2,94», «2.94», «2 940», «3e9». */
export function parseNumber(raw: string): number {
  const s = raw.trim().replace(/\s+/g, '').replace(',', '.').replace('−', '-');
  if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s)) return NaN;
  return Number(s);
}

export function recordProblem(m: Memory, topicId: string, problemId: string, correct: boolean, hintsUsed: number, now: Date = new Date()) {
  const p = ensureProgress(m, topicId);
  touchTopic(m, topicId, now);
  p.problems.push({ id: problemId, date: now.toISOString(), correct, hintsUsed });
  if (p.problems.length > 100) p.problems.splice(0, p.problems.length - 100);
  if (correct) p.tasksDone++;
  log(m, `problem:${problemId}:${correct ? 1 : 0}`, now);
}

/** Проект недели: контрольная задача решена → темы проекта получают доказательство синтеза. */
/**
 * «Сделай сам»: ученик достиг цели в модели. Это действие, а не доказательство понимания —
 * освоение темы не меняется. Неверное предположение до опыта сохраняется как наблюдение
 * (заблуждение, которое опыт сразу опроверг, поэтому оно отмечено исправленным).
 */
export function recordChallenge(
  m: Memory,
  input: { topicId: string; challengeId: string; widget: string; predicted?: number; correct?: number; misconception?: string },
  now: Date = new Date(),
) {
  touchTopic(m, input.topicId, now);
  m.game.labs.push({ date: now.toISOString(), widget: input.widget });
  const wrong = input.predicted !== undefined && input.correct !== undefined && input.predicted !== input.correct;
  if (wrong && input.misconception) {
    const id = `${input.challengeId}:${input.predicted}`;
    const existing = m.misconceptions.find((x) => x.id === id);
    if (existing) {
      existing.count++;
      existing.lastSeen = now.toISOString();
    } else {
      m.misconceptions.push({ id, text: input.misconception, topicId: input.topicId, firstSeen: now.toISOString(), lastSeen: now.toISOString(), count: 1, resolved: true });
    }
  }
  log(m, `challenge:${input.challengeId}:${wrong ? 'surprise' : 'ok'}`, now);
}

export function recordProjectCheck(m: Memory, dayId: string, correct: boolean, now: Date = new Date()) {
  const d = m.plan.find((x) => x.id === dayId);
  if (!d) return;
  for (const t of d.topicIds) {
    const p = ensureProgress(m, t);
    if (correct && !p.synthesis.includes(dayId)) p.synthesis.push(dayId);
  }
  log(m, `project-check:${dayId}:${correct ? 1 : 0}`, now);
}

/**
 * Пропуск дней не наказывается и не превращается в «день повторения»: после перерыва путь продолжается с нового,
 * а накопившееся повторение идёт небольшой дневной порцией (todaysReview).
 * Раньше здесь вставлялся целый день повторения — такие дни из старых версий убираются, если ещё не пройдены.
 */
export function rebalanceAfterBreak(m: Memory, now: Date = new Date()): string | null {
  const stale = m.plan.filter((d) => d.addedBy === 'adaptive' && d.id.startsWith('break') && !m.planDone[d.id]);
  if (!stale.length) return null;
  m.plan = m.plan.filter((d) => !stale.includes(d));
  renumber(m.plan);
  const description = 'Дни «Повторение после перерыва» убраны из пути: пройденное теперь закрепляется короткой порцией в день, а путь идёт к новым темам.';
  m.planHistory.push({ date: now.toISOString(), description, source: 'adaptive' });
  return description;
}

/** Сколько карточек в день: повторение — короткое вкрапление, а не лавина после перерыва. */
export const DAILY_CARD_LIMIT = 6;
/** Сколько отложенных проверок тем (3 вопроса) в день. */
export const DAILY_TOPIC_CHECKS = 1;

const sameDay = (iso: string | undefined, now: Date) => {
  if (!iso) return false;
  const a = new Date(iso);
  return a.getFullYear() === now.getFullYear() && a.getMonth() === now.getMonth() && a.getDate() === now.getDate();
};

/**
 * Порция закрепления на сегодня: несколько карточек и не больше одной отложенной проверки темы.
 * Сделанное сегодня вычитается из лимита — вернувшись на главный экран, ученик видит новое, а не те же повторы.
 */
export function todaysReview(m: Memory, now: Date = new Date()): { cardIds: string[]; topicIds: string[] } {
  const cardsDone = Object.values(m.cards).filter((c) => sameDay(c.lastReviewedAt, now)).length;
  const checksDone = m.log.filter((e) => e.event.startsWith('review-check:') && sameDay(e.date, now)).length;
  const cardIds = dueCards(m, now)
    .slice(0, Math.max(0, DAILY_CARD_LIMIT - cardsDone))
    .map((c) => c.cardId);
  const topicIds = dueTopics(m, now)
    .filter((id) => LESSON_BY_TOPIC[id])
    .slice(0, Math.max(0, DAILY_TOPIC_CHECKS - checksDone));
  return { cardIds, topicIds };
}

/* ─────────────── Рекомендации «что дальше» ─────────────── */

export interface Recommendation {
  kind: 'review-cards' | 'review-topic' | 'continue' | 'gap' | 'plan' | 'explore' | 'question';
  title: string;
  reason: string;
  lessonId?: string;
  topicId?: string;
  planDay?: number;
}

export function recommend(m: Memory, now: Date = new Date()): Recommendation[] {
  const recs: Recommendation[] = [];

  // Незавершённым считается только урок, тест по которому ещё ни разу не пройден:
  // если ученик заглянул в пройденный урок и вышел, это не повод возвращать его на главный экран.
  const unfinished = Object.values(m.unfinished)
    .filter((u) => {
      const l = LESSON_BY_ID[u.lessonId];
      return l && !m.progress[l.topicId]?.attempts.length;
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  if (unfinished) {
    recs.push({ kind: 'continue', title: `Продолжить: ${LESSON_BY_ID[unfinished.lessonId].title}`, reason: 'Урок не завершён.', lessonId: unfinished.lessonId });
  }

  const gap = m.gaps.find((g) => !g.resolved);
  if (gap) {
    const lesson = LESSON_BY_TOPIC[gap.topicId];
    recs.push({ kind: 'gap', title: `Закрыть пробел: ${TOPIC_BY_ID[gap.topicId]?.title}`, reason: gap.reason, lessonId: lesson?.id, topicId: gap.topicId });
  }

  const next = nextPlanDay(m, now);
  if (next) recs.push({ kind: 'plan', title: `День ${next.day}: ${next.title}`, reason: 'Следующий шаг твоего маршрута на 30 дней.', lessonId: next.lessonId, topicId: next.topicIds[0], planDay: next.day });

  const openQ = m.questions.find((q) => q.status === 'open');
  if (openQ) recs.push({ kind: 'question', title: `Твой вопрос: «${truncate(openQ.text, 60)}»`, reason: 'Твои вопросы формируют следующие уроки.', topicId: openQ.topicId });

  // Исследование по интересам: доступная тема из интересующей галактики.
  const explore = TOPICS.find(
    (t) => m.profile.interests.includes(t.discipline) && masteryState(m.progress[t.id], now) === 'unseen' && t.prerequisites.every((p) => ['mastered', 'advanced', 'review'].includes(masteryState(m.progress[p], now))),
  );
  if (explore) recs.push({ kind: 'explore', title: `Исследовать: ${explore.title}`, reason: 'Тема из твоей области интересов, для которой у тебя уже есть фундамент.', topicId: explore.id, lessonId: explore.lessonId });

  // Закрепление пройденного — после нового, маленькой дневной порцией.
  const portion = todaysReview(m, now);
  if (portion.cardIds.length) recs.push({ kind: 'review-cards', title: `Повторить ${portion.cardIds.length} ${plural(portion.cardIds.length, 'карточку', 'карточки', 'карточек')}`, reason: 'Короткое интервальное повторение: закрепить, пока не забылось.' });
  for (const topicId of portion.topicIds) {
    const lesson = LESSON_BY_TOPIC[topicId];
    recs.push({ kind: 'review-topic', title: `Проверить: ${TOPIC_BY_ID[topicId]?.title}`, reason: 'Подошёл срок отложенной проверки: 3 вопроса подтверждают, что понимание сохранилось.', lessonId: lesson?.id, topicId });
  }

  // Без дублей: один урок — одна рекомендация (приоритет у более ранней).
  const seen = new Set<string>();
  return recs.filter((r) => {
    if (!r.lessonId || r.kind === 'review-topic') return true;
    if (seen.has(r.lessonId)) return false;
    seen.add(r.lessonId);
    return true;
  });
}

/** Готовность темы: все предпосылки хотя бы начаты. */
export function prerequisitesReady(m: Memory, topicId: string, now: Date = new Date()): { ready: boolean; missing: string[] } {
  const t = TOPIC_BY_ID[topicId];
  if (!t) return { ready: true, missing: [] };
  const missing = t.prerequisites.filter((p) => !['mastered', 'advanced', 'review'].includes(masteryState(m.progress[p], now)));
  return { ready: missing.length === 0, missing };
}

export function plural(n: number, one: string, few: string, many: string) {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

function truncate(s: string, n: number) {
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}
