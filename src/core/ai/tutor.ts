import type { ChatMessage, Settings } from '../memory/schema';
import type { TutorContext } from './context';
import { ALL_LESSONS } from '../../content/lessons';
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
  /** Урок, на который ссылается ответ (для кнопки «открыть»). */
  lessonId?: string;
}

export interface TutorProvider {
  readonly kind: 'remote' | 'demo';
  reply(history: ChatMessage[], context: TutorContext | null, intent?: TutorIntent): Promise<TutorReply>;
}

/** Намерение запроса — подсказка серверу, какой режим работы нужен. */
export type TutorIntent = 'chat' | 'explain-differently' | 'check-understanding' | 'explore-question';

/* ───────────────────────── Remote ───────────────────────── */

export class RemoteTutor implements TutorProvider {
  readonly kind = 'remote' as const;
  constructor(private settings: Pick<Settings, 'aiServerUrl' | 'aiAccessToken'>) {}

  async reply(history: ChatMessage[], context: TutorContext | null, intent: TutorIntent = 'chat'): Promise<TutorReply> {
    const url = this.settings.aiServerUrl.replace(/\/+$/, '') + '/api/tutor';
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(this.settings.aiAccessToken ? { Authorization: `Bearer ${this.settings.aiAccessToken}` } : {}),
      },
      body: JSON.stringify({
        intent,
        context,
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
    const data = (await res.json()) as { reply: string };
    return { text: data.reply, demo: false };
  }
}

export async function checkServer(url: string, token: string): Promise<{ ok: boolean; model?: string; error?: string }> {
  try {
    const res = await fetch(url.replace(/\/+$/, '') + '/api/health', {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    const data = await res.json();
    return { ok: !!data.ok, model: data.model, error: data.ok ? undefined : data.error };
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
  return index
    .map((s) => ({ s, score: [...q].filter((w) => s.stems.has(w)).length }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.s);
}

export class DemoTutor implements TutorProvider {
  readonly kind = 'demo' as const;

  async reply(history: ChatMessage[], context: TutorContext | null): Promise<TutorReply> {
    const last = [...history].reverse().find((m) => m.role === 'user');
    const text = last?.text ?? '';
    const hits = searchLessons(text, 1);
    const prefix = 'Демо-режим (это не ИИ): я ищу совпадения в материалах уроков и не понимаю вопрос по-настоящему.';

    if (!hits.length) {
      const next = context?.nextStep ? `\n\nПока могу предложить следующий шаг маршрута — ${context.nextStep}.` : '';
      return {
        demo: true,
        text: `${prefix}\n\nВ уроках я не нашёл ответа на этот вопрос. Я сохранил его в твою память: когда ты подключишь ИИ-сервер (Профиль → ИИ-наставник), настоящий наставник начнёт с него.${next}`,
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

export function createTutor(settings: Settings): TutorProvider {
  return settings.aiServerUrl.trim() ? new RemoteTutor(settings) : new DemoTutor();
}
