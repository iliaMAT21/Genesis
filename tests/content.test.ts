import { describe, it, expect } from 'vitest';
import { TOPICS, TOPIC_BY_ID, DISCIPLINES } from '../src/content/disciplines';
import { ALL_LESSONS, INTRO_MODULE, LESSON_BY_ID, LESSON_BY_TOPIC } from '../src/content/lessons';
import { initialPlan } from '../src/content/program';
import { WIDGETS } from '../src/features/lab/widgets';
import { EIGHT_QUESTIONS } from '../src/core/types';

describe('карта знаний', () => {
  it('12 дисциплин, у каждой есть темы', () => {
    expect(DISCIPLINES).toHaveLength(12);
    for (const d of DISCIPLINES) expect(TOPICS.filter((t) => t.discipline === d.id).length).toBeGreaterThanOrEqual(3);
  });

  it('все предпосылки существуют, id уникальны', () => {
    expect(new Set(TOPICS.map((t) => t.id)).size).toBe(TOPICS.length);
    for (const t of TOPICS) for (const p of t.prerequisites) expect(TOPIC_BY_ID[p], `${t.id} → ${p}`).toBeDefined();
  });

  it('граф зависимостей без циклов', () => {
    const state: Record<string, 0 | 1 | 2> = {};
    const visit = (id: string, path: string[]) => {
      if (state[id] === 2) return;
      if (state[id] === 1) throw new Error('Цикл: ' + [...path, id].join(' → '));
      state[id] = 1;
      for (const p of TOPIC_BY_ID[id].prerequisites) visit(p, [...path, id]);
      state[id] = 2;
    };
    for (const t of TOPICS) visit(t.id, []);
  });

  it('связи между дисциплинами существуют (не изолированные предметы)', () => {
    const cross = TOPICS.flatMap((t) => t.prerequisites.filter((p) => TOPIC_BY_ID[p].discipline !== t.discipline));
    expect(cross.length).toBeGreaterThan(20);
  });
});

