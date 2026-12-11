import type { BlockOrder, ExplanationStyle, LearningStrategy, Memory, PortraitNote, TextSize } from '../memory/schema';
import { MODE_INFO, type LessonBlock, type LessonMode } from '../types';
import { enoughData, learningStats, measuredNotes } from './portrait';
import { intakeHints } from './intake';

/**
 * Подстройка подачи под человека. Темы, программа и критерии освоения НЕ меняются —
 * меняется только способ: длина урока, порядок блоков, доля практики, история, темп, тон наставника.
 *
 * Источники:
 *  local — правила ниже (это не ИИ, в интерфейсе так и подписано);
 *  ai    — ответ ИИ-сервера (/api/adapt), проверенный sanitizeStrategy;
 *  user  — человек сам поменял поле (оно «закреплено» и автоматикой не трогается).
 */

const MODES = Object.keys(MODE_INFO) as LessonMode[];
const STYLES: ExplanationStyle[] = ['analogies', 'visual', 'story', 'formal', 'practical'];
const ORDERS: BlockOrder[] = ['default', 'model-first', 'explain-first'];
const TEXT: TextSize[] = ['m', 'l', 'xl'];

/** Поля, которые можно закрепить вручную. */
export const STRATEGY_FIELDS = ['defaultMode', 'blockOrder', 'practice', 'history', 'pace', 'extras', 'styles'] as const;
export type StrategyField = (typeof STRATEGY_FIELDS)[number];

export const ORDER_LABEL: Record<BlockOrder, string> = {
  default: 'как задумано в уроке',
  'model-first': 'сначала опыт и модель, потом объяснение',
  'explain-first': 'сначала объяснение, потом модель',
};
export const PACE_LABEL = {
  gentle: 'спокойный: один новый урок в день',
  normal: 'обычный',
  fast: 'быстрый: можно два новых урока подряд',
} as const;
export const SOURCE_LABEL = {
  local: 'Локальная настройка (не ИИ)',
  ai: 'Подстроил ИИ-наставник',
  user: 'Настроено тобой',
} as const;

export function baseStrategy(m: Memory, now: Date = new Date()): LearningStrategy {
  return {
    source: 'local',
    updatedAt: now.toISOString(),
    defaultMode: m.learner.chosenMode ?? m.profile.preferredMode,
    blockOrder: 'default',
    practice: 'normal',
    history: 'folded',
    pace: 'normal',
    extras: 'folded',
    styles: [...(m.learner.chosenStyles ?? m.profile.preferredStyles)],
    mentorNote: '',
    summary: '',
    reasons: [],
  };
}

const oneOf = <T extends string>(v: unknown, list: readonly T[], fallback: T): T => (typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : fallback);
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** Проверить подстройку из внешнего источника (ИИ, импорт): только допустимые значения, ограниченная длина. */
export function sanitizeStrategy(raw: unknown, fallback: LearningStrategy, source: LearningStrategy['source'], now: Date = new Date()): LearningStrategy {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const styles = Array.isArray(r.styles) ? [...new Set(r.styles.filter((s): s is ExplanationStyle => STYLES.includes(s as ExplanationStyle)))] : fallback.styles;
  const reasons = Array.isArray(r.reasons)
    ? r.reasons
        .map((x) => text(x, 300))
        .filter(Boolean)
        .slice(0, 8)
    : fallback.reasons;
  return {
    source,
    updatedAt: now.toISOString(),
    defaultMode: oneOf(r.defaultMode, MODES, fallback.defaultMode),
    blockOrder: oneOf(r.blockOrder, ORDERS, fallback.blockOrder),
    practice: oneOf(r.practice, ['normal', 'more'] as const, fallback.practice),
    history: oneOf(r.history, ['folded', 'open'] as const, fallback.history),
    pace: oneOf(r.pace, ['gentle', 'normal', 'fast'] as const, fallback.pace),
    extras: oneOf(r.extras, ['folded', 'open'] as const, fallback.extras),
    styles: styles.length ? styles : fallback.styles,
    textSize: r.textSize === undefined ? fallback.textSize : oneOf(r.textSize, TEXT, fallback.textSize ?? 'm'),
    mentorNote: text(r.mentorNote, 600) || fallback.mentorNote,
    summary: text(r.summary, 300) || fallback.summary,
    reasons,
  };
}

const STEP_DOWN: Record<LessonMode, LessonMode> = {
  deep: 'standard',
  standard: 'break',
  break: 'quick',
  quick: 'quick',
};

