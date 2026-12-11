import { useEffect, useState } from 'react';
import { useGoalReport } from './goal';

/* ───────────── 2. Эратосфен ───────────── */

export function Eratosthenes() {
  const report = useGoalReport();
  const [angle, setAngle] = useState(7.2);
  const [dist, setDist] = useState(800);
  const circumference = (360 / angle) * dist;
  const err = ((circumference - 40075) / 40075) * 100;
  const accurate = Math.abs(err) < 2;
  useEffect(() => {
    if (accurate) report(`accurate@${dist}`);
  }, [accurate, dist, report]);
  // Диаграмма: угол визуально увеличен в 3 раза, чтобы его было видно.
  const vis = (angle * 3 * Math.PI) / 180;
  const cx = 150;
  const cy = 175;
  const R = 95;
  const syene = { x: cx, y: cy - R };
  const alex = { x: cx - R * Math.sin(vis), y: cy - R * Math.cos(vis) };
  const stickLen = 26;
  const stickTop = { x: alex.x - stickLen * Math.sin(vis), y: alex.y - stickLen * Math.cos(vis) };
  // Тень: лучи вертикальны, тень вершины палки ложится вдоль касательной в сторону от Сиены.
  const shadowEnd = { x: alex.x - stickLen * Math.tan(vis) * Math.cos(vis), y: alex.y + stickLen * Math.tan(vis) * Math.sin(vis) };

  return (
    <div className="card">
      <svg viewBox="0 0 300 290" width="100%" role="img" aria-label="Схема опыта Эратосфена">
        {[40, 80, 120, 160, 200, 240, 280].map((x) => (
          <line key={x} x1={x} y1={0} x2={x} y2={60} stroke="#ffcc66" strokeOpacity="0.5" strokeDasharray="3 4" />
        ))}
        <text x="8" y="14" fill="#ffcc66" fontSize="10">
          Солнечные лучи почти параллельны
        </text>
        <circle cx={cx} cy={cy} r={R} fill="rgba(80,120,255,0.12)" stroke="#6fd6ff" strokeOpacity="0.6" />
        <line x1={cx} y1={cy} x2={syene.x} y2={syene.y} stroke="#c9cfe8" strokeOpacity="0.6" />
        <line x1={cx} y1={cy} x2={alex.x} y2={alex.y} stroke="#c9cfe8" strokeOpacity="0.6" />
        <path d={`M ${cx} ${cy - 30} A 30 30 0 0 0 ${cx - 30 * Math.sin(vis)} ${cy - 30 * Math.cos(vis)}`} fill="none" stroke="#8b7cff" strokeWidth="2" />
        <text x={cx - 22} y={cy - 36} fill="#8b7cff" fontSize="11" textAnchor="end">
          {angle.toFixed(1)}°
        </text>
        <line x1={alex.x} y1={alex.y} x2={stickTop.x} y2={stickTop.y} stroke="#fff" strokeWidth="3" strokeLinecap="round" />
        <line x1={alex.x} y1={alex.y} x2={shadowEnd.x} y2={shadowEnd.y} stroke="#000" strokeOpacity="0.8" strokeWidth="4" strokeLinecap="round" />
        <line x1={stickTop.x} y1={stickTop.y} x2={stickTop.x} y2={stickTop.y - 40} stroke="#ffcc66" strokeDasharray="2 3" />
        <circle cx={syene.x} cy={syene.y} r="4" fill="#5ee0b0" />
        <text x={syene.x + 8} y={syene.y - 4} fill="#5ee0b0" fontSize="11">
          Сиена (тени нет)
        </text>
        <text x={alex.x - 6} y={alex.y + 16} fill="#fff" fontSize="11" textAnchor="end">
          Александрия
        </text>
        <text x={cx} y={cy + 8} fill="#a3a9cc" fontSize="10" textAnchor="middle">
          центр Земли
        </text>
        <text x="150" y="285" fill="#6c7299" fontSize="9" textAnchor="middle">
          угол на схеме увеличен ×3 для наглядности
        </text>
      </svg>
      <label className="small dim">Угол тени в Александрии: {angle.toFixed(1)}°</label>
      <input type="range" min={2} max={20} step={0.1} value={angle} onChange={(e) => setAngle(+e.target.value)} aria-label="Угол тени" />
      <label className="small dim">Расстояние между городами: {dist} км</label>
      <input type="range" min={300} max={1500} step={10} value={dist} onChange={(e) => setDist(+e.target.value)} aria-label="Расстояние" />
      <div className="grid2" style={{ marginTop: 10 }}>
        <div className="stat">
          <span>Доля круга</span>
          <b>1/{(360 / angle).toFixed(1)}</b>
        </div>
        <div className="stat">
          <span>Окружность Земли</span>
          <b>{Math.round(circumference).toLocaleString('ru-RU')} км</b>
        </div>
      </div>
      <div className={`feedback ${Math.abs(err) < 5 ? 'good' : ''}`} style={{ marginTop: 10 }}>
        Реальная окружность — 40 075 км. Отклонение: {err > 0 ? '+' : ''}
        {err.toFixed(1)}%. {Math.abs(err) < 5 ? 'Как у Эратосфена — с палкой и геометрией!' : 'Попробуй угол 7,2° и расстояние ≈ 800 км.'}
      </div>
      <p className="faint small" style={{ marginTop: 8 }}>
        Формула: окружность = (360° / угол) × расстояние.
      </p>
    </div>
  );
}

