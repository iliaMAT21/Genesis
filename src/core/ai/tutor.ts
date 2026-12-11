import type { ChatMessage, Settings } from '../memory/schema';
import type { TutorContext } from './context';
import { ALL_LESSONS, LESSON_BY_ID } from '../../content/lessons';
import type { ScreenInfo } from './screen';
import { EIGHT_QUESTIONS, type EightKey, type Lesson } from '../types';

/**
 * Наставник. Два честно разделённых провайдера:
 *  • RemoteTutor — настоящий ИИ (Claude) через ВАШ серверный адаптер (server/). Ключ API живёт только на сервере.
 *  • DemoTutor — детерминированный поиск по материалам уроков. Это НЕ искусственный интеллект,
 *    и интерфейс всегда помечает его ответы как «демо-режим».
 */
export interface TutorReply {
  text: string;
  demo: boolean;
  /** Модель, ответившая на запрос (только для ИИ). */
  model?: string;
  usage?: { inputTokens: number; outputTokens: number };
  /** Почему ответ дан локально, хотя выбран режим ИИ (автоматический переход). */
  fallbackReason?: string;
  /** Урок, на который ссылается ответ (для кнопки «открыть»). */
  lessonId?: string;
}

export interface TutorProvider {
  readonly kind: 'remote' | 'demo';
  reply(history: ChatMessage[], context: TutorContext | null, intent?: TutorIntent): Promise<TutorReply>;
}

/** Намерение запроса — подсказка серверу, какой режим работы нужен. */
export type TutorIntent = 'chat' | 'explain-differently' | 'check-understanding' | 'explore-question' | 'intake';

/* ───────────────────────── Remote ───────────────────────── */

/**
 * Куда и с чем обращаться к ИИ: адрес и пароль сервера из настроек ИИ, а если их нет —
 * сервер и вход аккаунта (ученик с аккаунтом пользуется ИИ без отдельного пароля).
 */
export function aiEndpoint(settings: Pick<Settings, 'aiServerUrl' | 'aiAccessToken' | 'account'>): { url: string; token: string } {
  const url = (settings.aiServerUrl.trim() || settings.account?.server.trim() || '').replace(/\/+$/, '');
  const token = settings.aiAccessToken.trim() || (settings.account?.token ?? '');
  return { url, token };
}

export class RemoteTutor implements TutorProvider {
  readonly kind = 'remote' as const;
  constructor(private settings: Pick<Settings, 'aiServerUrl' | 'aiAccessToken' | 'aiModel' | 'account'>) {}

  async reply(history: ChatMessage[], context: TutorContext | null, intent: TutorIntent = 'chat'): Promise<TutorReply> {
    const ep = aiEndpoint(this.settings);
    const url = ep.url + '/api/tutor';
    const res = await fetch(url, {
      method: 'POST',
      // Бесплатный хостинг «засыпает»: первый запрос после паузы может идти около минуты.
      signal: timeoutSignal(TUTOR_TIMEOUT_MS),
      headers: {
        'Content-Type': 'application/json',
        ...(ep.token ? { Authorization: `Bearer ${ep.token}` } : {}),
      },
      body: JSON.stringify({
        intent,
        context,
        model: this.settings.aiModel || undefined,
        messages: history.slice(-20).map((m) => ({ role: m.role === 'tutor' ? 'assistant' : 'user', content: m.text })),
      }),
    });
    if (!res.ok) {
      let detail = '';
      try {
        detail = (await res.json()).error ?? '';
      } catch {
        /* пусто */
      }
      throw new Error(detail || `Сервер ИИ ответил ошибкой ${res.status}`);
    }
    const data = (await res.json()) as { reply: string; model?: string; usage?: { inputTokens: number; outputTokens: number } };
    return { text: data.reply, demo: false, model: data.model, usage: data.usage };
  }
}

export interface ServerStatus {
  ok: boolean;
  model?: string;
  models?: string[];
  /** spentUsd/budgetUsd — оценка расходов сервера за месяц и его бюджет (0 — без бюджета). */
  usage?: { month: string; used: number; cap: number; spentUsd?: number; budgetUsd?: number };
  error?: string;
}

export const TUTOR_TIMEOUT_MS = 150_000;
const HEALTH_TIMEOUT_MS = 90_000;

export function timeoutSignal(ms: number): AbortSignal | undefined {
  return typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal ? AbortSignal.timeout(ms) : undefined;
}

