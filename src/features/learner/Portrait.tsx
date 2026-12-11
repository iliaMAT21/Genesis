import { useState } from 'react';
import { useMemory } from '../../ui/MemoryContext';
import { TopBar, Fold, formatDate } from '../../ui/components';
import { go } from '../../ui/router';
import { MODE_INFO, type LessonMode } from '../../core/types';
import type { LearningStrategy, PortraitNote } from '../../core/memory/schema';
import {
  portrait,
  currentStrategy,
  adaptLocally,
  revertStrategy,
  rejectNote,
  setStrategyField,
  unlockAll,
  ORDER_LABEL,
  PACE_LABEL,
  SOURCE_LABEL,
  type StrategyField,
} from '../../core/learner/strategy';
import { canAdaptWithAi, runAiAdaptation } from '../../ui/useAutoAdapt';
import { forget } from '../../core/sync/merge';

type Choice<T extends string> = { id: T; label: string };

const FIELDS: {
  field: StrategyField;
  title: string;
  choices: Choice<string>[];
}[] = [
  {
    field: 'defaultMode',
    title: 'Длина урока',
    choices: (Object.keys(MODE_INFO) as LessonMode[]).map((m) => ({
      id: m,
      label: `${MODE_INFO[m].minutes} мин`,
    })),
  },
  {
    field: 'blockOrder',
    title: 'Порядок в уроке',
    choices: (Object.keys(ORDER_LABEL) as (keyof typeof ORDER_LABEL)[]).map((k) => ({ id: k, label: ORDER_LABEL[k] })),
  },
  {
    field: 'practice',
    title: 'Практика',
    choices: [
      { id: 'normal', label: 'как в уроке' },
      { id: 'more', label: 'больше задач и опытов' },
    ],
  },
  {
    field: 'history',
    title: 'История «кто и когда»',
    choices: [
      { id: 'folded', label: 'свёрнута' },
      { id: 'open', label: 'сразу открыта' },
    ],
  },
  {
    field: 'pace',
    title: 'Темп',
    choices: (Object.keys(PACE_LABEL) as (keyof typeof PACE_LABEL)[]).map((k) => ({ id: k, label: PACE_LABEL[k] })),
  },
  {
    field: 'extras',
    title: '«Ещё на сегодня» на главном',
    choices: [
      { id: 'folded', label: 'свёрнуто' },
      { id: 'open', label: 'открыто' },
    ],
  },
];

/**
 * «Как я учусь» — всё, что GENESIS думает о том, как подавать материал этому человеку.
 * Честно разделено: измерено / со слов / предположения. Любое предположение можно отклонить,
 * любую настройку — поменять вручную (тогда автоматика её не трогает).
 */
