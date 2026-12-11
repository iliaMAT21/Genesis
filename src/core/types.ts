/**
 * Базовые типы GENESIS.
 * Контент (дисциплины, темы, уроки) — статичный и версионируемый.
 * Память (профиль, прогресс, ответы) — пользовательская, хранится в IndexedDB.
 */

export type DisciplineId =
  | 'math'
  | 'physics'
  | 'astro'
  | 'bio'
  | 'neuro'
  | 'psych'
  | 'philo'
  | 'strategy'
  | 'eng'
  | 'cs'
  | 'history'
  | 'econ';

/** Состояние понимания темы — вычисляется ТОЛЬКО из доказательств (тесты, объяснения, повторения). */
export type MasteryState = 'unseen' | 'started' | 'review' | 'mastered' | 'advanced';

export interface Discipline {
  id: DisciplineId;
  title: string;
  /** Короткая фраза «зачем» — показывается на карте. */
  tagline: string;
  /** Цвет галактики (HEX). */
  color: string;
  /** 1 — первоочередной приоритет. */
  priority: 1 | 2 | 3;
}

export interface Subtopic {
  id: string;
  title: string;
}

export interface Topic {
  id: string;
  discipline: DisciplineId;
  title: string;
  summary: string;
  /** Темы, понимание которых нужно до этой (могут быть из других дисциплин). */
  prerequisites: string[];
  subtopics: Subtopic[];
  /** Урок, который раскрывает тему (если уже написан). */
  lessonId?: string;
  /** 1 — вводный уровень, 3 — продвинутый. */
  level: 1 | 2 | 3;
  /** Связанные темы (не обязательные для понимания). */
  related: string[];
  /** Образовательные цели: что ученик сможет после темы. */
  goals: string[];
  /** Особые критерии освоения; если пусто — стандартные (см. LEARNING_METHOD.md). */
  masteryCriteria?: string[];
  contentVersion: number;
  status: ContentStatus;
  /** Из какого пакета содержания пришла тема ('core' — встроенный). */
  pack?: string;
}

/** Состояние проверки образовательного материала. */
export type ContentStatus = 'draft' | 'unverified' | 'verified' | 'needs-fix';

export const CONTENT_STATUS_LABEL: Record<ContentStatus, string> = {
  draft: 'Черновик',
  unverified: 'Не проверено экспертом',
  verified: 'Проверено',
  'needs-fix': 'Требует исправления',
};

/* ───────────────────────── Уроки ───────────────────────── */

/** Глубина блока: какой режим урока его показывает. */
export type BlockLevel = 'core' | 'standard' | 'deep';

/** Разделение утверждений по степени надёжности. */
export type ClaimKind = 'fact' | 'hypothesis' | 'philosophy';

export type EightKey = 'what' | 'why' | 'who' | 'when' | 'where' | 'how' | 'me' | 'opens';

export const EIGHT_QUESTIONS: Record<EightKey, string> = {
  what: 'Что это?',
  why: 'Зачем это существует?',
  who: 'Кто это открыл?',
  when: 'Когда это произошло?',
  where: 'Где это применяется?',
  how: 'Как это работает?',
  me: 'Как я могу это использовать?',
  opens: 'Какие возможности открываются?',
};

export type WidgetId =
  | 'claim-sorter'
  | 'eratosthenes'
  | 'exponential'
  | 'newton-cannon'
  | 'cosmic-scale'
  | 'natural-selection'
  | 'neuron'
  | 'bat-and-ball'
  | 'tech-chain'
  | 'coins'
  | 'bits'
  | 'lever'
  | 'moon-echo'
  | 'energy-hill'
  | 'wason'
  | 'star-scale';

export interface Source {
  title: string;
  author?: string;
  year?: string;
  url?: string;
  /** Тип: первоисточник, учебник, энциклопедия, научно-популярное. */
  kind: 'primary' | 'textbook' | 'encyclopedia' | 'popular' | 'data';
}

export interface ChoiceOption {
  text: string;
  /** Если вариант неверный — какое заблуждение он выдаёт (для памяти). */
  misconception?: string;
  /** Пояснение, почему этот вариант верный/неверный. */
  feedback: string;
}

/** Предположение до опыта. Неверный вариант — не «ошибка», а гипотеза, которую опыт опроверг. */
export interface ChallengePredict {
  prompt: string;
  options: { text: string; misconception?: string }[];
  correct: number;
}

