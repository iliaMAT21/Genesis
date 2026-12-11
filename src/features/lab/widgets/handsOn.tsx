import { useEffect, useState } from 'react';
import { useGoalReport } from './goal';

/* ───────────── Монета: помнит ли она прошлое? ───────────── */

/** Сводка по серии бросков (true — орёл). Чистая функция: тестируется отдельно. */
export function coinStats(flips: boolean[], runLen = 4) {
  const heads = flips.filter(Boolean).length;
  let run = 0;
  let longest = 0;
  // После серии из runLen одинаковых: сколько раз следующий бросок её продолжил.
  let afterRun = 0;
  let continued = 0;
  for (let i = 0; i < flips.length; i++) {
    if (run >= runLen) {
      afterRun++;
      if (flips[i] === flips[i - 1]) continued++;
    }
    run = i > 0 && flips[i] === flips[i - 1] ? run + 1 : 1;
    longest = Math.max(longest, run);
  }
  return { n: flips.length, heads, longest, afterRun, continued };
}

export function Coins() {
  const report = useGoalReport();
  const [flips, setFlips] = useState<boolean[]>([]);
  const s = coinStats(flips);
  const share = s.n ? (s.heads / s.n) * 100 : 0;
  const cont = s.afterRun ? (s.continued / s.afterRun) * 100 : 0;
  const throwN = (k: number) => setFlips((f) => [...f, ...Array.from({ length: k }, () => Math.random() < 0.5)]);

  useEffect(() => {
    if (s.afterRun >= 40) report('evidence');
  }, [s.afterRun, report]);

  return (
    <div className="card">
      <div className="coin-strip" aria-label="Последние броски">
        {flips.slice(-24).map((h, i) => (
          <span key={i} className={h ? 'coin h' : 'coin t'}>
            {h ? 'О' : 'Р'}
          </span>
        ))}
        {!flips.length && <span className="small faint">Пока ни одного броска</span>}
      </div>
      <div className="row" style={{ gap: 8, marginTop: 10 }}>
        <button className="btn small" onClick={() => throwN(1)}>
          Бросить
        </button>
        <button className="btn small" onClick={() => throwN(10)}>
          ×10
        </button>
        <button className="btn small" onClick={() => throwN(100)}>
          ×100
        </button>
      </div>
      <div className="grid2" style={{ marginTop: 10 }}>
        <div className="stat">
          <span>Бросков</span>
          <b>{s.n}</b>
        </div>
        <div className="stat">
          <span>Орлов</span>
          <b>{s.n ? `${share.toFixed(1).replace('.', ',')}%` : '—'}</b>
        </div>
        <div className="stat">
          <span>Самая длинная серия</span>
          <b>{s.longest}</b>
        </div>
        <div className="stat">
          <span>После 4 одинаковых серия продолжилась</span>
          <b>{s.afterRun ? `${s.continued} из ${s.afterRun}` : '—'}</b>
        </div>
      </div>
      {s.afterRun >= 10 && (
        <div className="feedback" style={{ marginTop: 10 }}>
          Серия продолжалась в {cont.toFixed(0)}% случаев. {s.afterRun < 40 ? 'Мало данных — брось ещё.' : 'Чем больше бросков, тем ближе к 50%: монета не знает, что выпадало раньше.'}
        </div>
      )}
      {flips.length > 0 && (
        <button className="btn small ghost" onClick={() => setFlips([])}>
          Сначала
        </button>
      )}
    </div>
  );
}

/* ───────────── Восемь лампочек: двоичный код ───────────── */

export const BIT_VALUES = [128, 64, 32, 16, 8, 4, 2, 1];