/**
 * Локальная подстройка по правилам: ответы знакомства + измеренное поведение.
 * Возвращает подстройку и предположения, на которых она основана (их можно отклонить).
 */
export function localStrategy(m: Memory, now: Date = new Date()): { strategy: LearningStrategy; hypotheses: PortraitNote[] } {
  const s = baseStrategy(m, now);
  const reasons: string[] = [];
  const hyps: PortraitNote[] = [];
  const rejected = new Set(m.learner.notes.filter((n) => n.rejected).map((n) => n.id));
  const hyp = (id: string, textValue: string, evidence: string) => {
    const full = `local:${id}`;
    if (rejected.has(full)) return false;
    hyps.push({
      id: full,
      kind: 'hypothesis',
      text: textValue,
      evidence,
      source: 'local',
      createdAt: now.toISOString(),
    });
    return true;
  };

  // 1. Со слов (знакомство).
  for (const h of intakeHints(m)) {
    if (h.styles) s.styles = [...new Set([...h.styles, ...s.styles])].slice(0, 3);
    if (h.blockOrder) s.blockOrder = h.blockOrder;
    if (h.mode) s.defaultMode = h.mode;
    if (h.history) s.history = h.history;
    if (h.practice) s.practice = h.practice;
    if (h.pace) s.pace = h.pace;
  }
  if (m.learner.intake.length) reasons.push('Учтены твои ответы при знакомстве.');

  // 2. По поведению — только когда данных достаточно.
  const st = learningStats(m);
  if (enoughData(st)) {
    if (st.completion !== undefined && st.completion < 0.5 && s.defaultMode !== 'quick') {
      if (hyp('shorter', 'Длинные уроки сейчас тяжело довести до конца — короткие могут подойти лучше.', `завершено ${Math.round(st.completion * 100)}% начатых уроков`)) {
        s.defaultMode = STEP_DOWN[s.defaultMode];
        reasons.push(`Урок короче (${MODE_INFO[s.defaultMode].minutes} мин): больше половины уроков остались незаконченными.`);
      }
    } else if (st.usualMode && st.usualMode !== s.defaultMode && st.completion !== undefined && st.completion >= 0.7) {
      s.defaultMode = st.usualMode as LessonMode;
      reasons.push(`Длина урока — как ты обычно выбираешь (${MODE_INFO[s.defaultMode].minutes} мин).`);
    }
    if (st.problemsNoHint !== undefined && st.problemsNoHint >= 0.7 && s.practice !== 'more') {
      if (hyp('practice', 'Задачи даются легко — можно добавить больше практики.', `${Math.round(st.problemsNoHint * 100)}% задач решено без подсказок`)) {
        s.practice = 'more';
        reasons.push('Больше задач и опытов: ты решаешь их без подсказок.');
      }
    }
    if (st.historyRate !== undefined) {
      if (st.historyRate >= 0.5 && s.history !== 'open' && hyp('history', 'История открытий тебе интересна.', `открыта в ${Math.round(st.historyRate * 100)}% уроков`)) {
        s.history = 'open';
        reasons.push('История «кто и когда» сразу открыта: ты часто её читаешь.');
      }
    }
    const model = st.secondsPerGroup.model;
    const reading = st.secondsPerGroup.reading;
    if (model && reading && model > reading * 1.5 && s.blockOrder === 'default') {
      if (hyp('model', 'Похоже, через модель и опыт тема заходит лучше, чем через текст.', `на моделях ~${model} с на блок, на тексте ~${reading} с. Время — косвенный признак`)) {
        s.blockOrder = 'model-first';
        reasons.push('Сначала опыт в модели, потом объяснение.');
      }
    }
    if (st.quizAccuracy !== undefined && st.quizAccuracy < 0.6 && s.pace !== 'gentle') {
      if (hyp('pace-slow', 'Новое пока стоит давать медленнее, чтобы оно успевало закрепиться.', `в проверках верно ${Math.round(st.quizAccuracy * 100)}%`)) {
        s.pace = 'gentle';
        reasons.push('Спокойный темп: в проверках пока много ошибок.');
      }
    } else if (st.quizAccuracy !== undefined && st.quizAccuracy >= 0.85 && (st.completion ?? 0) >= 0.8 && s.pace === 'normal') {
      if (
        hyp(
          'pace-fast',
          'Темп можно повысить: материал усваивается уверенно.',
          `в проверках верно ${Math.round(st.quizAccuracy * 100)}%, завершено ${Math.round((st.completion ?? 0) * 100)}% уроков`,
        )
      ) {
        s.pace = 'fast';
        reasons.push('Быстрее: проверки проходят уверенно.');
      }
    }
  } else {
    reasons.push(`Пока мало данных о том, как ты учишься (завершено уроков: ${st.sessionsFinished} из 3 нужных). Подстройка уточнится сама.`);
  }

  s.mentorNote = mentorNoteFor(s);
  s.summary = summaryFor(s);
  s.reasons = reasons;
  return { strategy: s, hypotheses: hyps };
}

