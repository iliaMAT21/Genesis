import { describe, it, expect } from 'vitest';
import { describeBlock, describeQuizQuestion, compactScreen, intentForScreen } from '../src/core/ai/screen';
import { DemoTutor, screenHelp } from '../src/core/ai/tutor';
import { screenOnlyContext } from '../src/core/ai/context';
import { ALL_LESSONS } from '../src/content/lessons';
import type { LessonBlock } from '../src/core/types';

const all = ALL_LESSONS.flatMap((l) => l.blocks.map((b) => ({ l, b })));
const check = all.find((x) => x.b.type === 'check')!;
const problem = all.find((x) => x.b.type === 'problem')!;

describe('Наставник на любом экране: срез экрана', () => {
  it('у вопроса-проверки до ответа нет правильного ответа и включён режим проверки', () => {
    const b = check.b as Extract<LessonBlock, { type: 'check' }>;
    const s = describeBlock(b);
    expect(s.exam).toBe(true);
    expect(s.learnerAnswer).toBeUndefined();
    expect(s.content).not.toMatch(/верно|Пояснение/);
    expect(intentForScreen({ where: 'x', ...s })).toBe('check-understanding');
  });

  it('после ответа наставник видит выбор ученика и верен ли он', () => {
    const b = check.b as Extract<LessonBlock, { type: 'check' }>;
    const wrong = b.question.correct === 0 ? 1 : 0;
    const s = describeBlock(b, { chosen: wrong });
    expect(s.exam).toBe(false);
    expect(s.learnerAnswer).toContain('неверно');
  });

  it('решение задачи не попадает в срез, пока ученик не попробовал', () => {
    const b = problem.b as Extract<LessonBlock, { type: 'problem' }>;
    expect(describeBlock(b).content).not.toContain(b.solution.slice(0, 40));
    expect(describeBlock(b, { solved: true }).content).toContain('Решение из урока');
  });

  it('вопрос итоговой проверки — всегда режим проверки', () => {
    const b = check.b as Extract<LessonBlock, { type: 'check' }>;
    expect(describeQuizQuestion(b.question).exam).toBe(true);
  });

  it('пустые поля не отправляются', () => {
    expect(compactScreen({ where: 'Карта', content: '', suggestions: [] })).toEqual({ where: 'Карта' });
  });
});

describe('Локальный режим учитывает экран (и честно помечен «не ИИ»)', () => {
  it('просьба о подсказке к задаче даёт первую подсказку, а не ответ', () => {
    const b = problem.b as Extract<LessonBlock, { type: 'problem' }>;
    const s = { where: 'Урок', lessonId: problem.l.id, ...describeBlock(b) };
    const r = screenHelp('Дай подсказку, но не ответ', s)!;
    expect(r.text).toContain(b.hints[0]);
    expect(r.text).not.toContain(b.solution);
  });

  it('на вопросе проверки ответ не называется', () => {
    const b = check.b as Extract<LessonBlock, { type: 'check' }>;
    const r = screenHelp('Дай подсказку', { where: 'Урок', lessonId: check.l.id, ...describeBlock(b) })!;
    expect(r.text).toContain('не назову');
  });

  it('«объясни по-другому» берёт другой взгляд из того же урока', async () => {
    const lesson = ALL_LESSONS.find((l) => l.blocks.some((b) => b.type === 'analogy'))!;
    const reply = await new DemoTutor().reply([{ id: '1', role: 'user', text: 'Объясни этот шаг по-другому', date: '' }], screenOnlyContext({ where: 'Урок', lessonId: lesson.id, content: 'другой текст' }));
    expect(reply.demo).toBe(true);
    expect(reply.text).toMatch(/^Локальный режим \(это не ИИ\)/);
    expect(reply.text).toContain(lesson.title);
  });
});
