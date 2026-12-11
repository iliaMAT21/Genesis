import { PATH_STAGES, DAY_WHY, type PathStage } from './registry';
import type { PlanDay } from '../core/types';

export { PATH_STAGES, type PathStage };

/**
 * Путь: программа 30 дней, разбитая на четыре этапа.
 * Задача — убрать выбор «с чего начать»: на каждом шаге видно, где ты, зачем этот шаг и куда он ведёт.
 * Данные — в content/program.json (stages, days[].why); дни, добавленные адаптацией, относятся к этапу соседнего дня.
 */
export interface PathPosition {
  stage: PathStage;
  /** Номер этапа с 1. */
  stageNumber: number;
  /** Почему этот день стоит здесь. */
  why?: string;
}

export function stageOfDay(dayId: string): PathStage | undefined {
  return PATH_STAGES.find((s) => s.dayIds.includes(dayId));
}

/** Где на пути находится день. Для дней, добавленных адаптацией, — этап ближайшего предыдущего дня плана. */
export function pathPosition(plan: PlanDay[], day: PlanDay | undefined): PathPosition | undefined {
  if (!day || !PATH_STAGES.length) return undefined;
  let stage = stageOfDay(day.id);
  if (!stage) {
    const i = plan.indexOf(day);
    for (let j = i - 1; j >= 0 && !stage; j--) stage = stageOfDay(plan[j].id);
    stage = stage ?? PATH_STAGES[0];
  }
  const why = DAY_WHY[day.id] ?? (day.addedBy === 'adaptive' ? 'Добавлено, потому что проверка показала пробел. Без этого следующий шаг будет держаться на песке.' : undefined);
  return { stage, stageNumber: PATH_STAGES.indexOf(stage) + 1, why };
}

/** Причина урока по id урока: ищем день программы с этим уроком. */
export function whyForLesson(plan: PlanDay[], lessonId: string): PathPosition | undefined {
  return pathPosition(
    plan,
    plan.find((d) => d.lessonId === lessonId),
  );
}
