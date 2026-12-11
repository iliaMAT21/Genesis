import type { LessonMode, MasteryState, PlanDay } from '../types';

/** Версия схемы памяти. Увеличивать при несовместимых изменениях и добавлять миграцию в migrate.ts. */
export const MEMORY_SCHEMA_VERSION = 4;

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
  /** Задачи с числовым ответом: объективное доказательство применения. */
  problems: ProblemAttempt[];
  /** Междисциплинарные проекты, в которых тема применена (id дня проекта). */
  synthesis: string[];
}

export interface ProblemAttempt {
  id: string;
  date: string;
  correct: boolean;
  hintsUsed: number;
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
  kind: 'explanation' | 'task' | 'project' | 'hypothesis';
  /** Свободный текст нельзя проверить локально: ответ ждёт проверки ИИ, пока ИИ не подключён. */
  aiReview?: 'pending' | 'done';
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
  /** Когда последний раз сохранялась резервная копия в файл. */
  lastExportAt?: string;
  /** Режим наставника: local — без ИИ; ai — через ваш сервер, если он доступен. */
  mentorMode: 'local' | 'ai';
  /** Выбранная модель на сервере (из списка, который сервер разрешает). */
  aiModel?: string;
  /** Лимит запросов к ИИ в месяц (ограничение расходов на стороне приложения). */
  aiMonthlyRequestLimit: number;
  /** Синхронизация между устройствами (настройка конкретного устройства, в копию и в облако не уходит токен). */
  sync: SyncSettings;
  /** Аккаунт на сервере GENESIS (настройка устройства; токен входа в копии не попадает). */
  account?: AccountSettings;
}

export interface AccountSettings {
  /** Адрес сервера GENESIS (тот же, что у ИИ-наставника). */
  server: string;
  login: string;
  /** Токен входа (не пароль). Пустой — не вошёл. */
  token: string;
  /** Версия памяти на сервере, с которой последний раз совпадала эта копия. */
  rev: number;
  lastSyncAt?: string;
  lastError?: string;
}

export interface SyncSettings {
  provider: 'none' | 'gist';
  /** Личный токен GitHub с правом gist — хранится только на этом устройстве. */
  token: string;
  /** id секретного gist с данными GENESIS. */
  gistId?: string;
  lastSyncAt?: string;
  lastError?: string;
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
  /** Выполненные дни программы: id дня → дата. */
  planDone: Record<string, string>;
  /** Версия шаблона программы, из которой построен plan. */
  programVersion: number;
  /** Собственные гипотезы ученика. */
  hypotheses: Hypothesis[];
  /** Статистика запросов к ИИ (без содержания). */
  aiUsage: { date: string; intent: string; ok: boolean; inputTokens?: number; outputTokens?: number }[];
  /** Установленные пакеты содержимого и их история (для отката). */
  contentPacks: InstalledPack[];
  /** Результаты итоговой диагностики (без влияния на освоение отдельных тем). */
  diagnostics: DiagnosticResult[];
  /** Когда документ последний раз менялся (для синхронизации). */
  updatedAt: string;
  /** Удалённые записи: id → дата. Чтобы удалённое на одном устройстве не вернулось с другого. */
  tombstones: Record<string, string>;
  /** Как человек учится: наблюдения, знакомство, портрет и текущая подстройка подачи (схема 4). */
  learner: LearnerModel;
}

/* ───────────── Портрет ученика и подстройка (см. core/learner) ───────────── */

/** Одна попытка урока: сколько времени ушло на каждый блок, дошёл ли до конца. */
export interface LessonSession {
  id: string;
  date: string;
  lessonId: string;
  mode: LessonMode;
  /** Блоки в порядке прохождения: тип и время на блоке (мс, не больше 10 минут на блок). */
  blocks: { type: string; ms: number }[];
  /** Что открыто по желанию: history — история «кто и когда», more — дополнительные вопросы, alt — другое объяснение. */
  peeks: string[];
  finished: boolean;
  quiz?: { correct: number; total: number };
  updatedAt: string;
}

