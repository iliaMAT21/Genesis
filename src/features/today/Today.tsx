import { useMemo } from 'react';
import { useMemory } from '../../ui/MemoryContext';
import { go } from '../../ui/router';
import { recommend, currentProgramDay, dueCards, type Recommendation } from '../../core/learning/engine';
import { MODE_INFO, type LessonMode } from '../../core/types';
import { LESSON_BY_ID } from '../../content/lessons';
import { openPlanDay } from '../program/Program';
import { storageMode, readOnlyReason } from '../../core/memory/db';
import { backupReminderDue } from '../../ui/share';
import { exportBackup } from '../../ui/backup';
import type { PlanDay } from '../../core/types';
import { useState } from 'react';
import { dailyPicks } from '../../core/daily';
import { dailyQuests, dayKey, levelInfo, streak, totalXp } from '../../core/game';
import { ChoiceQuestionView } from '../lesson/BlockView';
import { DISCIPLINE_BY_ID } from '../../content/disciplines';
import { WIDGETS } from '../lab/widgets';

// Рекомендации открываются вне React-дерева, поэтому план передаётся через модульную переменную.
let currentPlan: PlanDay[] = [];
const memoryPlanDay = (day?: number) => currentPlan.find((d) => d.day === day);

const ICON: Record<Recommendation['kind'], string> = {
  'review-cards': '↻',
  'review-topic': '◐',
  continue: '▶',
  gap: '⚑',
  plan: '✦',
  explore: '✧',
  question: '?',
};

export function openRecommendation(r: Recommendation, mode?: LessonMode) {
  switch (r.kind) {
    case 'review-cards':
      return go('review');
    case 'review-topic':
      return r.lessonId ? go(`lesson/${r.lessonId}?review=1`) : go('review');
    case 'question':
      return go('tutor');
    case 'explore':
      return r.topicId ? go(`topic/${r.topicId}`) : go('map');
    case 'plan': {
      if (r.lessonId) return go(`lesson/${r.lessonId}${mode ? `?mode=${mode}` : ''}`);
      const day = memoryPlanDay(r.planDay);
      return day ? openPlanDay(day) : go('program');
    }
    default:
      return r.lessonId ? go(`lesson/${r.lessonId}${mode ? `?mode=${mode}` : ''}`) : r.topicId ? go(`topic/${r.topicId}`) : go('map');
  }
}

