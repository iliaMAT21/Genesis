import { describe, it, expect } from 'vitest';
import { createEmptyMemory } from '../src/core/memory/defaults';
import { migrateMemory, exportMemory, parseImport } from '../src/core/memory/io';
import { mergeMemory } from '../src/core/sync/merge';
import type { Memory } from '../src/core/memory/schema';
import type { LessonBlock } from '../src/core/types';
import { startSession, recordBlockTime, finishSession, recordPeek, finishedSinceAdapt } from '../src/core/learner/sessions';
import { learningStats, measuredNotes } from '../src/core/learner/portrait';
import { LOCAL_INTAKE, recordIntakeAnswer, completeIntake, intakeDue } from '../src/core/learner/intake';
import {
  localStrategy,
  adaptLocally,
  adoptStrategy,
  arrangeBlocks,
  sanitizeStrategy,
  baseStrategy,
  setStrategyField,
  revertStrategy,
  rejectNote,
  portrait,
} from '../src/core/learner/strategy';
import { applyAiAdaptation, buildAdaptPayload } from '../src/core/ai/adapt';
import { buildTutorContext } from '../src/core/ai/context';
import { aiEndpoint } from '../src/core/ai/tutor';

const T0 = new Date('2026-12-01T10:00:00Z');
const at = (min: number) => new Date(T0.getTime() + min * 60_000);

function fresh(): Memory {
  const m = createEmptyMemory(T0);
  m.profile.onboarded = true;
  return m;
}

/** Урок: n блоков текста по textSec и модель по modelSec, завершён или брошен. */
function lesson(
  m: Memory,
  opts: {
    finished: boolean;
    textSec?: number;
    modelSec?: number;
    mode?: 'standard' | 'quick';
    start?: number;
    history?: boolean;
  },
) {
  const start = at(opts.start ?? 0);
  const id = startSession(m, 'gravity', opts.mode ?? 'standard', start);
  recordBlockTime(m, id, 'hook', 20_000, start);
  recordBlockTime(m, id, 'eight', (opts.textSec ?? 30) * 1000, start);
  if (opts.history) recordPeek(m, id, 'history', start);
  recordBlockTime(m, id, 'text', (opts.textSec ?? 30) * 1000, start);
  recordBlockTime(m, id, 'widget', (opts.modelSec ?? 30) * 1000, start);
  if (opts.finished) finishSession(m, id, { correct: 4, total: 5 }, start);
  else m.learner.sessions.find((s) => s.id === id)!.updatedAt = new Date(start.getTime() - 3 * 3600_000).toISOString();
}

function answerIntake(m: Memory, picks: Record<string, string>) {
  for (const q of LOCAL_INTAKE) {
    const o = q.options.find((x) => x.id === picks[q.id]);
    if (o) recordIntakeAnswer(m, q.text, o.text, T0);
  }
  completeIntake(m, 'local', T0);
}

describe('портрет ученика: наблюдение', () => {
  it('время на блоке ограничено 10 минутами, попытка урока завершается', () => {
    const m = fresh();
    const id = startSession(m, 'gravity', 'standard', T0);
    recordBlockTime(m, id, 'text', 60 * 60_000, T0);
    finishSession(m, id, { correct: 3, total: 5 }, T0);
    expect(m.learner.sessions[0].blocks[0].ms).toBe(10 * 60_000);
    expect(m.learner.sessions[0].finished).toBe(true);
    expect(finishedSinceAdapt(m)).toBe(1);
  });

  it('измеренное появляется только при достаточной выборке и с основанием', () => {
    const m = fresh();
    lesson(m, { finished: true });
    expect(measuredNotes(learningStats(m)).find((n) => n.id === 'measured:completion')).toBeUndefined();
    lesson(m, { finished: true, start: 30 });
    lesson(m, { finished: false, start: 60 });
    const notes = measuredNotes(learningStats(m));
    const completion = notes.find((n) => n.id === 'measured:completion')!;
    expect(completion.text).toMatch(/67%/);
    expect(completion.evidence).toMatch(/2 завершено из 3/);
    expect(notes.every((n) => n.kind === 'measured')).toBe(true);
  });
});