/* ───────────── 5. Масштабы Вселенной ───────────── */

const SCALES: { exp: number; name: string; fact: string }[] = [
  { exp: -10, name: 'Атом водорода', fact: '≈ 10⁻¹⁰ м. В капле воды ≈ 10²¹ молекул.' },
  { exp: -7, name: 'Вирус', fact: '≈ 100 нм. Меньше длины волны видимого света — в обычный микроскоп не виден.' },
  { exp: -5, name: 'Клетка', fact: '≈ 10–100 мкм. В твоём теле ≈ 30 триллионов клеток.' },
  { exp: -3, name: 'Песчинка', fact: '≈ 1 мм.' },
  { exp: 0, name: 'Человек', fact: '≈ 1,7 м. Точка отсчёта.' },
  { exp: 3, name: 'Город', fact: '≈ километры. Свет пролетает за микросекунды.' },
  { exp: 7, name: 'Земля', fact: '≈ 12 742 км в диаметре. Свет облетает её ≈ 7,5 раза в секунду.' },
  { exp: 9, name: 'Орбита Луны', fact: '≈ 384 400 км. Свет идёт ≈ 1,3 секунды.' },
  { exp: 11, name: 'Расстояние до Солнца', fact: '≈ 150 млн км (1 а. е.). Свет идёт ≈ 8 минут 20 секунд.' },
  { exp: 13, name: 'Солнечная система', fact: 'До Нептуна ≈ 4,5 млрд км. Свет идёт ≈ 4 часа.' },
  { exp: 16, name: 'Ближайшая звезда', fact: 'Проксима Центавра ≈ 4,2 световых года (≈ 4·10¹⁶ м).' },
  { exp: 21, name: 'Млечный Путь', fact: 'Диаметр ≈ 100 000 световых лет. 100–400 млрд звёзд.' },
  { exp: 22, name: 'Галактика Андромеды', fact: '≈ 2,5 млн световых лет. Самый далёкий объект, видимый невооружённым глазом.' },
  { exp: 24, name: 'Сверхскопления', fact: 'Сотни миллионов световых лет. Галактики образуют «космическую паутину».' },
  { exp: 27, name: 'Наблюдаемая Вселенная', fact: 'Диаметр ≈ 93 млрд световых лет (≈ 8,8·10²⁶ м). Больше — свет ещё не успел дойти.' },
];

export function CosmicScale() {
  const [i, setI] = useState(4);
  const s = SCALES[i];
  const relative = s.exp === 0 ? 'это ты' : s.exp > 0 ? `в 10^${s.exp} раз больше человека` : `в 10^${-s.exp} раз меньше человека`;
  return (
    <div className="card">
      <svg viewBox="0 0 300 150" width="100%" aria-hidden="true">
        {SCALES.map((x, k) => {
          const r = 6 + (k / (SCALES.length - 1)) * 60;
          return (
            <circle key={k} cx={150} cy={75} r={k === i ? 64 : Math.max(2, 64 * Math.pow(10, (x.exp - s.exp) / 6))} fill="none" stroke={k === i ? '#8b7cff' : '#6fd6ff'} strokeOpacity={k === i ? 0.9 : Math.max(0, 0.35 - Math.abs(k - i) * 0.08)} strokeWidth={k === i ? 2 : 1} data-r={r} />
          );
        })}
        <text x="150" y="80" textAnchor="middle" fill="#eef0ff" fontSize="14" fontWeight="600">
          10^{s.exp} м
        </text>
      </svg>
      <input type="range" min={0} max={SCALES.length - 1} value={i} onChange={(e) => setI(+e.target.value)} aria-label="Масштаб" />
      <h3 style={{ marginTop: 8 }}>{s.name}</h3>
      <div className="small faint">{relative}</div>
      <p className="dim" style={{ marginTop: 8, marginBottom: 0 }}>
        {s.fact}
      </p>
    </div>
  );
}

