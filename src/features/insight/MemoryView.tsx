import { forget } from '../../core/sync/merge';
import type { DisciplineId } from '../../core/types';
import { useMemory } from '../../ui/MemoryContext';
import { TopBar, formatDate } from '../../ui/components';
import { go } from '../../ui/router';
import { understandingLevel, CONFIDENCE_LABEL } from '../../core/learning/mastery';
import { TOPIC_BY_ID, DISCIPLINE_BY_ID } from '../../content/disciplines';
import { GOAL_BY_ID, LEVEL_BY_ID } from '../../core/personal';

/**
 * Что GENESIS знает обо мне — три полки:
 *  подтверждено (доказательства: тесты, задачи, отложенные проверки),
 *  наблюдения (что записано, но не доказывает понимание),
 *  предположения (самооценка и выводы системы, которые могут быть неверны).
 */
export function MemoryView() {
  const { memory, update } = useMemory();
  const topics = Object.values(memory.progress)
    .map((p) => ({ p, r: understandingLevel(p) }))
    .sort((a, b) => b.r.level - a.r.level);
  const confirmed = topics.filter((x) => x.r.level >= 2);
  const lastDiag = memory.diagnostics.at(-1);

  return (
    <>
      <TopBar title="Память" />
      <h1>Что GENESIS знает обо мне</h1>
      <p className="dim small">Записи разделены по надёжности. Всё хранится только на этом устройстве; любую запись можно удалить в Профиле.</p>

      <h2>Подтверждено доказательствами</h2>
      {confirmed.length === 0 && <p className="small dim">Пока нет. Подтверждение — это тест ≥ 80% вместе со своим объяснением, решённые задачи и проверки через время.</p>}
      {confirmed.map(({ p, r }) => (
        <button key={p.topicId} className="card tap" onClick={() => go(`topic/${p.topicId}`)}>
          <div className="row between">
            <b>{TOPIC_BY_ID[p.topicId]?.title ?? p.topicId}</b>
            <span className="small faint">
              {r.level}/5 · {r.label}
            </span>
          </div>
          <div className="small faint">{CONFIDENCE_LABEL[r.confidence]}</div>
          {r.evidence.map((e, i) => (
            <div key={i} className="small dim">
              · {e}
            </div>
          ))}
        </button>
      ))}
      {lastDiag && (
        <div className="card small">
          Итоговая диагностика {formatDate(lastDiag.date)}: {lastDiag.score} из {lastDiag.total}.
        </div>
      )}

      <h2>Наблюдения</h2>
      <div className="card small">
        <div>· Начато тем: {topics.length}, из них на уровне «Знакомство»: {topics.filter((x) => x.r.level === 1).length}</div>
        <div>· Свободных ответов и объяснений: {memory.answers.length} (ждут проверки ИИ: {memory.answers.filter((a) => a.aiReview === 'pending').length})</div>
        <div>· Вопросов задано: {memory.questions.length}, без ответа: {memory.questions.filter((q) => q.status === 'open').length}</div>
        <div>· Замеченных ловушек мышления: {memory.misconceptions.length}, исправлено: {memory.misconceptions.filter((m) => m.resolved).length}</div>
        <div>· Гипотез: {memory.hypotheses.length}</div>
        <div className="faint" style={{ marginTop: 6 }}>Свободный текст сам по себе не доказывает понимание: без ИИ его не проверить, поэтому он хранится как наблюдение.</div>
      </div>
      {memory.misconceptions.filter((m) => !m.resolved).slice(0, 5).map((mc) => (
        <div key={mc.id} className="small dim">
          · Ловушка: {mc.text} ({TOPIC_BY_ID[mc.topicId]?.title})
        </div>
      ))}

      <h2>Предположения</h2>
      <p className="small faint">Это не факты обо мне, а гипотезы: самооценка и выводы системы. Исправь, если не так.</p>
      <div className="card small">
        <div>· Цель: {memory.profile.goal ? GOAL_BY_ID[memory.profile.goal]?.label : 'не указана'} (со слов)</div>
        <div>· Стартовый уровень в математике и физике: {memory.profile.startLevel ? LEVEL_BY_ID[memory.profile.startLevel]?.label : 'не указан'} (самооценка, проверяется тестами)</div>
        <div>· Интересы: {memory.profile.interests.map((d) => DISCIPLINE_BY_ID[d as DisciplineId]?.title).join(', ') || 'не указаны'} (выбор и темы вопросов)</div>
      </div>
      {memory.gaps.filter((g) => !g.resolved).map((g, i) => (
        <div key={i} className="card small row between">
          <div>
            Возможный пробел: {TOPIC_BY_ID[g.topicId]?.title}
            <div className="faint">{g.reason}</div>
          </div>
          <button className="btn small ghost" aria-label="Не согласен — убрать" onClick={() => update((m) => {
              m.gaps = m.gaps.filter((x) => !(x.topicId === g.topicId && x.reason === g.reason));
              forget(m, `gap:${g.topicId}|${g.reason}`);
            })}>
            ✕
          </button>
        </div>
      ))}
      <button className="btn block" style={{ marginTop: 12 }} onClick={() => go('me')}>
        Изменить или удалить записи
      </button>
    </>
  );
}
