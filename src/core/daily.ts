import { ALL_LESSONS } from '../content/lessons';
import { FACTS, type DailyFact } from '../content/facts';
import type { ChoiceQuestion, Lesson, WidgetId } from './types';
import { daySeed } from './game';

/** Все вопросы уроков — общий банк для «Загадки дня» и блица. */
export const QUESTION_BANK: { q: ChoiceQuestion; lesson: Lesson }[] = ALL_LESSONS.flatMap((lesson) => lesson.quiz.map((q) => ({ q, lesson })));

const WIDGET_IDS: WidgetId[] = ['newton-cannon', 'eratosthenes', 'cosmic-scale', 'exponential', 'natural-selection', 'neuron', 'bat-and-ball', 'claim-sorter', 'tech-chain'];

/** Каждый день — новая загадка, факт и эксперимент. Одинаковые в течение дня. */
export function dailyPicks(now: Date = new Date()): { riddle: { q: ChoiceQuestion; lesson: Lesson }; fact: DailyFact; widget: WidgetId } {
  return {
    riddle: QUESTION_BANK[daySeed(now, 1) % QUESTION_BANK.length],
    fact: FACTS[daySeed(now, 2) % FACTS.length],
    widget: WIDGET_IDS[daySeed(now, 3) % WIDGET_IDS.length],
  };
}

/** Перемешанная выборка вопросов для блица. */
export function blitzDeck(size = 40, rnd: () => number = Math.random) {
  const deck = [...QUESTION_BANK];
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck.slice(0, size);
}
