import { useMemo } from 'react';
import { useMemory } from '../../ui/MemoryContext';
import { go } from '../../ui/router';
import { achievements, bestStreak, dailyQuests, levelInfo, streak, totalXp, XP } from '../../core/game';

/** Раздел «Игра»: звание, серия, задания дня, блиц и награды. */
export function Game() {
  const { memory } = useMemory();
  const now = new Date();
  const xp = useMemo(() => totalXp(memory), [memory]);
  const lvl = levelInfo(xp);
  const st = streak(memory, now);
  const quests = dailyQuests(memory, now);
  const awards = achievements(memory, now);
  const best = Math.max(0, ...memory.game.blitz.map((b) => b.score));
  const doneQuests = quests.filter((q) => q.done).length;

  return (
    <>
      <div className="eyebrow">Игра</div>
      <h1>Твой путь</h1>

      <div className="card glow rank-card">
        <div className="row between" style={{ alignItems: 'flex-start' }}>
          <div>
            <div className="small faint">Уровень {lvl.level}</div>
            <div className="rank-title">{lvl.title}</div>
          </div>
          <div className="streak" aria-label={`Серия: ${st.days} дней`}>
            <span className={st.todayDone ? 'flame on' : 'flame'}>🔥</span>
            <b>{st.days}</b>
          </div>
        </div>
        <div className="xpbar" style={{ marginTop: 14 }}>
          <i style={{ width: `${lvl.need ? (lvl.into / lvl.need) * 100 : 100}%` }} />
        </div>
        <div className="row between small faint" style={{ marginTop: 6 }}>
          <span>{xp} опыта</span>
          <span>{lvl.nextTitle ? `до «${lvl.nextTitle}»: ${lvl.need - lvl.into}` : 'максимальное звание'}</span>
        </div>
        {!st.todayDone && st.days > 0 && <div className="small" style={{ marginTop: 10, color: 'var(--amber)' }}>Сделай сегодня хоть одно задание, чтобы серия не прервалась.</div>}
      </div>

      <h2>
        Задания дня <span className="faint small">{doneQuests} из 3</span>
      </h2>
      <div className="card">
        {quests.map((q) => (
          <button key={q.id} className={`daystep ${q.done ? 'done' : ''}`} onClick={() => go(q.route)}>
            <span className="box">{q.done ? '✓' : ''}</span>
            <span className="spacer">
              <span style={{ display: 'block', fontWeight: 600 }}>{q.title}</span>
              <span className="small faint">{q.hint}</span>
            </span>
            <span className="tag">+{XP.quest}</span>
          </button>
        ))}
      </div>

      <button className="card tap blitz-card" onClick={() => go('blitz')}>
        <div className="row">
          <span style={{ fontSize: 34 }}>⚡</span>
          <div className="spacer">
            <h3 style={{ margin: 0 }}>Блиц</h3>
            <div className="small dim">60 секунд, вопросы из всех уроков. Рекорд: {best}</div>
          </div>
          <span className="btn small primary">Играть</span>
        </div>
      </button>

      <h2>
        Награды <span className="faint small">{awards.filter((a) => a.got).length} из {awards.length}</span>
      </h2>
      <div className="awards">
        {awards.map((a) => (
          <div key={a.id} className={`award ${a.got ? 'got' : ''}`} title={a.hint}>
            <div className="award-ico">{a.got ? a.icon : '🔒'}</div>
            <div className="award-title">{a.title}</div>
            <div className="award-hint">{a.hint}</div>
          </div>
        ))}
      </div>

      <p className="faint small" style={{ marginTop: 18 }}>
        Опыт дают за действия: уроки, объяснения, повторения, загадки, блиц. Лучшая серия: {bestStreak(memory)} дн. Освоение тем считается отдельно и только по доказательствам понимания.
      </p>
    </>
  );
}
