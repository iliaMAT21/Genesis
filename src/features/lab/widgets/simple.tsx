import { useEffect, useMemo, useState } from 'react';
import { useGoalReport } from './goal';

/* ───────────── 1. Сортировщик утверждений ───────────── */

const CLAIMS: { text: string; kind: Kind; why: string }[] = [
  { text: 'Вода при нормальном давлении кипит при 100 °C', kind: 'fact', why: 'Воспроизводимое измерение — факт.' },
  { text: 'На спутнике Юпитера Европе есть жизнь', kind: 'hypothesis', why: 'Проверяемо (подлёдный океан изучают миссии), но пока не проверено.' },
  { text: 'Пицца с ананасами — вкусная', kind: 'opinion', why: 'Вкус — субъективная оценка, экспериментом не решается.' },
  { text: 'У Вселенной есть смысл', kind: 'philosophy', why: 'Глубокий вопрос, на который нельзя ответить измерением.' },
  { text: 'Земля вращается вокруг Солнца', kind: 'fact', why: 'Подтверждено множеством независимых наблюдений (параллакс звёзд, аберрация света, космические миссии).' },
  { text: 'Тёмная материя состоит из неизвестных частиц', kind: 'hypothesis', why: 'Ведущая гипотеза, но частицы пока не обнаружены.' },
  { text: 'Свобода воли существует', kind: 'philosophy', why: 'Философский вопрос; эксперименты дают данные, но не окончательный ответ.' },
  { text: 'Этот фильм — лучший в истории', kind: 'opinion', why: 'Оценочное суждение.' },
];
type Kind = 'fact' | 'hypothesis' | 'opinion' | 'philosophy';
const KIND_RU: Record<Kind, string> = { fact: 'Факт', hypothesis: 'Гипотеза', opinion: 'Мнение', philosophy: 'Философия' };

export function ClaimSorter() {
  const [answers, setAnswers] = useState<Record<number, Kind>>({});
  const done = Object.keys(answers).length;
  const right = CLAIMS.filter((c, i) => answers[i] === c.kind).length;
  return (
    <div className="card">
      {CLAIMS.map((c, i) => (
        <div key={i} style={{ padding: '10px 0', borderBottom: i < CLAIMS.length - 1 ? '1px solid var(--border)' : 'none' }}>
          <div style={{ fontWeight: 600, marginBottom: 8 }}>«{c.text}»</div>
          <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
            {(Object.keys(KIND_RU) as Kind[]).map((k) => {
              const chosen = answers[i] === k;
              const cls = answers[i] === undefined ? '' : k === c.kind ? 'correct' : chosen ? 'wrong' : 'muted';
              return (
                <button key={k} className={`option ${cls}`} style={{ width: 'auto', margin: 0, padding: '8px 12px', fontSize: 14 }} disabled={answers[i] !== undefined} onClick={() => setAnswers((a) => ({ ...a, [i]: k }))}>
                  {KIND_RU[k]}
                </button>
              );
            })}
          </div>
          {answers[i] !== undefined && <div className={`feedback ${answers[i] === c.kind ? 'good' : 'bad'}`}>{c.why}</div>}
        </div>
      ))}
      {done === CLAIMS.length && (
        <div className="feedback good" style={{ marginTop: 10 }}>
          Верно {right} из {CLAIMS.length}. {right >= 7 ? 'Отличное чутьё на статус утверждений.' : 'Чаще всего путают гипотезу и факт — это нормально, этому и учимся.'}
        </div>
      )}
      {done > 0 && (
        <button className="btn small ghost" onClick={() => setAnswers({})}>
          Сначала
        </button>
      )}
    </div>
  );
}

/* ───────────── 8. Бита и мяч ───────────── */

export function BatAndBall() {
  const [value, setValue] = useState('');
  const [first, setFirst] = useState<number | null>(null);
  const n = parseFloat(value.replace(',', '.'));
  return (
    <div className="card">
      <p style={{ marginTop: 0 }}>Бита и мяч вместе стоят 110 ₽. Бита дороже мяча на 100 ₽. Сколько стоит мяч?</p>
      {first === null ? (
        <div className="row">
          <input type="text" inputMode="decimal" placeholder="Цена мяча, ₽" value={value} onChange={(e) => setValue(e.target.value)} aria-label="Цена мяча" />
          <button className="btn" disabled={isNaN(n)} onClick={() => setFirst(n)}>
            Ответ
          </button>
        </div>
      ) : (
        <>
          {first === 5 ? (
            <div className="feedback good">Верно: мяч — 5 ₽, бита — 105 ₽. Твоя Система 2 проверила интуицию. Или ты знал эту задачу — тогда попробуй следующую мысленно: «5 машин делают 5 деталей за 5 минут. За сколько минут 100 машин сделают 100 деталей?»</div>
          ) : (
            <div className="feedback bad">
              {first === 10 ? 'Это ответ Системы 1 — быстрый и неверный. Его дают большинство людей.' : 'Не совсем.'} Проверь: если мяч {first} ₽, то бита {first + 100} ₽, а вместе — {first * 2 + 100} ₽, а не 110. Правильно: мяч 5 ₽, бита 105 ₽.
            </div>
          )}
          <p className="dim small" style={{ marginTop: 10 }}>
            Урок не в арифметике: лёгкий ответ «приходит сам», и мозг не всегда его проверяет. Подставь ответ обратно в условие — простейшая защита от ошибок интуиции.
          </p>
          <button
            className="btn small ghost"
            onClick={() => {
              setFirst(null);
              setValue('');
            }}
          >
            Ещё раз
          </button>
        </>
      )}
    </div>
  );
}

