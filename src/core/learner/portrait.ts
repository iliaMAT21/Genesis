import type { Memory, PortraitNote } from '../memory/schema';

/**
 * Портрет: что известно о том, КАК человек учится.
 * Здесь — только «измерено»: цифры из действий, с размером выборки. Выводы делает strategy.ts (локально)
 * или ИИ-сервер; они хранятся отдельно как предположения (kind: 'hypothesis').
 * Никаких оценок способностей и психологических ярлыков — только наблюдаемое поведение в приложении.
 */

export interface LearningStats {
  sessionsStarted: number;
  sessionsFinished: number;
  /** Доля завершённых уроков (0–1), если начато хотя бы 3. */
  completion?: number;
  /** На каком типе блока чаще всего бросают урок. */
  dropBlock?: string;
  /** Средняя доля верных ответов в итоговых проверках (последние 10). */
  quizAccuracy?: number;
  quizCount: number;
  /** Доля верных догадок в «Сделай сам» до опыта. */
  predictAccuracy?: number;
  predictCount: number;
  /** Доля задач, решённых без подсказок. */
  problemsNoHint?: number;
  problemsCount: number;
  /** Среднее покрытие ключевых идей в своих объяснениях (0–1). */
  explainCoverage?: number;
  explainCount: number;
  /** Медиана секунд на блок по группам. */
  secondsPerGroup: Partial<Record<BlockGroup, number>>;
  /** Доля уроков, где открыта история «кто и когда». */
  historyRate?: number;
  /** Сколько раз понадобилось другое объяснение. */
  altShown: number;
  /** Какую длину урока человек выбирает чаще всего. */
  usualMode?: string;
  /** Когда обычно занимается. */
  timeOfDay?: 'утром' | 'днём' | 'вечером' | 'ночью';
}

export type BlockGroup = 'reading' | 'model' | 'practice' | 'check';

/** Группа блока: читать, модель/опыт, практика, проверка. */
export function blockGroup(type: string): BlockGroup {
  if (type === 'widget' || type === 'challenge') return 'model';
  if (type === 'problem' || type === 'task' || type === 'explain') return 'practice';
  if (type === 'check') return 'check';
  return 'reading';
}

const GROUP_LABEL: Record<BlockGroup, string> = {
  reading: 'текст и объяснения',
  model: 'модели и опыты',
  practice: 'задачи и свои ответы',
  check: 'вопросы по ходу',
};
const BLOCK_LABEL: Record<string, string> = {
  hook: 'загадке в начале',
  eight: 'блоке «Суть темы»',
  text: 'тексте',
  claim: 'утверждении',
  analogy: 'аналогии',
  widget: 'модели',
  challenge: '«Сделай сам»',
  check: 'вопросе по ходу',
  explain: 'объяснении своими словами',
  task: 'практическом задании',
  problem: 'задаче',
  connections: 'связях с другими темами',
  interpretations: 'интерпретациях',
};

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};
const pct = (x: number) => `${Math.round(x * 100)}%`;

export function learningStats(m: Memory): LearningStats {
  const sessions = m.learner.sessions;
  const finished = sessions.filter((s) => s.finished);
  // Незавершённой считаем попытку, к которой не возвращались больше 2 часов (иначе урок может быть ещё открыт).
  const stale = (iso: string) => Date.now() - new Date(iso).getTime() > 2 * 3600_000;
  // Урок, который потом всё-таки довели до конца (продолжили позже), брошенным не считается.
  const resumed = (s: (typeof sessions)[number]) => finished.some((f) => f.lessonId === s.lessonId && f.date >= s.date);
  const dropped = sessions.filter((s) => !s.finished && s.blocks.length > 0 && stale(s.updatedAt) && !resumed(s));
  const decided = finished.length + dropped.length;

  const dropCounts = new Map<string, number>();
  for (const s of dropped) {
    // Брошен на блоке, который шёл после последнего пройденного; известен только последний пройденный.
    const last = s.blocks[s.blocks.length - 1]?.type;
    if (last) dropCounts.set(last, (dropCounts.get(last) ?? 0) + 1);
  }
  const dropBlock = dropped.length >= 2 ? [...dropCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] : undefined;

  const attempts = Object.values(m.progress)
    .flatMap((p) => p.attempts)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-10);
  const quizAccuracy = attempts.length ? attempts.reduce((s, a) => s + (a.total ? a.correct / a.total : 0), 0) / attempts.length : undefined;

  const predictions = m.log.filter((l) => /^challenge:.+:(surprise|ok)$/.test(l.event));
  const predictOk = predictions.filter((l) => l.event.endsWith(':ok')).length;

  const problems = Object.values(m.progress).flatMap((p) => p.problems);
  const solvedNoHint = problems.filter((p) => p.correct && p.hintsUsed === 0).length;

  const explains = m.answers.filter((a) => a.kind === 'explanation' && a.keyIdeasTotal);
  const coverage = explains.length ? explains.reduce((s, a) => s + (a.keyIdeasCovered ?? 0) / (a.keyIdeasTotal || 1), 0) / explains.length : undefined;

  const byGroup = new Map<BlockGroup, number[]>();
  for (const s of sessions) for (const b of s.blocks) if (b.ms >= 2000) byGroup.set(blockGroup(b.type), [...(byGroup.get(blockGroup(b.type)) ?? []), b.ms / 1000]);
  const secondsPerGroup: LearningStats['secondsPerGroup'] = {};
  for (const [g, xs] of byGroup) if (xs.length >= 3) secondsPerGroup[g] = Math.round(median(xs));

  const withEight = sessions.filter((s) => s.blocks.some((b) => b.type === 'eight'));
  const historyRate = withEight.length >= 3 ? withEight.filter((s) => s.peeks.includes('history')).length / withEight.length : undefined;

  const modes = new Map<string, number>();
  for (const s of sessions) modes.set(s.mode, (modes.get(s.mode) ?? 0) + 1);
  const usualMode = sessions.length >= 3 ? [...modes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] : undefined;

  const hours = sessions.map((s) => new Date(s.date).getHours());
  const bucket = (h: number) => (h < 5 ? 'ночью' : h < 12 ? 'утром' : h < 18 ? 'днём' : 'вечером');
  const tod = new Map<string, number>();
  for (const h of hours) tod.set(bucket(h), (tod.get(bucket(h)) ?? 0) + 1);
  const topTod = sessions.length >= 4 ? [...tod.entries()].sort((a, b) => b[1] - a[1])[0] : undefined;

  return {
    sessionsStarted: sessions.length,
    sessionsFinished: finished.length,
    completion: decided >= 3 ? finished.length / decided : undefined,
    dropBlock,
    quizAccuracy,
    quizCount: attempts.length,
    predictAccuracy: predictions.length >= 3 ? predictOk / predictions.length : undefined,
    predictCount: predictions.length,
    problemsNoHint: problems.length >= 3 ? solvedNoHint / problems.length : undefined,
    problemsCount: problems.length,
    explainCoverage: explains.length >= 2 ? coverage : undefined,
    explainCount: explains.length,
    secondsPerGroup,
    historyRate,
    altShown: Object.values(m.progress).reduce((s, p) => s + p.altExplanationsShown, 0),
    usualMode,
    timeOfDay: topTod && topTod[1] / sessions.length >= 0.5 ? (topTod[0] as LearningStats['timeOfDay']) : undefined,
  };
}

