import { useEffect, useRef, useState } from 'react';
import { useGoalReport, useInChallenge } from './goal';

/* ───────────── 4. Пушка Ньютона ───────────── */

const G_M = 3.986e14; // гравитационный параметр Земли, м³/с²
const R_EARTH = 6.371e6;
const MOUNTAIN = 400e3; // «гора» высотой 400 км (высота МКС) — как в мысленном эксперименте

export interface CannonResult {
  outcome: 'crash' | 'orbit' | 'escape';
  time: number;
}

/** Чистая функция симуляции — тестируется отдельно. */
export function simulateCannon(speedKmS: number, maxSteps = 20000, dt = 5): { path: [number, number][]; result: CannonResult } {
  let x = 0;
  let y = R_EARTH + MOUNTAIN;
  let vx = speedKmS * 1000;
  let vy = 0;
  const path: [number, number][] = [[x, y]];
  let angleTravelled = 0;
  let prevAngle = Math.atan2(y, x);
  for (let i = 0; i < maxSteps; i++) {
    const r = Math.hypot(x, y);
    // Полунеявный Эйлер (устойчив для орбит).
    const a = -G_M / (r * r * r);
    vx += a * x * dt;
    vy += a * y * dt;
    x += vx * dt;
    y += vy * dt;
    if (i % 4 === 0) path.push([x, y]);
    const r2 = Math.hypot(x, y);
    if (r2 <= R_EARTH) return { path, result: { outcome: 'crash', time: i * dt } };
    if (r2 > R_EARTH * 12) return { path, result: { outcome: 'escape', time: i * dt } };
    const ang = Math.atan2(y, x);
    let d = ang - prevAngle;
    if (d > Math.PI) d -= 2 * Math.PI;
    if (d < -Math.PI) d += 2 * Math.PI;
    angleTravelled += Math.abs(d);
    prevAngle = ang;
    if (angleTravelled >= 2 * Math.PI) return { path, result: { outcome: 'orbit', time: i * dt } };
  }
  return { path, result: { outcome: 'orbit', time: maxSteps * dt } };
}

