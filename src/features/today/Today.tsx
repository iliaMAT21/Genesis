import { useMemo } from 'react';
import { useMemory } from '../../ui/MemoryContext';
import { go } from '../../ui/router';
import { recommend, currentProgramDay, dueCards, type Recommendation } from '../../core/learning/engine';
import { masteryState, understandingScore } from '../../core/learning/mastery';
import { MODE_INFO, type LessonMode } from '../../core/types';
import { INTRO_MODULE, LESSON_BY_ID } from '../../content/lessons';
import { ProgressRing, StateDot } from '../../ui/components';
import { openPlanDay } from '../program/Program';
import { storageMode } from '../../core/memory/db';
import type { PlanDay } from '../../core/types';
import { GOAL_BY_ID } from '../../core/personal';

const sameDay = (iso: string | undefined, now: Date) => !!iso && new Date(iso).toDateString() === now.toDateString();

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
  const { memory } = useMemory();
  currentPlan = memory.plan;
  const now = new Date();
  const recs = useMemo(() => recommend(memory, now), [memory]); // eslint-disable-line react-hooks/exhaustive-deps
  const day = currentProgramDay(memory, now);
  const hero = recs.find((r) => r.kind !== 'review-cards') ?? recs[0];
  const rest = recs.filter((r) => r !== hero);
  const cards = dueCards(memory, now).length;

  const foundation = INTRO_MODULE.map((l) => ({ lesson: l, state: masteryState(memory.progress[l.topicId], now), score: understandingScore(memory.progress[l.topicId], now) }));
  const avg = foundation.reduce((s, x) => s + x.score, 0) / foundation.length;

  const hour = now.getHours();
  const greet = hour < 5 ? 'Доброй ночи' : hour < 12 ? 'Доброе утро' : hour < 18 ? 'Добрый день' : 'Добрый вечер';
  const name = memory.consent.storeName && memory.profile.name ? `, ${memory.profile.name}` : '';

  const heroLesson = hero?.lessonId ? LESSON_BY_ID[hero.lessonId] : undefined;
  const lessonToday = Object.values(memory.progress).some((p) => sameDay(p.lastStudiedAt, now));
  const explainedToday = memory.answers.some((a) => a.kind === 'explanation' && sameDay(a.date, now));
  const goal = memory.profile.goal ? GOAL_BY_ID[memory.profile.goal] : undefined;

  return (
    <>
      <div className="row between">
        <span className="wordmark">GENESIS</span>
        <div className="row" style={{ gap: 8 }}>
          <button className="tag" onClick={() => go('program')}>
            День {Math.min(day, 99)} из 30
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
      <p className="dim">Куда отправимся сегодня?</p>
      {storageMode === 'session' && (
        <div className="card small" style={{ borderColor: 'var(--amber)' }}>
          Этот браузер не даёт сохранять данные: прогресс пропадёт после закрытия. Открой GENESIS в Safari или с экрана «Домой».
        </div>
      )}

      <div className="card">
        <div className="eyebrow" style={{ marginBottom: 4 }}>
          План на сегодня
        </div>
        {[
          { done: lessonToday, label: hero?.lessonId ? `Урок: ${heroLesson?.title ?? hero.title}` : 'Урок дня', hint: 'выбери длину ниже', act: () => hero && openRecommendation(hero, memory.profile.preferredMode) },
          { done: explainedToday, label: 'Объяснить своими словами', hint: 'внутри урока; без этого тема не засчитывается', act: () => hero && openRecommendation(hero, memory.profile.preferredMode) },
          { done: cards === 0, label: cards > 0 ? `Повторить: ${cards} ${cards === 1 ? 'вопрос' : cards < 5 ? 'вопроса' : 'вопросов'}` : 'Повторение', hint: cards > 0 ? '2–3 минуты' : 'на сегодня повторять нечего', act: () => cards > 0 && go('review') },
        ].map((s, i) => (
          <button key={i} className={`daystep ${s.done ? 'done' : ''}`} onClick={s.act}>
            <span className="box">{s.done ? '✓' : ''}</span>
            <span className="spacer">
              <span style={{ display: 'block', fontWeight: 600 }}>{s.label}</span>
              <span className="small faint">{s.hint}</span>
            </span>
          </button>
        ))}
        {goal && <div className="small faint" style={{ marginTop: 6 }}>Цель: {goal.label.toLowerCase()}. Изменить — в «Памяти».</div>}
      </div>

      {hero && (
        <div className="card glow">
          <div className="eyebrow">{hero.kind === 'plan' ? 'Следующий шаг маршрута' : 'Рекомендация'}</div>
          <div className="row" style={{ marginTop: 10, alignItems: 'flex-start' }}>
            <div style={{ fontSize: 30, lineHeight: 1, minWidth: 36 }}>{heroLesson?.glyph ?? ICON[hero.kind]}</div>
            <div>
              <h3 style={{ fontSize: 19 }}>{hero.title}</h3>
              <p className="dim small" style={{ margin: 0 }}>
                {heroLesson?.subtitle ?? hero.reason}
              </p>
              {heroLesson && hero.reason && (
                <p className="faint small" style={{ margin: '6px 0 0' }}>
                  Почему сейчас: {hero.reason.charAt(0).toLowerCase() + hero.reason.slice(1)}
                </p>
              )}
            </div>
          </div>
          {heroLesson ? (
            <>
              <div className="faint small" style={{ margin: '14px 0 8px' }}>
                Сколько у тебя времени?
              </div>
              <div className="grid2">
                {(Object.keys(MODE_INFO) as LessonMode[]).map((m) => (
                  <button key={m} className={`btn small ${m === memory.profile.preferredMode ? 'primary' : ''}`} onClick={() => openRecommendation(hero, m)}>
                    {MODE_INFO[m].minutes} мин · {MODE_INFO[m].short}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <button className="btn primary block" style={{ marginTop: 14 }} onClick={() => openRecommendation(hero)}>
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
              <h3>Повторение · {cards}</h3>
              <div className="small dim">2–3 минуты. Лучшее время закрепить — до того, как забудется.</div>
            </div>
            <span className="faint">›</span>
          </div>
        </button>
      )}

      {rest.filter((r) => r.kind !== 'review-cards').length > 0 && <h2>Ещё варианты</h2>}
      {rest
        .filter((r) => r.kind !== 'review-cards')
        .map((r, i) => (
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

      <h2>Фундамент</h2>
      <div className="card">
        <div className="row">
          <ProgressRing value={avg} size={72} />
          <div className="spacer">
            <div style={{ fontWeight: 600 }}>Понимание вводного модуля</div>
            <div className="small dim">Считается по тестам, объяснениям и отложенным повторениям — не по прочитанному.</div>
          </div>
        </div>
        <div className="stack" style={{ marginTop: 14 }}>
          {foundation.map(({ lesson, state }) => (
            <button key={lesson.id} className="row" style={{ background: 'none', border: 'none', padding: '6px 0', textAlign: 'left' }} onClick={() => go(`topic/${lesson.topicId}`)}>
              <StateDot state={state} />
              <span className="spacer" style={{ fontSize: 15 }}>
                {lesson.title}
              </span>
              <span className="faint">›</span>
            </button>
          ))}
        </div>
      </div>

      <div className="grid2" style={{ marginTop: 4 }}>
        <button className="card tap" onClick={() => go('tutor')}>
          <div style={{ fontSize: 22 }}>✧</div>
          <div style={{ fontWeight: 600, marginTop: 6 }}>Спросить</div>
          <div className="small dim">Свой вопрос наставнику</div>
        </button>
        <button className="card tap" onClick={() => go('lab')}>
          <div style={{ fontSize: 22 }}>⚗</div>
          <div style={{ fontWeight: 600, marginTop: 6 }}>Эксперимент</div>
          <div className="small dim">Интерактивные симуляции</div>
        </button>
      </div>
    </>
  );
}
