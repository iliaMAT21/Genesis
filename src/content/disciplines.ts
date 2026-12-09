import type { Discipline, Topic } from '../core/types';
import { TOPICS } from './registry';

/** Граф знаний: данные в content/graph.json и пакетах, здесь — только доступ к ним. */
export { DISCIPLINES, TOPICS, TOPIC_BY_ID, DISCIPLINE_BY_ID } from './registry';

export function topicsOf(disciplineId: Discipline['id']): Topic[] {
  return TOPICS.filter((x) => x.discipline === disciplineId);
}

/** Зависимые темы: те, для которых данная является предпосылкой. */
export function dependentsOf(topicId: string): Topic[] {
  return TOPICS.filter((x) => x.prerequisites.includes(topicId));
}

/** Ключ ответа на миссию: не зависит от номера дня (дни перенумеровываются при адаптации). */
export const missionKey = (topicId: string) => `mission:${topicId}`;