describe('подстройка подачи', () => {
  it('знакомство без ИИ: ответы задают порядок блоков, длину урока и стиль', () => {
    const m = fresh();
    expect(intakeDue(m)).toBe(true);
    answerIntake(m, { understood: 'hands', start: 'story', time: '10' });
    expect(intakeDue(m)).toBe(false);
    const { strategy } = localStrategy(m, T0);
    expect(strategy.source).toBe('local');
    expect(strategy.blockOrder).toBe('model-first');
    expect(strategy.defaultMode).toBe('break');
    expect(strategy.history).toBe('open');
    expect(strategy.styles).toContain('practical');
    expect(strategy.reasons.join(' ')).toMatch(/мало данных/);
  });

  it('по поведению: больше половины уроков брошено → урок короче, но не «съезжает» при повторных пересчётах', () => {
    const m = fresh();
    answerIntake(m, {});
    for (let i = 0; i < 3; i++) lesson(m, { finished: true, start: i * 10 });
    for (let i = 0; i < 4; i++) lesson(m, { finished: false, start: 100 + i * 10 });
    adaptLocally(m, T0);
    expect(m.learner.strategy!.defaultMode).toBe('break');
    expect(m.profile.preferredMode).toBe('break');
    expect(m.learner.notes.some((n) => n.kind === 'hypothesis' && n.id === 'local:shorter')).toBe(true);
    adaptLocally(m, at(1));
    adaptLocally(m, at(2));
    expect(m.learner.strategy!.defaultMode).toBe('break');
  });

  it('отклонённое предположение больше не используется', () => {
    const m = fresh();
    answerIntake(m, {});
    for (let i = 0; i < 3; i++) lesson(m, { finished: true, start: i * 10 });
    for (let i = 0; i < 4; i++) lesson(m, { finished: false, start: 100 + i * 10 });
    adaptLocally(m, T0);
    rejectNote(m, 'local:shorter');
    adaptLocally(m, at(1));
    expect(m.learner.strategy!.defaultMode).toBe('standard');
    expect(m.learner.notes.find((n) => n.id === 'local:shorter')?.rejected).toBe(true);
  });

  it('модели дольше текста → сначала опыт; история читается часто → открыта', () => {
    const m = fresh();
    answerIntake(m, {});
    for (let i = 0; i < 4; i++)
      lesson(m, {
        finished: true,
        textSec: 20,
        modelSec: 90,
        history: true,
        start: i * 10,
      });
    const { strategy, hypotheses } = localStrategy(m, T0);
    expect(strategy.blockOrder).toBe('model-first');
    expect(strategy.history).toBe('open');
    expect(hypotheses.map((h) => h.id)).toEqual(expect.arrayContaining(['local:model', 'local:history']));
    expect(hypotheses.find((h) => h.id === 'local:model')!.evidence).toMatch(/косвенный/);
  });

  it('свой выбор закрепляется; автоматика его не трогает; прежнюю подстройку можно вернуть', () => {
    const m = fresh();
    answerIntake(m, { time: '5' });
    adaptLocally(m, T0);
    expect(m.learner.strategy!.defaultMode).toBe('quick');
    setStrategyField(m, 'defaultMode', 'deep', at(1));
    expect(m.learner.locked).toContain('defaultMode');
    adaptLocally(m, at(2));
    expect(m.learner.strategy!.defaultMode).toBe('deep');
    expect(revertStrategy(m, at(3))).toBe(true);
    expect(m.learner.strategy!.defaultMode).toBe('deep');
  });

  it('проверка внешней подстройки: недопустимые значения заменяются, длина текста ограничена', () => {
    const fb = baseStrategy(fresh(), T0);
    const s = sanitizeStrategy(
      {
        defaultMode: 'forever',
        blockOrder: 'model-first',
        styles: ['visual', 'hack'],
        pace: 1,
        mentorNote: 'x'.repeat(5000),
        reasons: ['a', 2],
      },
      fb,
      'ai',
      T0,
    );
    expect(s.defaultMode).toBe(fb.defaultMode);
    expect(s.blockOrder).toBe('model-first');
    expect(s.styles).toEqual(['visual']);
    expect(s.pace).toBe('normal');
    expect(s.mentorNote.length).toBe(600);
    expect(s.reasons).toEqual(['a']);
  });
});