/**
 * Запись портрета. Три вида честно разделены:
 *  measured — посчитано по действиям (цифры);
 *  self — со слов человека (знакомство);
 *  hypothesis — предположение (локальное правило или ИИ), его можно отклонить.
 */
export interface PortraitNote {
  id: string;
  kind: 'measured' | 'self' | 'hypothesis';
  text: string;
  /** На чём основано. */
  evidence?: string;
  source: 'local' | 'ai' | 'user';
  createdAt: string;
  /** Человек отклонил предположение: оно больше не используется и передаётся ИИ как «не подтвердилось». */
  rejected?: boolean;
}

export type BlockOrder = 'default' | 'model-first' | 'explain-first';

/** Как подавать материал этому человеку. Темы и критерии освоения не меняются — только подача. */
export interface LearningStrategy {
  source: 'local' | 'ai' | 'user';
  updatedAt: string;
  /** Длина урока по умолчанию. */
  defaultMode: LessonMode;
  /** Порядок блоков: сначала модель/опыт или сначала объяснение. */
  blockOrder: BlockOrder;
  /** more — в урок добавляются задачи и «Сделай сам» из глубокого уровня. */
  practice: 'normal' | 'more';
  /** История открытий: свёрнута или сразу открыта. */
  history: 'folded' | 'open';
  /** Темп: сколько новых уроков предлагать в день. */
  pace: 'gentle' | 'normal' | 'fast';
  /** «Ещё на сегодня» на главном экране: свёрнуто или открыто. */
  extras: 'folded' | 'open';
  styles: ExplanationStyle[];
  textSize?: TextSize;
  /** Как наставнику говорить с этим человеком (передаётся ИИ). */
  mentorNote: string;
  /** Одна фраза: суть подстройки. */
  summary: string;
  /** Почему так: по одной причине на решение. */
  reasons: string[];
}

export interface LearnerModel {
  sessions: LessonSession[];
  /** Ответы знакомства: вопрос → ответ. */
  intake: { q: string; a: string; date: string }[];
  /** Когда знакомство завершено (или пропущено). */
  intakeDone?: string;
  intakeSkipped?: boolean;
  /** Каким способом прошло знакомство. */
  intakeBy?: 'ai' | 'local';
  notes: PortraitNote[];
  strategy?: LearningStrategy;
  /** Предыдущие подстройки (последние 10) — чтобы вернуть. */
  strategyHistory: LearningStrategy[];
  /** Поля, которые человек поменял сам: автоматическая подстройка их не трогает. */
  locked: string[];
  lastAdaptAt?: string;
  /** Собственный выбор человека (знакомство, Профиль) — от него отталкивается автоматическая подстройка. */
  chosenMode?: LessonMode;
  chosenStyles?: ExplanationStyle[];
}

export interface DiagnosticResult {
  date: string;
  score: number;
  total: number;
  /** Темы, где был ошибочный ответ. */
  weakTopics: string[];
}

export interface Hypothesis {
  id: string;
  createdAt: string;
  updatedAt: string;
  statement: string;
  /** Что должно случиться, чтобы гипотеза оказалась ошибочной. */
  falsifier: string;
  /** Как проверить. */
  test: string;
  evidenceFor: string[];
  evidenceAgainst: string[];
  status: 'open' | 'supported' | 'refuted' | 'revised';
  topicId?: string;
}

export interface InstalledPack {
  id: string;
  title: string;
  version: number;
  installedAt: string;
  enabled: boolean;
  /** Предыдущие версии (для отката), не больше 5. */
  history: { version: number; installedAt: string; json: string }[];
  json: string;
}

export interface GameState {
  blitz: { date: string; score: number; total: number }[];
  /** Ответы на «Загадку дня» (одна в день). */
  riddles: { date: string; questionId: string; chosen: number; correct: boolean }[];
  /** Запуски экспериментов. */
  labs: { date: string; widget: string }[];
}

export type MasteryMap = Record<string, MasteryState>;
