import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { coinStats, leverForce, LEVER, BIT_VALUES } from '../src/features/lab/widgets/handsOn';
import { ChallengeView } from '../src/features/lesson/ChallengeView';
import { WIDGETS } from '../src/features/lab/widgets';
import { ALL_LESSONS as LESSONS } from '../src/content/lessons';
import { createEmptyMemory } from '../src/core/memory/defaults';
import { recordChallenge } from '../src/core/learning/engine';
import { masteryState } from '../src/core/learning/mastery';
import type { LessonBlock } from '../src/core/types';

type Challenge = Extract<LessonBlock, { type: 'challenge' }>;
const challenges = LESSONS.flatMap((l) => l.blocks.filter((b): b is Challenge => b.type === 'challenge').map((b) => ({ lesson: l, b })));

beforeEach(() => cleanup());

describe('«Сделай сам» в уроках', () => {
  it('есть в нескольких уроках, виджеты существуют, id уникальны', () => {
    expect(challenges.length).toBeGreaterThanOrEqual(9);
    const ids = new Set<string>();
    for (const { b } of challenges) {
      expect(WIDGETS[b.widget], b.id).toBeTruthy();
      expect(ids.has(b.id)).toBe(false);
      ids.add(b.id);
      if (b.predict) expect(b.predict.options[b.predict.correct]).toBeTruthy();
    }
  });

  it('слово «игра» в заданиях не звучит', () => {
    for (const { b } of challenges) expect(JSON.stringify(b).toLowerCase()).not.toMatch(/(^|[^а-яё])(игра|игры|игру|игре|игрой|игров[а-яё]*)([^а-яё]|$)/);
  });

  it('сначала догадка, потом модель; цель открывает объяснение', () => {
    const b = challenges.find((c) => c.b.widget === 'bits')!.b;
    let done: number | undefined | 'no' = 'no';
    render(<ChallengeView block={b} onDone={(p) => (done = p)} />);
    // Модели ещё нет — сначала догадка.
    expect(screen.queryByLabelText('Лампочка 128')).toBeNull();
    fireEvent.click(screen.getByText('8'));
    // Собираем 200 = 128 + 64 + 8.
    for (const v of [128, 64, 8]) fireEvent.click(screen.getByLabelText(`Лампочка ${v}`));
    expect(screen.getByRole('status').textContent).toMatch(/Догадка не подтвердилась/);
    expect(done).toBe(0);
  });
});

describe('модели', () => {
  it('монета: серии и их продолжение', () => {
    const s = coinStats([true, true, true, true, true, false, false]);
    expect(s.longest).toBe(5);
    // После 4 орлов: 5-й бросок продолжил (1), после 5 орлов 6-й прервал — всего 2 случая.
    expect(s.afterRun).toBe(2);
    expect(s.continued).toBe(1);
    expect(s.heads).toBe(5);
  });

  it('рычаг: правило моментов', () => {
    expect(leverForce(1)).toBeCloseTo(LEVER.load);
    expect(leverForce(0.4)).toBeCloseTo(LEVER.push);
    expect(BIT_VALUES.reduce((a, b) => a + b, 0)).toBe(255);
  });
});

describe('память', () => {
  it('неверная догадка — наблюдение, а не освоение', () => {
    const m = createEmptyMemory();
    recordChallenge(m, { topicId: 'math.binary', challengeId: 'binary.ch.bits', widget: 'bits', predicted: 0, correct: 2, misconception: 'одна лампочка — одно число' });
    expect(m.misconceptions).toHaveLength(1);
    expect(m.misconceptions[0].resolved).toBe(true);
    expect(masteryState(m.progress['math.binary'])).toBe('started');
    recordChallenge(m, { topicId: 'math.binary', challengeId: 'binary.ch.bits', widget: 'bits', predicted: 2, correct: 2 });
    expect(m.misconceptions).toHaveLength(1);
  });
});