describe('подстройка через ИИ', () => {
  it('ответ ИИ проверяется, закреплённое и отклонённое не меняются', () => {
    const m = fresh();
    answerIntake(m, {});
    setStrategyField(m, 'pace', 'gentle', T0);
    m.learner.notes.push({
      id: 'ai:old',
      kind: 'hypothesis',
      text: 'Тебе нравятся истории',
      source: 'ai',
      createdAt: T0.toISOString(),
      rejected: true,
    });
    const msg = applyAiAdaptation(
      m,
      {
        strategy: {
          defaultMode: 'quick',
          blockOrder: 'explain-first',
          practice: 'more',
          history: 'open',
          pace: 'fast',
          extras: 'open',
          styles: ['formal'],
          textSize: 'keep',
          mentorNote: 'Коротко и строго.',
          summary: 'Коротко, строго, больше задач',
          reasons: ['Ты любишь определения.'],
        },
        hypotheses: [
          { text: 'Тебе нравятся истории', evidence: 'повтор' },
          {
            text: 'Точные формулировки помогают',
            evidence: 'ответы знакомства',
          },
        ],
        message: 'Сделал уроки короче.',
      },
      at(1),
    );
    const s = m.learner.strategy!;
    expect(msg).toBe('Сделал уроки короче.');
    expect(s.source).toBe('ai');
    expect(s.defaultMode).toBe('quick');
    expect(s.pace).toBe('gentle');
    expect(s.textSize).toBeUndefined();
    expect(m.learner.notes.filter((n) => n.text === 'Тебе нравятся истории')).toHaveLength(1);
    expect(m.learner.notes.some((n) => n.text === 'Точные формулировки помогают' && n.source === 'ai')).toBe(true);
  });

  it('в запрос к ИИ не уходят имя, переписка и тексты ответов на уроках', () => {
    const m = fresh();
    m.consent.storeName = true;
    m.profile.name = 'Секретное Имя';
    m.chat.push({
      id: 'c1',
      role: 'user',
      text: 'личная переписка',
      date: T0.toISOString(),
    });
    m.answers.push({
      id: 'a1',
      date: T0.toISOString(),
      lessonId: 'gravity',
      kind: 'explanation',
      prompt: 'p',
      text: 'мой ответ на уроке',
    });
    answerIntake(m, { understood: 'read' });
    lesson(m, { finished: true });
    const json = JSON.stringify(buildAdaptPayload(m, T0));
    expect(json).not.toMatch(/Секретное Имя|личная переписка|мой ответ на уроке/);
    expect(json).toMatch(/Прочитал и долго обдумывал/);
  });

  it('наставник получает портрет: подстройку, измеренное, отклонённое', () => {
    const m = fresh();
    answerIntake(m, { understood: 'hands' });
    adaptLocally(m, T0);
    m.learner.notes.push({
      id: 'ai:x',
      kind: 'hypothesis',
      text: 'Не про меня',
      source: 'ai',
      createdAt: T0.toISOString(),
      rejected: true,
    });
    const ctx = buildTutorContext(m, undefined, T0);
    expect(ctx.learning?.strategy?.mentorNote).toMatch(/практике/);
    expect(ctx.learning?.rejected).toEqual(['Не про меня']);
  });

  it('аккаунт даёт доступ к ИИ без отдельного пароля', () => {
    const m = fresh();
    expect(aiEndpoint(m.settings).url).toBe('');
    m.settings.account = {
      server: 'https://srv.example/',
      login: 'ilya',
      token: 'gs_abc',
      rev: 0,
    };
    expect(aiEndpoint(m.settings)).toEqual({
      url: 'https://srv.example',
      token: 'gs_abc',
    });
    m.settings.aiAccessToken = 'owner';
    expect(aiEndpoint(m.settings).token).toBe('owner');
  });
});

