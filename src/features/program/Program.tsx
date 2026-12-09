import { useMemory } from '../../ui/MemoryContext';
import { currentProgramDay, isPlanDayDone, moveDay, nextPlanDay } from '../../core/learning/engine';
import type { PlanDay } from '../../core/types';
import { go } from '../../ui/router';
import { formatDateTime } from '../../ui/components';

const KIND: Record<PlanDay['kind'], string> = { lesson: 'Урок', mission: 'Миссия', review: 'Повторение', checkpoint: 'Контрольная точка', micro: 'Микроурок', project: 'Проект недели', research: 'Исследование' };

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

  return (
    <>
      <div className="eyebrow">Маршрут</div>
      <h1>30 дней фундамента</h1>
      <p className="dim small">
        Пройдено {done} из {memory.plan.length}. Календарный день: {today}. Программа подстраивается под результаты: при пробелах добавляются микроуроки и повторения. Ты можешь переставлять дни.
      </p>
      <div className="progress" style={{ margin: '10px 0 18px' }}>
        <i style={{ width: `${(done / memory.plan.length) * 100}%` }} />
      </div>
      {memory.plan.map((d, i) => {
        const isDone = isPlanDayDone(memory, d, now);
        const isNext = d === next;
        return (
          <div key={d.id} className={`card ${isNext ? 'glow' : ''}`} style={{ opacity: isDone ? 0.6 : 1, padding: 14 }}>
            <div className="row" style={{ alignItems: 'flex-start' }}>
              <div style={{ minWidth: 34, fontWeight: 700, color: isDone ? 'var(--green)' : isNext ? 'var(--violet)' : 'var(--text-faint)' }}>{isDone ? '✓' : d.day}</div>
              <button className="spacer" style={{ background: 'none', border: 'none', textAlign: 'left', padding: 0 }} onClick={() => openPlanDay(d)}>
                <div className="small faint">
                  {KIND[d.kind]}
                  {d.addedBy === 'adaptive' && ' · добавлено адаптацией'}
                </div>
                <div style={{ fontWeight: 600 }}>{d.title}</div>
              </button>
              <div className="row" style={{ gap: 4 }}>
                <button className="btn small ghost" aria-label="Раньше" disabled={i === 0} onClick={() => update((m) => moveDay(m, i, i - 1))}>
                  ↑
                </button>
                <button className="btn small ghost" aria-label="Позже" disabled={i === memory.plan.length - 1} onClick={() => update((m) => moveDay(m, i, i + 1))}>
                  ↓
                </button>
              </div>
            </div>
          </div>
        );
      })}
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
