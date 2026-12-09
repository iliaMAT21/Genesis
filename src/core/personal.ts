import type { LearningGoal, StartLevel, TextSize } from './memory/schema';

/** Зачем человек учится. Влияет на подачу: какие связи и примеры подчёркивать. */
export const GOALS: { id: LearningGoal; label: string; hint: string; focus: string }[] = [
  { id: 'understand', label: 'Понимать, как устроен мир', hint: 'картина мира целиком', focus: 'связи между темами и большие вопросы' },
  { id: 'thinking', label: 'Думать яснее', hint: 'логика, проверка утверждений', focus: 'как проверять утверждения и не попадаться на ошибки мышления' },
  { id: 'science', label: 'Глубоко в науку', hint: 'математика, физика, космос всерьёз', focus: 'строгие определения, формулы и задачи' },
  { id: 'career', label: 'Для работы и дела', hint: 'применять знания на практике', focus: 'практическое применение и решения в реальной жизни' },
];

/** С какого уровня начинаем. */
export const LEVELS: { id: StartLevel; label: string; hint: string }[] = [
  { id: 'fresh', label: 'С нуля', hint: 'школу почти не помню — объясняй с самого начала' },
  { id: 'school', label: 'Школьный уровень', hint: 'основы помню, но без уверенности' },
  { id: 'confident', label: 'Уверенно', hint: 'основы знаю — хочу быстрее к глубине' },
];

export const GOAL_BY_ID = Object.fromEntries(GOALS.map((g) => [g.id, g])) as Record<LearningGoal, (typeof GOALS)[number]>;
export const LEVEL_BY_ID = Object.fromEntries(LEVELS.map((l) => [l.id, l])) as Record<StartLevel, (typeof LEVELS)[number]>;

export const TEXT_SIZES: { id: TextSize; label: string; scale: number }[] = [
  { id: 'm', label: 'Обычный', scale: 1 },
  { id: 'l', label: 'Крупный', scale: 1.12 },
  { id: 'xl', label: 'Очень крупный', scale: 1.25 },
];

/** Применить размер текста ко всему документу (CSS-переменная --read). */
export function applyTextSize(size: TextSize | undefined) {
  const scale = TEXT_SIZES.find((t) => t.id === size)?.scale ?? 1;
  document.documentElement.style.setProperty('--read', String(scale));
}
