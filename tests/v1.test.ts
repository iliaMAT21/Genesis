import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { openDB } from 'idb';
import { TOPICS, ALL_LESSONS, findPrerequisiteCycle, validatePack, validateLesson, removePack, TOPIC_BY_ID, LESSON_BY_ID, type ContentPack } from '../src/content/registry';
import { installPackFromJson, rollbackPack, deletePack } from '../src/content/packs';
import { createEmptyMemory } from '../src/core/memory/defaults';
import { exportMemory, parseImport, ImportError, migrateMemory, checksumOf } from '../src/core/memory/io';
import { loadMemory, saveMemory, listBackups, weeklySnapshot, __resetDbConnection, readOnlyReason } from '../src/core/memory/db';
import * as db from '../src/core/memory/db';
import { MEMORY_SCHEMA_VERSION } from '../src/core/memory/schema';
import { understandingLevel } from '../src/core/learning/mastery';
import { recordQuiz, recordAnswer, recordProblem, recordProjectCheck, ensureProgress } from '../src/core/learning/engine';
import { buildDiagnostic, recordDiagnostic, spread, DIAGNOSTIC_CHOICES, DIAGNOSTIC_PROBLEMS } from '../src/core/learning/diagnostic';
import { initialPlan, PROGRAM_VERSION } from '../src/content/program';
import { backupReminderDue } from '../src/ui/share';

const T0 = new Date('2026-12-09T10:00:00Z');
const days = (n: number) => new Date(T0.getTime() + n * 86_400_000);

/* ───────── Граф знаний ───────── */
describe('граф знаний', () => {
  it('без циклов, все предпосылки и связи существуют, у тем есть цели', () => {
    expect(findPrerequisiteCycle(TOPICS)).toBeNull();
    for (const t of TOPICS) {
      for (const p of t.prerequisites) expect(TOPIC_BY_ID[p], `${t.id} → ${p}`).toBeDefined();
      for (const r of t.related) expect(TOPIC_BY_ID[r], `${t.id} ~ ${r}`).toBeDefined();
      expect(t.goals.length, t.id).toBeGreaterThan(0);
      expect(t.contentVersion).toBeGreaterThanOrEqual(1);
      expect(['draft', 'unverified', 'verified', 'needs-fix']).toContain(t.status);
      if (t.lessonId) expect(LESSON_BY_ID[t.lessonId], t.id).toBeDefined();
    }
    expect(TOPICS.length).toBeGreaterThanOrEqual(59);
  });

  it('находит цикл в предпосылках', () => {
    const cycle = findPrerequisiteCycle([
      { id: 'a.x', prerequisites: ['a.z'] },
      { id: 'a.y', prerequisites: ['a.x'] },
      { id: 'a.z', prerequisites: ['a.y'] },
    ]);
    expect(cycle).not.toBeNull();
    expect(cycle!.length).toBeGreaterThanOrEqual(3);
  });

  it('все встроенные уроки проходят ту же проверку, что и пакеты', () => {
    const known = new Set(TOPICS.map((t) => t.id));
    const used = new Set<string>();
    for (const l of ALL_LESSONS) expect(validateLesson(l, known, used), l.id).toEqual([]);
  });

  it('у новых уроков программы есть задачи с числовым ответом и эталонное объяснение', () => {
    for (const id of ['measure', 'geometry', 'growth', 'functions', 'motion', 'energy', 'gravity', 'light', 'solar', 'stars', 'probability', 'mechanisms', 'algorithms', 'binary', 'systems']) {
      const l = LESSON_BY_ID[id];
      expect(l, id).toBeDefined();
      const problems = l.blocks.filter((b) => b.type === 'problem');
      expect(problems.length, id).toBeGreaterThanOrEqual(2);
      for (const p of problems) if (p.type === 'problem') expect(p.hints.length, p.id).toBeGreaterThan(0);
      const ex = l.blocks.find((b) => b.type === 'explain');
      expect(ex && ex.type === 'explain' && ex.reference, id).toBeTruthy();
      expect(l.status).toBe('unverified');
    }
  });
});

