import { useMemo } from 'react';
import { useMemory } from '../../ui/MemoryContext';
import { go } from '../../ui/router';
import { recommend, todaysReview, nextPlanDay, isPlanDayDone, type Recommendation } from '../../core/learning/engine';
import { pathPosition, PATH_STAGES } from '../../content/path';
import { MODE_INFO, type LessonMode } from '../../core/types';
import { LESSON_BY_ID } from '../../content/lessons';
import { openPlanDay } from '../program/Program';
import { storageMode, readOnlyReason } from '../../core/memory/db';
import { backupReminderDue } from '../../ui/share';
import { exportBackup } from '../../ui/backup';
import type { PlanDay } from '../../core/types';
import { dailyPicks } from '../../core/daily';
import { dayKey } from '../../core/game';
import { ChoiceQuestionView } from '../lesson/BlockView';
import { DISCIPLINE_BY_ID } from '../../content/disciplines';
import { WIDGETS } from '../lab/widgets';
import { intakeDue } from '../../core/learner/intake';
import { currentStrategy, newLessonsPerDay } from '../../core/learner/strategy';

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
  // Главный шаг — всегда новое. Повторение пройденного не занимает его место.
  const hero = recs.find((r) => r.kind !== 'review-cards' && r.kind !== 'review-topic') ?? recs[0];
  const portion = todaysReview(memory, now);
  const portionSize = portion.cardIds.length + portion.topicIds.length * 3;
  const heroIsReview = hero?.kind === 'review-cards' || hero?.kind === 'review-topic';

  const picks = dailyPicks(now);
  const riddleToday = memory.game.riddles.find((r) => dayKey(r.date) === dayKey(now));
  const widget = WIDGETS[picks.widget];
  const factDisc = DISCIPLINE_BY_ID[picks.fact.discipline];

  const hour = now.getHours();
  const greet = hour < 5 ? 'Доброй ночи' : hour < 12 ? 'Доброе утро' : hour < 18 ? 'Добрый день' : 'Добрый вечер';
  const name = memory.consent.storeName && memory.profile.name ? `, ${memory.profile.name}` : '';
  const heroLesson = hero?.lessonId ? LESSON_BY_ID[hero.lessonId] : undefined;
  const mode = memory.profile.preferredMode;

  // Путь: где ты сейчас. Если герой — день программы, берём его; иначе — следующий день маршрута.
  const next = nextPlanDay(memory, now);
  const heroDay = hero?.kind === 'plan' ? memory.plan.find((d) => d.day === hero.planDay) : undefined;
  const pos = pathPosition(memory.plan, heroDay ?? next);
  const doneDays = memory.plan.filter((d) => isPlanDayDone(memory, d, now)).length;
  const why = (hero?.kind === 'plan' ? pos?.why : hero?.reason) ?? heroLesson?.subtitle;

  // Подстройка под человека: темп (сколько нового в день) и что показывать на главном.
  const strategy = currentStrategy(memory);
  const newToday = memory.learner.sessions.filter((s) => s.finished && dayKey(s.updatedAt) === dayKey(now)).length;
  const enoughNew = !!memory.learner.strategy && newToday >= newLessonsPerDay(strategy) && hero?.kind === 'plan';
  const meet = intakeDue(memory);

  return (
    <>
      <span className="wordmark">GENESIS</span>
      <h1 style={{ marginTop: 18 }}>
        {greet}
        {name}
      </h1>

      {pos && (
        <button className="path-strip" onClick={() => go('program')} aria-label={`Этап ${pos.stageNumber} из ${PATH_STAGES.length}: ${pos.stage.title}. Открыть весь путь`}>
          <div className="path-segs" aria-hidden="true">
            {PATH_STAGES.map((s, i) => (
              <i key={s.id} className={i + 1 < pos.stageNumber ? 'done' : i + 1 === pos.stageNumber ? 'now' : ''} />
            ))}
          </div>
          <div className="small dim">
            Этап {pos.stageNumber} из {PATH_STAGES.length} · <b style={{ color: 'var(--text)' }}>{pos.stage.title}</b> · пройдено {doneDays} из {memory.plan.length} ›
          </div>
        </button>
      )}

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

      {meet && (
        <div className="card hero">
          <div className="eyebrow">Сначала познакомимся</div>
          <div className="hero-glyph">✦</div>
          <h2 className="hero-title">Как тебе лучше учиться?</h2>
          <p className="why">
            <span className="faint">Зачем. </span>
            Пара минут вопросов — и GENESIS подстроит подачу под тебя: длину уроков, порядок, практику, темп. Темы останутся те же.
          </p>
          <button className="btn primary block" style={{ marginTop: 16 }} onClick={() => go('intake')}>
            Познакомиться
          </button>
        </div>
      )}

      {hero && !meet && enoughNew && (
        <div className="card hero">
          <div className="eyebrow">На сегодня нового достаточно</div>
          <div className="hero-glyph">☾</div>
          <h2 className="hero-title">Ты прошёл новых уроков: {newToday}</h2>
          <p className="why">
            <span className="faint">Почему. </span>
            Под твой темп ({strategy.pace === 'gentle' ? 'спокойный' : strategy.pace === 'fast' ? 'быстрый' : 'обычный'}) новое лучше усваивается, если дать ему отлежаться. Темп можно поменять в «Профиль → Как я учусь».
          </p>
          <button className="btn block" style={{ marginTop: 16 }} onClick={() => openRecommendation(hero, heroLesson ? mode : undefined)}>
            Всё равно дальше: {heroLesson?.title ?? hero.title}
          </button>
        </div>
      )}

      {hero && !meet && !enoughNew && (
        <div className="card hero">
          <div className="eyebrow">{hero.kind === 'plan' ? 'Следующий шаг' : hero.kind === 'continue' ? 'Продолжим' : hero.kind === 'gap' ? 'Сначала укрепим' : 'Сейчас важнее'}</div>
          <div className="hero-glyph">{heroLesson?.glyph ?? ICON[hero.kind]}</div>
          <h2 className="hero-title">{heroLesson?.title ?? hero.title}</h2>
          {why && (
            <p className="why">
              <span className="faint">Почему сейчас. </span>
              {why}
            </p>
          )}
          <button className="btn primary block" style={{ marginTop: 16 }} onClick={() => openRecommendation(hero, heroLesson ? mode : undefined)}>
            {heroLesson ? `Начать · ${MODE_INFO[mode].minutes} мин` : 'Начать'}
          </button>
        </div>
      )}

      {portionSize > 0 && !heroIsReview && (
        <button className="card tap" onClick={() => go('review')}>
          <div className="row">
            <span style={{ fontSize: 20 }}>↻</span>
            <div className="spacer">
              <div style={{ fontWeight: 600 }}>Закрепить пройденное · {portionSize} {portionSize === 1 ? 'вопрос' : portionSize < 5 ? 'вопроса' : 'вопросов'}</div>
              <div className="small dim">Пара минут. Сделал — на сегодня всё, дальше только новое.</div>
            </div>
            <span className="faint">›</span>
          </div>
        </button>
      )}

      {/* Всё остальное — по желанию и спрятано, чтобы не спорить с главным шагом. */}
      <details className="more" open={strategy.extras === 'open'}>
        <summary>Ещё на сегодня — по желанию</summary>

        <div className="card daily riddle">
          <div className="eyebrow">🧩 Загадка дня</div>
          <div style={{ marginTop: 10 }}>
            <ChoiceQuestionView
              q={picks.riddle.q}
              answered={riddleToday && riddleToday.questionId === picks.riddle.q.id ? riddleToday.chosen : undefined}
              onAnswer={(c) =>
                update((m) => {
                  if (m.game.riddles.some((r) => dayKey(r.date) === dayKey(new Date()))) return;
                  m.game.riddles.push({
                    date: new Date().toISOString(),
                    questionId: picks.riddle.q.id,
                    chosen: c,
                    correct: c === picks.riddle.q.correct,
                  });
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

        <button className="link-row" onClick={() => go('program')}>
          Вернуться к пройденному — весь путь ›
        </button>

        <button className="link-row" onClick={() => go('me')}>
          Свой вопрос, гипотезы, отчёт за неделю — в «Профиле» ›
        </button>
      </details>
    </>
  );
}