export function NewtonCannon() {
  const report = useGoalReport();
  const inChallenge = useInChallenge();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [speed, setSpeed] = useState(5);
  const [result, setResult] = useState<CannonResult | null>(null);
  useEffect(() => {
    if (result) report(result.outcome);
  }, [result, report]);
  const animRef = useRef(0);

  const draw = (path: [number, number][], upto: number) => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    const W = c.width;
    const H = c.height;
    const scale = (Math.min(W, H) / 2 - 10) / (R_EARTH * 1.6);
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.translate(W / 2, H / 2);
    // Земля
    const grd = ctx.createRadialGradient(-20, -20, 10, 0, 0, R_EARTH * scale);
    grd.addColorStop(0, '#3f7bff');
    grd.addColorStop(1, '#0d1f5c');
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.arc(0, 0, R_EARTH * scale, 0, Math.PI * 2);
    ctx.fill();
    // Гора
    ctx.fillStyle = '#c9cfe8';
    ctx.beginPath();
    ctx.moveTo(-8, -R_EARTH * scale + 2);
    ctx.lineTo(0, -(R_EARTH + MOUNTAIN) * scale);
    ctx.lineTo(8, -R_EARTH * scale + 2);
    ctx.fill();
    // Траектория
    ctx.strokeStyle = '#ffcc66';
    ctx.lineWidth = 2;
    ctx.beginPath();
    path.slice(0, upto).forEach(([px, py], k) => (k ? ctx.lineTo(px * scale, -py * scale) : ctx.moveTo(px * scale, -py * scale)));
    ctx.stroke();
    const last = path[Math.min(upto, path.length) - 1];
    if (last) {
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(last[0] * scale, -last[1] * scale, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = c.clientWidth || 300;
    c.width = w * dpr;
    c.height = w * dpr;
    draw([], 0);
    return () => cancelAnimationFrame(animRef.current);
  }, []);

  const fire = () => {
    cancelAnimationFrame(animRef.current);
    setResult(null);
    const { path, result: res } = simulateCannon(speed);
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) {
      draw(path, path.length);
      setResult(res);
      return;
    }
    let k = 0;
    const stepPerFrame = Math.max(2, Math.ceil(path.length / 150));
    const tick = () => {
      k += stepPerFrame;
      draw(path, k);
      if (k < path.length) animRef.current = requestAnimationFrame(tick);
      else setResult(res);
    };
    tick();
  };

  const text =
    result?.outcome === 'crash'
      ? 'Ядро упало на Землю. Но заметь: чем быстрее выстрел, тем дальше оно улетает — поверхность Земли «загибается» из-под него.'
      : result?.outcome === 'orbit'
        ? 'Орбита! Ядро всё время падает, но поверхность Земли уходит из-под него с той же скоростью. Так летит МКС (≈ 7,7 км/с) — и поэтому космонавты в невесомости: они в постоянном свободном падении.'
        : result?.outcome === 'escape'
          ? 'Ядро улетело! При скорости выше второй космической (≈ 11 км/с у поверхности, ≈ 10,9 км/с на этой высоте) гравитация уже не может его вернуть.'
          : inChallenge
            ? 'Выбери скорость и стреляй.'
            : 'Выбери скорость и стреляй. Подсказка: первая космическая скорость на этой высоте ≈ 7,7 км/с.';

  return (
    <div className="card">
      <canvas ref={canvasRef} className="lab-canvas" style={{ aspectRatio: '1 / 1' }} aria-label="Симуляция пушки Ньютона" />
      <div className="row between" style={{ marginTop: 10 }}>
        <span className="small dim">Скорость выстрела</span>
        <b>{speed.toFixed(1)} км/с</b>
      </div>
      <input type="range" min={1} max={12} step={0.1} value={speed} onChange={(e) => setSpeed(+e.target.value)} aria-label="Скорость выстрела" />
      <button className="btn primary block" onClick={fire}>
        Выстрел
      </button>
      <div className={`feedback ${result?.outcome === 'orbit' ? 'good' : ''}`} style={{ marginTop: 10 }}>
        {text}
      </div>
      <p className="faint small" style={{ marginTop: 8 }}>
        Модель без сопротивления воздуха, гора высотой 400 км. Расчёт — по закону всемирного тяготения Ньютона.
      </p>
    </div>
  );
}

/* ───────────── 6. Естественный отбор ───────────── */

interface Beetle {
  id: number;
  hue: number;
  light: number;
  x: number;
  y: number;
}

const BG = { hue: 30, light: 32 }; // коричневая кора
let beetleId = 0;

export function contrast(b: { hue: number; light: number }) {
  const dh = Math.min(Math.abs(b.hue - BG.hue), 360 - Math.abs(b.hue - BG.hue)) / 180;
  const dl = Math.abs(b.light - BG.light) / 50;
  return dh * 0.6 + dl * 0.4;
}

function randomBeetles(n: number): Beetle[] {
  return Array.from({ length: n }, () => ({ id: beetleId++, hue: Math.random() * 360, light: 30 + Math.random() * 40, x: Math.random() * 90 + 5, y: Math.random() * 85 + 7 }));
}

/** Размножение выживших с небольшими мутациями — чистая функция. */
export function nextGeneration<T extends { hue: number; light: number }>(survivors: T[], size: number, rnd: () => number = Math.random): { hue: number; light: number }[] {
  if (!survivors.length) return [];
  return Array.from({ length: size }, () => {
    const p = survivors[Math.floor(rnd() * survivors.length)];
    return {
      hue: (p.hue + (rnd() - 0.5) * 24 + 360) % 360,
      light: Math.max(15, Math.min(80, p.light + (rnd() - 0.5) * 8)),
    };
  });
}

