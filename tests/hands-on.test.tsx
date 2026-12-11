import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { coinStats, leverForce, LEVER, BIT_VALUES } from '../src/features/lab/widgets/handsOn';
import { MOON_ECHO_S, reachHeight, HILL_M, starLife, STAR_MASSES, WasonCards } from '../src/features/lab/widgets/moreHandsOn';
import { GoalContext } from '../src/features/lab/widgets/goal';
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
    expect(challenges.length).toBeGreaterThanOrEqual(13);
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

describe('модели физики, логики и звёзд', () => {
  it('эхо от Луны ≈ 2,56 с; горка; звёзды', () => {
    expect(MOON_ECHO_S).toBeCloseTo(2.56, 2);
    expect(reachHeight(HILL_M, false)).toBe(HILL_M);
    expect(reachHeight(HILL_M, true)).toBeLessThan(HILL_M);
    const firstSn = STAR_MASSES.find((m) => starLife(m).supernova);
    expect(firstSn).toBe(8);
    expect(starLife(1).years).toBeGreaterThan(starLife(10).years * 100);
  });

  it('карточки Уэйсона: «А» и «7» решают, «4» — нет', () => {
    const events: string[] = [];
    render(
      <GoalContext.Provider value={(e) => events.push(e)}>
        <WasonCards />
      </GoalContext.Provider>,
    );
    fireEvent.click(screen.getByText('А'));
    fireEvent.click(screen.getByText('4'));
    fireEvent.click(screen.getByText('Перевернуть выбранные'));
    expect(events).not.toContain('solved');
    expect(screen.getByText(/«4» ничего не проверяет/)).toBeTruthy();
    fireEvent.click(screen.getByText('Ещё раз'));
    fireEvent.click(screen.getByText('А'));
    fireEvent.click(screen.getByText('7'));
    fireEvent.click(screen.getByText('Перевернуть выбранные'));
    expect(events).toContain('solved');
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
