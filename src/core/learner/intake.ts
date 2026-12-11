import type { ExplanationStyle, Memory } from '../memory/schema';
import type { LessonMode } from '../types';

/**
 * Знакомство: как человек учится. Без ИИ — пять вопросов с вариантами (это не ИИ, и это так подписано).
 * С ИИ — разговор с наставником (intent 'intake' на сервере), ответы сохраняются так же: вопрос → ответ.
 * Ответы — «со слов» (kind: 'self'): это не измерение и не вывод.
 */
export interface IntakeOption {
  id: string;
  text: string;
  /** Что этот ответ подсказывает подстройке. */
  hint: Partial<{
    blockOrder: 'model-first' | 'explain-first';
    styles: ExplanationStyle[];
    mode: LessonMode;
    history: 'open';
    practice: 'more';
    pace: 'gentle' | 'fast';
  }>;
}

export interface IntakeQuestion {
  id: string;
  text: string;
  options: IntakeOption[];
}

export const LOCAL_INTAKE: IntakeQuestion[] = [
  {
    id: 'understood',
    text: 'Вспомни, когда ты в последний раз что-то по-настоящему понял. Как это случилось?',
    options: [
      {
        id: 'hands',
        text: 'Разобрался сам, когда попробовал руками',
        hint: {
          styles: ['practical'],
          blockOrder: 'model-first',
          practice: 'more',
        },
      },
      {
        id: 'example',
        text: 'Кто-то объяснил на живом примере',
        hint: { styles: ['analogies'] },
      },
      {
        id: 'read',
        text: 'Прочитал и долго обдумывал',
        hint: { styles: ['formal'], blockOrder: 'explain-first' },
      },
      {
        id: 'picture',
        text: 'Увидел схему, картинку или видео',
        hint: { styles: ['visual'], blockOrder: 'model-first' },
      },
    ],
  },
  {
    id: 'start',
    text: 'Как тебе проще войти в новую тему?',
    options: [
      {
        id: 'try',
        text: 'Сначала попробовать, а потом разбираться',
        hint: { blockOrder: 'model-first' },
      },
      {
        id: 'big',
        text: 'Сначала общая картина: зачем это и где применяется',
        hint: {},
      },
      {
        id: 'story',
        text: 'Сначала история: как люди к этому пришли',
        hint: { styles: ['story'], history: 'open' },
      },
      {
        id: 'def',
        text: 'Сначала точное определение',
        hint: { styles: ['formal'], blockOrder: 'explain-first' },
      },
    ],
  },
  {
    id: 'boring',
    text: 'Что раньше сильнее всего убивало интерес к учёбе?',
    options: [
      { id: 'why', text: 'Не понимал, зачем это нужно', hint: {} },
      {
        id: 'slow',
        text: 'Слишком медленно и много повторов',
        hint: { pace: 'fast' },
      },
      {
        id: 'fast',
        text: 'Слишком быстро — не успевал понять',
        hint: { pace: 'gentle' },
      },
      { id: 'cram', text: 'Зубрёжка без смысла', hint: { practice: 'more' } },
    ],
  },
  {
    id: 'stuck',
    text: 'Что ты обычно делаешь, когда застрял на задаче?',
    options: [
      { id: 'hint', text: 'Ищу небольшую подсказку', hint: {} },
      {
        id: 'push',
        text: 'Упираюсь, пока не решу сам',
        hint: { practice: 'more' },
      },
      {
        id: 'later',
        text: 'Бросаю и возвращаюсь позже',
        hint: { mode: 'break' },
      },
      { id: 'ask', text: 'Спрашиваю кого-нибудь', hint: {} },
    ],
  },
  {
    id: 'time',
    text: 'Сколько времени на занятие реально есть в обычный день?',
    options: [
      { id: '5', text: 'Минут 5', hint: { mode: 'quick' } },
      { id: '10', text: 'Около 10 минут', hint: { mode: 'break' } },
      { id: '20', text: 'Минут 20', hint: { mode: 'standard' } },
      { id: '60', text: 'Час и больше', hint: { mode: 'deep' } },
    ],
  },
];

/** Сохранить ответ знакомства (вопрос и текст ответа). Повторный ответ на тот же вопрос заменяет прежний. */
export function recordIntakeAnswer(m: Memory, q: string, a: string, now: Date = new Date()) {
  const i = m.learner.intake.findIndex((x) => x.q === q);
  const item = { q, a: a.slice(0, 1000), date: now.toISOString() };
  if (i >= 0) m.learner.intake[i] = item;
  else m.learner.intake.push(item);
}

export function completeIntake(m: Memory, by: 'ai' | 'local', now: Date = new Date()) {
  m.learner.intakeDone = now.toISOString();
  m.learner.intakeBy = by;
  m.learner.intakeSkipped = undefined;
}

export function skipIntake(m: Memory, now: Date = new Date()) {
  m.learner.intakeDone = now.toISOString();
  m.learner.intakeSkipped = true;
}

/** Подсказки подстройки из ответов локального знакомства (по тексту варианта). */
export function intakeHints(m: Memory): IntakeOption['hint'][] {
  const out: IntakeOption['hint'][] = [];
  for (const q of LOCAL_INTAKE) {
    const ans = m.learner.intake.find((x) => x.q === q.text);
    const opt = ans && q.options.find((o) => o.text === ans.a);
    if (opt) out.push(opt.hint);
  }
  return out;
}

/** Нужно ли предложить знакомство (не пройдено и не пропущено). */
export function intakeDue(m: Memory): boolean {
  return m.profile.onboarded && !m.learner.intakeDone;
}