describe('подача внутри урока', () => {
  const blocks: LessonBlock[] = [
    { type: 'hook', level: 'core', title: 'h', text: 't' },
    { type: 'eight', level: 'core', answers: { what: 'w' } },
    { type: 'text', level: 'core', paragraphs: ['p'] },
    { type: 'widget', level: 'standard', widget: 'coins', caption: 'c' },
    {
      type: 'check',
      level: 'core',
      question: { id: 'q', prompt: 'p', options: [], correct: 0 },
    },
    {
      type: 'problem',
      level: 'deep',
      id: 'p1',
      title: 'p',
      prompt: 'p',
      answer: 1,
      tolerance: 0,
      hints: [],
      solution: 's',
    },
    { type: 'interpretations', level: 'deep', question: 'q', views: [] },
  ];
  const s = (over: Partial<ReturnType<typeof baseStrategy>>) => ({
    ...baseStrategy(fresh(), T0),
    ...over,
  });

  it('по умолчанию — как в уроке', () => {
    expect(arrangeBlocks(blocks, 'standard').map((b) => b.type)).toEqual(['hook', 'eight', 'text', 'widget', 'check']);
  });
  it('сначала опыт: модель сразу после загадки, ничего не теряется', () => {
    expect(arrangeBlocks(blocks, 'standard', s({ blockOrder: 'model-first' })).map((b) => b.type)).toEqual(['hook', 'widget', 'eight', 'text', 'check']);
  });
  it('сначала объяснение: модель после первого текста', () => {
    const early: LessonBlock[] = [blocks[0], blocks[3], blocks[1], blocks[2], blocks[4]];
    expect(arrangeBlocks(early, 'standard', s({ blockOrder: 'explain-first' })).map((b) => b.type)).toEqual(['hook', 'eight', 'text', 'widget', 'check']);
  });
  it('больше практики: задачи из глубокого уровня добавляются, остальное глубокое — нет', () => {
    expect(arrangeBlocks(blocks, 'standard', s({ practice: 'more' })).map((b) => b.type)).toEqual(['hook', 'eight', 'text', 'widget', 'check', 'problem']);
  });
});

describe('сохранность портрета', () => {
  it('память старой схемы получает пустой портрет', () => {
    const old = createEmptyMemory(T0) as unknown as Record<string, unknown>;
    delete old.learner;
    old.schemaVersion = 3;
    const m = migrateMemory(old);
    expect(m.learner).toEqual({
      sessions: [],
      intake: [],
      notes: [],
      strategyHistory: [],
      locked: [],
    });
  });

  it('портрет переживает резервную копию; токен аккаунта в копию не попадает', () => {
    const m = fresh();
    answerIntake(m, { understood: 'hands' });
    adaptLocally(m, T0);
    m.settings.account = {
      server: 'https://s',
      login: 'ilya',
      token: 'gs_secret',
      rev: 2,
    };
    const text = JSON.stringify(exportMemory(m));
    expect(text).not.toMatch(/gs_secret/);
    const back = parseImport(text);
    expect(back.learner.strategy?.blockOrder).toBe('model-first');
    expect(back.learner.intake).toHaveLength(1);
  });

  it('объединение устройств: попытки уроков складываются, отклонение побеждает, подстройка — свежее', () => {
    const a = fresh();
    const b = fresh();
    lesson(a, { finished: true });
    lesson(b, { finished: true, start: 5 });
    adoptStrategy(
      a,
      { ...baseStrategy(a, T0), defaultMode: 'quick' },
      [
        {
          id: 'local:x',
          kind: 'hypothesis',
          text: 'x',
          source: 'local',
          createdAt: T0.toISOString(),
        },
      ],
      T0,
    );
    b.learner.notes.push({
      id: 'local:x',
      kind: 'hypothesis',
      text: 'x',
      source: 'local',
      createdAt: T0.toISOString(),
      rejected: true,
    });
    adoptStrategy(b, { ...baseStrategy(b, at(5)), defaultMode: 'deep' }, [], at(5));
    b.learner.notes.push({
      id: 'local:x',
      kind: 'hypothesis',
      text: 'x',
      source: 'local',
      createdAt: T0.toISOString(),
      rejected: true,
    });
    const m = mergeMemory(a, b);
    expect(m.learner.sessions).toHaveLength(2);
    expect(m.learner.notes.find((n) => n.id === 'local:x')?.rejected).toBe(true);
    expect(m.learner.strategy?.defaultMode).toBe('deep');
    expect(portrait(m).hypotheses.length).toBe(1);
  });
});

describe('портрет: продолженный урок', () => {
  it('урок, начатый и законченный позже, не считается брошенным', () => {
    const m = fresh();
    lesson(m, { finished: false, start: 0 });
    lesson(m, { finished: true, start: 300 });
    lesson(m, { finished: true, start: 400 });
    lesson(m, { finished: true, start: 500 });
    expect(learningStats(m).completion).toBe(1);
  });
});
