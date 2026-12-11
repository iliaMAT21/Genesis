import { openMentor, useScreenInfo } from '../../ui/screenContext';
import { TOPIC_BY_ID, DISCIPLINE_BY_ID, dependentsOf } from '../../content/disciplines';
import { LESSON_BY_TOPIC } from '../../content/lessons';
import { masteryState, understandingScore, understandingLevel, CONFIDENCE_LABEL, MASTERY_LABEL } from '../../core/learning/mastery';
import { CONTENT_STATUS_LABEL } from '../../core/types';
import { prerequisitesReady } from '../../core/learning/engine';
import { MODE_INFO, type LessonMode } from '../../core/types';
import { useMemory } from '../../ui/MemoryContext';
import { go } from '../../ui/router';
import { TopBar, ProgressRing, StateDot, formatDate } from '../../ui/components';

export function TopicScreen({ topicId }: { topicId: string }) {
  const { memory } = useMemory();
  const now = new Date();
  const t = TOPIC_BY_ID[topicId];
  useScreenInfo(
    t
      ? {
          where: `Тема «${t.title}» на карте знаний`,
          topicId: t.id,
          lessonId: LESSON_BY_TOPIC[t.id]?.id,
          content: `${t.summary}\nЦели: ${t.goals.join('; ')}\nНужно знать до: ${t.prerequisites.map((id) => TOPIC_BY_ID[id]?.title ?? id).join(', ') || 'ничего'}`,
          suggestions: ['Зачем мне эта тема?', 'С чего начать?', 'Как она связана с другими?'],
        }
      : null,
    topicId,
  );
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
  const lvl = understandingLevel(p);

  const askTutor = () => {
    openMentor({ intent: 'chat', question: `Расскажи про тему «${t.title}»: что это, зачем и как связано с тем, что я уже изучил.` });
  };

  return (
    <>
      <TopBar title={d.title} onBack={() => go(`map/${t.discipline}`)} />
      <div className="eyebrow" style={{ color: d.color }}>
        {d.title} · сложность {t.level} из 3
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

      <div className="card">
        <div className="row between">
          <div style={{ fontWeight: 600 }}>
            Уровень {lvl.level} из 5{lvl.level ? `: ${lvl.label}` : ''}
          </div>
          <span className="small faint">{CONFIDENCE_LABEL[lvl.confidence]}</span>
        </div>
        <div className="levels" aria-hidden>
          {[1, 2, 3, 4, 5].map((i) => (
            <i key={i} className={i <= lvl.level ? 'on' : ''} />
          ))}
        </div>
        {lvl.evidence.map((e, i) => (
          <div key={i} className="small dim">
            · {e}
          </div>
        ))}
        <div className="small" style={{ marginTop: 8 }}>
          <span className="faint">Следующий шаг:</span> {lvl.next}
        </div>
      </div>

      {t.goals.length > 0 && (
        <details className="card">
          <summary style={{ fontWeight: 600 }}>Что ты сможешь после темы</summary>
          {t.goals.map((g, i) => (
            <div key={i} className="small dim" style={{ marginTop: 6 }}>
              · {g}
            </div>
          ))}
          {t.masteryCriteria && (
            <div className="small faint" style={{ marginTop: 8 }}>
              Критерии освоения: {t.masteryCriteria.join('; ')}.
            </div>
          )}
          <div className="small faint" style={{ marginTop: 6 }}>
            Статус содержимого: {CONTENT_STATUS_LABEL[t.status]} · версия {t.contentVersion}
          </div>
        </details>
      )}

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
