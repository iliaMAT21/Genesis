import { describe, it, expect } from 'vitest';
import { createEmptyMemory } from '../src/core/memory/defaults';
import { migrateMemory } from '../src/core/memory/io';
import { levelInfo, streak, totalXp, dailyQuests, achievements, XP, bestStreak } from '../src/core/game';
import { dailyPicks, blitzDeck, QUESTION_BANK } from '../src/core/daily';
import { FACTS } from '../src/content/facts';
import { DISCIPLINE_BY_ID } from '../src/content/disciplines';

const at = (s: string) => new Date(`${s}T12:00:00`);

describe('игровой слой', () => {
  it('звания растут с опытом', () => {
    expect(levelInfo(0)).toMatchObject({ level: 1, title: 'Кадет', into: 0, need: 100 });
    expect(levelInfo(260)).toMatchObject({ level: 3, title: 'Исследователь', into: 10 });
    expect(levelInfo(99999).nextTitle).toBeUndefined();
  });

  it('серия считает дни подряд и не сгорает до конца сегодняшнего дня', () => {
    const m = createEmptyMemory();
    for (const d of ['2026-12-05', '2026-12-06', '2026-12-07']) m.game.blitz.push({ date: at(d).toISOString(), score: 3, total: 5 });
    expect(streak(m, at('2026-12-07'))).toEqual({ days: 3, todayDone: true });
    expect(streak(m, at('2026-12-08'))).toEqual({ days: 3, todayDone: false });
    expect(streak(m, at('2026-12-09')).days).toBe(0);
    expect(bestStreak(m)).toBe(3);
  });

  it('опыт считается из действий, а не хранится отдельно', () => {
    const m = createEmptyMemory();
    expect(totalXp(m)).toBe(0);
    m.game.riddles.push({ date: at('2026-12-01').toISOString(), questionId: 'x', chosen: 0, correct: true });
    // загадка + выполненное задание дня (если «загадка» в заданиях этого дня)
    const quest = dailyQuests(m, at('2026-12-01')).some((q) => q.id === 'riddle' && q.done) ? XP.quest : 0;
    expect(totalXp(m)).toBe(XP.riddleTried + XP.riddleCorrect + quest);
  });

  it('три задания дня, урок всегда первый, выбор стабилен в течение дня', () => {
    const m = createEmptyMemory();
    const a = dailyQuests(m, at('2026-12-09'));
    expect(a).toHaveLength(3);
    expect(a[0].id).toBe('lesson');
    expect(new Set(a.map((q) => q.id)).size).toBe(3);
    expect(dailyQuests(m, new Date('2026-12-09T20:00:00')).map((q) => q.id)).toEqual(a.map((q) => q.id));
    expect(a.some((q) => q.id === 'review')).toBe(false); // карточек ещё нет
  });

  it('награды открываются по делу', () => {
    const m = createEmptyMemory();
    expect(achievements(m).every((x) => !x.got)).toBe(true);
    m.game.blitz.push({ date: new Date().toISOString(), score: 12, total: 15 });
    expect(achievements(m).find((x) => x.id === 'blitz10')?.got).toBe(true);
  });

  it('старая память без игры получает пустое игровое состояние', () => {
    const old = createEmptyMemory() as unknown as Record<string, unknown>;
    delete old.game;
    expect(migrateMemory(old).game).toEqual({ blitz: [], riddles: [], labs: [] });
  });
});

describe('каждый день новое', () => {
  it('загадка, факт и эксперимент меняются по дням и стабильны внутри дня', () => {
    const d1 = dailyPicks(at('2026-12-09'));
    expect(dailyPicks(new Date('2026-12-09T23:00:00'))).toEqual(d1);
    const week = Array.from({ length: 7 }, (_, i) => dailyPicks(at(`2026-12-${String(10 + i).padStart(2, '0')}`)).fact.text);
    expect(new Set(week).size).toBeGreaterThan(3);
  });

  it('факты ссылаются на существующие дисциплины, блиц не повторяет вопросы', () => {
    for (const f of FACTS) expect(DISCIPLINE_BY_ID[f.discipline]).toBeTruthy();
    const deck = blitzDeck(QUESTION_BANK.length);
    expect(new Set(deck.map((x) => x.q.id)).size).toBe(QUESTION_BANK.length);
  });
});