const STYLE_NOTE: Record<ExplanationStyle, string> = {
  analogies: 'объясняй через аналогии из жизни',
  visual: 'опирайся на схемы и модели',
  story: 'рассказывай, как люди пришли к открытию',
  formal: 'давай точные определения и логику',
  practical: 'сразу давай попробовать на практике',
};

export function mentorNoteFor(s: LearningStrategy): string {
  const parts = s.styles.map((x) => STYLE_NOTE[x]);
  if (s.pace === 'gentle') parts.push('не торопись, проверяй понимание маленькими шагами');
  if (s.pace === 'fast') parts.push('не разжёвывай очевидное, быстрее переходи к сути');
  if (s.practice === 'more') parts.push('предлагай задачи посложнее');
  return parts.length ? `Для этого ученика: ${parts.join('; ')}.` : '';
}

export function summaryFor(s: LearningStrategy): string {
  const bits = [`уроки по ${MODE_INFO[s.defaultMode].minutes} мин`];
  if (s.blockOrder !== 'default') bits.push(ORDER_LABEL[s.blockOrder]);
  if (s.practice === 'more') bits.push('больше практики');
  if (s.history === 'open') bits.push('история открыта');
  if (s.pace !== 'normal') bits.push(s.pace === 'gentle' ? 'спокойный темп' : 'быстрый темп');
  return bits.join(', ');
}

/** Текущая подстройка (или исходная из профиля, если её ещё нет). */
export function currentStrategy(m: Memory): LearningStrategy {
  return (
    m.learner.strategy ?? {
      ...baseStrategy(m, new Date(m.profile.updatedAt || 0)),
      summary: '',
      reasons: [],
    }
  );
}

/**
 * Принять новую подстройку: закреплённые человеком поля остаются его, прежняя уходит в историю.
 * Длина урока и стили дублируются в профиль — ими пользуются остальные экраны.
 */
export function adoptStrategy(m: Memory, next: LearningStrategy, hypotheses: PortraitNote[] = [], now: Date = new Date()) {
  const prev = m.learner.strategy;
  const merged: LearningStrategy = { ...next };
  if (prev) for (const f of m.learner.locked as StrategyField[]) if (STRATEGY_FIELDS.includes(f)) (merged as unknown as Record<string, unknown>)[f] = prev[f];
  merged.summary = next.source === 'ai' && next.summary ? next.summary : summaryFor(merged);
  if (prev) {
    m.learner.strategyHistory.push(prev);
    if (m.learner.strategyHistory.length > 10) m.learner.strategyHistory.splice(0, m.learner.strategyHistory.length - 10);
  }
  // Запомнить собственный выбор человека до первой подстройки, чтобы правила не «съезжали» от раза к разу.
  m.learner.chosenMode ??= m.profile.preferredMode;
  m.learner.chosenStyles ??= [...m.profile.preferredStyles];
  m.learner.strategy = merged;
  m.learner.lastAdaptAt = now.toISOString();
  m.profile.preferredMode = merged.defaultMode;
  m.profile.preferredStyles = [...merged.styles];
  if (merged.textSize && !m.learner.locked.includes('textSize')) m.settings.textSize = merged.textSize;
  // Предположения того же источника заменяются новыми; отклонённые человеком остаются (как «не подтвердилось»).
  const src = next.source === 'ai' ? 'ai' : 'local';
  m.learner.notes = [
    ...m.learner.notes.filter((n) => n.kind !== 'hypothesis' || n.source !== src || n.rejected),
    ...hypotheses.filter((h) => !m.learner.notes.some((n) => n.id === h.id && n.rejected)),
  ];
  m.planHistory.push({
    date: now.toISOString(),
    description: `Подстройка подачи (${SOURCE_LABEL[merged.source]}): ${merged.summary}.`,
    source: next.source === 'user' ? 'user' : 'adaptive',
  });
}

/** Пересчитать локальную подстройку и принять её. */
export function adaptLocally(m: Memory, now: Date = new Date()) {
  const { strategy, hypotheses } = localStrategy(m, now);
  adoptStrategy(m, strategy, hypotheses, now);
}

