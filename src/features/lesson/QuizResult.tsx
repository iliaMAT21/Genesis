import type { Lesson } from '../../core/types';
import type { QuizOutcome } from '../../core/learning/engine';
import { MASTERY_LABEL } from '../../core/learning/mastery';
import { useMemory } from '../../ui/MemoryContext';
import { ProgressRing, StateDot } from '../../ui/components';
import { go } from '../../ui/router';
import { TOPIC_BY_ID } from '../../content/disciplines';

const KIND_LABEL = { primary: 'Первоисточник', textbook: 'Учебник', encyclopedia: 'Энциклопедия', popular: 'Научпоп', data: 'Данные' } as const;

export function QuizResult({ lesson, outcome, onRetry }: { lesson: Lesson; outcome: QuizOutcome; onRetry: () => void }) {
  const { memory } = useMemory();
  const p = memory.progress[lesson.topicId];
  const hasExplanation = (p?.explanations ?? 0) > 0;

  return (
    <div className="lesson-block">
      <div className="row" style={{ gap: 18 }}>
        <ProgressRing value={outcome.score} size={84} stroke={7} label={`${outcome.correct}/${outcome.total}`} />
        <div>
          <div className="eyebrow">Результат</div>
          <h2 style={{ margin: '4px 0' }}>{outcome.passed ? 'Понимание подтверждено' : outcome.score >= 0.6 ? 'Почти. Есть что уточнить' : 'Давай попробуем иначе'}</h2>
          <div className="row small dim" style={{ gap: 8 }}>
            <StateDot state={outcome.stateBefore} /> {MASTERY_LABEL[outcome.stateBefore]} → <StateDot state={outcome.stateAfter} /> {MASTERY_LABEL[outcome.stateAfter]}
          </div>
        </div>
      </div>

      {outcome.passed && !hasExplanation && (
        <div className="card">
          <p className="small" style={{ margin: 0 }}>
            Тест пройден, но тема станет «освоенной» только после того, как ты объяснишь её своими словами (блок «Объясни своими словами»). Это не формальность: объяснение показывает, что знание твоё, а не узнанное.
          </p>
        </div>
      )}
      {outcome.passed && hasExplanation && (
        <div className="card">
          <p className="small" style={{ margin: 0 }}>
            Следующая проверка — через {p?.srs.intervalDays ?? 1} {p?.srs.intervalDays === 1 ? 'день' : 'дн.'}. Отложенные проверки подтверждают, что знание закрепилось надолго.
          </p>
        </div>
      )}

      {outcome.wrong.length > 0 && (
        <>
          <h2>Разбор ошибок</h2>
          {outcome.wrong.map(({ question, chosen }) => (
            <div className="card" key={question.id}>
              <div style={{ fontWeight: 600, marginBottom: 8 }}>{question.prompt}</div>
              <div className="feedback bad">Твой ответ: {question.options[chosen]?.text}. {question.options[chosen]?.feedback}</div>
              <div className="feedback good" style={{ marginTop: 8 }}>
                Верно: {question.options[question.correct].text}. {question.options[question.correct].feedback}
              </div>
              {question.options[chosen]?.misconception && <div className="faint small" style={{ marginTop: 8 }}>Записано в память как ловушка мышления: «{question.options[chosen].misconception}»</div>}
            </div>
          ))}
        </>
      )}

      {outcome.needsAltExplanation && (
        <div className="card glow">
          <div className="eyebrow">Объяснение другим способом</div>
          <h3 style={{ marginTop: 8 }}>{lesson.altExplanation.title}</h3>
          {lesson.altExplanation.paragraphs.map((t, i) => (
            <p key={i}>{t}</p>
          ))}
          <button
            className="btn block"
            onClick={() => {
              sessionStorage.setItem('genesis-detour', JSON.stringify({ intent: 'explain-differently', lessonId: lesson.id, question: `Я не до конца понял урок «${lesson.title}». Объясни главную идею по-другому.` }));
              go('tutor');
            }}
          >
            Разобрать с наставником
          </button>
        </div>
      )}

      {(outcome.gapTopics.length > 0 || outcome.planChanges.length > 0) && (
        <div className="card">
          <div className="eyebrow">Программа адаптирована</div>
          {outcome.gapTopics.map((g) => (
            <p key={g} className="small" style={{ marginTop: 8 }}>
              Ошибки указывают на пробел в теме «{TOPIC_BY_ID[g]?.title}». Это нормально: это фундамент, который стоит укрепить.
            </p>
          ))}
          {outcome.planChanges.map((c, i) => (
            <p key={i} className="small dim">
              • {c}
            </p>
          ))}
        </div>
      )}

      <h2>Проверяемые источники</h2>
      <div className="card">
        {lesson.sources.map((s, i) => (
          <div key={i} style={{ padding: '8px 0', borderBottom: i < lesson.sources.length - 1 ? '1px solid var(--border)' : 'none' }}>
            <div className="small faint">{KIND_LABEL[s.kind]}</div>
            {s.url ? (
              <a href={s.url} target="_blank" rel="noreferrer">
                {s.title}
              </a>
            ) : (
              <div>{s.title}</div>
            )}
            <div className="small dim">
              {[s.author, s.year].filter(Boolean).join(', ')}
            </div>
          </div>
        ))}
      </div>

      <div className="stack" style={{ marginTop: 18 }}>
        {!outcome.passed && (
          <button className="btn primary block" onClick={onRetry}>
            Пройти проверку ещё раз
          </button>
        )}
        <button className={`btn block ${outcome.passed ? 'primary' : ''}`} onClick={() => go('today')}>
          {outcome.passed ? 'Дальше по маршруту' : 'Вернуться позже'}
        </button>
        <button className="btn ghost block" onClick={() => go(`topic/${lesson.topicId}`)}>
          Тема на карте знаний
        </button>
      </div>
    </div>
  );
}
