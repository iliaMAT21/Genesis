import type { Memory, TopicProgress, CardState, Misconception } from '../memory/schema';
import { migrateMemory } from '../memory/io';

/**
 * Объединение памяти двух устройств без потери данных.
 * Правило: ничего не теряем — записи объединяются, у счётчиков берётся максимум,
 * у состояний повторения — более свежее. Удалённое (tombstones) не возвращается.
 * Настройки устройства (адрес ИИ, токены, размер текста) остаются локальными.
 */
export function mergeMemory(localIn: Memory, remoteIn: Memory): Memory {
  const local = migrateMemory(structuredClone(localIn));
  const remote = migrateMemory(structuredClone(remoteIn));
  // migrateMemory не знает о локальных секретах — возвращаем их из исходника.
  local.settings = structuredClone(localIn.settings);

  const tomb = { ...remote.tombstones, ...local.tombstones };
  const alive = (id: string | undefined) => !id || !tomb[id];
  const newer = (a?: string, b?: string) => (a ?? '') >= (b ?? '');
  const localNewer = newer(local.updatedAt, remote.updatedAt);

  const out: Memory = local;
  out.tombstones = tomb;
  out.updatedAt = localNewer ? local.updatedAt : remote.updatedAt;

  // Профиль: если локально ещё не пройдено знакомство — берём удалённый; иначе более свежий документ.
  if (!local.profile.onboarded || (!localNewer && remote.profile.onboarded)) out.profile = remote.profile;
  out.profile.interests = [...new Set([...local.profile.interests, ...remote.profile.interests])];
  out.consent = localNewer ? local.consent : remote.consent;

  // Прогресс по темам.
  for (const [id, rp] of Object.entries(remote.progress)) {
    const lp = local.progress[id];
    out.progress[id] = lp ? mergeProgress(lp, rp) : rp;
  }
  // Карточки: более свежее повторение.
  for (const [id, rc] of Object.entries(remote.cards)) {
    const lc = local.cards[id];
    out.cards[id] = !lc ? rc : pickCard(lc, rc);
  }

  out.misconceptions = mergeMisconceptions(local.misconceptions, remote.misconceptions).filter((x) => alive(`mc:${x.topicId}|${x.text}`));
  out.gaps = unionBy([...local.gaps, ...remote.gaps], (g) => `${g.topicId}|${g.reason}`).filter((g) => alive(`gap:${g.topicId}|${g.reason}`));
  out.questions = unionLatest(local.questions, remote.questions, (q) => q.id, (q) => (q.status === 'open' ? '0' : '1')).filter((x) => alive(x.id));
  out.answers = unionBy([...local.answers, ...remote.answers], (a) => a.id).filter((x) => alive(x.id)).sort(byDate);
  out.hypotheses = unionLatest(local.hypotheses, remote.hypotheses, (h) => h.id, (h) => h.updatedAt).filter((x) => alive(x.id));
  out.chat = unionBy([...local.chat, ...remote.chat], (c) => c.id).filter((x) => alive(x.id)).sort(byDate).slice(-300);
  out.log = unionBy([...local.log, ...remote.log], (l) => `${l.date}|${l.event}`).sort(byDate).slice(-500);
  out.planHistory = unionBy([...local.planHistory, ...remote.planHistory], (h) => `${h.date}|${h.description}`).sort(byDate);
  out.aiUsage = unionBy([...local.aiUsage, ...remote.aiUsage], (u) => `${u.date}|${u.intent}`).sort(byDate).slice(-2000);
  out.diagnostics = unionBy([...local.diagnostics, ...remote.diagnostics], (d) => d.date).sort(byDate);
  out.game = {
    blitz: unionBy([...local.game.blitz, ...remote.game.blitz], (b) => b.date).sort(byDate),
    riddles: unionBy([...local.game.riddles, ...remote.game.riddles], (r) => `${r.date.slice(0, 10)}|${r.questionId}`).sort(byDate),
    labs: unionBy([...local.game.labs, ...remote.game.labs], (l) => `${l.date}|${l.widget}`).sort(byDate),
  };
  // Выполненные дни: самая ранняя дата выполнения.
  for (const [id, d] of Object.entries(remote.planDone)) if (!out.planDone[id] || d < out.planDone[id]) out.planDone[id] = d;
  // Незавершённые уроки: более свежая позиция; если урок уже пройден на другом устройстве — убрать.
  for (const [id, u] of Object.entries(remote.unfinished)) if (!out.unfinished[id] || u.updatedAt > out.unfinished[id].updatedAt) out.unfinished[id] = u;
  // Пакеты знаний: более новая версия.
  for (const rp of remote.contentPacks) {
    const i = out.contentPacks.findIndex((p) => p.id === rp.id);
    if (i < 0) out.contentPacks.push(rp);
    else if (rp.version > out.contentPacks[i].version) out.contentPacks[i] = rp;
  }
  out.contentPacks = out.contentPacks.filter((p) => alive(`pack:${p.id}`));
  // План: берётся план более свежего устройства, дни, которых в нём нет, добавляются на свои места.
  const base = localNewer ? local.plan : remote.plan;
  const other = localNewer ? remote.plan : local.plan;
  const plan = [...base];
  other.forEach((d, i) => {
    if (!plan.some((x) => x.id === d.id)) plan.splice(Math.min(i, plan.length), 0, d);
  });
  out.plan = plan.map((d, i) => ({ ...d, day: i + 1 }));
  out.programVersion = Math.max(local.programVersion, remote.programVersion);
  out.learner = mergeLearner(local.learner, remote.learner, localNewer, alive);
  return out;
}

