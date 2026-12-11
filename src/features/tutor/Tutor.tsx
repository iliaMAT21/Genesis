import { useEffect, useRef, useState } from 'react';
import { useMemory } from '../../ui/MemoryContext';
import type { TutorIntent } from '../../core/ai/tutor';
import { LESSON_BY_ID } from '../../content/lessons';
import { go } from '../../ui/router';
import { useTutorChat, bubbleText } from './useTutorChat';

interface Detour {
  question: string;
  lessonId?: string;
  mode?: string;
  intent?: TutorIntent;
}

export function Tutor() {
  const { memory } = useMemory();
  const { chat, busy, send: sendChat, clear, tutor, availability } = useTutorChat();
  const [input, setInput] = useState('');
  const [detour, setDetour] = useState<Detour | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const started = useRef(false);

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'end' });
  }, [chat.length, busy]);

  const send = async (raw: string, intent: TutorIntent = 'chat', saveAsQuestion = true) => {
    if (!raw.trim() || busy) return;
    setInput('');
    const lesson = detour?.lessonId ? { id: detour.lessonId, title: LESSON_BY_ID[detour.lessonId]?.title ?? '' } : undefined;
    await sendChat(raw, { intent, saveAsQuestion, lesson });
  };

  // Вопрос-отступление из урока или карты.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const raw = sessionStorage.getItem('genesis-detour');
    if (!raw) return;
    sessionStorage.removeItem('genesis-detour');
    try {
      const d = JSON.parse(raw) as Detour;
      setDetour(d);
      void send(d.question, d.intent ?? 'explore-question', false);
    } catch {
      /* игнорируем повреждённые данные */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const lastTutor = [...chat].reverse().find((m) => m.role === 'tutor');
  const lessonLink = lastTutor?.demo ? Object.values(LESSON_BY_ID).find((l) => lastTutor.text.includes(`«${l.title}»`)) : undefined;

  return (
    <>
      <div className="eyebrow">Наставник</div>
      <h1 style={{ marginBottom: 4 }}>Спроси о чём угодно</h1>
      {tutor.kind === 'demo' ? (
        <div className="card" style={{ padding: 14 }}>
          <span className="tag demo">Локальный режим · не ИИ</span>
          <p className="small dim" style={{ margin: '8px 0 0' }}>
            {availability.reason} Ответы — это поиск по материалам уроков на устройстве, а не искусственный интеллект. Обучение полностью работает и так. Подключить ИИ-наставника можно в разделе{' '}
            <a href="#/settings" onClick={(e) => (e.preventDefault(), go('settings'))}>
              «Настройки → ИИ-наставник»
            </a>
            .
          </p>
        </div>
      ) : (
        <p className="small faint">ИИ-наставник подключён. Если сервер не ответит, GENESIS сам перейдёт в локальный режим. {memory.consent.shareProfileWithAI ? 'Он получает сводку твоего прогресса.' : 'Сводка прогресса не передаётся (по твоему выбору).'}</p>
      )}

      <div className="chat" style={{ marginTop: 14 }}>
        {chat.length === 0 && (
          <div className="stack">
            <p className="dim small">Примеры вопросов:</p>
            {['Почему небо тёмное ночью, если звёзд бесконечно много?', 'Зачем нужна производная простыми словами?', 'Может ли у ИИ быть сознание?'].map((q) => (
              <button key={q} className="option" onClick={() => send(q)}>
                {q}
              </button>
            ))}
          </div>
        )}
        {chat.map((m) => (
          <div key={m.id} className={`bubble ${m.role}`}>
            {m.role === 'tutor' && m.demo && <div className="tag demo" style={{ marginBottom: 6 }}>не ИИ</div>}
            {bubbleText(m)}
          </div>
        ))}
        {busy && (
          <div className="bubble tutor" style={{ animation: 'pulse 1.2s infinite' }}>
            Думаю…
          </div>
        )}
        <div ref={endRef} />
      </div>

      {lessonLink && (
        <button className="btn small" style={{ marginTop: 10 }} onClick={() => go(`lesson/${lessonLink.id}`)}>
          Открыть урок «{lessonLink.title}»
        </button>
      )}
      {detour?.lessonId && LESSON_BY_ID[detour.lessonId] && (
        <button className="btn small primary" style={{ marginTop: 10, marginLeft: 8 }} onClick={() => go(`lesson/${detour.lessonId}${detour.mode ? `?mode=${detour.mode}` : ''}`)}>
          ↩ Вернуться к уроку
        </button>
      )}

      <div className="composer" style={{ marginTop: 16 }}>
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Твой вопрос…"
          rows={1}
          aria-label="Сообщение наставнику"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void send(input);
            }
          }}
        />
        <button className="btn primary" style={{ minHeight: 48 }} disabled={!input.trim() || busy} onClick={() => send(input)} aria-label="Отправить">
          ↑
        </button>
      </div>
      {chat.length > 0 && (
        <button
          className="btn ghost small"
          style={{ marginTop: 10 }}
          onClick={clear}
        >
          Очистить переписку
        </button>
      )}
    </>
  );
}