export function Portrait() {
  const { memory, update, toast } = useMemory();
  const [busy, setBusy] = useState(false);
  const p = portrait(memory);
  const s = memory.learner.strategy;
  const cur = currentStrategy(memory);
  const ai = canAdaptWithAi(memory);

  const refresh = async () => {
    update((m) => adaptLocally(m));
    if (!ai) return toast('Подстройка пересчитана локально (без ИИ).');
    setBusy(true);
    try {
      const msg = await runAiAdaptation(memory, update);
      toast(msg ? `ИИ: ${msg}` : 'ИИ обновил подстройку.');
    } catch (e) {
      toast(`ИИ недоступен (${e instanceof Error ? e.message : String(e)}). Осталась локальная подстройка.`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <TopBar title="Как я учусь" />
      <p className="dim">Темы у всех одни и те же. Подача — длина урока, порядок, практика, темп, тон наставника — подбирается под тебя и уточняется по тому, как идут уроки.</p>

      <div className="card">
        <div className="row between">
          <div className="small faint">{s ? SOURCE_LABEL[s.source] : 'Подстройки ещё нет'}</div>
          {s && <div className="small faint">{formatDate(s.updatedAt)}</div>}
        </div>
        <p style={{ margin: '6px 0 0', fontWeight: 600 }}>{s ? s.summary : 'Пока используется то, что ты выбрал при знакомстве с приложением.'}</p>
        {s && s.reasons.length > 0 && (
          <ul className="small dim" style={{ margin: '10px 0 0', paddingLeft: 18 }}>
            {s.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        )}
        {s?.mentorNote && (
          <p className="small faint" style={{ marginTop: 10 }}>
            Наставнику: {s.mentorNote}
          </p>
        )}
        <div className="row" style={{ gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
          <button className="btn small primary" disabled={busy} onClick={() => void refresh()}>
            {busy ? 'ИИ думает…' : ai ? 'Обновить с ИИ' : 'Пересчитать (без ИИ)'}
          </button>
          {memory.learner.strategyHistory.length > 0 && (
            <button className="btn small" onClick={() => update((m) => revertStrategy(m)) && toast('Возвращена прежняя подстройка.')}>
              Вернуть прежнюю
            </button>
          )}
        </div>
      </div>

      {!memory.learner.intakeDone || memory.learner.intakeSkipped ? (
        <button className="card tap glow" onClick={() => go('intake')}>
          <div style={{ fontWeight: 600 }}>Пройти знакомство · 2–3 минуты</div>
          <div className="small dim">Несколько вопросов о том, как тебе лучше учиться.</div>
        </button>
      ) : null}

      <div className="card group">
        <Fold title="Измерено по урокам" meta={p.measured.length || undefined}>
          {p.measured.length ? <Notes notes={p.measured} /> : <p className="small dim">Пока нечего измерять: пройди пару уроков до конца.</p>}
        </Fold>
        <Fold title="С твоих слов" meta={p.self.length || undefined}>
          {p.self.length ? <Notes notes={p.self} /> : <p className="small dim">Знакомство ещё не пройдено.</p>}
          <button className="btn small" style={{ marginTop: 10 }} onClick={() => go('intake')}>
            {p.self.length ? 'Пройти знакомство заново' : 'Пройти знакомство'}
          </button>
        </Fold>
        <Fold title="Предположения" meta={p.hypotheses.filter((h) => !h.rejected).length || undefined}>
          <p className="small faint" style={{ marginTop: 0 }}>
            Это не факты, а догадки о том, что тебе подходит. Если что-то не про тебя — отклони: подстройка перестанет на это опираться.
          </p>
          {p.hypotheses.length ? (
            p.hypotheses.map((h) => (
              <div
                key={h.id}
                className="note-row"
                style={{
                  opacity: h.rejected ? 0.5 : 1,
                  padding: '8px 0',
                  borderTop: '1px solid var(--border)',
                }}
              >
                <div className="small faint">
                  {h.source === 'ai' ? 'ИИ' : 'Локальное правило (не ИИ)'}
                  {h.rejected ? ' · отклонено' : ''}
                </div>
                <div
                  style={{
                    textDecoration: h.rejected ? 'line-through' : undefined,
                  }}
                >
                  {h.text}
                </div>
                {h.evidence && <div className="small dim">Основание: {h.evidence}</div>}
                <div className="row" style={{ gap: 8, marginTop: 6 }}>
                  {!h.rejected && (
                    <button className="btn small" onClick={() => update((m) => rejectNote(m, h.id))}>
                      Не про меня
                    </button>
                  )}
                  <button
                    className="btn small"
                    onClick={() =>
                      update((m) => {
                        m.learner.notes = m.learner.notes.filter((n) => n.id !== h.id);
                        forget(m, h.id);
                      })
                    }
                  >
                    Удалить
                  </button>
                </div>
              </div>
            ))
          ) : (
            <p className="small dim">Пока нет: они появятся после знакомства и нескольких уроков.</p>
          )}
        </Fold>
        <Fold title="Настроить вручную" meta={memory.learner.locked.length ? `закреплено: ${memory.learner.locked.length}` : undefined}>
          <p className="small faint" style={{ marginTop: 0 }}>
            Что поменяешь здесь — закрепится: автоматическая подстройка это поле больше не трогает.
          </p>
          {FIELDS.map((f) => (
            <div key={f.field} style={{ marginBottom: 12 }}>
              <div className="small dim" style={{ marginBottom: 6 }}>
                {f.title}
                {memory.learner.locked.includes(f.field) ? ' · закреплено' : ''}
              </div>
              <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
                {f.choices.map((c) => (
                  <button
                    key={c.id}
                    className={`btn small ${String(cur[f.field as keyof LearningStrategy]) === c.id ? 'primary' : ''}`}
                    onClick={() => update((m) => setStrategyField(m, f.field, c.id as never))}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
          {memory.learner.locked.length > 0 && (
            <button className="btn small" onClick={() => update((m) => unlockAll(m))}>
              Снять закрепления — пусть подстраивается само
            </button>
          )}
        </Fold>
      </div>
    </>
  );
}

function Notes({ notes }: { notes: PortraitNote[] }) {
  return (
    <div>
      {notes.map((n) => (
        <div key={n.id} style={{ padding: '6px 0', borderTop: '1px solid var(--border)' }}>
          <div>{n.text}</div>
          {n.evidence && <div className="small dim">{n.evidence}</div>}
        </div>
      ))}
    </div>
  );
}
