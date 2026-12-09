import { useState } from 'react';
import { checkNumeric, parseNumber } from '../../core/learning/engine';

interface Props {
  title?: string;
  prompt: string;
  answer: number;
  tolerance: number;
  unit?: string;
  hints: string[];
  solution: string;
  /** Вызывается один раз: при первом верном ответе или когда ученик открыл решение. */
  onResult?: (correct: boolean, hintsUsed: number) => void;
  done?: boolean;
  eyebrow?: string;
}

/**
 * Задача с числовым ответом: объективная локальная проверка без ИИ.
 * Подсказки открываются по одной, решение — только после попытки или по явной просьбе.
 */
export function ProblemView({ title, prompt, answer, tolerance, unit, hints, solution, onResult, done, eyebrow = 'Задача' }: Props) {
  const [raw, setRaw] = useState('');
  const [hintsShown, setHintsShown] = useState(0);
  const [attempts, setAttempts] = useState(0);
  const [state, setState] = useState<'idle' | 'wrong' | 'right' | 'revealed'>(done ? 'right' : 'idle');
  const [reported, setReported] = useState(!!done);

  const value = parseNumber(raw);
  const finished = state === 'right' || state === 'revealed';

  const report = (correct: boolean) => {
    if (reported) return;
    setReported(true);
    onResult?.(correct, hintsShown);
  };

  const submit = () => {
    if (!Number.isFinite(value)) return;
    setAttempts((a) => a + 1);
    if (checkNumeric(value, answer, tolerance)) {
      setState('right');
      report(true);
    } else setState('wrong');
  };

  return (
    <div className="lesson-block">
      <div className="eyebrow">{eyebrow}</div>
      {title && <h2 style={{ marginTop: 6 }}>{title}</h2>}
      <p>{prompt}</p>
      {!finished && (
        <div className="row" style={{ gap: 8, alignItems: 'center' }}>
          <input
            className="num-input"
            inputMode="decimal"
            value={raw}
            onChange={(e) => {
              setRaw(e.target.value);
              if (state === 'wrong') setState('idle');
            }}
            onKeyDown={(e) => e.key === 'Enter' && submit()}
            placeholder="Ответ"
            aria-label="Числовой ответ"
          />
          {unit && <span className="dim">{unit}</span>}
          <button className="btn" disabled={!Number.isFinite(value)} onClick={submit}>
            Проверить
          </button>
        </div>
      )}
      {raw.trim() && !Number.isFinite(value) && <div className="small faint" style={{ marginTop: 6 }}>Введи число: например 2,5 или 3000.</div>}
      {state === 'wrong' && (
        <div className="feedback bad">
          ✗ Пока не сходится. {hintsShown < hints.length ? 'Попробуй подсказку.' : 'Проверь вычисления или посмотри решение.'}
        </div>
      )}
      {state === 'right' && (
        <div className="feedback good">
          ✓ Верно{hintsShown ? ` (подсказок: ${hintsShown})` : ' — без подсказок'}. Ответ: {fmt(answer)} {unit ?? ''}
        </div>
      )}
      {!finished && hints.slice(0, hintsShown).map((h, i) => (
        <div className="card small" key={i} style={{ marginTop: 8 }}>
          <span className="faint">Подсказка {i + 1}:</span> {h}
        </div>
      ))}
      {!finished && (
        <div className="row" style={{ gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
          {hintsShown < hints.length && (
            <button className="btn ghost" onClick={() => setHintsShown((n) => n + 1)}>
              Подсказка {hintsShown + 1} из {hints.length}
            </button>
          )}
          {(attempts > 0 || hintsShown === hints.length) && (
            <button
              className="btn ghost"
              onClick={() => {
                setState('revealed');
                report(false);
              }}
            >
              Показать решение
            </button>
          )}
        </div>
      )}
      {finished && (
        <div className="card" style={{ marginTop: 10 }}>
          <div className="small faint">Решение</div>
          <p style={{ margin: '6px 0 0' }}>{solution}</p>
          {state === 'revealed' && <p className="small faint" style={{ marginBottom: 0 }}>Не засчитано как решённая задача. Вернись к ней при повторении.</p>}
        </div>
      )}
    </div>
  );
}

function fmt(n: number) {
  return n.toLocaleString('ru-RU', { maximumFractionDigits: 4 });
}
