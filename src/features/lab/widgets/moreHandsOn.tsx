import { useEffect, useRef, useState } from 'react';
import { useGoalReport } from './goal';

const ru = (v: number, d = 1) => v.toFixed(d).replace('.', ',');

/* ───────────── Эхо от Луны: измерить расстояние светом ───────────── */

export const LIGHT_KM_S = 299_792;
export const MOON_KM = 384_400;
/** Время пути импульса до Луны и обратно, с. */
export const MOON_ECHO_S = (2 * MOON_KM) / LIGHT_KM_S;

export function MoonEcho() {
  const report = useGoalReport();
  const [t, setT] = useState<number | null>(null); // прошедшее время, пока импульс летит
  const [echo, setEcho] = useState(false);
  const [answer, setAnswer] = useState('');
  const [checked, setChecked] = useState<number | null>(null);
  const raf = useRef(0);

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const fire = () => {
    cancelAnimationFrame(raf.current);
    setEcho(false);
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduce) {
      setT(MOON_ECHO_S);
      setEcho(true);
      return;
    }
    const start = performance.now();
    const tick = (now: number) => {
      const s = (now - start) / 1000;
      if (s >= MOON_ECHO_S) {
        setT(MOON_ECHO_S);
        setEcho(true);
        return;
      }
      setT(s);
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  };

  const n = parseFloat(answer.replace(/\s/g, '').replace(',', '.'));
  const ok = checked !== null && Math.abs(checked - MOON_KM) / MOON_KM < 0.03;
  const doubled = checked !== null && Math.abs(checked - 2 * MOON_KM) / (2 * MOON_KM) < 0.03;
  useEffect(() => {
    if (ok) report('measured');
  }, [ok, report]);

  // Положение импульса: 0 → 1 (Луна) → 0.
  const phase = t === null ? 0 : t / MOON_ECHO_S;
  const pos = phase <= 0.5 ? phase * 2 : 2 - phase * 2;
  const px = 34 + pos * 222;
  return (
    <div className="card">
      <svg viewBox="0 0 300 80" width="100%" role="img" aria-label="Импульс летит от Земли к Луне и обратно">
        <circle cx="22" cy="40" r="18" fill="#2f5fd0" />
        <circle cx="276" cy="40" r="7" fill="#c9cfe8" />
        <line x1="40" y1="40" x2="268" y2="40" stroke="#2a3060" strokeDasharray="3 5" />
        {t !== null && !echo && <circle cx={px} cy="40" r="4" fill="#ffcc66" style={{ filter: 'drop-shadow(0 0 6px #ffcc66)' }} />}
        <text x="22" y="74" textAnchor="middle" fontSize="9" fill="#a3a9cc">
          Земля
        </text>
        <text x="276" y="74" textAnchor="middle" fontSize="9" fill="#a3a9cc">
          Луна
        </text>
      </svg>
      <div className="row between" style={{ marginTop: 6 }}>
        <button className="btn small" onClick={fire}>
          Послать импульс
        </button>
        <div className="stat" style={{ textAlign: 'right' }}>
          <span>{echo ? 'Эхо через' : 'Прошло'}</span>
          <b>{t === null ? '—' : `${ru(t, 2)} с`}</b>
        </div>
      </div>
      {echo && (
        <>
          <p className="small dim">Свет пролетает {LIGHT_KM_S.toLocaleString('ru-RU')} км в секунду. Сколько километров до Луны?</p>
          <div className="row">
            <input type="text" inputMode="numeric" placeholder="Расстояние, км" value={answer} onChange={(e) => setAnswer(e.target.value)} aria-label="Расстояние до Луны, км" />
            <button className="btn" disabled={isNaN(n)} onClick={() => setChecked(n)}>
              Проверить
            </button>
          </div>
          {checked !== null && (
            <div className={`feedback ${ok ? 'good' : 'bad'}`}>
              {ok
                ? `Около ${MOON_KM.toLocaleString('ru-RU')} км — так и есть.`
                : doubled
                  ? 'Ровно вдвое больше. Подумай, какой путь прошёл импульс за это время.'
                  : 'Не сходится. Подсказка: расстояние = скорость × время, а время у тебя — на путь в обе стороны.'}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/* ───────────── Горка: куда девается энергия ───────────── */

export const HILL_M = 5;
/** Трение и сопротивление воздуха забирают энергию, равную подъёму на столько метров. */
export const FRICTION_M = 0.8;

/** Наибольшая высота, на которую шарик сможет заехать на второй склон. */
export function reachHeight(start: number, friction = true): number {
  return Math.max(0, start - (friction ? FRICTION_M : 0));
}

export function EnergyHill() {
  const report = useGoalReport();
  const [start, setStart] = useState(5);
  const [friction, setFriction] = useState(true);
  const [run, setRun] = useState<{ start: number; friction: boolean } | null>(null);

  const reach = run ? reachHeight(run.start, run.friction) : 0;
  const over = !!run && reach > HILL_M + 1e-9;
  useEffect(() => {
    // Цель — самая низкая горка, с которой шарик перевалит холм, когда трение есть.
    if (run && run.friction && over && run.start <= HILL_M + FRICTION_M + 0.3 + 1e-9) report('lowest-over');
  }, [run, over, report]);

  // Схема: старт слева (высота start), холм справа (HILL_M). Масштаб: 10 м = 70 px.
  const y = (h: number) => 92 - h * 7;
  const ballX = !run ? 30 : over ? 285 : 160 + (Math.min(reach, HILL_M) / HILL_M) * 70;
  const ballY = !run ? y(start) : over ? y(0) : y(Math.min(reach, HILL_M));
  const total = run ? run.start : start;
  const heat = run ? Math.min(total, run.friction ? FRICTION_M : 0) : 0;
  return (
    <div className="card">
      <svg viewBox="0 0 300 110" width="100%" role="img" aria-label={!run ? 'Шарик на старте' : over ? 'Шарик перевалил холм' : 'Шарик не доехал и скатился назад'}>
        <path d={`M 10 ${y(start)} Q 30 ${y(start)} 90 ${y(0)} L 150 ${y(0)} Q 200 ${y(0)} 230 ${y(HILL_M)} Q 255 ${y(HILL_M)} 300 ${y(0)}`} fill="none" stroke="#c9cfe8" strokeWidth="3" />
        <line x1="222" y1={y(HILL_M)} x2="240" y2={y(HILL_M)} stroke="#6c7299" strokeDasharray="2 3" />
        <text x="244" y={y(HILL_M) - 6} fontSize="9" fill="#a3a9cc">
          холм {HILL_M} м
        </text>
        <circle cx={ballX} cy={ballY - 6} r="6" fill="#ffcc66" style={{ transition: 'cx 0.9s ease, cy 0.9s ease' }} />
        <text x="10" y={y(start) - 10} fontSize="9" fill="#a3a9cc">
          старт {ru(start)} м
        </text>
      </svg>
      <label className="small dim">Высота старта: {ru(start)} м</label>
      <input
        type="range"
        min={3}
        max={9}
        step={0.1}
        value={start}
        onChange={(e) => {
          setStart(+e.target.value);
          setRun(null);
        }}
        aria-label="Высота старта"
      />
      <label className="check" style={{ padding: '6px 0' }}>
        <input
          type="checkbox"
          checked={friction}
          onChange={(e) => {
            setFriction(e.target.checked);
            setRun(null);
          }}
        />
        <span>Трение и воздух (как в жизни)</span>
      </label>
      <button className="btn small block" onClick={() => setRun({ start, friction })}>
        Отпустить шарик
      </button>
      {run && (
        <>
          <div className="energy-bars" aria-label="Куда ушла энергия высоты старта">
            <i className="e-pot" style={{ width: `${((total - heat) / total) * 100}%` }} />
            <i className="e-heat" style={{ width: `${(heat / total) * 100}%` }} />
          </div>
          <div className="row between small dim">
            <span>движение и высота: {ru(((total - heat) / total) * 100, 0)}%</span>
            <span>в тепло: {ru((heat / total) * 100, 0)}%</span>
          </div>
          <div className={`feedback ${over ? 'good' : ''}`}>
            {over ? 'Перевалил!' : `Шарик поднялся только на ${ru(reach)} м и скатился назад.`} Энергии хватает ровно на высоту старта{run.friction ? ` минус ${ru(FRICTION_M)} м, ушедшие в тепло` : ''}.
          </div>
        </>
      )}
    </div>
  );
}

/* ───────────── Четыре карточки Уэйсона ───────────── */

const CARDS = [
  { face: 'А', back: '3', needed: true },
  { face: 'К', back: '8', needed: false },
  { face: '4', back: 'К', needed: false },
  { face: '7', back: 'Е', needed: true },
];

export function WasonCards() {
  const report = useGoalReport();
  const [picked, setPicked] = useState<boolean[]>([false, false, false, false]);
  const [flipped, setFlipped] = useState(false);
  const [tries, setTries] = useState(0);
  const correct = flipped && picked.every((p, i) => p === CARDS[i].needed);
  useEffect(() => {
    if (correct) report('solved');
  }, [correct, report]);

  return (
    <div className="card">
      <p style={{ marginTop: 0 }}>Правило: «Если на одной стороне гласная, то на другой — чётное число». Выбери карточки, которые обязательно нужно перевернуть.</p>
      <div className="cards4">
        {CARDS.map((c, i) => (
          <button
            key={c.face}
            className={`card4 ${picked[i] ? 'picked' : ''} ${flipped ? (c.needed ? 'need' : 'skip') : ''}`}
            aria-pressed={picked[i]}
            disabled={flipped}
            onClick={() => setPicked((p) => Object.assign([...p], { [i]: !p[i] }))}
          >
            <b>{c.face}</b>
            {flipped && picked[i] && <span className="small">обратная сторона: {c.back}</span>}
          </button>
        ))}
      </div>
      {!flipped ? (
        <button className="btn small block" style={{ marginTop: 10 }} disabled={!picked.some(Boolean)} onClick={() => setFlipped(true)}>
          Перевернуть выбранные
        </button>
      ) : correct ? (
        <div className="feedback good">Верно: только «А» и «7». Под «А» оказалась нечётная 3 — правило нарушено, и найти это можно было только так.</div>
      ) : (
        <>
          <div className="feedback bad">
            {picked[2] ? 'Карточка «4» ничего не проверяет: правило не запрещает согласную за чётным числом. ' : ''}
            {!picked[3] ? 'А что, если за «7» спрятана гласная? ' : ''}
            {!picked[0] ? 'Начни с главного: что должно быть за гласной? ' : ''}
            {tries === 0 && 'Подсказка: представь бар и правило «Если человек пьёт пиво, ему больше 18». Карточки: «пиво», «сок», «25 лет», «16 лет». Кого нужно проверить?'}
          </div>
          <button
            className="btn small ghost"
            onClick={() => {
              setFlipped(false);
              setPicked([false, false, false, false]);
              setTries((x) => x + 1);
            }}
          >
            Ещё раз
          </button>
        </>
      )}
    </div>
  );
}

/* ───────────── Звёздные весы: масса решает судьбу ───────────── */

/** Масса звезды в массах Солнца. Значения приближённые: границы у астрономов размыты. */
export const STAR_MASSES = [0.1, 0.3, 0.5, 1, 2, 3, 5, 8, 12, 20, 30, 40];

export function starLife(m: number) {
  // Время жизни ≈ 10 млрд лет × M^−2,5 (грубое приближение). У самых массивных звёзд формула занижает:
  // по моделям звёздной эволюции они живут несколько миллионов лет, поэтому для них — оценки из моделей.
  const MASSIVE: Record<number, number> = { 20: 8e6, 30: 6e6, 40: 5e6 };
  const years = MASSIVE[m] ?? 1e10 * Math.pow(m, -2.5);
  const fate =
    m < 0.5
      ? 'Медленно остынет в гелиевый белый карлик. Пока это теория: Вселенная слишком молода, ни одна такая звезда ещё не умерла.'
      : m < 8
        ? 'Раздуется в красного гиганта, сбросит оболочку (планетарная туманность), останется белый карлик из углерода и кислорода.'
        : m < 25
          ? 'Ядро дойдёт до железа и рухнет: взрыв сверхновой, останется нейтронная звезда.'
          : 'Сверхновая или прямой коллапс — останется чёрная дыра. Граница по массе неточная.';
  const makes = m < 0.5 ? 'гелий' : m < 8 ? 'гелий, углерод, кислород' : 'всё до железа, а при взрыве — и тяжелее';
  return { years, fate, makes, supernova: m >= 8 };
}

function fmtYears(y: number) {
  if (y >= 1e12) return `≈ ${ru(y / 1e12)} трлн лет`;
  if (y >= 1e9) return `≈ ${ru(y / 1e9)} млрд лет`;
  return `≈ ${Math.round(y / 1e6)} млн лет`;
}

export function StarScale() {
  const report = useGoalReport();
  const [i, setI] = useState(3);
  const m = STAR_MASSES[i];
  const s = starLife(m);
  const lightest = s.supernova && (i === 0 || !starLife(STAR_MASSES[i - 1]).supernova);
  useEffect(() => {
    if (lightest) report('lightest-supernova');
  }, [lightest, report]);

  const r = 10 + Math.log10(m * 10) * 22;
  const color = m < 0.5 ? '#ff8a5c' : m < 1.5 ? '#ffe08a' : m < 5 ? '#f4f6ff' : '#9cc4ff';
  return (
    <div className="card">
      <svg viewBox="0 0 300 120" width="100%" aria-hidden="true">
        <circle cx="150" cy="60" r={r} fill={color} style={{ filter: `drop-shadow(0 0 ${8 + r / 3}px ${color})`, transition: 'r 0.3s, fill 0.3s' }} />
      </svg>
      <label className="small dim">Масса: {String(m).replace('.', ',')} массы Солнца</label>
      <input type="range" min={0} max={STAR_MASSES.length - 1} step={1} value={i} onChange={(e) => setI(+e.target.value)} aria-label="Масса звезды" />
      <div className="grid2" style={{ marginTop: 10 }}>
        <div className="stat">
          <span>Проживёт</span>
          <b>{fmtYears(s.years)}</b>
        </div>
        <div className="stat">
          <span>Создаст</span>
          <b style={{ fontSize: 15 }}>{s.makes}</b>
        </div>
      </div>
      <p className="dim" style={{ marginBottom: 0 }}>{s.fate}</p>
      <p className="faint small" style={{ marginBottom: 0 }}>
        Числа приближённые: время жизни ≈ 10 млрд лет × масса^−2,5; для самых массивных — оценки моделей.
      </p>
    </div>
  );
}