/** Разбудить «уснувший» сервер заранее (без ожидания результата), чтобы первый вопрос не ждал минуту. */
export function wakeServer(url: string): void {
  if (!/^https?:\/\//.test(url.trim())) return;
  fetch(url.trim().replace(/\/+$/, '') + '/healthz', { signal: timeoutSignal(HEALTH_TIMEOUT_MS) }).catch(() => undefined);
}

export async function checkServer(url: string, token: string): Promise<ServerStatus> {
  try {
    const res = await fetch(url.replace(/\/+$/, '') + '/api/health', {
      signal: timeoutSignal(HEALTH_TIMEOUT_MS),
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      let detail = '';
      try {
        detail = (await res.json()).error ?? '';
      } catch {
        /* не JSON */
      }
      return { ok: false, error: detail ? `HTTP ${res.status}: ${detail}` : `HTTP ${res.status}` };
    }
    const data = await res.json();
    return { ok: !!data.ok, model: data.model, models: Array.isArray(data.models) ? data.models : data.model ? [data.model] : [], usage: data.usage, error: data.ok ? undefined : data.error };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/* ───────────────────────── Demo ───────────────────────── */

interface Snippet {
  lesson: Lesson;
  text: string;
  label: string;
  stems: Set<string>;
}

/** Грубый «стемминг»: первые 5 букв слова. Достаточно для поиска по небольшой базе уроков. */
export function stems(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\d]+/gu) ?? []).filter((w) => w.length >= 4 && !STOP.has(w)).map((w) => w.slice(0, 5));
}

const STOP = new Set(['что', 'такое', 'почему', 'зачем', 'когда', 'какой', 'какая', 'какие', 'этот', 'эта', 'это', 'если', 'как', 'чтобы', 'тоже', 'очень', 'можно', 'нужно', 'было', 'быть', 'есть', 'меня', 'тебя', 'есть', 'объясни', 'расскажи', 'просто', 'вообще', 'который', 'которые', 'где', 'кто']);

let index: Snippet[] | null = null;

function buildIndex(): Snippet[] {
  const out: Snippet[] = [];
  for (const lesson of ALL_LESSONS) {
    const add = (label: string, text: string) => out.push({ lesson, text, label, stems: new Set(stems(text + ' ' + lesson.title)) });
    for (const b of lesson.blocks) {
      if (b.type === 'eight') for (const [k, v] of Object.entries(b.answers)) add(EIGHT_QUESTIONS[k as EightKey], v!);
      if (b.type === 'text') for (const p of b.paragraphs) add(b.title ?? lesson.title, p);
      if (b.type === 'claim' || b.type === 'analogy') add(b.type === 'analogy' ? 'Аналогия' : 'Утверждение', b.text);
    }
    for (const c of lesson.cards) add(c.front, c.back);
  }
  return out;
}

export function searchLessons(query: string, limit = 2): Snippet[] {
  index ??= buildIndex();
  const q = new Set(stems(query));
  if (!q.size) return [];
  // Совпадения одного случайного слова мало: нужно покрыть хотя бы половину слов вопроса (короткий вопрос — целиком).
  const need = q.size <= 2 ? q.size : Math.ceil(q.size / 2);
  return index
    .map((s) => ({ s, score: [...q].filter((w) => s.stems.has(w)).length }))
    .filter((x) => x.score >= need)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.s);
}

export class DemoTutor implements TutorProvider {
  readonly kind = 'demo' as const;

  async reply(history: ChatMessage[], context: TutorContext | null): Promise<TutorReply> {
    const last = [...history].reverse().find((m) => m.role === 'user');
    const text = last?.text ?? '';
    const prefix = 'Локальный режим (это не ИИ): я ищу совпадения в материалах уроков и не понимаю вопрос по-настоящему.';
    const screen = context?.screen;
    const help = screen ? screenHelp(text, screen) : null;
    if (help) return { demo: true, lessonId: help.lessonId, text: `${prefix}\n\n${help.text}` };
    // Совпадения из урока, открытого на экране, важнее остальных.
    const found = searchLessons(text, 5);
    const hits = [...found.filter((h) => h.lesson.id === screen?.lessonId), ...found.filter((h) => h.lesson.id !== screen?.lessonId)].slice(0, 1);

    if (!hits.length) {
      const next = context?.nextStep ? `\n\nПока могу предложить следующий шаг маршрута — ${context.nextStep}.` : '';
      return {
        demo: true,
        text: `${prefix}\n\nВ уроках я не нашёл ответа на этот вопрос. Я сохранил его в твою память — найди его в разделе «Мой вопрос». Если подключишь ИИ-сервер (Настройки → ИИ-наставник), настоящий наставник сможет начать с него.${next}`,
      };
    }
    const hit = hits[0];
    const check = hit.lesson.blocks.find((b) => b.type === 'check');
    const question = check && check.type === 'check' ? `\n\nПроверим понимание — один вопрос: ${check.question.prompt}` : '';
    return {
      demo: true,
      lessonId: hit.lesson.id,
      text: `${prefix}\n\nПохожий фрагмент из урока «${hit.lesson.title}» (${hit.label}):\n«${hit.text}»${question}`,
    };
  }
}

/**
 * Локальная помощь «про этот экран»: подсказка к задаче, другой взгляд из того же урока, «зачем».
 * Ответ на вопрос проверки никогда не выдаётся — только наводка.
 */
