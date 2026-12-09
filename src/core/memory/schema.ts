import type { LessonMode, MasteryState, PlanDay } from '../types';

/** Версия схемы памяти. Увеличивать при несовместимых изменениях и добавлять миграцию в migrate.ts. */
export const MEMORY_SCHEMA_VERSION = 1;

export type ExplanationStyle = 'analogies' | 'visual' | 'story' | 'formal' | 'practical';

export type LearningGoal = 'understand' | 'thinking' | 'science' | 'career';
export type StartLevel = 'fresh' | 'school' | 'confident';
export type TextSize = 'm' | 'l' | 'xl';

export interface LearnerProfile {
  /** Имя хранится только с согласия (consent.storeName). */
  name?: string;
  interests: string[];
  preferredStyles: ExplanationStyle[];
  preferredMode: LessonMode;
  /** Зачем учусь — влияет на примеры и акценты. */
  goal?: LearningGoal;
  /** Стартовый уровень в точных науках. */
  startLevel?: StartLevel;
  /** Дата начала 30-дневной программы (ISO). */
  programStart?: string;
  onboarded: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Consent {
  /** Хранить имя. */
  storeName: boolean;
  /** Хранить текст, похожий на личные данные (телефон, email, адрес, здоровье). По умолчанию — нет, такие фрагменты скрываются. */
  storeSensitive: boolean;
  /** Хранить переписку с наставником. */
  storeChat: boolean;
  /** Передавать сводку профиля на ИИ-сервер (без неё ИИ не «помнит» ученика). */
  shareProfileWithAI: boolean;
}

export interface QuizAttempt {
  date: string;
  lessonId: string;
  mode: LessonMode;
  correct: number;
  total: number;
  /** id вопросов, на которые дан неверный ответ. */
  wrongIds: string[];
}

export interface TopicProgress {
  topicId: string;
  /** Первая активность. */
  startedAt?: string;
  lastStudiedAt?: string;
  attempts: QuizAttempt[];
  /** Сколько самостоятельных объяснений написано. */
  explanations: number;
  /** Выполненные практические задания. */
  tasksDone: number;
  /** Пройдено ли глубокое погружение. */
  deepDone: boolean;
  /** Интервальное повторение на уровне темы. */
  srs: SrsState;
  /** Сколько раз альтернативное объяснение понадобилось. */
  altExplanationsShown: number;
}

export interface SrsState {
  ease: number;
  intervalDays: number;
  reps: number;
  lapses: number;
  /** ISO-дата следующего повторения; undefined — ещё не запланировано. */
  due?: string;
  lastReviewedAt?: string;
}

export interface CardState extends SrsState {
  cardId: string;
  lessonId: string;
}

export interface Misconception {
  id: string;
  text: string;
  topicId: string;
  firstSeen: string;
  lastSeen: string;
  count: number;
  /** Исправлено, когда ученик позже отвечает правильно на тот же вопрос. */
  resolved: boolean;
}

export interface KnowledgeGap {
  topicId: string;
  reason: string;
  detectedAt: string;
  resolved: boolean;
}

export interface LearnerQuestion {
  id: string;
  text: string;
  askedAt: string;
  /** В контексте какого урока/темы задан вопрос. */
  topicId?: string;
  status: 'open' | 'explored' | 'used-in-lesson';
}

export interface LearnerAnswer {
  id: string;
  date: string;
  lessonId: string;
  kind: 'explanation' | 'task';
  prompt: string;
  text: string;
  /** Самооценка по ключевым идеям: сколько из них ученик отметил как раскрытые. */
  keyIdeasCovered?: number;
  keyIdeasTotal?: number;
}

export interface UnfinishedLesson {
  lessonId: string;
  mode: LessonMode;
  blockIndex: number;
  updatedAt: string;
}

export interface PlanChange {
  date: string;
  description: string;
  source: 'adaptive' | 'user' | 'system';
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'tutor';
  text: string;
  date: string;
  /** Ответ сгенерирован демо-логикой, а не ИИ. */
  demo?: boolean;
}

export interface Settings {
  /** Адрес серверного адаптера ИИ, например https://genesis-ai.example.com. Пусто — демо-режим. */
  aiServerUrl: string;
  /** Личный токен доступа к ВАШЕМУ серверу (не ключ API!). */
  aiAccessToken: string;
  reduceMotion: boolean;
  /** Размер текста для чтения. */
  textSize: TextSize;
  /** Экран «Как устроен GENESIS» уже показан. */
  guideSeen: boolean;
}

export interface Memory {
  schemaVersion: number;
  profile: LearnerProfile;
  consent: Consent;
  settings: Settings;
  progress: Record<string, TopicProgress>;
  cards: Record<string, CardState>;
  misconceptions: Misconception[];
  gaps: KnowledgeGap[];
  questions: LearnerQuestion[];
  answers: LearnerAnswer[];
  unfinished: Record<string, UnfinishedLesson>;
  plan: PlanDay[];
  planHistory: PlanChange[];
  chat: ChatMessage[];
  /** Журнал коротких событий для анализа (последние 500). */
  log: { date: string; event: string }[];
  /** Игровой слой: только для мотивации, на оценку понимания не влияет. */
  game: GameState;
}

export interface GameState {
  blitz: { date: string; score: number; total: number }[];
  /** Ответы на «Загадку дня» (одна в день). */
  riddles: { date: string; questionId: string; chosen: number; correct: boolean }[];
  /** Запуски экспериментов. */
  labs: { date: string; widget: string }[];
}

export type MasteryMap = Record<string, MasteryState>;
