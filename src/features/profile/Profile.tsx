import { LEARN } from '../../ui/sections';
import { forget } from '../../core/sync/merge';
import { useMemory } from '../../ui/MemoryContext';
import { DISCIPLINES, TOPIC_BY_ID } from '../../content/disciplines';
import { LESSON_BY_ID } from '../../content/lessons';
import { masteryState, understandingScore } from '../../core/learning/mastery';
import { MODE_INFO, type DisciplineId, type LessonMode } from '../../core/types';
import type { ExplanationStyle } from '../../core/memory/schema';
import { Fold, formatDate, StateDot } from '../../ui/components';
import { go } from '../../ui/router';
import { GOALS, LEVELS, GOAL_BY_ID } from '../../core/personal';
import { setStrategyField } from '../../core/learner/strategy';

const STYLE_LABEL: Record<ExplanationStyle, string> = { analogies: 'Аналогии', visual: 'Визуально', story: 'Истории', practical: 'Практика', formal: 'Строго' };

const picked = (on: boolean, color = 'var(--violet)') => (on ? { borderColor: color, color: 'var(--text)' } : undefined);

/** «Профиль» — учёба и память о себе. Служебное (ИИ, копии, синхронизация, вид) — во вкладке «Настройки». */
export function Profile() {
  const { memory, update } = useMemory();
  const now = new Date();

  const progress = Object.values(memory.progress).sort((a, b) => (b.lastStudiedAt ?? '').localeCompare(a.lastStudiedAt ?? ''));
  const attempts = progress.flatMap((p) => p.attempts.map((a) => ({ ...a, topicId: p.topicId }))).sort((a, b) => b.date.localeCompare(a.date));
  const unfinished = Object.values(memory.unfinished);
  const openMistakes = memory.misconceptions.filter((m) => !m.resolved).length + memory.gaps.filter((g) => !g.resolved).length;

  const toggleInterest = (id: DisciplineId) =>
    update((m) => {
      m.profile.interests = m.profile.interests.includes(id) ? m.profile.interests.filter((x) => x !== id) : [...m.profile.interests, id];
    });

  return (
    <>
      <div className="eyebrow">Учёба и память</div>
      <h1>Профиль</h1>

      <div className="grid2">
        <div className="card" style={{ margin: 0 }}>
          <div className="stat">
            <span>Тем начато</span>
            <b>{progress.length}</b>
          </div>
        </div>
        <div className="card" style={{ margin: 0 }}>
          <div className="stat">
            <span>Освоено</span>
            <b>{progress.filter((p) => ['mastered', 'advanced'].includes(masteryState(p, now))).length}</b>
          </div>
        </div>
      </div>

      {unfinished.length > 0 && (
        <div className="card">
          <div className="small dim" style={{ marginBottom: 6 }}>
            Незавершённые уроки
          </div>
          {unfinished.map((u) => (
            <button key={u.lessonId} className="option" onClick={() => go(`lesson/${u.lessonId}?mode=${u.mode}`)}>
              ▶ {LESSON_BY_ID[u.lessonId]?.title} · {MODE_INFO[u.mode].title}
            </button>
          ))}
        </div>
      )}

      <div className="card group">
        {LEARN.map((t) => (
          <button key={t.id} className="section-row" onClick={() => go(t.id)}>
            <span>{t.label}</span>
            <span className="faint">›</span>
          </button>
        ))}
      </div>

      <div className="group-title">Обо мне</div>
      <div className="card group">
        <Fold title="Интересы, цель и формат" meta={memory.profile.interests.length || undefined}>
          <div className="small dim" style={{ marginBottom: 6 }}>
            Интересы
          </div>
          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
            {DISCIPLINES.map((d) => (
              <button key={d.id} className="tag" style={picked(memory.profile.interests.includes(d.id), d.color)} onClick={() => toggleInterest(d.id)} aria-pressed={memory.profile.interests.includes(d.id)}>
                {d.title}
              </button>
            ))}
          </div>
          <div className="small dim" style={{ margin: '14px 0 6px' }}>
            Зачем учусь{memory.profile.goal ? `: ${GOAL_BY_ID[memory.profile.goal].label.toLowerCase()}` : ''}
          </div>
          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
            {GOALS.map((g) => (
              <button key={g.id} className="tag" aria-pressed={memory.profile.goal === g.id} style={picked(memory.profile.goal === g.id)} onClick={() => update((m) => void (m.profile.goal = g.id))}>
                {g.label}
              </button>
            ))}
          </div>
          <div className="small dim" style={{ margin: '14px 0 6px' }}>
            Математика и физика сейчас
          </div>
          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
            {LEVELS.map((l) => (
              <button key={l.id} className="tag" aria-pressed={memory.profile.startLevel === l.id} style={picked(memory.profile.startLevel === l.id)} onClick={() => update((m) => void (m.profile.startLevel = l.id))}>
                {l.label}
              </button>
            ))}
          </div>
          <div className="small dim" style={{ margin: '14px 0 6px' }}>
            Как мне лучше объяснять
          </div>
          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
            {(Object.keys(STYLE_LABEL) as ExplanationStyle[]).map((st) => (
              <button
                key={st}
                className="tag"
                aria-pressed={memory.profile.preferredStyles.includes(st)}
                style={picked(memory.profile.preferredStyles.includes(st))}
                onClick={() =>
                  update((m) => {
                    const list = m.profile.preferredStyles;
                    // Свой выбор закрепляется: автоматическая подстройка его не перезапишет.
                    setStrategyField(m, 'styles', list.includes(st) ? list.filter((x) => x !== st) : [...list, st]);
                  })
                }
              >
                {STYLE_LABEL[st]}
              </button>
            ))}
          </div>
          <div className="small dim" style={{ margin: '14px 0 6px' }}>
            Длина урока по умолчанию
          </div>
          <div className="grid2">
            {(Object.keys(MODE_INFO) as LessonMode[]).map((md) => (
              <button key={md} className={`btn small ${memory.profile.preferredMode === md ? 'primary' : ''}`} onClick={() => update((m) => setStrategyField(m, 'defaultMode', md))}>
                {MODE_INFO[md].minutes} мин
              </button>
            ))}
          </div>
          {memory.consent.storeName && (
            <>
              <div className="small dim" style={{ margin: '14px 0 6px' }}>
                Имя
              </div>
              <input type="text" defaultValue={memory.profile.name ?? ''} onBlur={(e) => update((m) => void (m.profile.name = e.target.value.trim().slice(0, 40) || undefined))} />
            </>
          )}
        </Fold>
      </div>

      <div className="group-title">Мои знания</div>
      <div className="card group">
        <Fold title="Темы и результаты тестов" meta={progress.length}>
          {progress.length === 0 && <p className="dim small">Пока пусто — начни первый урок.</p>}
          {progress.map((p) => (
            <button key={p.topicId} className="row" style={{ width: '100%', background: 'none', border: 'none', padding: '8px 0', textAlign: 'left' }} onClick={() => go(`topic/${p.topicId}`)}>
              <StateDot state={masteryState(p, now)} />
              <span className="spacer">{TOPIC_BY_ID[p.topicId]?.title ?? p.topicId}</span>
              <span className="small faint">{Math.round(understandingScore(p, now) * 100)}%</span>
            </button>
          ))}
          {attempts.length > 0 && (
            <div className="small dim" style={{ margin: '14px 0 4px' }}>
              Последние тесты
            </div>
          )}
          {attempts.slice(0, 50).map((a, i) => (
            <div key={i} className="row between small" style={{ padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
              <span>{LESSON_BY_ID[a.lessonId]?.title ?? a.lessonId}</span>
              <span className={a.correct / a.total >= 0.8 ? '' : 'dim'}>
                {a.correct}/{a.total} · {formatDate(a.date)}
              </span>
            </div>
          ))}
        </Fold>
        <Fold title="Ошибки и пробелы" meta={openMistakes}>
          {memory.misconceptions.length === 0 && memory.gaps.length === 0 && <p className="dim small">Не обнаружено.</p>}
          {memory.misconceptions.map((mc) => (
            <div key={mc.id} className="row" style={{ padding: '8px 0', borderBottom: '1px solid var(--border)', alignItems: 'flex-start' }}>
              <div className="spacer">
                <div style={{ textDecoration: mc.resolved ? 'line-through' : 'none' }}>{mc.text}</div>
                <div className="small faint">
                  Ошибка · {TOPIC_BY_ID[mc.topicId]?.title} · ×{mc.count} · {mc.resolved ? 'исправлено' : 'активно'}
                </div>
              </div>
              <button
                className="btn small ghost danger"
                aria-label="Удалить"
                onClick={() =>
                  update((m) => {
                    m.misconceptions = m.misconceptions.filter((x) => x.id !== mc.id);
                    forget(m, `mc:${mc.topicId}|${mc.text}`);
                  })
                }
              >
                ✕
              </button>
            </div>
          ))}
          {memory.gaps.map((g, i) => (
            <div key={i} className="row" style={{ padding: '8px 0', borderBottom: '1px solid var(--border)', alignItems: 'flex-start' }}>
              <div className="spacer">
                <div>{TOPIC_BY_ID[g.topicId]?.title}</div>
                <div className="small faint">Пробел · {g.reason}</div>
              </div>
              <button
                className="btn small ghost danger"
                aria-label="Удалить"
                onClick={() =>
                  update((m) => {
                    m.gaps.splice(i, 1);
                    forget(m, `gap:${g.topicId}|${g.reason}`);
                  })
                }
              >
                ✕
              </button>
            </div>
          ))}
        </Fold>
        <Fold title="Мои вопросы и ответы" meta={memory.questions.length + memory.answers.length}>
          {memory.questions.length === 0 && memory.answers.length === 0 && <p className="dim small">Задавай вопросы наставнику (кнопка ✦) — они сохранятся здесь вместе с твоими объяснениями из уроков.</p>}
          {memory.questions.length > 0 && (
            <div className="small dim" style={{ marginBottom: 4 }}>
              Вопросы
            </div>
          )}
          {[...memory.questions].reverse().map((q) => (
            <div key={q.id} className="row" style={{ padding: '8px 0', borderBottom: '1px solid var(--border)', alignItems: 'flex-start' }}>
              <div className="spacer">
                <div>{q.text}</div>
                <div className="small faint">
                  {formatDate(q.askedAt)} · {q.status === 'open' ? 'открыт' : 'исследован'}
                </div>
              </div>
              {q.status === 'open' && (
                <button className="btn small ghost" aria-label="Отметить исследованным" onClick={() => update((m) => void (m.questions.find((x) => x.id === q.id)!.status = 'explored'))}>
                  ✓
                </button>
              )}
              <button
                className="btn small ghost danger"
                aria-label="Удалить"
                onClick={() =>
                  update((m) => {
                    m.questions = m.questions.filter((x) => x.id !== q.id);
                    forget(m, q.id);
                  })
                }
              >
                ✕
              </button>
            </div>
          ))}
          {memory.answers.length > 0 && (
            <div className="small dim" style={{ margin: '14px 0 4px' }}>
              Мои ответы и объяснения
            </div>
          )}
          {[...memory.answers].reverse().map((a) => (
            <div key={a.id} style={{ padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
              <div className="row between small faint">
                <span>
                  {a.kind === 'explanation' ? 'Объяснение' : 'Практика'} · {LESSON_BY_ID[a.lessonId]?.title ?? TOPIC_BY_ID[a.lessonId.replace('mission:', '')]?.title ?? a.lessonId}
                </span>
                <button
                  className="btn small ghost danger"
                  aria-label="Удалить"
                  onClick={() =>
                    update((m) => {
                      m.answers = m.answers.filter((x) => x.id !== a.id);
                      forget(m, a.id);
                    })
                  }
                >
                  ✕
                </button>
              </div>
              <div style={{ whiteSpace: 'pre-wrap', fontSize: 15 }}>{a.text}</div>
            </div>
          ))}
        </Fold>
      </div>

    </>
  );
}