export function screenHelp(query: string, screen: ScreenInfo): { text: string; lessonId?: string } | null {
  const q = query.toLowerCase();
  const lesson = screen.lessonId ? LESSON_BY_ID[screen.lessonId] : undefined;
  if (/подсказ|намекни|с чего начать|не получается|застрял/.test(q)) {
    if (screen.hints?.length) {
      const more = screen.hints.length > 1 ? `\n\nЕсли не поможет — у задачи есть ещё ${screen.hints.length - 1} подсказк${screen.hints.length - 1 === 1 ? 'а' : 'и'} (кнопка «Подсказка» под ней).` : '';
      return { lessonId: lesson?.id, text: `Подсказка: ${screen.hints[0]}${more}` };
    }
    if (screen.exam)
      return {
        lessonId: lesson?.id,
        text: 'Ответ я не назову — так ты его не запомнишь. Попробуй так: перескажи вопрос своими словами, затем вычеркни варианты, которые точно противоречат тому, что было в уроке. Из оставшихся выбери тот, который ты сможешь объяснить.',
      };
  }
  if (!lesson) return null;
  const eight = lesson.blocks.find((b) => b.type === 'eight');
  const answers = eight && eight.type === 'eight' ? eight.answers : {};
  const notOnScreen = (t: string) => !screen.content?.includes(t.slice(0, 60));
  if (/зачем|для чего|пригодит/.test(q)) {
    const why = [answers.why, answers.me].filter((t): t is string => !!t && notOnScreen(t));
    if (why.length) return { lessonId: lesson.id, text: `Зачем это — из урока «${lesson.title}»:\n«${why.join(' ')}»` };
  }
  if (/по-другому|иначе|другой|пример|аналог|не понял|не понятно|непонятно/.test(q)) {
    const views = [
      ...lesson.blocks.flatMap((b) => (b.type === 'analogy' ? [b.text] : [])),
      ...[answers.how, answers.where].filter((t): t is string => !!t),
    ].filter(notOnScreen);
    if (views.length) return { lessonId: lesson.id, text: `Другой взгляд на то же из урока «${lesson.title}»:\n«${views[0]}»\n\nПопробуй пересказать главную мысль в одном предложении — так станет видно, что именно непонятно.` };
  }
  return null;
}

/* ───────────────────────── Выбор режима ───────────────────────── */

export type AiUsageEntry = { date: string; intent: string; ok: boolean; inputTokens?: number; outputTokens?: number };

/** Запросы к ИИ в текущем календарном месяце. */
export function monthlyAiRequests(usage: AiUsageEntry[], now: Date = new Date()): number {
  const key = now.toISOString().slice(0, 7);
  return usage.filter((u) => u.date.slice(0, 7) === key).length;
}

/** Можно ли сейчас обращаться к ИИ, и если нет — почему (тогда работает локальный режим). */
export function aiAvailability(settings: Settings, usage: AiUsageEntry[], now: Date = new Date()): { ai: boolean; reason?: string } {
  if (settings.mentorMode !== 'ai') return { ai: false, reason: 'Выбран локальный режим.' };
  if (!aiEndpoint(settings).url) return { ai: false, reason: 'Не указан адрес ИИ-сервера.' };
  const used = monthlyAiRequests(usage, now);
  if (settings.aiMonthlyRequestLimit > 0 && used >= settings.aiMonthlyRequestLimit) return { ai: false, reason: `Достигнут твой месячный лимит: ${settings.aiMonthlyRequestLimit} запросов.` };
  return { ai: true };
}

/**
 * ИИ с автоматическим переходом в локальный режим: если сервер недоступен или вернул ошибку,
 * отвечает локальный поиск, и ответ честно помечен как «не ИИ» с причиной.
 */
export class FallbackTutor implements TutorProvider {
  readonly kind = 'remote' as const;
  private local = new DemoTutor();
  constructor(private remote: TutorProvider) {}

  async reply(history: ChatMessage[], context: TutorContext | null, intent?: TutorIntent): Promise<TutorReply> {
    try {
      return await this.remote.reply(history, context, intent);
    } catch (e) {
      const reason = e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError') ? 'сервер не ответил вовремя' : e instanceof Error ? e.message : String(e);
      const local = await this.local.reply(history, context);
      // Причина перехода остаётся видимой; служебная строка локального режима заменяется ею.
      const body = local.text.split('\n\n').slice(1).join('\n\n') || local.text;
      return { ...local, fallbackReason: reason, text: `ИИ-сервер недоступен (${reason}), поэтому отвечаю в локальном режиме (это не ИИ).\n\n${body}` };
    }
  }
}

export function createTutor(settings: Settings, usage: AiUsageEntry[] = [], now: Date = new Date()): TutorProvider {
  return aiAvailability(settings, usage, now).ai ? new FallbackTutor(new RemoteTutor(settings)) : new DemoTutor();
}
