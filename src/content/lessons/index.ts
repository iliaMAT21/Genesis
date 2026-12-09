import type { Lesson } from '../../core/types';
import { knowledgeLesson } from './knowledge';
import { mathLesson } from './math';
import { physicsLesson } from './physics';
import { universeLesson } from './universe';
import { lifeLesson } from './life';
import { brainLesson } from './brain';
import { mindLesson } from './mind';
import { techLesson } from './tech';
import { ordersMicro, evidenceMicro } from './micro';

/** Вводный модуль: порядок прохождения. */
export const INTRO_MODULE: Lesson[] = [
  knowledgeLesson,
  mathLesson,
  physicsLesson,
  universeLesson,
  lifeLesson,
  brainLesson,
  mindLesson,
  techLesson,
];

export const MICRO_LESSONS: Lesson[] = [ordersMicro, evidenceMicro];

export const ALL_LESSONS: Lesson[] = [...INTRO_MODULE, ...MICRO_LESSONS];

export const LESSON_BY_ID: Record<string, Lesson> = Object.fromEntries(ALL_LESSONS.map((l) => [l.id, l]));

export const LESSON_BY_TOPIC: Record<string, Lesson> = Object.fromEntries(ALL_LESSONS.map((l) => [l.topicId, l]));