/* ───────── Пакеты знаний ───────── */
const pack = (version: number, title = 'Тестовая тема'): ContentPack => ({
  format: 'genesis-content',
  formatVersion: 1,
  id: 'test-pack',
  title: 'Тестовый пакет',
  version,
  topics: [{ id: 'math.test-topic', discipline: 'math', title, summary: 'Проверка', difficulty: 1, prerequisites: ['math.what'] }],
});

describe('пакеты знаний', () => {
  // Снять пакет из глобального реестра, чтобы тесты не влияли друг на друга.
  afterEach(() => removePack('test-pack'));

  it('отклоняет неверный пакет: id core, неизвестная предпосылка, цикл', () => {
    expect(validatePack({ ...pack(1), id: 'core' }).join(' ')).toMatch(/зарезервирован/);
    expect(validatePack({ ...pack(1), topics: [{ ...pack(1).topics![0], prerequisites: ['math.nope'] }] }).join(' ')).toMatch(/неизвестная предпосылка/);
    const cyclic = { ...pack(1), topics: [
      { id: 'math.c1', discipline: 'math', title: 'a', summary: 'a', difficulty: 1, prerequisites: ['math.c2'] },
      { id: 'math.c2', discipline: 'math', title: 'b', summary: 'b', difficulty: 1, prerequisites: ['math.c1'] },
    ] } as ContentPack;
    expect(validatePack(cyclic).join(' ')).toMatch(/Цикл/);
    expect(validatePack(pack(1))).toEqual([]);
  });

  it('устанавливает, обновляет с историей, откатывает и удаляет без потери прогресса', () => {
    const m = createEmptyMemory(T0);
    expect(installPackFromJson(m, JSON.stringify(pack(1, 'Версия 1')), T0).errors).toEqual([]);
    expect(TOPIC_BY_ID['math.test-topic'].title).toBe('Версия 1');
    installPackFromJson(m, JSON.stringify(pack(2, 'Версия 2')), days(1));
    expect(TOPIC_BY_ID['math.test-topic'].title).toBe('Версия 2');
    expect(m.contentPacks[0].history).toHaveLength(1);
    ensureProgress(m, 'math.test-topic').explanations = 1;
    expect(rollbackPack(m, 'test-pack', days(2))).toBe(true);
    expect(TOPIC_BY_ID['math.test-topic'].title).toBe('Версия 1');
    expect(m.contentPacks[0].version).toBe(1);
    deletePack(m, 'test-pack', days(3));
    expect(TOPIC_BY_ID['math.test-topic']).toBeUndefined();
    expect(m.progress['math.test-topic'].explanations).toBe(1);
    expect(m.planHistory.at(-1)?.description).toMatch(/прогресс/);
  });

  it('битый JSON не устанавливается', () => {
    const m = createEmptyMemory(T0);
    expect(installPackFromJson(m, '{не json', T0).errors[0]).toMatch(/JSON/);
    expect(m.contentPacks).toHaveLength(0);
  });
});

