import { forget } from '../../core/sync/merge';
import { useState } from 'react';
import { useMemory } from '../../ui/MemoryContext';
import { TopBar, formatDate } from '../../ui/components';
import { addEvidence, addHypothesis, hypothesisChecks, setHypothesisStatus, STATUS_LABEL } from '../../core/insight/hypotheses';
import type { Hypothesis } from '../../core/memory/schema';

const TRAPS = [
  ['Корреляция ≠ причина', 'Летом растут продажи мороженого и число утоплений. Мороженое не топит людей: обоих вызывает жара.'],
  ['Ошибка выжившего', 'Мы видим только тех, кто «выжил» (успешные стартапы, вернувшиеся самолёты), и делаем вывод без учёта неудачников.'],
  ['Подтверждение', 'Мы ищем доводы «за» и не замечаем «против». Поэтому в карточке гипотезы есть отдельный столбец для опровержений.'],
  ['Малая выборка', 'Три случая — не закономерность. Чем меньше наблюдений, тем больше роль случайности.'],
  ['Нефальсифицируемость', 'Если утверждение нельзя опровергнуть никаким результатом («всё к лучшему»), оно ничего не предсказывает.'],
] as const;

export function Hypotheses() {
  const { memory, update } = useMemory();
  const [form, setForm] = useState({ statement: '', falsifier: '', test: '' });
  const notes = form.statement.trim().length > 5 ? hypothesisChecks(form) : [];

  return (
    <>
      <TopBar title="Гипотезы" />
      <h1>Мои гипотезы</h1>
      <p className="dim small">Гипотеза — предположение, которое можно проверить и опровергнуть. Записывай свои идеи, условия опровержения и доказательства с обеих сторон.</p>

      <div className="card">
        <div className="small faint">Я предполагаю, что…</div>
        <textarea style={{ minHeight: 60 }} value={form.statement} onChange={(e) => setForm({ ...form, statement: e.target.value })} aria-label="Гипотеза" />
        <div className="small faint" style={{ marginTop: 8 }}>Гипотеза неверна, если…</div>
        <textarea style={{ minHeight: 50 }} value={form.falsifier} onChange={(e) => setForm({ ...form, falsifier: e.target.value })} aria-label="Условие опровержения" />
        <div className="small faint" style={{ marginTop: 8 }}>Как проверить</div>
        <textarea style={{ minHeight: 50 }} value={form.test} onChange={(e) => setForm({ ...form, test: e.target.value })} aria-label="Способ проверки" />
        {notes.map((n, i) => (
          <div key={i} className="banner warn small">
            {n}
          </div>
        ))}
        <div className="small faint">Это подсказки по формулировке (локальные правила, не ИИ), а не оценка того, верна ли гипотеза.</div>
        <button
          className="btn primary block"
          style={{ marginTop: 8 }}
          disabled={form.statement.trim().length < 5}
          onClick={() => {
            update((m) => void addHypothesis(m, form));
            setForm({ statement: '', falsifier: '', test: '' });
          }}
        >
          Записать гипотезу
        </button>
      </div>

      {[...memory.hypotheses].reverse().map((h) => (
        <HypothesisCard key={h.id} h={h} />
      ))}

      <h2>Ловушки рассуждений</h2>
      {TRAPS.map(([t, d]) => (
        <details className="card" key={t}>
          <summary style={{ fontWeight: 600 }}>{t}</summary>
          <p className="small dim" style={{ marginBottom: 0 }}>
            {d}
          </p>
        </details>
      ))}
    </>
  );
}

function HypothesisCard({ h }: { h: Hypothesis }) {
  const { update } = useMemory();
  const [ev, setEv] = useState('');
  return (
    <div className="card">
      <div className="row between small faint">
        <span>{formatDate(h.createdAt)}</span>
        <span>{STATUS_LABEL[h.status]}</span>
      </div>
      <div style={{ fontWeight: 600, marginTop: 4 }}>{h.statement}</div>
      {h.falsifier && <div className="small dim">Неверна, если: {h.falsifier}</div>}
      {h.test && <div className="small dim">Проверка: {h.test}</div>}
      <div className="grid2" style={{ marginTop: 8 }}>
        <div>
          <div className="small" style={{ color: 'var(--green)' }}>За ({h.evidenceFor.length})</div>
          {h.evidenceFor.map((e, i) => (
            <div key={i} className="small">
              · {e}
            </div>
          ))}
        </div>
        <div>
          <div className="small" style={{ color: 'var(--red)' }}>Против ({h.evidenceAgainst.length})</div>
          {h.evidenceAgainst.map((e, i) => (
            <div key={i} className="small">
              · {e}
            </div>
          ))}
        </div>
      </div>
      <input type="text" value={ev} onChange={(e) => setEv(e.target.value)} placeholder="Новое наблюдение или факт" style={{ marginTop: 8 }} aria-label="Доказательство" />
      <div className="row" style={{ gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
        <button className="btn small" disabled={!ev.trim()} onClick={() => (update((m) => addEvidence(m, h.id, 'for', ev)), setEv(''))}>
          + за
        </button>
        <button className="btn small" disabled={!ev.trim()} onClick={() => (update((m) => addEvidence(m, h.id, 'against', ev)), setEv(''))}>
          + против
        </button>
        <select value={h.status} onChange={(e) => update((m) => setHypothesisStatus(m, h.id, e.target.value as Hypothesis['status']))} aria-label="Статус" style={{ flex: 1, minWidth: 140 }}>
          {(Object.keys(STATUS_LABEL) as Hypothesis['status'][]).map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        <button className="btn small ghost danger" aria-label="Удалить гипотезу" onClick={() => update((m) => {
              m.hypotheses = m.hypotheses.filter((x) => x.id !== h.id);
              forget(m, h.id);
            })}>
          ✕
        </button>
      </div>
    </div>
  );
}
