import { useEffect, useRef, type ReactNode } from 'react';
import type { ClaimKind, MasteryState } from '../core/types';
import { MASTERY_LABEL } from '../core/learning/mastery';
import { back } from './router';
import '../styles/groups.css';

export function TopBar({ title, right, onBack }: { title?: string; right?: ReactNode; onBack?: () => void }) {
  return (
    <div className="topbar">
      <button className="icon-btn" aria-label="Назад" onClick={onBack ?? (() => back())}>
        ‹
      </button>
      <div className="title">{title}</div>
      {right}
    </div>
  );
}

export const CLAIM_LABEL: Record<ClaimKind, string> = {
  fact: 'Научный факт',
  hypothesis: 'Гипотеза',
  philosophy: 'Философский вопрос',
};

export function ClaimTag({ kind }: { kind: ClaimKind }) {
  const icon = kind === 'fact' ? '●' : kind === 'hypothesis' ? '◐' : '◇';
  return (
    <span className={`tag ${kind}`}>
      {icon} {CLAIM_LABEL[kind]}
    </span>
  );
}

export function StateDot({ state, label = false }: { state: MasteryState; label?: boolean }) {
  return (
    <span className={`st-${state}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      <span className="dot" style={{ background: 'var(--st)', boxShadow: state === 'unseen' ? 'none' : '0 0 8px var(--st)' }} />
      {label && <span className="small dim">{MASTERY_LABEL[state]}</span>}
    </span>
  );
}

export function ProgressRing({ value, size = 64, stroke = 6, label }: { value: number; size?: number; stroke?: number; label?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const id = useRef(`g${Math.random().toString(36).slice(2)}`).current;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label ?? `${Math.round(value * 100)}%`}>
      <defs>
        <linearGradient id={id} x1="0" x2="1">
          <stop offset="0" stopColor="var(--violet)" />
          <stop offset="1" stopColor="var(--cyan)" />
        </linearGradient>
      </defs>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={stroke} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={`url(#${id})`}
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - Math.max(0, Math.min(1, value)))}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        style={{ transition: 'stroke-dashoffset 0.8s cubic-bezier(0.22,1,0.36,1)' }}
      />
      <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" className="ring-label">
        {label ?? `${Math.round(value * 100)}%`}
      </text>
    </svg>
  );
}

export function Sheet({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);
  if (!open) return null;
  return (
    <>
      <div className="sheet-backdrop" onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true">
        <div className="sheet-handle" />
        <div className="sheet-inner">{children}</div>
      </div>
    </>
  );
}

export function Empty({ title, text, action }: { title: string; text: string; action?: ReactNode }) {
  return (
    <div className="card" style={{ textAlign: 'center', padding: '28px 18px' }}>
      <div style={{ fontSize: 34, marginBottom: 8 }}>✧</div>
      <h3>{title}</h3>
      <p className="dim small">{text}</p>
      {action}
    </div>
  );
}

export function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
}

export function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

/** Строка-раздел, раскрывающаяся на месте. Ставить внутри <div className="card group">. */
export function Fold({ title, meta, children, open }: { title: string; meta?: ReactNode; children: ReactNode; open?: boolean }) {
  return (
    <details className="fold" open={open}>
      <summary>
        <span>{title}</span>
        <span className="fold-meta">{meta}</span>
      </summary>
      <div className="fold-body">{children}</div>
    </details>
  );
}