describe('уроки', () => {
  it('вводный модуль: «Что такое знания?» + 7 уроков', () => {
    expect(INTRO_MODULE[0].id).toBe('knowledge');
    expect(INTRO_MODULE).toHaveLength(8);
  });

  it.each(INTRO_MODULE.map((l) => [l.id, l]))('урок %s отвечает на все 8 вопросов и проходит структурные проверки', (_id, lesson) => {
    const eight = lesson.blocks.find((b) => b.type === 'eight');
    expect(eight && eight.type === 'eight' && Object.keys(eight.answers).sort()).toEqual(Object.keys(EIGHT_QUESTIONS).sort());
    // Сначала интерес, потом теория.
    expect(lesson.blocks[0].type).toBe('hook');
    // В каждом режиме есть хотя бы одно объяснение своими словами (без него нет освоения).
    expect(lesson.blocks.some((b) => b.type === 'explain' && b.level === 'core')).toBe(true);
    // Разделение факта, гипотезы и философии.
    expect(lesson.blocks.some((b) => b.type === 'claim')).toBe(true);
    expect(lesson.blocks.some((b) => b.type === 'widget' || b.type === 'challenge')).toBe(true);
    expect(lesson.blocks.some((b) => b.type === 'connections')).toBe(true);
    expect(lesson.quiz.length).toBeGreaterThanOrEqual(4);
    expect(lesson.sources.length).toBeGreaterThanOrEqual(3);
    expect(lesson.altExplanation.paragraphs.length).toBeGreaterThan(0);
  });

  it('у всех вопросов корректный правильный ответ и обратная связь', () => {
    const ids = new Set<string>();
    for (const l of ALL_LESSONS) {
      const qs = [...l.quiz, ...l.blocks.flatMap((b) => (b.type === 'check' ? [b.question] : []))];
      for (const q of qs) {
        expect(ids.has(q.id), `дубликат ${q.id}`).toBe(false);
        ids.add(q.id);
        expect(q.correct).toBeGreaterThanOrEqual(0);
        expect(q.correct).toBeLessThan(q.options.length);
        expect(q.options[q.correct].misconception).toBeUndefined();
        for (const o of q.options) expect(o.feedback.length).toBeGreaterThan(5);
        if (q.gapTopic) expect(LESSON_BY_TOPIC[q.gapTopic], `нет микроурока для ${q.gapTopic}`).toBeDefined();
      }
    }
  });

  it('уроки ссылаются на существующие темы, виджеты и связи; источники с https', () => {
    for (const l of ALL_LESSONS) {
      expect(TOPIC_BY_ID[l.topicId]).toBeDefined();
      for (const b of l.blocks) {
        if (b.type === 'widget') expect(WIDGETS[b.widget]).toBeDefined();
        if (b.type === 'connections') for (const x of b.links) expect(TOPIC_BY_ID[x.topicId], x.topicId).toBeDefined();
      }
      for (const s of l.sources) if (s.url) expect(s.url).toMatch(/^https:\/\//);
      expect(new Set(l.cards.map((c) => c.id)).size).toBe(l.cards.length);
    }
  });

  it('в быстром режиме (5 мин) урок короткий', () => {
    for (const l of INTRO_MODULE) {
      const core = l.blocks.filter((b) => b.level === 'core');
      expect(core.length, l.id).toBeLessThanOrEqual(8);
    }
  });
});

describe('30-дневная программа', () => {
  it('ровно 30 дней, темы и уроки существуют', () => {
    const plan = initialPlan();
    expect(plan).toHaveLength(30);
    expect(plan.map((d) => d.day)).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
    for (const d of plan) {
      for (const t of d.topicIds) expect(TOPIC_BY_ID[t], t).toBeDefined();
      if (d.lessonId) expect(LESSON_BY_ID[d.lessonId]).toBeDefined();
      if (d.kind === 'mission') expect(d.mission).toBeTruthy();
    }
  });

  it('приоритет — математика, физика, астрономия (≈35/25/15%)', () => {
    const plan = initialPlan();
    const lessonDays = plan.filter((d) => d.kind === 'lesson' || d.kind === 'micro');
    const share = (disc: string) => lessonDays.filter((d) => TOPIC_BY_ID[d.topicIds[0]].discipline === disc).length / lessonDays.length;
    expect(share('math')).toBeGreaterThanOrEqual(0.3);
    expect(share('physics')).toBeGreaterThanOrEqual(0.2);
    expect(share('astro')).toBeGreaterThanOrEqual(0.12);
    expect(share('math') + share('physics') + share('astro')).toBeGreaterThanOrEqual(0.65);
  });

  it('у каждого урочного дня есть полный офлайн-урок, у проектов — контрольная задача', () => {
    const plan = initialPlan();
    for (const d of plan) {
      expect(d.id, `день ${d.day} без id`).toBeTruthy();
      if (d.kind === 'lesson' || d.kind === 'micro') expect(LESSON_BY_ID[d.lessonId!], `день ${d.day}`).toBeDefined();
      if (d.kind === 'project') {
        expect(d.check, `проект ${d.id}`).toBeDefined();
        expect(d.check!.tolerance).toBeGreaterThan(0);
      }
    }
    expect(new Set(plan.map((d) => d.id)).size).toBe(plan.length);
    expect(plan.at(-1)?.kind).toBe('checkpoint');
  });
});

describe('путь (1.2)', () => {
  it('каждый день программы — в одном этапе и с объяснением «почему сейчас»', async () => {
    const { PATH_STAGES, pathPosition } = await import('../src/content/path');
    const plan = initialPlan();
    expect(PATH_STAGES).toHaveLength(4);
    const all = PATH_STAGES.flatMap((s) => s.dayIds);
    expect(new Set(all).size).toBe(all.length);
    expect([...all].sort()).toEqual(plan.map((d) => d.id).sort());
    for (const d of plan) {
      const pos = pathPosition(plan, d);
      expect(pos?.why, d.id).toBeTruthy();
      expect(pos!.why!.length, d.id).toBeGreaterThan(30);
    }
    // В память плана пояснения не копируются: они остаются содержимым.
    expect(plan.some((d) => 'why' in d)).toBe(false);
  });

  it('день, добавленный адаптацией, попадает в этап предыдущего дня', async () => {
    const { pathPosition } = await import('../src/content/path');
    const plan = initialPlan();
    const extra = { id: 'micro-x', day: 9, kind: 'micro' as const, title: 'x', topicIds: [], addedBy: 'adaptive' as const };
    plan.splice(8, 0, extra);
    const pos = pathPosition(plan, extra);
    expect(pos?.stage.id).toBe(pathPosition(plan, plan[7])?.stage.id);
    expect(pos?.why).toMatch(/пробел/);
  });
});