export function Today() {
  const { memory, update, toast } = useMemory();
  currentPlan = memory.plan;
  const now = new Date();
  const recs = useMemo(() => recommend(memory, now), [memory]); // eslint-disable-line react-hooks/exhaustive-deps
  const day = currentProgramDay(memory, now);
  const hero = recs.find((r) => r.kind !== 'review-cards') ?? recs[0];
  const extra = recs.filter((r) => r !== hero && ['gap', 'review-topic', 'question'].includes(r.kind)).slice(0, 2);
  const cards = dueCards(memory, now).length;
  const [otherTime, setOtherTime] = useState(false);

  const xp = useMemo(() => totalXp(memory), [memory]);
  const lvl = levelInfo(xp);
  const st = streak(memory, now);
  const quests = dailyQuests(memory, now);
  const picks = dailyPicks(now);
  const riddleToday = memory.game.riddles.find((r) => dayKey(r.date) === dayKey(now));
  const widget = WIDGETS[picks.widget];
  const factDisc = DISCIPLINE_BY_ID[picks.fact.discipline];

  const hour = now.getHours();
  const greet = hour < 5 ? 'Доброй ночи' : hour < 12 ? 'Доброе утро' : hour < 18 ? 'Добрый день' : 'Добрый вечер';
  const name = memory.consent.storeName && memory.profile.name ? `, ${memory.profile.name}` : '';
  const heroLesson = hero?.lessonId ? LESSON_BY_ID[hero.lessonId] : undefined;
  const mode = memory.profile.preferredMode;

  return (
    <>
      <div className="row between">
        <span className="wordmark">GENESIS</span>
        <div className="row" style={{ gap: 6 }}>
          <button className="tag" onClick={() => go('game')} aria-label={`Серия ${st.days} дней, уровень ${lvl.level}`}>
            <span className={st.todayDone ? 'flame on' : 'flame'}>🔥</span> {st.days} · ур. {lvl.level}
          </button>
          <button className="tag" aria-label="Как устроен GENESIS" onClick={() => go('guide')}>
            ?
          </button>
        </div>
      </div>
      <h1 style={{ marginTop: 18 }}>
        {greet}
        {name}
      </h1>
      <button className="link-row" onClick={() => go('program')}>
        День {Math.min(day, 99)} из 30 · задания {quests.filter((q) => q.done).length} из 3 ›
      </button>
      {readOnlyReason && <div className="banner danger">{readOnlyReason}</div>}
      {!readOnlyReason && backupReminderDue(memory.settings.lastExportAt, Object.keys(memory.progress).length > 0) && (
        <div className="banner warn">
          <div>Резервной копии давно не было. Если удалить приложение с экрана «Домой», прогресс может пропасть.</div>
          <button className="btn small" style={{ marginTop: 8 }} onClick={() => exportBackup(memory, update, toast, false)}>
            Сохранить копию
          </button>
        </div>
      )}
      {storageMode === 'session' && (
        <div className="card small" style={{ borderColor: 'var(--amber)' }}>
          Этот браузер не даёт сохранять данные: прогресс пропадёт после закрытия. Открой GENESIS в Safari или с экрана «Домой».
        </div>
      )}

      {hero && (
        <div className="card hero">
          <div className="eyebrow">{hero.kind === 'plan' ? 'Урок дня' : hero.kind === 'continue' ? 'Продолжим' : 'Рекомендация'}</div>
          <div className="hero-glyph">{heroLesson?.glyph ?? ICON[hero.kind]}</div>
          <h2 className="hero-title">{heroLesson?.title ?? hero.title}</h2>
          <p className="dim small" style={{ margin: 0 }}>
            {heroLesson?.subtitle ?? hero.reason}
          </p>
          {heroLesson ? (
            <>
              <button className="btn primary block" style={{ marginTop: 16 }} onClick={() => openRecommendation(hero, mode)}>
                Начать · {MODE_INFO[mode].minutes} мин
              </button>
              {!otherTime ? (
                <button className="link-row center" onClick={() => setOtherTime(true)}>
                  Другое время
                </button>
              ) : (
                <div className="grid2" style={{ marginTop: 10 }}>
                  {(Object.keys(MODE_INFO) as LessonMode[])
                    .filter((m) => m !== mode)
                    .map((m) => (
                      <button key={m} className="btn small" onClick={() => openRecommendation(hero, m)}>
                        {MODE_INFO[m].minutes} мин · {MODE_INFO[m].short}
                      </button>
                    ))}
                </div>
              )}
            </>
          ) : (
            <button className="btn primary block" style={{ marginTop: 16 }} onClick={() => openRecommendation(hero)}>
              Начать
            </button>
          )}
        </div>
      )}

      {cards > 0 && (
        <button className="card tap" onClick={() => go('review')}>
          <div className="row">
            <span style={{ fontSize: 22 }}>↻</span>
            <div className="spacer">
              <h3 style={{ margin: 0 }}>Повторить · {cards}</h3>
              <div className="small dim">2–3 минуты, пока не забылось.</div>
            </div>
            <span className="faint">›</span>
          </div>
        </button>
      )}

      {extra.map((r, i) => (
        <button key={i} className="card tap" onClick={() => openRecommendation(r)}>
          <div className="row" style={{ alignItems: 'flex-start' }}>
            <span style={{ fontSize: 18, width: 24, textAlign: 'center' }}>{ICON[r.kind]}</span>
            <div className="spacer">
              <div style={{ fontWeight: 600 }}>{r.title}</div>
              <div className="small dim">{r.reason}</div>
            </div>
          </div>
        </button>
      ))}

      <h2>Сегодня новое</h2>

      <div className="card daily riddle">
        <div className="eyebrow">🧩 Загадка дня</div>
        <div style={{ marginTop: 10 }}>
          <ChoiceQuestionView
            q={picks.riddle.q}
            answered={riddleToday && riddleToday.questionId === picks.riddle.q.id ? riddleToday.chosen : undefined}
            onAnswer={(c) =>
              update((m) => {
                if (m.game.riddles.some((r) => dayKey(r.date) === dayKey(new Date()))) return;
                m.game.riddles.push({ date: new Date().toISOString(), questionId: picks.riddle.q.id, chosen: c, correct: c === picks.riddle.q.correct });
              })
            }
          />
        </div>
        {riddleToday && (
          <button className="link-row" onClick={() => go(`lesson/${picks.riddle.lesson.id}`)}>
            Из урока «{picks.riddle.lesson.title}» ›
          </button>
        )}
      </div>

      <div className="card daily fact" style={{ borderColor: `${factDisc.color}55` }}>
        <div className="eyebrow" style={{ color: factDisc.color }}>
          ✦ Факт дня · {factDisc.title}
        </div>
        <p style={{ marginTop: 10 }}>{picks.fact.text}</p>
        <p className="dim small" style={{ fontStyle: 'italic', margin: 0 }}>
          {picks.fact.think}
        </p>
      </div>

      <button className="card tap daily lab" onClick={() => go(`lab/${picks.widget}`)}>
        <div className="eyebrow">⚗ Эксперимент дня</div>
        <div className="row" style={{ marginTop: 8 }}>
          <div className="spacer">
            <h3 style={{ margin: 0 }}>{widget.title}</h3>
            <div className="small dim">{widget.description}</div>
          </div>
          <span className="faint">›</span>
        </div>
      </button>

      <button className="link-row center" style={{ marginTop: 8 }} onClick={() => go('lab')}>
        Все эксперименты ›
      </button>

      <h2>Мышление</h2>
      <div className="grid3">
        <button className="card tap center" style={{ margin: 0 }} onClick={() => go('ask')}>
          <div style={{ fontSize: 22 }}>?</div>
          <div className="small">Мой вопрос</div>
        </button>
        <button className="card tap center" style={{ margin: 0 }} onClick={() => go('hypotheses')}>
          <div style={{ fontSize: 22 }}>⚖</div>
          <div className="small">Гипотезы</div>
        </button>
        <button className="card tap center" style={{ margin: 0 }} onClick={() => go('report')}>
          <div style={{ fontSize: 22 }}>▤</div>
          <div className="small">Неделя</div>
        </button>
      </div>
    </>
  );
}
