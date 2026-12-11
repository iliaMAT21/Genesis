import { useMemo, useState } from 'react';
import { useMemory } from '../../ui/MemoryContext';
import { gradeCard, todaysReview } from '../../core/learning/engine';
import type { Grade } from '../../core/learning/srs';
import { LESSON_BY_ID, LESSON_BY_TOPIC } from '../../content/lessons';
import { TOPIC_BY_ID } from '../../content/disciplines';
import { masteryState } from '../../core/learning/mastery';
import { TopBar, Empty, StateDot } from '../../ui/components';
import { go } from '../../ui/router';

const GRADES: { g: Grade; label: string; hint: string }[] = [
  { g: 0, label: 'Не помню', hint: 'завтра' },
  { g: 1, label: 'С трудом', hint: 'скоро' },
  { g: 2, label: 'Помню', hint: 'позже' },
  { g: 3, label: 'Легко', hint: 'нескоро' },
];

export function Review() {
  const { memory, update } = useMemory();
  const now = new Date();
  // Очередь фиксируется при открытии экрана, чтобы карточки не «прыгали» после оценки.
  // Порция на сегодня ограничена: повторение — короткое вкрапление, а не бесконечная очередь.
  const portion = useMemo(() => todaysReview(memory, now), []); // eslint-disable-line react-hooks/exhaustive-deps
  const queue = portion.cardIds;
  const [idx, setIdx] = useState(0);
  const [shown, setShown] = useState(false);
  const topics = portion.topicIds;

  const cardId = queue[idx];
  const state = cardId ? memory.cards[cardId] : undefined;
  const def = state ? LESSON_BY_ID[state.lessonId]?.cards.find((c) => c.id === cardId) : undefined;

  return (
    <>
      <TopBar title="Повторение" onBack={() => go('today')} />
      <div className="eyebrow">Интервальное повторение</div>
      <h1>Вспомни, не подглядывая</h1>
      <p className="dim small">Сначала попытайся вспомнить ответ сам — именно усилие извлечения укрепляет память. Затем честно оцени себя. Порция на сегодня небольшая: остальное подождёт своего срока.</p>

      {queue.length > 0 && idx < queue.length && def ? (
        <div className="card glow" key={cardId}>
          <div className="row between small faint">
            <span>{LESSON_BY_ID[state!.lessonId]?.title}</span>
            <span>
              {idx + 1} / {queue.length}
            </span>
          </div>
          <h2 style={{ marginTop: 14 }}>{def.front}</h2>
          {shown ? (
            <>
              <p className="lesson-block" style={{ color: 'var(--cyan)', fontSize: 17.5 }}>
                {def.back}
              </p>
              <div className="grid2">
                {GRADES.map(({ g, label, hint }) => (
                  <button
                    key={g}
                    className={`btn small ${g === 2 ? 'primary' : ''}`}
                    onClick={() => {
                      update((m) => gradeCard(m, cardId, g));
                      setShown(false);
                      setIdx(idx + 1);
                    }}
                  >
                    {label} <span className="faint small">· {hint}</span>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <button className="btn primary block" style={{ marginTop: 10 }} onClick={() => setShown(true)}>
              Показать ответ
            </button>
          )}
        </div>
      ) : queue.length > 0 ? (
        <div className="card">
          <h3>На сегодня закреплено ✓</h3>
          <p className="dim small" style={{ margin: 0 }}>
            Следующие появятся, когда подойдёт их срок. Дальше — новое.
          </p>
          <button className="btn primary block" style={{ marginTop: 12 }} onClick={() => go('today')}>
            К новому
          </button>
        </div>
      ) : (
        <Empty title="На сегодня повторять нечего" text="Карточки появляются после первого прохождения урока и возвращаются через 1, 3, 7… дней — понемногу, не больше нескольких в день." />
      )}

      {topics.length > 0 && (
        <>
          <h2>Проверка тем</h2>
          <p className="dim small">Короткая отложенная проверка (3 вопроса в случайном порядке) подтверждает, что понимание сохранилось.</p>
          {topics.map((id) => (
            <button key={id} className="card tap" onClick={() => go(`lesson/${LESSON_BY_TOPIC[id].id}?review=1`)}>
              <div className="row">
                <StateDot state={masteryState(memory.progress[id], now)} />
                <span className="spacer" style={{ fontWeight: 600 }}>
                  {TOPIC_BY_ID[id]?.title}
                </span>
                <span className="faint">›</span>
              </div>
            </button>
          ))}
        </>
      )}
    </>
  );
}
