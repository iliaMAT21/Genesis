import { useCallback, useRef, useState } from 'react';
import type { LessonBlock } from '../../core/types';
import { WIDGETS } from '../lab/widgets';
import { GoalContext } from '../lab/widgets/goal';

type Challenge = Extract<LessonBlock, { type: 'challenge' }>;

/**
 * «Сделай сам»: сначала предположение, потом действие в модели с понятной целью,
 * и только после достижения цели — объяснение механизма. Без очков и наград:
 * интерес держится на загадке «а получится ли?» и на проверке своей догадки.
 */
export function ChallengeView({ block, onDone }: { block: Challenge; onDone?: (predicted?: number) => void }) {
  const W = WIDGETS[block.widget];
  const [predicted, setPredicted] = useState<number | undefined>(undefined);
  const [solved, setSolved] = useState(false);
  const doneRef = useRef(false);
  const needPredict = !!block.predict && predicted === undefined;

  const report = useCallback(
    (event: string) => {
      if (event !== block.target || doneRef.current) return;
      doneRef.current = true;
      setSolved(true);
      onDone?.(predicted);
    },
    [block.target, onDone, predicted],
  );

  const p = block.predict;
  const right = p && predicted !== undefined ? predicted === p.correct : undefined;

  return (
    <div className="lesson-block challenge">
      <div className="eyebrow">Сделай сам</div>
      {p && (
        <div className="predict">
          <h3 style={{ fontSize: 'calc(18px * var(--read, 1))', lineHeight: 1.35 }}>{p.prompt}</h3>
          {needPredict && <div className="small faint">Сначала выбери догадку — проверишь её сам.</div>}
          {p.options.map((o, i) => {
            const cls = predicted === undefined ? '' : !solved ? (i === predicted ? 'picked' : 'muted') : i === p.correct ? 'correct' : i === predicted ? 'wrong' : 'muted';
            return (
              <button key={i} className={`option ${cls}`} disabled={predicted !== undefined} onClick={() => setPredicted(i)}>
                {o.text}
              </button>
            );
          })}
        </div>
      )}

      {!needPredict && (
        <>
          <div className={`goal ${solved ? 'done' : ''}`}>
            <span className="goal-mark" aria-hidden="true">
              {solved ? '✓' : '◎'}
            </span>
            <span>{block.goal}</span>
          </div>
          <GoalContext.Provider value={report}>{W ? <W.Component /> : null}</GoalContext.Provider>
          {solved && (
            <div className="feedback good" role="status">
              {p && (
                <div style={{ marginBottom: 8, fontWeight: 600 }}>
                  {right ? 'Догадка подтвердилась.' : `Догадка не подтвердилась: верно — «${p.options[p.correct].text}».`}
                </div>
              )}
              {block.why}
            </div>
          )}
        </>
      )}
    </div>
  );
}
