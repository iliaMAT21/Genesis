import type { Lesson } from '../../core/types';
import { LESSON_BY_ID } from '../registry';

/** Уроки хранятся как данные в content/lessons/*.json. */
export { ALL_LESSONS, LESSON_BY_ID, LESSON_BY_TOPIC } from '../registry';

/** Вводный модуль (первые уроки фундамента), порядок прохождения. */
export const INTRO_IDS = ['knowledge', 'math', 'physics', 'universe', 'life', 'brain', 'mind', 'tech'];
export const INTRO_MODULE: Lesson[] = INTRO_IDS.map((id) => LESSON_BY_ID[id]);

export const MICRO_LESSONS: Lesson[] = ['micro-orders', 'micro-evidence'].map((id) => LESSON_BY_ID[id]);
