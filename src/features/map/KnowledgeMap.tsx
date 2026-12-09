import { useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { DISCIPLINES, DISCIPLINE_BY_ID, TOPICS, topicsOf, TOPIC_BY_ID } from '../../content/disciplines';
import type { DisciplineId, MasteryState, Topic } from '../../core/types';
import { masteryState, understandingScore, MASTERY_LABEL } from '../../core/learning/mastery';
import { useMemory } from '../../ui/MemoryContext';
import { go } from '../../ui/router';
import { TopBar } from '../../ui/components';

/** Расположение галактик: математика, физика и астрономия — в центре (приоритет). */
export const GALAXY_POS: Record<DisciplineId, [number, number]> = {
  philo: [500, 150],
  math: [500, 370],
  physics: [320, 520],
  astro: [680, 520],
  bio: [210, 310],
  history: [790, 310],
  neuro: [190, 610],
  cs: [810, 610],
  econ: [500, 680],
  psych: [260, 820],
  eng: [740, 820],
  strategy: [500, 900],
};

export const STATE_COLOR: Record<MasteryState, string> = {
  unseen: '#5d679e',
  started: '#6fd6ff',
  review: '#ffcc66',
  mastered: '#5ee0b0',
  advanced: '#f0e4ff',
};

function useViewBox(initial: { x: number; y: number; w: number }) {
  const [vb, setVb] = useState(initial);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const last = useRef<{ dist?: number; cx?: number; cy?: number } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const moved = useRef(0);

  const toUnits = (px: number) => {
    const el = svgRef.current;
    return el ? (px / el.clientWidth) * vb.w : px;
  };

  const handlers = {
    onPointerDown: (e: RPointerEvent) => {
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      moved.current = 0;
      last.current = null;
    },
    onPointerMove: (e: RPointerEvent) => {
      if (!pointers.current.has(e.pointerId)) return;
      const prev = pointers.current.get(e.pointerId)!;
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const pts = [...pointers.current.values()];
      if (pts.length === 1) {
        const dx = e.clientX - prev.x;
        const dy = e.clientY - prev.y;
        moved.current += Math.abs(dx) + Math.abs(dy);
        if (moved.current > 6) setVb((v) => ({ ...v, x: v.x - toUnits(dx), y: v.y - toUnits(dy) }));
      } else if (pts.length === 2) {
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (last.current?.dist) {
          const k = last.current.dist / dist;
          moved.current += 20;
          setVb((v) => {
            const w = Math.max(150, Math.min(1400, v.w * k));
            return { x: v.x + (v.w - w) / 2, y: v.y + (v.w - w) / 2, w };
          });
        }
        last.current = { dist };
      }
    },
    onPointerUp: (e: RPointerEvent) => {
      pointers.current.delete(e.pointerId);
      last.current = null;
    },
    onPointerCancel: (e: RPointerEvent) => {
      pointers.current.delete(e.pointerId);
      last.current = null;
    },
  };

  const zoom = (k: number) =>
    setVb((v) => {
      const w = Math.max(150, Math.min(1400, v.w * k));
      return { x: v.x + (v.w - w) / 2, y: v.y + (v.w - w) / 2, w };
    });

  /** Был ли жест перетаскиванием (тогда тап не засчитываем). */
  const wasDrag = () => moved.current > 10;

  return { vb, setVb, svgRef, handlers, zoom, wasDrag };
}

/** Позиции тем внутри галактики: ряды по уровню сложности (1 — сверху), со смещением, чтобы подписи не пересекались. */
export function topicLayout(topics: Topic[]): Record<string, [number, number]> {
  const pos: Record<string, [number, number]> = {};
  for (const level of [1, 2, 3] as const) {
    const row = topics.filter((t) => t.level === level);
    const baseY = level === 1 ? 170 : level === 2 ? 560 : 900;
    row.forEach((t, i) => {
      const x = ((i + 0.5) / row.length) * 1000;
      const y = baseY + (row.length > 2 ? (i % 2 ? 150 : 0) : 0);
      pos[t.id] = [x, y];
    });
  }
  return pos;
}

/** Перенос подписи на строки по ~14 символов. */
export function wrapLabel(text: string, max = 14): string[] {
  const lines: string[] = [];
  for (const word of text.split(' ')) {
    const last = lines[lines.length - 1];
    if (last !== undefined && (last + ' ' + word).length <= max) lines[lines.length - 1] = last + ' ' + word;
    else lines.push(word);
  }
  return lines.slice(0, 3);
}

export function KnowledgeMap({ focus }: { focus?: string }) {
  const { memory } = useMemory();
  const now = new Date();
  const discipline = focus && DISCIPLINE_BY_ID[focus as DisciplineId] ? (focus as DisciplineId) : undefined;
  const states = useMemo(() => Object.fromEntries(TOPICS.map((t) => [t.id, masteryState(memory.progress[t.id], now)])) as Record<string, MasteryState>, [memory]); // eslint-disable-line react-hooks/exhaustive-deps

  return discipline ? <GalaxyView id={discipline} states={states} /> : <UniverseView states={states} understanding={(id) => understandingScore(memory.progress[id], now)} />;
}

function Legend({ lessons }: { lessons?: boolean }) {
  return (
    <div className="map-legend">
      {lessons && (
        <span>
          <i className="dot" style={{ background: '#ffcc66', width: 6, height: 6 }} />
          есть урок
        </span>
      )}
      {(Object.keys(STATE_COLOR) as MasteryState[]).map((s) => (
        <span key={s}>
          <i className="dot" style={{ background: STATE_COLOR[s], boxShadow: s === 'unseen' ? 'none' : `0 0 6px ${STATE_COLOR[s]}` }} />
          {MASTERY_LABEL[s]}
        </span>
      ))}
    </div>
  );
}

function UniverseView({ states, understanding }: { states: Record<string, MasteryState>; understanding: (id: string) => number }) {
  const { vb, svgRef, handlers, zoom, setVb, wasDrag } = useViewBox({ x: 0, y: 60, w: 1000 });

  // Межгалактические связи: число зависимостей между дисциплинами.
  const links = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of TOPICS)
      for (const p of t.prerequisites) {
        const a = t.discipline;
        const b = TOPIC_BY_ID[p]?.discipline;
        if (!b || a === b) continue;
        const key = [a, b].sort().join('|');
        m.set(key, (m.get(key) ?? 0) + 1);
      }
    return [...m.entries()].map(([k, n]) => ({ a: k.split('|')[0] as DisciplineId, b: k.split('|')[1] as DisciplineId, n }));
  }, []);

  return (
    <>
      <div className="eyebrow">Карта знаний</div>
      <h1>Вселенная знаний</h1>
      <p className="dim small">12 галактик — дисциплины. Звёзды — темы. Линии — зависимость знаний. Нажми на галактику, чтобы приблизиться.</p>
      <div className="map-wrap">
        <svg ref={svgRef} viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.w}`} {...handlers} role="img" aria-label="Карта галактик знаний">
          <defs>
            {DISCIPLINES.map((d) => (
              <radialGradient key={d.id} id={`gal-${d.id}`}>
                <stop offset="0" stopColor={d.color} stopOpacity="0.9" />
                <stop offset="0.35" stopColor={d.color} stopOpacity="0.25" />
                <stop offset="1" stopColor={d.color} stopOpacity="0" />
              </radialGradient>
            ))}
          </defs>
          {links.map(({ a, b, n }) => {
            const [x1, y1] = GALAXY_POS[a];
            const [x2, y2] = GALAXY_POS[b];
            return <line key={a + b} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#8b7cff" strokeOpacity={0.12 + n * 0.06} strokeWidth={0.8 + n * 0.6} />;
          })}
          {DISCIPLINES.map((d) => {
            const [x, y] = GALAXY_POS[d.id];
            const topics = topicsOf(d.id);
            const avg = topics.reduce((s, t) => s + understanding(t.id), 0) / topics.length;
            const size = d.priority === 1 ? 92 : d.priority === 2 ? 78 : 68;
            return (
              <g
                key={d.id}
                role="button"
                aria-label={`${d.title}: понимание ${Math.round(avg * 100)}%`}
                tabIndex={0}
                style={{ cursor: 'pointer' }}
                onClick={() => !wasDrag() && go(`map/${d.id}`)}
                onKeyDown={(e) => e.key === 'Enter' && go(`map/${d.id}`)}
              >
                <circle cx={x} cy={y} r={size} fill={`url(#gal-${d.id})`} />
                <g className="orbit" style={{ animationDuration: `${30 + d.priority * 15}s` }}>
                  {topics.map((t, i) => {
                    const a = (i / topics.length) * Math.PI * 2;
                    const r = size * (0.35 + (i % 3) * 0.17);
                    return <circle key={t.id} cx={x + r * Math.cos(a)} cy={y + r * Math.sin(a) * 0.55} r={states[t.id] === 'unseen' ? 2.5 : 4} fill={STATE_COLOR[states[t.id]]} />;
                  })}
                </g>
                <circle cx={x} cy={y} r={6} fill="#fff" />
                <text x={x} y={y + size * 0.62 + 26} textAnchor="middle" className="galaxy-label" style={{ fontSize: 31 }}>
                  {wrapLabel(d.title, 16).map((line, k) => (
                    <tspan key={k} x={x} dy={k ? 34 : 0}>
                      {line}
                    </tspan>
                  ))}
                </text>
                {avg > 0 && (
                  <text x={x} y={y - size * 0.62 - 6} textAnchor="middle" className="star-label" style={{ fontSize: 24 }}>
                    {Math.round(avg * 100)}% понимания
                  </text>
                )}
              </g>
            );
          })}
        </svg>
        <div style={{ position: 'absolute', right: 10, bottom: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button className="icon-btn" onClick={() => zoom(0.75)} aria-label="Приблизить">
            +
          </button>
          <button className="icon-btn" onClick={() => zoom(1.33)} aria-label="Отдалить">
            −
          </button>
          <button className="icon-btn" onClick={() => setVb({ x: 0, y: 60, w: 1000 })} aria-label="Сбросить вид">
            ◎
          </button>
        </div>
      </div>
      <Legend />
    </>
  );
}