const MODE_WORD: Record<string, string> = {
  quick: '5 минут',
  break: '10 минут',
  standard: '20 минут',
  deep: '60 минут',
};

/** «Измерено» — человекочитаемые записи из статистики. Пересчитываются, а не накапливаются. */
export function measuredNotes(st: LearningStats, now: Date = new Date()): PortraitNote[] {
  const at = now.toISOString();
  const n = (id: string, text: string, evidence: string): PortraitNote => ({
    id: `measured:${id}`,
    kind: 'measured',
    text,
    evidence,
    source: 'local',
    createdAt: at,
  });
  const out: PortraitNote[] = [];
  if (st.completion !== undefined)
    out.push(n('completion', `Доводишь урок до конца в ${pct(st.completion)} случаев.`, `${st.sessionsFinished} завершено из ${st.sessionsStarted} начатых`));
  if (st.dropBlock) out.push(n('drop', `Чаще всего урок прерывается после блока: ${BLOCK_LABEL[st.dropBlock] ?? st.dropBlock}.`, 'по незавершённым попыткам'));
  if (st.quizAccuracy !== undefined) out.push(n('quiz', `В итоговых проверках верно ${pct(st.quizAccuracy)} ответов.`, `последние ${st.quizCount} проверок`));
  if (st.predictAccuracy !== undefined) out.push(n('predict', `Догадка до опыта в «Сделай сам» верна в ${pct(st.predictAccuracy)} случаев.`, `${st.predictCount} догадок`));
  if (st.problemsNoHint !== undefined) out.push(n('problems', `Без подсказок решено ${pct(st.problemsNoHint)} задач.`, `${st.problemsCount} задач`));
  if (st.explainCoverage !== undefined)
    out.push(n('explain', `В своих объяснениях раскрываешь в среднем ${pct(st.explainCoverage)} ключевых идей.`, `${st.explainCount} объяснений, по твоей самооценке`));
  const groups = Object.entries(st.secondsPerGroup) as [BlockGroup, number][];
  if (groups.length >= 2) {
    const [top] = [...groups].sort((a, b) => b[1] - a[1]);
    out.push(
      n(
        'time',
        `Дольше всего задерживаешься на блоках: ${GROUP_LABEL[top[0]]} (около ${top[1]} с на блок).`,
        groups.map(([g, s]) => `${GROUP_LABEL[g]} — ${s} с`).join(', ') + '. Время не равно интересу: это только наблюдение',
      ),
    );
  }
  if (st.historyRate !== undefined) out.push(n('history', `Историю «кто и когда» открываешь в ${pct(st.historyRate)} уроков.`, 'необязательный блок'));
  if (st.altShown > 0) out.push(n('alt', `Другое объяснение понадобилось ${st.altShown} раз.`, 'после ошибок в проверке'));
  if (st.usualMode) out.push(n('mode', `Обычно выбираешь урок на ${MODE_WORD[st.usualMode] ?? st.usualMode}.`, `${st.sessionsStarted} попыток`));
  if (st.timeOfDay) out.push(n('tod', `Чаще всего занимаешься ${st.timeOfDay}.`, `${st.sessionsStarted} попыток`));
  return out;
}

/** Хватает ли данных, чтобы подстройка опиралась на поведение, а не только на слова. */
export function enoughData(st: LearningStats): boolean {
  return st.sessionsFinished >= 3;
}