/* ───────────── 7. Нейрон ───────────── */

export function Neuron() {
  const report = useGoalReport();
  const [inputs, setInputs] = useState([true, false, false]);
  const [weights, setWeights] = useState([0.6, 0.6, -0.8]);
  // Начальный порог — «ИЛИ»: задача собрать «И» не должна быть решена заранее.
  const [threshold, setThreshold] = useState(0.5);
  const sum = inputs.reduce((s, on, k) => s + (on ? weights[k] : 0), 0);
  const fires = sum >= threshold;
  const andSolved = (() => {
    // Проверка: нейрон реализует «И» для входов 1 и 2 (вход 3 выключен)?
    const out = (a: boolean, b: boolean) => (a ? weights[0] : 0) + (b ? weights[1] : 0) >= threshold;
    return out(true, true) && !out(true, false) && !out(false, true) && !out(false, false);
  })();
  const names = ['Сигнал A', 'Сигнал B', 'Тормозящий'];
  useEffect(() => {
    if (andSolved) report('and');
  }, [andSolved, report]);

  return (
    <div className="card">
      <svg viewBox="0 0 300 150" width="100%" role="img" aria-label={fires ? 'Нейрон возбуждён' : 'Нейрон молчит'}>
        {[30, 75, 120].map((y, k) => (
          <g key={k}>
            <line x1="40" y1={y} x2="150" y2="75" stroke={weights[k] >= 0 ? '#6fd6ff' : '#ff7a8a'} strokeWidth={1 + Math.abs(weights[k]) * 4} strokeOpacity={inputs[k] ? 0.9 : 0.15} />
            <circle cx="30" cy={y} r="11" fill={inputs[k] ? (weights[k] >= 0 ? '#6fd6ff' : '#ff7a8a') : '#1a1f45'} stroke="#c9cfe8" strokeOpacity="0.4" />
          </g>
        ))}
        <circle cx="160" cy="75" r="26" fill={fires ? '#8b7cff' : '#1a1f45'} stroke="#c9cfe8" strokeOpacity="0.5" style={{ filter: fires ? 'drop-shadow(0 0 12px #8b7cff)' : 'none', transition: 'fill 0.3s' }} />
        <text x="160" y="80" textAnchor="middle" fontSize="12" fill="#fff">
          Σ {sum.toFixed(1)}
        </text>
        <line x1="186" y1="75" x2="290" y2="75" stroke={fires ? '#ffcc66' : '#2a3060'} strokeWidth="4" strokeDasharray={fires ? '10 6' : '0'}>
          {fires && <animate attributeName="stroke-dashoffset" from="32" to="0" dur="0.6s" repeatCount="indefinite" />}
        </line>
        <text x="240" y="62" textAnchor="middle" fontSize="11" fill={fires ? '#ffcc66' : '#6c7299'}>
          {fires ? 'ИМПУЛЬС!' : 'тишина'}
        </text>
      </svg>
      {names.map((n, k) => (
        <div key={k} style={{ marginTop: 8 }}>
          <div className="row between">
            <label className="check" style={{ padding: 0 }}>
              <input type="checkbox" checked={inputs[k]} onChange={(e) => setInputs((x) => Object.assign([...x], { [k]: e.target.checked }))} />
              <span>{n}</span>
            </label>
            <span className="small dim">вес {weights[k].toFixed(1)}</span>
          </div>
          <input type="range" min={-1} max={1} step={0.1} value={weights[k]} onChange={(e) => setWeights((w) => Object.assign([...w], { [k]: +e.target.value }))} aria-label={`Вес: ${n}`} />
        </div>
      ))}
      <div className="row between small dim">
        <span>Порог срабатывания</span>
        <span>{threshold.toFixed(1)}</span>
      </div>
      <input type="range" min={0.1} max={2} step={0.1} value={threshold} onChange={(e) => setThreshold(+e.target.value)} aria-label="Порог" />
      <div className={`feedback ${andSolved ? 'good' : ''}`}>
        {andSolved
          ? 'Ты собрал логическое «И»: нейрон срабатывает, только когда активны оба сигнала. Так в 1943 году Маккаллок и Питтс показали, что нейроны могут вычислять, — с этого началась история нейросетей и ИИ.'
          : 'Задание: настрой веса и порог так, чтобы нейрон срабатывал, только когда включены ОБА сигнала A и B (логическое «И»).'}
      </div>
    </div>
  );
}
