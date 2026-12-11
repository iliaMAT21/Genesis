import { createContext, useContext } from 'react';

/**
 * Связь «эксперимента» с целью, которую ставит урок.
 * Виджет сообщает о событиях своей модели (например, 'orbit' — ядро вышло на орбиту),
 * а блок урока «Сделай сам» проверяет, достигнута ли цель. В Лаборатории цели нет — сообщения никуда не идут.
 */
export const GoalContext = createContext<((event: string) => void) | null>(null);

const noop = () => {};

export function useGoalReport(): (event: string) => void {
  return useContext(GoalContext) ?? noop;
}

/** Виджет внутри задания урока: готовые подсказки-ответы прятать, чтобы ученик нашёл сам. */
export function useInChallenge(): boolean {
  return useContext(GoalContext) !== null;
}
