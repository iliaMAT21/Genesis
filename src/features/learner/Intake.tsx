import { useEffect, useRef, useState } from 'react';
import { useMemory } from '../../ui/MemoryContext';
import { go } from '../../ui/router';
import { TopBar } from '../../ui/components';
import { LOCAL_INTAKE, recordIntakeAnswer, completeIntake, skipIntake } from '../../core/learner/intake';
import { adaptLocally, SOURCE_LABEL } from '../../core/learner/strategy';
import { createTutor, wakeServer, aiEndpoint } from '../../core/ai/tutor';
import { buildTutorContext } from '../../core/ai/context';
import { sanitizeForStorage } from '../../core/memory/privacy';
import { canAdaptWithAi, runAiAdaptation } from '../../ui/useAutoAdapt';
import { uid } from '../../core/learning/engine';
import type { ChatMessage } from '../../core/memory/schema';

const DONE_MARK = '[ЗНАКОМСТВО ЗАВЕРШЕНО]';
const START = 'Давай познакомимся: я хочу, чтобы ты понял, как мне лучше учиться.';

/**
 * Знакомство: GENESIS узнаёт, КАК человек учится, и подстраивает подачу. Темы остаются те же.
 *  • С ИИ — живой разговор с наставником (один вопрос за раз), в конце ИИ выбирает подачу.
 *  • Без ИИ — пять заготовленных вопросов (это не ИИ, так и написано), подачу выбирают правила.
 * Дальше подстройка уточняется сама по тому, как идут уроки.
 */
export function Intake() {
  const { memory } = useMemory();
  const ai = canAdaptWithAi(memory);
  const [phase, setPhase] = useState<'talk' | 'result'>('talk');
  const [mode, setMode] = useState<'ai' | 'local'>(ai ? 'ai' : 'local');

  return (
    <>
      <TopBar title="Знакомство" onBack={() => go('today')} />
      {phase === 'talk' && mode === 'ai' && <AiIntake onDone={() => setPhase('result')} onFallback={() => setMode('local')} />}
      {phase === 'talk' && mode === 'local' && <LocalIntake onDone={() => setPhase('result')} />}
      {phase === 'result' && <IntakeResult />}
    </>
  );
}

function Skip() {
  const { update } = useMemory();
  return (
    <button
      className="link-row"
      onClick={() => {
        update((m) => skipIntake(m));
        go('today');
      }}
    >
      Пропустить — подстройка будет только по урокам ›
    </button>
  );
}

function LocalIntake({ onDone }: { onDone: () => void }) {
  const { memory, update } = useMemory();
  const [i, setI] = useState(0);
  const [own, setOwn] = useState('');
  const q = LOCAL_INTAKE[i];
  const chosen = memory.learner.intake.find((x) => x.q === q.text)?.a;

  const answer = (a: string) => {
    const clean = sanitizeForStorage(a, memory.consent.storeSensitive).text;
    update((m) => recordIntakeAnswer(m, q.text, clean));
  };
  const next = () => {
    setOwn('');
    if (i + 1 < LOCAL_INTAKE.length) return setI(i + 1);
    update((m) => {
      completeIntake(m, 'local');
      adaptLocally(m);
    });
    onDone();
  };

  return (
    <>
      <div className="lesson-block">
        <div className="eyebrow">
          Вопрос {i + 1} из {LOCAL_INTAKE.length} · без ИИ: вопросы заготовлены заранее
        </div>
        <div className="progress" style={{ margin: '10px 0 18px' }}>
          <i style={{ width: `${((i + 1) / LOCAL_INTAKE.length) * 100}%` }} />
        </div>
        {i === 0 && <p className="dim">Пять коротких вопросов о том, как тебе лучше учиться. Темы останутся те же — поменяется подача. Правильных ответов нет.</p>}
        <h2 style={{ marginTop: 0 }}>{q.text}</h2>
        <div className="stack">
          {q.options.map((o) => (
            <button key={o.id} className={`option ${chosen === o.text ? 'correct' : ''}`} aria-pressed={chosen === o.text} onClick={() => answer(o.text)}>
              {o.text}
            </button>
          ))}
        </div>
        <textarea
          placeholder="Или своими словами (по желанию)"
          value={own}
          onChange={(e) => setOwn(e.target.value)}
          onBlur={() => own.trim().length >= 3 && answer(own.trim())}
          rows={2}
          style={{ marginTop: 12 }}
        />
        <Skip />
      </div>
      <div className="bottom-bar">
        <div className="bottom-bar-inner">
          {i > 0 && (
            <button className="btn" onClick={() => setI(i - 1)}>
              Назад
            </button>
          )}
          <button
            className="btn primary block"
            disabled={!chosen && own.trim().length < 3}
            onClick={() => {
              if (own.trim().length >= 3) answer(own.trim());
              next();
            }}
          >
            {i + 1 < LOCAL_INTAKE.length ? 'Дальше' : 'Готово'}
          </button>
        </div>
      </div>
    </>
  );
}