export function Bits() {
  const report = useGoalReport();
  const [on, setOn] = useState<boolean[]>(() => BIT_VALUES.map(() => false));
  const value = on.reduce((s, b, i) => s + (b ? BIT_VALUES[i] : 0), 0);

  useEffect(() => {
    report(`value:${value}`);
  }, [value, report]);

  return (
    <div className="card">
      <div className="bits">
        {BIT_VALUES.map((v, i) => (
          <button key={v} className={`bit ${on[i] ? 'on' : ''}`} aria-pressed={on[i]} aria-label={`Лампочка ${v}`} onClick={() => setOn((x) => Object.assign([...x], { [i]: !x[i] }))}>
            <i />
            <span>{v}</span>
          </button>
        ))}
      </div>
      <div className="row between" style={{ marginTop: 12 }}>
        <div className="stat">
          <span>Код</span>
          <b style={{ fontFamily: 'ui-monospace, monospace', letterSpacing: 2 }}>{on.map((b) => (b ? 1 : 0)).join('')}</b>
        </div>
        <div className="stat" style={{ textAlign: 'right' }}>
          <span>Число</span>
          <b>{value}</b>
        </div>
      </div>
      <p className="small dim" style={{ marginBottom: 0 }}>
        Каждая лампочка «весит» вдвое больше соседней справа. Число — сумма весов горящих лампочек.
      </p>
    </div>
  );
}

/* ───────────── Рычаг: поднять камень своей силой ───────────── */

const ru = (v: number) => v.toFixed(1).replace('.', ',');

/** Длина рычага, м; масса камня, кг; сила человека (в кг-силы). */
export const LEVER = { length: 2, load: 60, push: 15 } as const;

/** Какая сила (в кг-силы) нужна на длинном конце, если опора на расстоянии x м от камня. */
export function leverForce(x: number): number {
  return (LEVER.load * x) / (LEVER.length - x);
}

export function Lever() {
  const report = useGoalReport();
  const [x, setX] = useState(1);
  const [touched, setTouched] = useState(false);
  const need = leverForce(x);
  const lifts = need <= LEVER.push + 1e-9;
  // На сколько поднимется камень, если опустить свой конец на 10 см.
  const rise = (10 * x) / (LEVER.length - x);

  useEffect(() => {
    if (touched && lifts) report('lifted');
  }, [touched, lifts, report]);

  // Схема: брус 260 px, опора в точке x.
  const L = 260;
  const left = 20;
  const fx = left + (x / LEVER.length) * L;
  const tilt = lifts ? 6 : -4; // градусы: камень поднят (левый край вверх) или лежит
  return (
    <div className="card">
      <svg viewBox="0 0 300 130" width="100%" role="img" aria-label={lifts ? 'Камень поднят' : 'Камень не поднимается'}>
        <line x1="0" y1="112" x2="300" y2="112" stroke="#2a3060" strokeWidth="2" />
        <polygon points={`${fx},74 ${fx - 13},112 ${fx + 13},112`} fill="#8b7cff" opacity="0.85" />
        <g transform={`rotate(${tilt} ${fx} 72)`} style={{ transition: 'transform 0.4s' }}>
          <rect x={left} y="68" width={L} height="7" rx="3" fill="#c9cfe8" />
          <rect x={left - 2} y="40" width="34" height="28" rx="8" fill="#6c7299" />
          <text x={left + 15} y="58" textAnchor="middle" fontSize="10" fill="#fff">
            {LEVER.load} кг
          </text>
          <line x1={left + L - 6} y1="30" x2={left + L - 6} y2="64" stroke={lifts ? '#5ee0b0' : '#ff7a8a'} strokeWidth="3" markerEnd="url(#arr)" />
        </g>
        <defs>
          <marker id="arr" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" fill={lifts ? '#5ee0b0' : '#ff7a8a'} />
          </marker>
        </defs>
        <text x="296" y="20" textAnchor="end" fontSize="10" fill="#a3a9cc">
          ты давишь: {LEVER.push} кг
        </text>
      </svg>
      <label className="small dim">Опора в {x.toFixed(2).replace('.', ',')} м от камня (рычаг 2 м)</label>
      <input
        type="range"
        min={0.1}
        max={1.9}
        step={0.05}
        value={x}
        onChange={(e) => {
          setTouched(true);
          setX(+e.target.value);
        }}
        aria-label="Положение опоры"
      />
      <div className="grid2" style={{ marginTop: 10 }}>
        <div className="stat">
          <span>Нужно давить</span>
          <b style={{ color: lifts ? 'var(--green)' : undefined }}>{ru(need)} кг</b>
        </div>
        <div className="stat">
          <span>Камень поднимется на</span>
          <b>{ru(rise)} см</b>
        </div>
      </div>
      <p className="small dim" style={{ marginBottom: 0 }}>
        …если опустить свой конец на 10 см. Сила × плечо слева = сила × плечо справа.
      </p>
    </div>
  );
}