/** Человек сам поменял поле подстройки: поле закрепляется. */
export function setStrategyField<F extends StrategyField>(m: Memory, field: F, value: LearningStrategy[F], now: Date = new Date()) {
  const cur = m.learner.strategy ?? baseStrategy(m, now);
  const next: LearningStrategy = {
    ...cur,
    [field]: value,
    source: 'user',
    updatedAt: now.toISOString(),
  };
  next.summary = summaryFor(next);
  next.mentorNote = cur.source === 'ai' ? cur.mentorNote : mentorNoteFor(next);
  if (!m.learner.locked.includes(field)) m.learner.locked.push(field);
  m.learner.strategy = next;
  if (field === 'defaultMode') m.profile.preferredMode = m.learner.chosenMode = value as LessonMode;
  if (field === 'styles') {
    m.profile.preferredStyles = [...(value as ExplanationStyle[])];
    m.learner.chosenStyles = [...(value as ExplanationStyle[])];
  }
}

/** Снять все закрепления: дальше подстройка снова автоматическая. */
export function unlockAll(m: Memory) {
  m.learner.locked = [];
}

/** Вернуть предыдущую подстройку. */
export function revertStrategy(m: Memory, now: Date = new Date()): boolean {
  const prev = m.learner.strategyHistory.pop();
  if (!prev) return false;
  m.learner.strategy = { ...prev, updatedAt: now.toISOString() };
  m.profile.preferredMode = prev.defaultMode;
  m.profile.preferredStyles = [...prev.styles];
  m.planHistory.push({
    date: now.toISOString(),
    description: `Возвращена прежняя подстройка: ${prev.summary}.`,
    source: 'user',
  });
  return true;
}

/** Отклонить предположение: оно не используется и не вернётся. */
export function rejectNote(m: Memory, id: string) {
  const n = m.learner.notes.find((x) => x.id === id);
  if (n) n.rejected = true;
}

/** Сколько новых уроков предлагать в день при этом темпе. */
export function newLessonsPerDay(s: LearningStrategy): number {
  return s.pace === 'gentle' ? 1 : s.pace === 'fast' ? 3 : 2;
}

/* ───────────── Применение к уроку ───────────── */

const isModel = (b: LessonBlock) => b.type === 'widget' || b.type === 'challenge';

/**
 * Блоки урока для режима с учётом подстройки.
 * Порядок меняется только внутри урока; проверки и задачи никуда не исчезают.
 */
export function arrangeBlocks(all: LessonBlock[], mode: LessonMode, s?: LearningStrategy): LessonBlock[] {
  const levels = MODE_INFO[mode].levels;
  const extraPractice = s?.practice === 'more' && mode !== 'deep';
  const blocks = all.filter((b) => levels.includes(b.level) || (extraPractice && b.level === 'deep' && (b.type === 'problem' || b.type === 'challenge')));
  if (!s || s.blockOrder === 'default') return blocks;
  const start = blocks[0]?.type === 'hook' ? 1 : 0;
  if (s.blockOrder === 'model-first') {
    const i = blocks.findIndex((b, k) => k >= start && isModel(b));
    if (i <= start) return blocks;
    const out = [...blocks];
    const [m] = out.splice(i, 1);
    out.splice(start, 0, m);
    return out;
  }
  // explain-first: модели, стоящие до первого текстового объяснения, переносятся сразу после него.
  const firstText = blocks.findIndex((b, k) => k >= start && (b.type === 'text' || b.type === 'analogy'));
  if (firstText < 0) return blocks;
  const early = blocks.filter((b, k) => k < firstText && isModel(b));
  if (!early.length) return blocks;
  const rest = blocks.filter((b) => !early.includes(b));
  const at = rest.indexOf(blocks[firstText]) + 1;
  return [...rest.slice(0, at), ...early, ...rest.slice(at)];
}

/** Портрет целиком для экрана и для ИИ: измеренное (пересчитанное), со слов, предположения. */
export function portrait(m: Memory, now: Date = new Date()) {
  const measured = measuredNotes(learningStats(m), now);
  const self: PortraitNote[] = m.learner.intake.map((x, i) => ({
    id: `self:${i}`,
    kind: 'self',
    text: `${x.q} — ${x.a}`,
    source: 'user',
    createdAt: x.date,
  }));
  const hypotheses = m.learner.notes.filter((n) => n.kind === 'hypothesis');
  return { measured, self, hypotheses };
}