/* ───────── Резервные копии и миграции ───────── */
describe('сохранность данных', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    __resetDbConnection();
  });

  it('экспорт содержит версию формата и контрольную сумму; изменённый файл не импортируется', () => {
    const m = createEmptyMemory(T0);
    m.profile.onboarded = true;
    const exp = exportMemory(m);
    expect(exp.backupFormat).toBe(1);
    expect(exp.checksum).toBe(checksumOf(exp.memory));
    expect(parseImport(JSON.stringify(exp)).profile.onboarded).toBe(true);
    const tampered = { ...exp, memory: { ...exp.memory, profile: { ...exp.memory.profile, onboarded: false } } };
    expect(() => parseImport(JSON.stringify(tampered))).toThrow(ImportError);
  });

  it('миграция v1 → v2: старый план заменяется новой программой, новые поля заполняются', () => {
    const v1 = JSON.parse(JSON.stringify(createEmptyMemory(T0)));
    v1.schemaVersion = 1;
    v1.settings.voiceRate = 1.2;
    v1.plan = v1.plan.map((d: { id?: string }) => ({ ...d, id: undefined }));
    delete v1.planDone;
    delete v1.programVersion;
    delete v1.diagnostics;
    v1.progress['math.what'] = { topicId: 'math.what', attempts: [{ date: T0.toISOString(), score: 1, mode: 'standard', total: 5 }], explanations: 1, tasksDone: 0, deepDone: false, altExplanationsShown: 0, srs: { due: T0.toISOString(), interval: 1, ease: 2.5, reps: 0 } };
    const m = migrateMemory(v1);
    expect(m.schemaVersion).toBe(MEMORY_SCHEMA_VERSION);
    expect(m.programVersion).toBe(PROGRAM_VERSION);
    expect(m.plan.every((d) => d.id)).toBe(true);
    expect(m.planDone).toEqual({});
    expect(m.diagnostics).toEqual([]);
    expect('voiceRate' in m.settings).toBe(false);
    // Прогресс не теряется.
    expect(m.progress['math.what'].explanations).toBe(1);
    expect(m.progress['math.what'].problems).toEqual([]);
    expect(m.progress['math.what'].synthesis).toEqual([]);
  });

  it('при загрузке старой схемы сначала делается копия исходного документа', async () => {
    const d = await openDB('genesis', 1, { upgrade(x) { x.createObjectStore('memory'); x.createObjectStore('backups', { autoIncrement: true }); } });
    const v1 = JSON.parse(JSON.stringify(createEmptyMemory(T0)));
    v1.schemaVersion = 1;
    v1.questions = [{ id: 'q', text: 'старый вопрос', askedAt: '', status: 'open' }];
    await d.put('memory', v1, 'main');
    d.close();
    const m = await loadMemory();
    expect(m.schemaVersion).toBe(MEMORY_SCHEMA_VERSION);
    expect(m.questions[0].text).toBe('старый вопрос');
    const list = await listBackups();
    expect(list[0].reason).toMatch(/Перед обновлением схемы 1 → 3/);
  });

  it('данные новее приложения не перезаписываются (режим только чтения)', async () => {
    const d = await openDB('genesis', 1, { upgrade(x) { x.createObjectStore('memory'); x.createObjectStore('backups', { autoIncrement: true }); } });
    const future = JSON.parse(JSON.stringify(createEmptyMemory(T0)));
    future.schemaVersion = MEMORY_SCHEMA_VERSION + 1;
    future.futureField = 'важное';
    await d.put('memory', future, 'main');
    d.close();
    const m = await loadMemory();
    expect(db.readOnlyReason).toMatch(/более новой версией/);
    m.profile.onboarded = true;
    await saveMemory(m);
    __resetDbConnection();
    const d2 = await openDB('genesis', 1);
    const raw = await d2.get('memory', 'main');
    expect(raw.futureField).toBe('важное');
    expect(raw.schemaVersion).toBe(MEMORY_SCHEMA_VERSION + 1);
    d2.close();
    expect(readOnlyReason).toBeNull();
  });

  it('еженедельный снимок: не чаще раза в 7 дней и только при наличии прогресса', async () => {
    const m = await loadMemory();
    expect(await weeklySnapshot(m, T0)).toBe(false);
    ensureProgress(m, 'math.what');
    expect(await weeklySnapshot(m, T0)).toBe(true);
    expect(await weeklySnapshot(m, days(3))).toBe(false);
    expect(await weeklySnapshot(m, days(8))).toBe(true);
  });

  it('напоминание о копии: при прогрессе без копии или если копии больше недели', () => {
    expect(backupReminderDue(undefined, false, T0)).toBe(false);
    expect(backupReminderDue(undefined, true, T0)).toBe(true);
    expect(backupReminderDue(days(-3).toISOString(), true, T0)).toBe(false);
    expect(backupReminderDue(days(-8).toISOString(), true, T0)).toBe(true);
  });
});