function GalaxyView({ id, states }: { id: DisciplineId; states: Record<string, MasteryState> }) {
  const d = DISCIPLINE_BY_ID[id];
  const topics = topicsOf(id);
  const pos = useMemo(() => topicLayout(topics), [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const { vb, svgRef, handlers, zoom, setVb, wasDrag } = useViewBox({ x: 0, y: 0, w: 1000 });

  const external = topics.flatMap((t) => t.prerequisites.filter((p) => TOPIC_BY_ID[p]?.discipline !== id).map((p) => ({ from: p, to: t.id })));

  return (
    <>
      <TopBar title="Карта знаний" onBack={() => go('map')} />
      <div className="eyebrow" style={{ color: d.color }}>
        Галактика
      </div>
      <h1>{d.title}</h1>
      <p className="dim small">{d.tagline}</p>
      <div className="map-wrap">
        <svg ref={svgRef} viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.w * 1.15}`} {...handlers} role="img" aria-label={`Темы галактики ${d.title}`}>
          <defs>
            <radialGradient id="core">
              <stop offset="0" stopColor={d.color} stopOpacity="0.8" />
              <stop offset="1" stopColor={d.color} stopOpacity="0" />
            </radialGradient>
          </defs>
          <circle cx={500} cy={560} r={380} fill="url(#core)" opacity="0.35" />
          {[1, 2, 3].map((lv) => (
            <text key={lv} x={16} y={(lv === 1 ? 170 : lv === 2 ? 560 : 900) - 70} className="star-label" style={{ fontSize: 24 }}>
              уровень {lv}
            </text>
          ))}
          
          {topics.flatMap((t) =>
            t.prerequisites
              .filter((p) => pos[p])
              .map((p) => <line key={p + t.id} x1={pos[p][0]} y1={pos[p][1]} x2={pos[t.id][0]} y2={pos[t.id][1]} stroke={d.color} strokeOpacity="0.35" strokeWidth="2" />),
          )}
          {topics.map((t) => {
            const [x, y] = pos[t.id];
            const s = states[t.id];
            const c = STATE_COLOR[s];
            return (
              <g key={t.id} role="button" tabIndex={0} aria-label={`${t.title}: ${MASTERY_LABEL[s]}`} style={{ cursor: 'pointer' }} onClick={() => !wasDrag() && go(`topic/${t.id}`)} onKeyDown={(e) => e.key === 'Enter' && go(`topic/${t.id}`)}>
                <circle cx={x} cy={y} r={60} fill="transparent" />
                <circle cx={x} cy={y} r={s === 'unseen' ? 18 : 24} fill={c} style={{ filter: s === 'unseen' ? 'none' : `drop-shadow(0 0 10px ${c})` }} />
                <g className="orbit" style={{ transformOrigin: `${x}px ${y}px`, animationDuration: `${18 + t.subtopics.length * 4}s` }}>
                  <circle cx={x} cy={y} r={44} fill="none" stroke="#fff" strokeOpacity="0.1" />
                  {t.subtopics.map((st, i) => {
                    const a = (i / t.subtopics.length) * Math.PI * 2;
                    return <circle key={st.id} cx={x + 44 * Math.cos(a)} cy={y + 44 * Math.sin(a)} r={7} fill={d.color} fillOpacity={s === 'unseen' ? 0.35 : 0.9} />;
                  })}
                </g>
                <text x={x} y={y + 86} textAnchor="middle" className="galaxy-label" style={{ fontSize: 34 }}>
                  {wrapLabel(t.title).map((line, k) => (
                    <tspan key={k} x={x} dy={k ? 38 : 0}>
                      {line}
                    </tspan>
                  ))}
                </text>
                {t.lessonId && <circle cx={x + 30} cy={y - 26} r={7} fill="#ffcc66" aria-hidden="true" />}
              </g>
            );
          })}
        </svg>
        <div style={{ position: 'absolute', right: 10, bottom: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button className="icon-btn" onClick={() => zoom(0.75)} aria-label="Приблизить">
            +
          </button>
          <button className="icon-btn" onClick={() => zoom(1.33)} aria-label="Отдалить">
            −
          </button>
          <button className="icon-btn" onClick={() => setVb({ x: 0, y: 0, w: 1000 })} aria-label="Сбросить вид">
            ◎
          </button>
        </div>
      </div>
      <Legend lessons />
      {external.length > 0 && (
        <>
          <h2>Связи с другими галактиками</h2>
          {external.map(({ from, to }) => {
            const f = TOPIC_BY_ID[from];
            return (
              <button key={from + to} className="card tap" onClick={() => go(`topic/${from}`)}>
                <div className="small faint">{DISCIPLINE_BY_ID[f.discipline].title}</div>
                <div>
                  <b>{f.title}</b> <span className="dim">→ нужно для</span> <b>{TOPIC_BY_ID[to].title}</b>
                </div>
              </button>
            );
          })}
        </>
      )}
    </>
  );
}
