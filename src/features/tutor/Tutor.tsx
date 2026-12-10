import { forget } from '../../core/sync/merge';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useMemory } from '../../ui/MemoryContext';
import { createTutor, aiAvailability, wakeServer, type TutorIntent } from '../../core/ai/tutor';
import { buildTutorContext } from '../../core/ai/context';
import { recordQuestion, uid } from '../../core/learning/engine';
import { sanitizeForStorage } from '../../core/memory/privacy';
import type { ChatMessage } from '../../core/memory/schema';
import { LESSON_BY_ID } from '../../content/lessons';
import { go } from '../../ui/router';

interface Detour {
  question: string;
  lessonId?: string;
  mode?: string;
  intent?: TutorIntent;
}

export function Tutor() {
  const { memory, update, toast } = useMemory();
  const tutor = useMemo(() => createTutor(memory.settings, memory.aiUsage), [memory.settings, memory.aiUsage]);
  const availability = aiAvailability(memory.settings, memory.aiUsage);
  // Переписка показывается из памяти (если хранение разрешено) или из локального состояния сессии.
  const [sessionChat, setSessionChat] = useState<ChatMessage[]>([]);
  const chat = memory.consent.storeChat ? memory.chat : sessionChat;
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [detour, setDetour] = useState<Detour | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const started = useRef(false);

  // Бесплатный хостинг засыпает: будим сервер, пока ученик набирает вопрос.
  useEffect(() => {
    if (availability.ai) wakeServer(memory.settings.aiServerUrl);
  }, [availability.ai, memory.settings.aiServerUrl]);

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'end' });
  }, [chat.length, busy]);

  const pushMessage = (msg: ChatMessage) => {
    if (memory.consent.storeChat) {
      update((m) => {
        m.chat.push(msg);
        if (m.chat.length > 300) m.chat.splice(0, m.chat.length - 300);
      });
    } else setSessionChat((c) => [...c, msg]);
  };

  const send = async (raw: string, intent: TutorIntent = 'chat', saveAsQuestion = true) => {
    const text = raw.trim();
    if (!text || busy) return;
    const clean = sanitizeForStorage(text, memory.consent.storeSensitive);
    if (clean.redacted.length) toast(`Скрыто перед отправкой: ${clean.redacted.join(', ')}`);
    const userMsg: ChatMessage = { id: uid('m'), role: 'user', text: clean.text, date: new Date().toISOString() };
    pushMessage(userMsg);
    if (saveAsQuestion && text.includes('?')) update((m) => recordQuestion(m, clean.text));
    setInput('');
    setBusy(true);
    try {
      const lesson = detour?.lessonId ? { id: detour.lessonId, title: LESSON_BY_ID[detour.lessonId]?.title ?? '' } : undefined;
      // ИИ получает только нужный срез памяти и только с согласия.
      const context = memory.consent.shareProfileWithAI || tutor.kind === 'demo' ? buildTutorContext(memory, lesson, new Date(), { minimal: tutor.kind === 'remote' }) : null;
      const reply = await tutor.reply([...chat, userMsg], context, intent);
      if (tutor.kind === 'remote') {
        update((m) => {
          m.aiUsage.push({ date: new Date().toISOString(), intent, ok: !reply.fallbackReason, inputTokens: reply.usage?.inputTokens, outputTokens: reply.usage?.outputTokens });
          if (m.aiUsage.length > 2000) m.aiUsage.splice(0, m.aiUsage.length - 2000);
        });
      }
      const msg: ChatMessage = { id: uid('m'), role: 'tutor', text: reply.text, date: new Date().toISOString(), demo: reply.demo };
      pushMessage(msg);
    } catch (e) {
      const err = e instanceof Error ? e.message : String(e);
      pushMessage({ id: uid('m'), role: 'tutor', text: `Не удалось связаться с ИИ-сервером: ${err}. Проверь адрес и токен в разделе «Профиль → ИИ-наставник». Вопрос сохранён.`, date: new Date().toISOString(), demo: true });
    } finally {
      setBusy(false);
    }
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
            <a href="#/me" onClick={(e) => (e.preventDefault(), go('me'))}>
              «Профиль → ИИ-наставник»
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
            {m.role === 'tutor' && m.demo && m.text.startsWith('Локальный режим') ? m.text.split('\n\n').slice(1).join('\n\n') || m.text : m.text}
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
          onClick={() => {
            if (memory.consent.storeChat) update((m) => {
                for (const c of m.chat) forget(m, c.id);
                m.chat = [];
              });
            else setSessionChat([]);
          }}
        >
          Очистить переписку
        </button>
      )}
    </>
  );
}