function AiIntake({ onDone, onFallback }: { onDone: () => void; onFallback: () => void }) {
  const { memory, update, toast } = useMemory();
  const [msgs, setMsgs] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);
  const memRef = useRef(memory);
  memRef.current = memory;

  const ask = async (history: ChatMessage[]) => {
    setBusy(true);
    setError(null);
    try {
      const m = memRef.current;
      const tutor = createTutor(m.settings, m.aiUsage);
      const ctx = m.consent.shareProfileWithAI ? buildTutorContext(m, undefined, new Date(), { minimal: true }) : null;
      const reply = await tutor.reply(history, ctx, 'intake');
      update(
        (d) =>
          void d.aiUsage.push({
            date: new Date().toISOString(),
            intent: 'intake',
            ok: !reply.demo,
          }),
      );
      if (reply.demo) {
        // ИИ недоступен — честно переходим на заготовленные вопросы.
        toast(`ИИ недоступен${reply.fallbackReason ? ` (${reply.fallbackReason})` : ''}. Продолжим без ИИ.`);
        onFallback();
        return;
      }
      const done = reply.text.includes(DONE_MARK);
      const clean = reply.text.replace(DONE_MARK, '').trim();
      const next = [
        ...history,
        {
          id: uid('m'),
          role: 'tutor' as const,
          text: clean,
          date: new Date().toISOString(),
        },
      ];
      setMsgs(next);
      if (done) await finish();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const finish = async () => {
    update((d) => {
      completeIntake(d, 'ai');
      adaptLocally(d);
    });
    try {
      await runAiAdaptation(memRef.current, update);
    } catch (e) {
      toast(`ИИ не смог подобрать подачу (${e instanceof Error ? e.message : String(e)}). Пока работает локальная подстройка.`);
    }
    onDone();
  };

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    wakeServer(aiEndpoint(memory.settings).url);
    void ask([
      {
        id: 'start',
        role: 'user',
        text: START,
        date: new Date().toISOString(),
      },
    ]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const send = () => {
    const raw = text.trim();
    if (!raw || busy) return;
    const clean = sanitizeForStorage(raw, memory.consent.storeSensitive);
    if (clean.redacted.length) toast(`Скрыто перед отправкой: ${clean.redacted.join(', ')}`);
    const lastQ = [...msgs].reverse().find((m) => m.role === 'tutor')?.text ?? '';
    update((d) => recordIntakeAnswer(d, lastQ.slice(-300), clean.text));
    const history = [
      ...msgs,
      {
        id: uid('m'),
        role: 'user' as const,
        text: clean.text,
        date: new Date().toISOString(),
      },
    ];
    setMsgs(history);
    setText('');
    void ask(history);
  };

  const visible = msgs.filter((m) => m.id !== 'start');
  const answered = visible.filter((m) => m.role === 'user').length;

  return (
    <>
      <div className="eyebrow">Знакомство с ИИ-наставником</div>
      <p className="dim small">Наставник задаст несколько вопросов о том, как тебе лучше учиться. Темы останутся те же — поменяется подача.</p>
      <div className="chat" style={{ marginTop: 12 }}>
        {visible.map((m) => (
          <div key={m.id} className={`bubble ${m.role}`}>
            {m.text}
          </div>
        ))}
        {busy && <div className="bubble tutor dim">{visible.length ? 'Думаю…' : 'Подключаюсь к наставнику… Бесплатный сервер может просыпаться до минуты.'}</div>}
      </div>
      {error && (
        <div className="banner danger" style={{ marginTop: 12 }}>
          {error}
          <div className="row" style={{ marginTop: 8, gap: 8 }}>
            <button className="btn small" onClick={onFallback}>
              Продолжить без ИИ
            </button>
          </div>
        </div>
      )}
      {answered >= 4 && !busy && (
        <button className="link-row" onClick={() => void finish()}>
          Хватит вопросов — подстрой по тому, что уже знаешь ›
        </button>
      )}
      <Skip />
      <div className="bottom-bar">
        <div className="bottom-bar-inner">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Твой ответ"
            rows={1}
            style={{ flex: 1, minHeight: 44, margin: 0 }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
          />
          <button className="btn primary" disabled={busy || !text.trim()} onClick={send}>
            ➤
          </button>
        </div>
      </div>
    </>
  );
}

function IntakeResult() {
  const { memory } = useMemory();
  const s = memory.learner.strategy;
  return (
    <>
      <div className="lesson-block">
        <div className="eyebrow">Готово</div>
        <h1>Подача настроена под тебя</h1>
        {s && (
          <div className="card">
            <div className="small faint">{SOURCE_LABEL[s.source]}</div>
            <p style={{ margin: '6px 0 0', fontWeight: 600 }}>{s.summary}</p>
            {s.reasons.length > 0 && (
              <ul className="small dim" style={{ margin: '10px 0 0', paddingLeft: 18 }}>
                {s.reasons.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            )}
          </div>
        )}
        <p className="dim small">
          Это не навсегда: по мере уроков GENESIS будет смотреть, что работает, и уточнять подачу. Всё, что он о тебе думает, видно и исправляется в «Профиль → Как я учусь».
        </p>
      </div>
      <div className="bottom-bar">
        <div className="bottom-bar-inner">
          <button className="btn primary block" onClick={() => go(memory.settings.guideSeen ? 'today' : 'guide')}>
            Начать учиться
          </button>
        </div>
      </div>
    </>
  );
}
