/**
 * Разделы вне трёх главных вкладок.
 * LEARN — учёба и память о себе: список в «Профиле».
 * SETTINGS_LINKS — служебное: ссылки в «Настройках».
 * Наставник в списки не входит: кнопка ✦ есть на каждом экране.
 */
export const LEARN = [
  { id: 'learning', label: 'Как я учусь' },
  { id: 'program', label: 'Весь путь: 30 дней' },
  { id: 'review', label: 'Повторение' },
  { id: 'lab', label: 'Лаборатория' },
  { id: 'ask', label: 'Мой вопрос' },
  { id: 'hypotheses', label: 'Гипотезы' },
  { id: 'report', label: 'Отчёт за неделю' },
  { id: 'knows', label: 'Что GENESIS знает обо мне' },
] as const;

export const SETTINGS_LINKS = [{ id: 'guide', label: 'Как устроен GENESIS' }] as const;

/** Всё дополнительное — для свёрнутого «Ещё» в боковом меню на компьютере. */
export const MORE = [...LEARN, { id: 'tutor', label: 'Наставник' }, ...SETTINGS_LINKS] as const;

/** К какой вкладке относится раздел (для подсветки вкладки). */
export function tabOf(section: string): string {
  if (section === 'topic') return 'map';
  if (section === 'program' || section === 'day' || section === 'intake') return 'today';
  if (LEARN.some((t) => t.id === section) || section === 'tutor') return 'me';
  if (SETTINGS_LINKS.some((t) => t.id === section)) return 'settings';
  return section;
}
