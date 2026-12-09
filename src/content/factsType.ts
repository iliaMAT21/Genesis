import type { DisciplineId } from '../core/types';

/** «Факт дня»: только устоявшиеся научные факты (content/facts.json). */
export interface DailyFact {
  discipline: DisciplineId;
  text: string;
  /** Вопрос для размышления. */
  think: string;
}