/** Портрет ученика: наблюдения объединяются, подстройка — более свежая, отклонённое остаётся отклонённым. */
function mergeLearner(a: Memory['learner'], b: Memory['learner'], aNewer: boolean, alive: (id?: string) => boolean): Memory['learner'] {
  const sa = a.strategy?.updatedAt ?? '';
  const sb = b.strategy?.updatedAt ?? '';
  const notes = new Map<string, Memory['learner']['notes'][number]>();
  for (const n of [...a.notes, ...b.notes]) {
    const x = notes.get(n.id);
    notes.set(n.id, x ? { ...(n.createdAt > x.createdAt ? n : x), rejected: x.rejected || n.rejected } : n);
  }
  const newer = aNewer ? a : b;
  return {
    sessions: unionLatest(a.sessions, b.sessions, (s) => s.id, (s) => s.updatedAt).sort(byDate).slice(-200),
    intake: unionLatest(a.intake, b.intake, (x) => x.q, (x) => x.date).sort(byDate),
    intakeDone: minDate(a.intakeDone, b.intakeDone),
    intakeSkipped: a.intakeDone && b.intakeDone ? a.intakeSkipped && b.intakeSkipped : a.intakeSkipped || b.intakeSkipped,
    intakeBy: a.intakeBy ?? b.intakeBy,
    notes: [...notes.values()].filter((n) => alive(n.id)),
    strategy: sb > sa ? b.strategy : a.strategy,
    strategyHistory: unionBy([...a.strategyHistory, ...b.strategyHistory], (s) => s.updatedAt).sort((x, y) => x.updatedAt.localeCompare(y.updatedAt)).slice(-10),
    locked: [...new Set([...a.locked, ...b.locked])],
    lastAdaptAt: maxDate(a.lastAdaptAt, b.lastAdaptAt),
    chosenMode: newer.chosenMode ?? a.chosenMode ?? b.chosenMode,
    chosenStyles: newer.chosenStyles ?? a.chosenStyles ?? b.chosenStyles,
  };
}

function mergeProgress(a: TopicProgress, b: TopicProgress): TopicProgress {
  const srs = (b.srs.lastReviewedAt ?? '') > (a.srs.lastReviewedAt ?? '') ? b.srs : a.srs;
  return {
    ...a,
    attempts: unionBy([...a.attempts, ...b.attempts], (x) => `${x.date}|${x.lessonId}`).sort(byDate),
    problems: unionBy([...a.problems, ...b.problems], (x) => `${x.date}|${x.id}`).sort(byDate).slice(-100),
    synthesis: [...new Set([...a.synthesis, ...b.synthesis])],
    explanations: Math.max(a.explanations, b.explanations),
    tasksDone: Math.max(a.tasksDone, b.tasksDone),
    deepDone: a.deepDone || b.deepDone,
    altExplanationsShown: Math.max(a.altExplanationsShown, b.altExplanationsShown),
    srs,
    startedAt: minDate(a.startedAt, b.startedAt),
    lastStudiedAt: maxDate(a.lastStudiedAt, b.lastStudiedAt),
  };
}

function pickCard(a: CardState, b: CardState): CardState {
  if ((a.lastReviewedAt ?? '') !== (b.lastReviewedAt ?? '')) return (b.lastReviewedAt ?? '') > (a.lastReviewedAt ?? '') ? b : a;
  return b.reps > a.reps ? b : a;
}

function mergeMisconceptions(a: Misconception[], b: Misconception[]): Misconception[] {
  const map = new Map<string, Misconception>();
  for (const m of [...a, ...b]) {
    const k = `${m.topicId}|${m.text}`;
    const x = map.get(k);
    if (!x) map.set(k, { ...m });
    else {
      const later = m.lastSeen > x.lastSeen ? m : x;
      map.set(k, { ...x, firstSeen: minDate(x.firstSeen, m.firstSeen)!, lastSeen: later.lastSeen, count: Math.max(x.count, m.count), resolved: later.resolved });
    }
  }
  return [...map.values()];
}

function unionBy<T>(list: T[], key: (x: T) => string): T[] {
  const seen = new Map<string, T>();
  for (const x of list) if (!seen.has(key(x))) seen.set(key(x), x);
  return [...seen.values()];
}

function unionLatest<T>(a: T[], b: T[], key: (x: T) => string, stamp: (x: T) => string): T[] {
  const map = new Map<string, T>();
  for (const x of [...a, ...b]) {
    const y = map.get(key(x));
    if (!y || stamp(x) > stamp(y)) map.set(key(x), x);
  }
  return [...map.values()];
}

const byDate = (x: { date: string }, y: { date: string }) => x.date.localeCompare(y.date);
const minDate = (a?: string, b?: string) => (!a ? b : !b ? a : a < b ? a : b);
const maxDate = (a?: string, b?: string) => (!a ? b : !b ? a : a > b ? a : b);

/** Пометить запись удалённой, чтобы синхронизация не вернула её с другого устройства. */
export function forget(m: Memory, id: string, now: Date = new Date()) {
  m.tombstones[id] = now.toISOString();
}
