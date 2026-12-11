import { useMemory } from '../../ui/MemoryContext';
import { currentProgramDay, isOptionalReviewDay, isPlanDayDone, moveDay, nextPlanDay } from '../../core/learning/engine';
import type { PlanDay } from '../../core/types';
import { go } from '../../ui/router';
import { formatDateTime } from '../../ui/components';
import { pathPosition } from '../../content/path';
import { useState } from 'react';

const KIND: Record<PlanDay['kind'], string> = {
  lesson: 'Урок',
  mission: 'Миссия',
  review: 'Повторение',
  checkpoint: 'Контрольная точка',
  micro: 'Микроурок',
  project: 'Проект недели',
  research: 'Исследование',
};

export function openPlanDay(d: PlanDay) {
  if (d.lessonId) return go(`lesson/${d.lessonId}`);
  if (d.kind === 'mission' && d.topicIds[0]) return go(`mission/${d.topicIds[0]}`);
  // Проект, исследование, повторение, диагностика — общий экран дня.
  return go(`day/${d.id}`);
}

export function Program() {
  const { memory, update } = useMemory();
  const now = new Date();
  const today = currentProgramDay(memory, now);
  const next = nextPlanDay(memory, now);
  const done = memory.plan.filter((d) => isPlanDayDone(memory, d, now)).length;
  const [reorder, setReorder] = useState(false);
  let lastStage = '';

  return (
    <>
      <div className="eyebrow">Твой путь</div>
      <h1>30 дней фундамента</h1>
      <p className="dim small">
        Четыре этапа, каждый отвечает на один вопрос и готовит следующий. Порядок выбран так, чтобы каждая тема опиралась на предыдущую: решать, с чего начать, не нужно. Пройдено {done} из {memory.plan.length}, календарный день {today}. При пробелах
        путь сам добавит короткие уроки. Любой пройденный день можно открыть снова — по желанию, путь от этого не откатывается.
      </p>
      <div className="progress" style={{ margin: '10px 0 18px' }}>
        <i style={{ width: `${(done / memory.plan.length) * 100}%` }} />
      </div>
      {memory.plan.map((d, i) => {
        const isDone = isPlanDayDone(memory, d, now);
        const isNext = d === next;
        const optional = !isDone && isOptionalReviewDay(memory, d, now);
        const pos = pathPosition(memory.plan, d);
        const stageHead = pos && pos.stage.id !== lastStage ? pos : undefined;
        if (pos) lastStage = pos.stage.id;
        return (
          <div key={d.id}>
            {stageHead && (
              <div className="stage-head">
                <div className="eyebrow">Этап {stageHead.stageNumber}</div>
                <h2 style={{ margin: '4px 0 2px' }}>{stageHead.stage.title}</h2>
                <div style={{ fontWeight: 600 }}>{stageHead.stage.question}</div>
                <p className="dim small" style={{ margin: '6px 0 10px' }}>
                  {stageHead.stage.why}
                </p>
              </div>
            )}
            <div className={`card ${isNext ? 'glow' : ''}`} style={{ opacity: isDone ? 0.6 : 1, padding: 14 }}>
              <div className="row" style={{ alignItems: 'flex-start' }}>
                <div
                  style={{
                    minWidth: 34,
                    fontWeight: 700,
                    color: isDone ? 'var(--green)' : isNext ? 'var(--violet)' : 'var(--text-faint)',
                  }}
                >
                  {isDone ? '✓' : d.day}
                </div>
                <button
                  className="spacer"
                  style={{
                    background: 'none',
                    border: 'none',
                    textAlign: 'left',
                    padding: 0,
                  }}
                  onClick={() => openPlanDay(d)}
                >
                  <div className="small faint">
                    {KIND[d.kind]}
                    {d.addedBy === 'adaptive' && ' · добавлено адаптацией'}
                    {optional && ' · по желанию'}
                  </div>
                  <div style={{ fontWeight: 600 }}>{d.title}</div>
                  {isNext && pos?.why && (
                    <div className="small dim" style={{ marginTop: 4 }}>
                      {pos.why}
                    </div>
                  )}
                </button>
                {reorder && (
                  <div className="row" style={{ gap: 4 }}>
                    <button className="btn small ghost" aria-label="Раньше" disabled={i === 0} onClick={() => update((m) => moveDay(m, i, i - 1))}>
                      ↑
                    </button>
                    <button className="btn small ghost" aria-label="Позже" disabled={i === memory.plan.length - 1} onClick={() => update((m) => moveDay(m, i, i + 1))}>
                      ↓
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })}
      <button className="link-row center" onClick={() => setReorder(!reorder)}>
        {reorder ? 'Готово' : 'Изменить порядок дней'}
      </button>
      <h2>Последние изменения</h2>
      {[...memory.planHistory]
        .reverse()
        .slice(0, 5)
        .map((h, i) => (
          <p key={i} className="small">
            <span className="faint">{formatDateTime(h.date)}</span> — {h.description}
          </p>
        ))}
    </>
  );
}