/* ───────── Пять уровней понимания ───────── */
describe('пять уровней понимания', () => {
  const correct = (id: string) => LESSON_BY_ID[id].quiz.map((q) => ({ questionId: q.id, chosen: q.correct }));

  it('уровни растут только по доказательствам', () => {
    const m = createEmptyMemory(T0);
    expect(understandingLevel(m.progress['physics.motion']).level).toBe(0);
    // Прочтение без проверки — только «Знакомство».
    ensureProgress(m, 'physics.motion').startedAt = T0.toISOString();
    expect(understandingLevel(m.progress['physics.motion']).level).toBe(1);
    // Тест ≥ 80% без объяснения — всё ещё 1: свободный текст и тест нужны вместе.
    recordQuiz(m, 'motion', 'standard', correct('motion'), T0);
    expect(understandingLevel(m.progress['physics.motion']).level).toBe(1);
    recordAnswer(m, { lessonId: 'motion', kind: 'explanation', prompt: 'p', text: 'Сила меняет скорость тела, а без силы тело сохраняет скорость по инерции.', keyIdeasCovered: 3, keyIdeasTotal: 3 }, T0);
    expect(understandingLevel(m.progress['physics.motion']).level).toBe(2);
    recordProblem(m, 'physics.motion', 'mo-p1', true, 0, T0);
    expect(understandingLevel(m.progress['physics.motion']).level).toBe(3);
    recordQuiz(m, 'motion', 'quick', correct('motion').slice(0, 3), days(8));
    expect(understandingLevel(m.progress['physics.motion']).level).toBe(4);
    const project = m.plan.find((d) => d.kind === 'project' && d.topicIds.includes('physics.motion'))!;
    recordProjectCheck(m, project.id, true, days(9));
    const r = understandingLevel(m.progress['physics.motion']);
    expect(r.level).toBe(5);
    expect(r.evidence.length).toBeGreaterThanOrEqual(4);
  });

  it('подсмотренное решение задачи не поднимает уровень', () => {
    const m = createEmptyMemory(T0);
    recordQuiz(m, 'motion', 'standard', correct('motion'), T0);
    recordAnswer(m, { lessonId: 'motion', kind: 'explanation', prompt: 'p', text: 'Сила меняет скорость тела, а без силы тело сохраняет скорость по инерции.', keyIdeasCovered: 3, keyIdeasTotal: 3 }, T0);
    recordProblem(m, 'physics.motion', 'mo-p1', false, 2, T0);
    expect(understandingLevel(m.progress['physics.motion']).level).toBe(2);
  });
});

/* ───────── Итоговая диагностика ───────── */
describe('итоговая диагностика', () => {
  it('детерминированный набор: вопросы по урокам программы и задачи с числом', () => {
    const plan = initialPlan();
    const a = buildDiagnostic(plan);
    const b = buildDiagnostic(plan);
    expect(a.map((x) => (x.kind === 'choice' ? x.question.id : x.problem.id))).toEqual(b.map((x) => (x.kind === 'choice' ? x.question.id : x.problem.id)));
    expect(a.filter((x) => x.kind === 'choice')).toHaveLength(DIAGNOSTIC_CHOICES);
    expect(a.filter((x) => x.kind === 'problem')).toHaveLength(DIAGNOSTIC_PROBLEMS);
    expect(new Set(a.map((x) => x.topicId)).size).toBeGreaterThanOrEqual(10);
  });

  it('результат сохраняется, слабые темы перечислены, освоение тем не меняется', () => {
    const m = createEmptyMemory(T0);
    recordDiagnostic(m, [{ topicId: 'math.what', correct: true }, { topicId: 'physics.motion', correct: false }], T0);
    expect(m.diagnostics[0]).toMatchObject({ score: 1, total: 2, weakTopics: ['physics.motion'] });
    expect(m.progress['physics.motion']).toBeUndefined();
  });

  it('spread берёт элементы равномерно', () => {
    expect(spread([1, 2, 3, 4, 5, 6], 3)).toEqual([1, 3, 5]);
    expect(spread([1, 2], 5)).toEqual([1, 2]);
  });
});
