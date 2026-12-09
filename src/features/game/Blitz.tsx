import { useEffect, useMemo, useRef, useState } from 'react';
import { useMemory } from '../../ui/MemoryContext';
import { go } from '../../ui/router';
import { TopBar } from '../../ui/components';
import { blitzDeck } from '../../core/daily';
import { XP } from '../../core/game';

const DURATION = 60;

/** Блиц: 60 секунд, вопросы из всех уроков. Ошибка не штрафует, просто показывает верный ответ. */
export function Blitz() {
  const { memory, update } = useMemory();
  const [round, setRound] = useState(0);
  const deck = useMemo(() => blitzDeck(), [round]);
  const [phase, setPhase] = useState<'ready' | 'play' | 'done'>('ready');
  const [left, setLeft] = useState(DURATION);
  const [idx, setIdx] = useState(0);
  const [score, setScore] = useState(0);
  const [answered, setAnswered] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [missed, setMissed] = useState<{ prompt: string; right: string }[]>([]);
  const best = Math.max(0, ...memory.game.blitz.map((b) => b.score));
  const saved = useRef(false);

  useEffect(() => {
    if (phase !== 'play') return;
    const t = setInterval(() => setLeft((s) => s - 1), 1000);
    return () => clearInterval(t);
  }, [phase]);

  useEffect(() => {
    if (phase === 'play' && left <= 0) setPhase('done');
  }, [left, phase]);

  useEffect(() => {
    if (phase !== 'done' || saved.current) return;
    saved.current = true;
    update((m) => void m.game.blitz.push({ date: new Date().toISOString(), score, total: answered }));
  }, [phase]); // eslint-disable-line react-hooks/exhaustive-deps

  const start = () => {
    saved.current = false;
    setRound((r) => r + 1);
    setIdx(0);
    setScore(0);
    setAnswered(0);
    setMissed([]);
    setPicked(null);
    setLeft(DURATION);
    setPhase('play');
  };

  const item = deck[idx % deck.length];

  const answer = (i: number) => {
    if (picked !== null || phase !== 'play') return;
    setPicked(i);
    setAnswered((a) => a + 1);
    if (i === item.q.correct) setScore((s) => s + 1);
    else setMissed((x) => [...x, { prompt: item.q.prompt, right: item.q.options[item.q.correct].text }]);
    setTimeout(() => {
      setPicked(null);
      setIdx((n) => n + 1);
    }, i === item.q.correct ? 450 : 1300);
  };

  if (phase === 'ready') {
    return (
      <>
        <TopBar title="Блиц" onBack={() => go('game')} />
        <div style={{ fontSize: 56, marginTop: 20 }}>⚡</div>
        <h1>Блиц</h1>
        <p className="dim">60 секунд. Вопросы из всех уроков подряд. Отвечай быстро: за каждый верный ответ очко, за ошибку ничего не снимается.</p>
        <div className="card">
          <div className="row between">
            <span className="dim">Твой рекорд</span>
            <b style={{ fontSize: 22 }}>{best}</b>
          </div>
          <div className="small faint" style={{ marginTop: 6 }}>
            +{XP.blitzPoint} опыта за каждое очко
          </div>
        </div>
        <button className="btn primary block" style={{ marginTop: 16 }} onClick={start}>
          Старт
        </button>
      </>
    );
  }

  if (phase === 'done') {
    const record = score > best || (score === best && score > 0 && memory.game.blitz.filter((b) => b.score === score).length <= 1);
    return (
      <>
        <TopBar title="Блиц" onBack={() => go('game')} />
        <div style={{ fontSize: 56, marginTop: 20 }}>{record ? '🏆' : '⚡'}</div>
        <h1>{score} {score === 1 ? 'очко' : score >= 2 && score <= 4 ? 'очка' : 'очков'}</h1>
        <p className="dim">
          {answered ? `Верно ${score} из ${answered}.` : 'Ни одного ответа.'} {record ? 'Новый рекорд!' : `Рекорд: ${Math.max(best, score)}.`} +{score * XP.blitzPoint} опыта.
        </p>
        {missed.length > 0 && (
          <>
            <h2>Запомни</h2>
            {missed.slice(0, 6).map((m, i) => (
              <div className="card small" key={i}>
                <div className="dim">{m.prompt}</div>
                <div style={{ marginTop: 6, color: 'var(--green)' }}>✓ {m.right}</div>
              </div>
            ))}
          </>
        )}
        <div className="stack" style={{ marginTop: 16 }}>
          <button className="btn primary block" onClick={start}>
            Ещё раз
          </button>
          <button className="btn block" onClick={() => go('game')}>
            К игре
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="row between" style={{ marginBottom: 10 }}>
        <span className="tag">⚡ {score}</span>
        <span className={`tag ${left <= 10 ? 'warn' : ''}`}>{left} с</span>
      </div>
      <div className="xpbar thin" style={{ marginBottom: 18 }}>
        <i style={{ width: `${(left / DURATION) * 100}%`, transition: 'width 1s linear' }} />
      </div>
      <div className="eyebrow">
        {item.lesson.glyph} {item.lesson.title}
      </div>
      <h3 style={{ fontSize: 'calc(19px * var(--read, 1))', lineHeight: 1.35, marginTop: 10 }}>{item.q.prompt}</h3>
      {item.q.options.map((o, i) => {
        const cls = picked === null ? '' : i === item.q.correct ? 'correct' : i === picked ? 'wrong' : '';
        return (
          <button key={`${idx}-${i}`} className={`option ${cls}`} onClick={() => answer(i)} disabled={picked !== null}>
            {o.text}
          </button>
        );
      })}
    </>
  );
}
