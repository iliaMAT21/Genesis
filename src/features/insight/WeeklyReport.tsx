import { useMemory } from '../../ui/MemoryContext';
import { TopBar, formatDate } from '../../ui/components';
import { go } from '../../ui/router';
import { weeklyReport } from '../../core/insight/report';
import { TOPIC_BY_ID } from '../../content/disciplines';
import { LEVEL_LABEL, type UnderstandingLevel } from '../../core/learning/mastery';

/** Недельный отчёт: что сделано, что закрепилось, что повторить. Без оценок способностей. */
export function WeeklyReport() {
  const { memory } = useMemory();
  const r = weeklyReport(memory, new Date());
  const project = r.projectDayId ? memory.plan.find((d) => d.id === r.projectDayId) : undefined;
  const Stat = ({ label, value }: { label: string; value: string | number }) => (
    <div className="card" style={{ margin: 0 }}>
      <div className="stat">
        <span>{label}</span>
        <b>{value}</b>
      </div>
    </div>
  );

  return (
    <>
      <TopBar title="Неделя" />
      <h1>Отчёт за неделю</h1>
      <p className="dim small">
        {formatDate(r.from)} — {formatDate(r.to)}. Только то, что записано в памяти: действия и доказательства. Это не оценка способностей.
      </p>
      <div className="grid2">
        <Stat label="Дней с занятиями" value={r.activeDays} />
        <Stat label="Тестов" value={r.quizzes.count ? `${r.quizzes.count} · ${r.quizzes.avgPercent}%` : 0} />
        <Stat label="Задач решено" value={r.problems.solved} />
        <Stat label="Объяснений" value={r.explanations} />
      </div>

      {r.strong.length > 0 && <h2>Закрепилось</h2>}
      {r.strong.map((s) => (
        <button key={s.topicId} className="card tap row between" onClick={() => go(`topic/${s.topicId}`)}>
          <span>{TOPIC_BY_ID[s.topicId]?.title}</span>
          <span className="small faint">
            {s.level}/5 · {LEVEL_LABEL[s.level as UnderstandingLevel]}
          </span>
        </button>
      ))}

      {(r.weak.length > 0 || r.dueForReview.length > 0) && <h2>Стоит повторить</h2>}
      {[...new Set([...r.weak, ...r.dueForReview])].map((id) => (
        <button key={id} className="card tap" onClick={() => go(`topic/${id}`)}>
          {TOPIC_BY_ID[id]?.title ?? id}
          <div className="small faint">{r.weak.includes(id) ? 'был тест ниже 80% или активное заблуждение' : 'подошёл срок повторения'}</div>
        </button>
      ))}

      {r.newMisconceptions.length > 0 && (
        <>
          <h2>Ловушки, в которые попал</h2>
          {r.newMisconceptions.map((t, i) => (
            <div key={i} className="small dim">
              · {t}
            </div>
          ))}
          {r.resolvedMisconceptions > 0 && <div className="small" style={{ color: 'var(--green)', marginTop: 6 }}>Исправлено за неделю: {r.resolvedMisconceptions}</div>}
        </>
      )}

      <h2>Дальше</h2>
      {r.nextStep && <div className="card">{r.nextStep}</div>}
      {project && (
        <button className="card tap glow" onClick={() => go(`day/${project.id}`)}>
          <div className="small faint">Междисциплинарный проект</div>
          <div style={{ fontWeight: 600 }}>{project.title}</div>
        </button>
      )}
      {r.activeDays === 0 && <p className="small dim">На этой неделе занятий не было. Ничего страшного: программа не сгорает и не наказывает за пропуски. Начни с одного короткого урока.</p>}
    </>
  );
}
