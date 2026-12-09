import type { PlanDay } from '../core/types';
import { PROGRAM_TEMPLATE } from './registry';

/**
 * 30-дневная программа: данные в content/program.json.
 * Неделя 1 — научный метод, логика, числа и измерения. Неделя 2 — геометрия, функции, движение, энергия.
 * Неделя 3 — гравитация, свет, Вселенная. Неделя 4 — механизмы, алгоритмы, системы.
 * Дни 29–30 — своё исследование и итоговая диагностика. Каждая неделя завершается повторением и проектом.
 */
export const PROGRAM_VERSION = 2;

export function initialPlan(): PlanDay[] {
  return PROGRAM_TEMPLATE.map((d) => ({ ...d, topicIds: [...d.topicIds], ...(d.check ? { check: { ...d.check } } : {}) }));
}