/* ───────────── 9. Цепочка технологии ───────────── */

const CHAIN = [
  'Фарадей открывает электромагнитную индукцию (1831)',
  'Максвелл предсказывает электромагнитные волны (1865)',
  'Герц получает и регистрирует волны в лаборатории (1887)',
  'Попов и Маркони строят радиоприёмники (1895)',
  'Радиовещание и связь становятся массовыми (1920-е)',
];

export function TechChain() {
  const shuffled = useMemo(() => {
    const idx = CHAIN.map((_, i) => i);
    for (let i = idx.length - 1; i > 0; i--) {
      const j = (i * 7 + 3) % (i + 1); // детерминированное перемешивание, чтобы порядок был стабилен
      [idx[i], idx[j]] = [idx[j], idx[i]];
    }
    return idx;
  }, []);
  const [picked, setPicked] = useState<number[]>([]);
  const done = picked.length === CHAIN.length;
  const correct = done && picked.every((v, i) => v === i);
  return (
    <div className="card">
      <div className="small dim" style={{ marginBottom: 8 }}>
        Нажимай этапы по порядку — от первого к последнему.
      </div>
      {shuffled.map((i) => {
        const pos = picked.indexOf(i);
        return (
          <button key={i} className={`option ${pos >= 0 ? (done ? (pos === i ? 'correct' : 'wrong') : 'correct') : ''}`} disabled={pos >= 0} onClick={() => setPicked((p) => [...p, i])}>
            {pos >= 0 && <b style={{ marginRight: 8 }}>{pos + 1}.</b>}
            {CHAIN[i]}
          </button>
        );
      })}
      {done && (
        <div className={`feedback ${correct ? 'good' : 'bad'}`}>
          {correct ? 'Верно! От открытия до массовой технологии — почти сто лет и несколько поколений людей.' : 'Порядок другой. Правильно: ' + CHAIN.map((c, i) => `${i + 1}) ${c}`).join('; ')}
        </div>
      )}
      {picked.length > 0 && (
        <button className="btn small ghost" onClick={() => setPicked([])}>
          Сначала
        </button>
      )}
    </div>
  );
}

/* ───────────── 3. Экспонента: бумага до Луны ───────────── */

export function Exponential() {
  const report = useGoalReport();
  const [guess, setGuess] = useState('');
  const [folds, setFolds] = useState(10);
  const [revealed, setRevealed] = useState(false);
  const mm = 0.1 * Math.pow(2, folds);
  const fmt = (v: number) => {
    if (v < 1000) return `${v.toFixed(v < 10 ? 1 : 0)} мм`;
    if (v < 1e6) return `${(v / 1000).toFixed(1)} м`;
    return `${Math.round(v / 1e6).toLocaleString('ru-RU')} км`;
  };
  const moonKm = 384_400;
  const reached = revealed && mm / 1e6 >= moonKm;
  useEffect(() => {
    if (reached) report('moon');
  }, [reached, report]);
  const ref = mm / 1e6 >= moonKm ? 'дальше Луны!' : mm >= 8.8e6 ? 'выше Эвереста' : mm >= 828_000 ? 'выше небоскрёба Бурдж-Халифа' : mm >= 1700 ? 'выше человека' : '';
  return (
    <div className="card">
      {!revealed ? (
        <>
          <p style={{ marginTop: 0 }}>Лист бумаги толщиной 0,1 мм. Каждое складывание удваивает толщину. Сколько складываний нужно, чтобы достать до Луны (384 400 км)?</p>
          <div className="row">
            <input type="text" inputMode="numeric" placeholder="Твоя догадка" value={guess} onChange={(e) => setGuess(e.target.value)} aria-label="Догадка" />
            <button className="btn" disabled={!guess} onClick={() => setRevealed(true)}>
              Проверить
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="row between">
            <div className="stat">
              <span>Складываний</span>
              <b>{folds}</b>
            </div>
            <div className="stat" style={{ textAlign: 'right' }}>
              <span>Толщина</span>
              <b>{fmt(mm)}</b>
            </div>
          </div>
          <input type="range" min={0} max={50} value={folds} onChange={(e) => setFolds(+e.target.value)} aria-label="Число складываний" />
          <div className="progress">
            <i style={{ width: `${Math.min(100, (Math.log10(mm) + 1) / (Math.log10(moonKm * 1e6) + 1) * 100)}%` }} />
          </div>
          <div className="small dim" style={{ marginTop: 6 }}>
            Шкала логарифмическая. {ref}
          </div>
          <div className="feedback good" style={{ marginTop: 10 }}>
            Ответ: 42 складывания (≈ 440 000 км). Твоя догадка: {guess}. Интуиция мыслит линейно — а экспонента растёт удвоениями. Так растут вирусы, сложные проценты и вычислительная мощность.
          </div>
          <p className="faint small">Физически лист больше ~7–12 раз не сложить — это мысленный эксперимент.</p>
        </>
      )}
    </div>
  );
}