export function NaturalSelection() {
  const report = useGoalReport();
  const POP = 20;
  const EAT = 8;
  const [beetles, setBeetles] = useState<Beetle[]>(() => randomBeetles(POP));
  const [eaten, setEaten] = useState<number[]>([]);
  const [history, setHistory] = useState<number[]>([]);
  const [gen, setGen] = useState(1);

  function avgContrast(list: Beetle[]) {
    if (!list.length) return 0;
    return list.reduce((s, b) => s + contrast(b), 0) / list.length;
  }

  useEffect(() => {
    setHistory([avgContrast(beetles)]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const breed = (eatenIds: number[]) => {
    const survivors = beetles.filter((b) => !eatenIds.includes(b.id));
    const kids = nextGeneration(survivors, POP).map((k) => ({ ...k, id: beetleId++, x: Math.random() * 90 + 5, y: Math.random() * 85 + 7 }));
    setBeetles(kids);
    setEaten([]);
    setGen((g) => g + 1);
    setHistory((h) => [...h, avgContrast(kids)]);
  };

  const eat = (id: number) => {
    if (eaten.includes(id)) return;
    const next = [...eaten, id];
    setEaten(next);
    if (next.length >= EAT) setTimeout(() => breed(next), 350);
  };

  const autoPredator = () => {
    // Хищник замечает самых контрастных (с долей случайности).
    const ranked = [...beetles].sort((a, b) => contrast(b) + Math.random() * 0.15 - (contrast(a) + Math.random() * 0.15));
    breed(ranked.slice(0, EAT).map((b) => b.id));
  };

  const first = history[0] ?? 0;
  const last = history[history.length - 1] ?? 0;
  // Цель урока: заметность заметно упала за несколько поколений.
  useEffect(() => {
    if (gen > 4 && last < first * 0.75) report('adapted');
  }, [gen, first, last, report]);

  return (
    <div className="card">
      <div className="row between small dim">
        <span>Поколение {gen}</span>
        <span>
          Съедено {eaten.length}/{EAT}
        </span>
      </div>
      <div
        style={{
          position: 'relative',
          aspectRatio: '4 / 3',
          borderRadius: 14,
          overflow: 'hidden',
          marginTop: 8,
          background: `repeating-linear-gradient(80deg, hsl(${BG.hue} 35% ${BG.light}%) 0 7px, hsl(${BG.hue} 30% ${BG.light - 6}%) 7px 13px, hsl(${BG.hue + 8} 32% ${BG.light + 4}%) 13px 18px)`,
        }}
      >
        {beetles.map((b) => (
          <button
            key={b.id}
            aria-label="Жук"
            onClick={() => eat(b.id)}
            style={{
              position: 'absolute',
              left: `${b.x}%`,
              top: `${b.y}%`,
              width: 30,
              height: 22,
              marginLeft: -15,
              marginTop: -11,
              borderRadius: '50%',
              border: 'none',
              padding: 0,
              background: `hsl(${b.hue} 45% ${b.light}%)`,
              opacity: eaten.includes(b.id) ? 0 : 1,
              transform: eaten.includes(b.id) ? 'scale(0.2)' : 'none',
              transition: 'opacity 0.3s, transform 0.3s',
            }}
          />
        ))}
      </div>
      <p className="small dim" style={{ marginTop: 10 }}>
        Ты — птица. Быстро склюй {EAT} жуков, которых заметишь первыми. Выжившие оставят потомство с небольшими случайными изменениями окраски.
      </p>
      <button className="btn block small" onClick={autoPredator}>
        Пропустить поколение (автоматический хищник)
      </button>
      <svg viewBox="0 0 300 70" width="100%" style={{ marginTop: 10 }} aria-label="График заметности жуков по поколениям">
        <polyline
          fill="none"
          stroke="#5ee0b0"
          strokeWidth="2"
          points={history.map((v, k) => `${(k / Math.max(1, history.length - 1)) * 290 + 5},${65 - Math.min(1, v / 0.6) * 60}`).join(' ')}
        />
        <text x="5" y="10" fill="#6c7299" fontSize="9">
          средняя заметность
        </text>
      </svg>
      {gen > 4 && (
        <div className={`feedback ${last < first ? 'good' : ''}`}>
          {last < first
            ? `Заметность упала на ${Math.round((1 - last / Math.max(first, 0.001)) * 100)}%. Никто не «хотел» маскироваться: просто заметных съедали чаще. Это и есть естественный отбор.`
            : 'Продолжай: отбор работает за много поколений.'}
        </div>
      )}
    </div>
  );
}
