import { WIDGETS } from './widgets';
import type { WidgetId } from '../../core/types';
import { DISCIPLINE_BY_ID } from '../../content/disciplines';
import { LESSON_BY_ID } from '../../content/lessons';
import { go } from '../../ui/router';
import { TopBar } from '../../ui/components';
import { useMemory } from '../../ui/MemoryContext';

export function Lab({ widget }: { widget?: string }) {
  const { update } = useMemory();
  const def = widget ? WIDGETS[widget as WidgetId] : undefined;

  if (def) {
    const lesson = LESSON_BY_ID[def.lessonId];
    return (
      <>
        <TopBar title="Лаборатория" onBack={() => go('lab')} />
        <div className="eyebrow" style={{ color: DISCIPLINE_BY_ID[def.discipline].color }}>
          {DISCIPLINE_BY_ID[def.discipline].title}
        </div>
        <h1>{def.title}</h1>
        <p className="dim">{def.description}</p>
        <def.Component />
        {lesson && (
          <button className="card tap" onClick={() => go(`lesson/${lesson.id}`)}>
            <div className="small faint">Связанный урок</div>
            <div style={{ fontWeight: 600 }}>
              {lesson.glyph} {lesson.title}
            </div>
          </button>
        )}
      </>
    );
  }

  return (
    <>
      <div className="eyebrow">Интерактивные эксперименты</div>
      <h1>Лаборатория</h1>
      <p className="dim">Сначала попробуй — потом разберись. Эксперимент не засчитывается как освоение, но готовит почву для понимания.</p>
      <div className="stack">
        {(Object.entries(WIDGETS) as [WidgetId, (typeof WIDGETS)[WidgetId]][]).map(([id, w]) => {
          const d = DISCIPLINE_BY_ID[w.discipline];
          return (
            <button
              key={id}
              className="card tap"
              style={{ margin: 0 }}
              onClick={() => {
                update((m) => {
                  m.log.push({ date: new Date().toISOString(), event: `lab:${id}` });
                });
                go(`lab/${id}`);
              }}
            >
              <div className="row">
                <span className="dot" style={{ background: d.color, boxShadow: `0 0 10px ${d.color}`, flex: 'none' }} />
                <div className="spacer">
                  <div style={{ fontWeight: 600 }}>{w.title}</div>
                  <div className="small dim">{w.description}</div>
                </div>
                <span className="faint">›</span>
              </div>
            </button>
          );
        })}
      </div>
    </>
  );
}
