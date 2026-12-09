/**
 * Фильтр чувствительных данных.
 * Пока пользователь не разрешил (consent.storeSensitive), фрагменты, похожие на личные данные,
 * заменяются на «[скрыто]» ДО записи в память и ДО отправки на ИИ-сервер.
 * Это эвристика, а не гарантия — она описана в README как ограничение.
 */

const PATTERNS: { name: string; re: RegExp }[] = [
  { name: 'email', re: /[\w.+-]+@[\w-]+\.[\w.-]+/g },
  { name: 'карта', re: /\b(?:\d[ -]?){13,19}\b/g },
  { name: 'телефон', re: /(?:\+7|8|\+\d{1,3})[\s(-]*\d{3}[\s)-]*\d{3}[\s-]*\d{2}[\s-]*\d{2}\b/g },
  { name: 'паспорт', re: /\b\d{2}\s?\d{2}\s?\d{6}\b/g },
  { name: 'адрес', re: /(?<!\p{L})(?:ул\.|улица|проспект|пр-т|переулок|кв\.|квартира)\s*[\p{L}\d.-]+(?:[\s,]+(?:д\.|дом|кв\.)?\s*\d+[\p{L}\d/-]*)*/giu },
  { name: 'пароль', re: /(?:пароль|password|pin|пин-код)\s*[:=-]?\s*\S+/giu },
];

const HEALTH_WORDS = /(?<!\p{L})(?:диагноз|депресс|антидепрессант|психиатр|болезн|лекарств|таблетк|ВИЧ|беременн)\p{L}*/giu;

export interface RedactionResult {
  text: string;
  redacted: string[];
}

export function redactSensitive(text: string): RedactionResult {
  const found = new Set<string>();
  let out = text;
  for (const { name, re } of PATTERNS) {
    out = out.replace(re, () => {
      found.add(name);
      return '[скрыто]';
    });
  }
  out = out.replace(HEALTH_WORDS, () => {
    found.add('здоровье');
    return '[скрыто]';
  });
  return { text: out, redacted: [...found] };
}

export function sanitizeForStorage(text: string, allowSensitive: boolean): RedactionResult {
  if (allowSensitive) return { text, redacted: [] };
  return redactSensitive(text);
}
