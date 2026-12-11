import { EIGHT_QUESTIONS, type ChoiceQuestion, type EightKey, type LessonBlock } from '../types';
import { TOPIC_BY_ID } from '../../content/disciplines';

/**
 * Что сейчас на экране ученика. Наставник, вызванный с любого экрана, получает этот срез,
 * чтобы отвечать «про это», а не вообще.
 * Правило честности: пока ученик не ответил, правильный ответ в срез НЕ попадает —
 * ни ИИ, ни локальный режим не могут его «подсказать» целиком.
 */
export interface ScreenInfo {
  /** Где ученик: «Урок «Гравитация» · шаг 3 из 9». */
  where: string;
  lessonId?: string;
  topicId?: string;
  /** Текст того, что на экране (обрезан). */
  content?: string;
  /** Ответ ученика на этом экране, если он уже есть. */
  learnerAnswer?: string;
  /** Идёт проверка: наставник наводит, но не называет ответ. */
  exam?: boolean;
  /** Подсказки задачи по порядку (для локального режима: «дай подсказку»). */
  hints?: string[];
  /** Быстрые вопросы для этого экрана. */
  suggestions?: string[];
}

const MAX_CONTENT = 1500;

export function clip(s: string, max = MAX_CONTENT): string {
  const t = s.replace(/\s+\n/g, '\n').trim();
  return t.length > max ? t.slice(0, max - 1) + '…' : t;
}

function choiceText(q: ChoiceQuestion): string {
  return `Вопрос: ${q.prompt}\nВарианты:\n${q.options.map((o, i) => `${i + 1}) ${o.text}`).join('\n')}`;
}

/** Описание выбранного варианта (после ответа): что выбрал и верно ли. */
export function describeChoice(q: ChoiceQuestion, chosen: number | undefined): string | undefined {
  if (chosen === undefined || !q.options[chosen]) return undefined;
  const ok = chosen === q.correct;
  return `Выбрал вариант ${chosen + 1} («${q.options[chosen].text}») — ${ok ? 'верно' : 'неверно'}. Пояснение урока: ${q.options[chosen].feedback}`;
}

const STEP_QUESTIONS = ['Объясни этот шаг по-другому', 'Зачем мне это знать?', 'Приведи пример из жизни'];

/** Текст блока урока для наставника. Ответы на вопросы и решения задач — только после попытки ученика. */
export function describeBlock(block: LessonBlock, state: { chosen?: number; solved?: boolean } = {}): Omit<ScreenInfo, 'where'> {
  switch (block.type) {
    case 'hook':
      return { content: clip(`${block.title}\n${block.text}`), suggestions: STEP_QUESTIONS };
    case 'eight':
      return {
        content: clip(
          Object.entries(block.answers)
            .map(([k, v]) => `${EIGHT_QUESTIONS[k as EightKey]} ${v}`)
            .join('\n'),
        ),
        suggestions: STEP_QUESTIONS,
      };
    case 'text':
      return { content: clip(`${block.title ? block.title + '\n' : ''}${block.paragraphs.join('\n')}`), suggestions: STEP_QUESTIONS };
    case 'claim':
      return { content: clip(`Утверждение (${block.kind === 'fact' ? 'факт' : block.kind === 'hypothesis' ? 'гипотеза' : 'философская позиция'}): ${block.text}`), suggestions: ['Откуда это известно?', 'Объясни этот шаг по-другому'] };
    case 'analogy':
      return { content: clip(`Аналогия: ${block.text}`), suggestions: ['Где эта аналогия не работает?', 'Приведи другой пример'] };
    case 'widget':
      return { content: clip(`Интерактивная модель: ${block.caption}`), suggestions: ['Что здесь попробовать?', 'Что показывает эта модель?'] };
    case 'challenge': {
      // До достижения цели — без верной догадки и объяснения: ученик должен найти сам.
      const pred = block.predict ? `\nДогадка до опыта: ${block.predict.prompt} Варианты: ${block.predict.options.map((o, i) => `${i + 1}) ${o.text}`).join('; ')}` : '';
      return {
        content: clip(`Сделай сам. Цель: ${block.goal}${pred}${state.solved ? `\nОбъяснение урока: ${block.why}` : ''}`),
        exam: !state.solved,
        suggestions: state.solved ? ['Где ещё работает этот механизм?', 'Объясни иначе'] : ['Дай подсказку, но не ответ', 'Что здесь попробовать?'],
      };
    }
    case 'check': {
      const answered = state.chosen !== undefined;
      return {
        content: clip(choiceText(block.question)),
        learnerAnswer: describeChoice(block.question, state.chosen),
        exam: !answered,
        suggestions: answered ? ['Почему верный ответ именно такой?', 'Объясни иначе'] : ['Дай подсказку, но не ответ', 'Что значит этот вопрос?'],
      };
    }
    case 'explain':
      return { content: clip(`Задание: объясни своими словами. ${block.prompt}`), exam: true, suggestions: ['С чего начать объяснение?', 'Проверь мою мысль'] };
    case 'task':
      return { content: clip(`Задание «${block.title}»: ${block.prompt}`), hints: block.hint ? [block.hint] : undefined, suggestions: ['Дай подсказку', 'Зачем это задание?'] };
    case 'problem':
      return {
        content: clip(`Задача «${block.title}»: ${block.prompt}${state.solved ? `\nРешение из урока: ${block.solution}` : ''}`),
        hints: block.hints,
        exam: !state.solved,
        suggestions: state.solved ? ['Есть ли другой способ решить?', 'Где это применяется?'] : ['Дай подсказку, но не ответ', 'С чего начать?'],
      };
    case 'connections':
      return { content: clip(`Связи с другими темами:\n${block.links.map((l) => `${TOPIC_BY_ID[l.topicId]?.title ?? l.topicId}: ${l.why}`).join('\n')}`), suggestions: ['Какая связь самая важная?', 'Что изучить дальше?'] };
    case 'interpretations':
      return { content: clip(`Вопрос: ${block.question}\n${block.views.map((v) => `${v.name}: ${v.text}`).join('\n')}`), suggestions: ['Какая позиция сильнее и почему?', 'На чём основана каждая?'] };
    default:
      return { suggestions: STEP_QUESTIONS };
  }
}

/** Вопрос итоговой проверки: ответ не раскрывается, пока ученик не выбрал вариант и не ушёл дальше. */
export function describeQuizQuestion(q: ChoiceQuestion): Omit<ScreenInfo, 'where'> {
  return { content: clip(choiceText(q)), exam: true, suggestions: ['Дай подсказку, но не ответ', 'Что значит этот вопрос?'] };
}

/** Срез экрана без лишнего: пустые поля не отправляются. */
export function compactScreen(s: ScreenInfo): ScreenInfo {
  return Object.fromEntries(Object.entries(s).filter(([, v]) => v !== undefined && v !== '' && !(Array.isArray(v) && !v.length))) as unknown as ScreenInfo;
}

/** Намерение для сервера: на проверке — режим «не подсказывай ответ сразу». */
export function intentForScreen(s: ScreenInfo | null): 'chat' | 'check-understanding' {
  return s?.exam ? 'check-understanding' : 'chat';
}
