import { TOPIC_BY_ID, DISCIPLINE_BY_ID, dependentsOf } from '../../content/disciplines';
import { LESSON_BY_TOPIC } from '../../content/lessons';
import { masteryState, understandingScore, MASTERY_LABEL } from '../../core/learning/mastery';
import { prerequisitesReady } from '../../core/learning/engine';
import { MODE_INFO, type LessonMode } from '../../core/types';
import { useMemory } from '../../ui/MemoryContext';
import { go } from '../../ui/router';
import { TopBar, ProgressRing, StateDot, formatDate } from '../../ui/components';

export function TopicScreen({ topicId }: { topicId: string }) {
  const { memory } = useMemory();
  const now = new Date();
  const t = TOPIC_BY_ID[topicId];
  if (!t) {
    return (
      <>
        <TopBar title="Тема" />
        <p className="dim">Тема не найдена.</p>
      </>
    );
  }
  const d = DISCIPLINE_BY_ID[t.discipline];
  const p = memory.progress[t.id];
  const state = masteryState(p, now);
  const lesson = LESSON_BY_TOPIC[t.id];
  const prereq = prerequisitesReady(memory, t.id, now);
  const planDay = memory.plan.find((x) => x.topicIds[0] === t.id && x.kind === 'mission');

  const askTutor = () => {
    sessionStorage.setItem('genesis-detour', JSON.stringify({ intent: 'chat', question: `Расскажи про тему «${t.title}»: что это, зачем и как связано с тем, что я уже изучил.` }));
    go('tutor');
  };

  return (
    <>
      <TopBar title={d.title} onBack={() => go(`map/${t.discipline}`)} />
      <div className="eyebrow" style={{ color: d.color }}>
        {d.title} · уровень {t.level}
      </div>
      <h1>{t.title}</h1>
      <p className="dim">{t.summary}</p>

      <div className="card">
        <div className="row">
          <ProgressRing value={understandingScore(p, now)} />
          <div>
            <StateDot state={state} label />
            <div className="small faint" style={{ marginTop: 6 }}>
              {p?.attempts.length ? `Проверок: ${p.attempts.length} · объяснений: ${p.explanations} · практики: ${p.tasksDone}` : 'Доказательств понимания пока нет'}
            </div>
            {p?.srs.due && (
              <div className="small faint">
                Следующая проверка: {formatDate(p.srs.due)}
              </div>
            )}
          </div>
        </div>
      </div>

      {!prereq.ready && (
        <div className="card">
          <div className="small" style={{ color: 'var(--amber)' }}>
            Фундамент для этой темы ещё не заложен. Можно начать и так, но будет понятнее после:
          </div>
          {prereq.missing.map((id) => (
            <button key={id} className="option" onClick={() => go(`topic/${id}`)}>
              <StateDot state={masteryState(memory.progress[id], now)} /> {TOPIC_BY_ID[id]?.title}
            </button>
          ))}
        </div>
      )}

      {lesson ? (
        <>
          <h2>Урок</h2>
          <div className="grid2">
            {(Object.keys(MODE_INFO) as LessonMode[]).map((m) => (
              <button key={m} className={`btn small ${m === memory.profile.preferredMode ? 'primary' : ''}`} onClick={() => go(`lesson/${lesson.id}?mode=${m}`)}>
                {MODE_INFO[m].minutes} мин
              </button>
            ))}
          </div>
          {state !== 'unseen' && (
            <button className="btn block" style={{ marginTop: 10 }} onClick={() => go(`lesson/${lesson.id}?review=1`)}>
              Проверить себя (3 вопроса)
            </button>
          )}
        </>
      ) : (
        <div className="card">
          <p className="small" style={{ margin: 0 }}>
            Полного урока по этой теме пока нет. {planDay ? `Она есть в программе (день ${planDay.day}) как исследовательская миссия.` : ''} С ИИ-наставником можно разобрать её прямо сейчас.
          </p>
          {planDay && (
            <button className="btn block" style={{ marginTop: 10 }} onClick={() => go(`mission/${t.id}`)}>
              Открыть миссию
            </button>
          )}
        </div>
      )}
      <button className="btn ghost block" style={{ marginTop: 8 }} onClick={askTutor}>
        ✧ Спросить наставника об этой теме
      </button>

      <h2>Планеты темы</h2>
      <div className="card">
        {t.subtopics.map((s) => (
          <div key={s.id} className="row" style={{ padding: '6px 0' }}>
            <span className="dot" style={{ background: d.color, opacity: state === 'unseen' ? 0.4 : 1 }} />
            <span>{s.title}</span>
          </div>
        ))}
      </div>

      {dependentsOf(t.id).length > 0 && (
        <>
          <h2>Что откроется дальше</h2>
          {dependentsOf(t.id).map((x) => (
            <button key={x.id} className="card tap" onClick={() => go(`topic/${x.id}`)}>
              <div className="small faint">{DISCIPLINE_BY_ID[x.discipline].title}</div>
              <div style={{ fontWeight: 600 }}>{x.title}</div>
              <div className="small dim">{MASTERY_LABEL[masteryState(memory.progress[x.id], now)]}</div>
            </button>
          ))}
        </>
      )}
    </>
  );
}