export interface ChoiceQuestion {
  id: string;
  prompt: string;
  options: ChoiceOption[];
  correct: number;
  /** Если ошибка указывает на пробел в базовой теме — id этой темы. */
  gapTopic?: string;
}

export type LessonBlock =
  | { type: 'hook'; level: BlockLevel; title: string; text: string }
  | { type: 'eight'; level: BlockLevel; answers: Partial<Record<EightKey, string>> }
  | { type: 'text'; level: BlockLevel; title?: string; paragraphs: string[] }
  | { type: 'claim'; level: BlockLevel; kind: ClaimKind; text: string }
  | { type: 'analogy'; level: BlockLevel; text: string }
  | { type: 'widget'; level: BlockLevel; widget: WidgetId; caption: string }
  | { type: 'check'; level: BlockLevel; question: ChoiceQuestion }
  /**
   * «Сделай сам»: предположи → попробуй в модели → пойми, почему так.
   * target — событие виджета, означающее, что цель достигнута (см. useGoalReport в виджетах).
   */
  | { type: 'challenge'; level: BlockLevel; id: string; widget: WidgetId; target: string; goal: string; predict?: ChallengePredict; why: string }
  | { type: 'explain'; level: BlockLevel; prompt: string; keyIdeas: string[]; /** Эталонное объяснение: показывается после своего текста. */ reference?: string }
  | { type: 'task'; level: BlockLevel; title: string; prompt: string; hint?: string }
  /** Задача с объективно проверяемым числовым ответом. Подсказки открываются по одной: от простой к подробной. */
  | { type: 'problem'; level: BlockLevel; id: string; title: string; prompt: string; answer: number; tolerance: number; unit?: string; hints: string[]; solution: string }
  | { type: 'connections'; level: BlockLevel; links: { topicId: string; why: string }[] }
  | { type: 'interpretations'; level: BlockLevel; question: string; views: { name: string; text: string }[] };

export interface ReviewCardDef {
  id: string;
  front: string;
  back: string;
}

export interface Lesson {
  id: string;
  topicId: string;
  title: string;
  subtitle: string;
  /** Иконка-эмодзи для минималистичных карточек. */
  glyph: string;
  blocks: LessonBlock[];
  /** Если ученик не понял — альтернативное объяснение другим способом. */
  altExplanation: { title: string; paragraphs: string[] };
  /** Итоговая проверка — основа оценки понимания. */
  quiz: ChoiceQuestion[];
  cards: ReviewCardDef[];
  sources: Source[];
  contentVersion?: number;
  status?: ContentStatus;
  pack?: string;
}

/* ───────────────────────── Режимы ───────────────────────── */

export type LessonMode = 'quick' | 'break' | 'standard' | 'deep';

export const MODE_INFO: Record<LessonMode, { title: string; short: string; minutes: number; levels: BlockLevel[]; quizSize: number }> = {
  quick: { title: 'Быстрый урок', short: 'Быстро', minutes: 5, levels: ['core'], quizSize: 2 },
  break: { title: 'На перерыве', short: 'Перерыв', minutes: 10, levels: ['core', 'standard'], quizSize: 3 },
  standard: { title: 'Обычный урок', short: 'Обычный', minutes: 20, levels: ['core', 'standard'], quizSize: 5 },
  deep: { title: 'Глубокое погружение', short: 'Глубоко', minutes: 60, levels: ['core', 'standard', 'deep'], quizSize: 99 },
};

/* ───────────────────────── 30-дневная программа ───────────────────────── */

export type PlanDayKind = 'lesson' | 'mission' | 'review' | 'checkpoint' | 'micro' | 'project' | 'research';

/** Объективно проверяемая часть проекта: числовой ответ. */
export interface NumericCheck {
  prompt: string;
  answer: number;
  tolerance: number;
  unit?: string;
}

export interface PlanDay {
  /** Постоянный id дня: не меняется при перестановках. */
  id: string;
  day: number;
  kind: PlanDayKind;
  title: string;
  topicIds: string[];
  lessonId?: string;
  /** Для «миссий» — исследовательское задание с вопросами. */
  mission?: string;
  /** Для проектов — контрольная задача с числовым ответом. */
  check?: NumericCheck;
  /** Пометка, что день добавлен адаптивным движком. */
  addedBy?: 'adaptive' | 'user';
}
