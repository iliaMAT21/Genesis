import '../../styles/mentor.css';
import { useEffect, useRef, useState } from 'react';
import { Sheet } from '../../ui/components';
import { useCurrentScreen, onOpenMentor, getScreenInfo } from '../../ui/screenContext';
import { intentForScreen, type ScreenInfo } from '../../core/ai/screen';
import { go } from '../../ui/router';
import type { TutorIntent } from '../../core/ai/tutor';
import { useTutorChat, bubbleText } from './useTutorChat';

/** Сколько последних сообщений показывать в шторке (вся переписка — на странице «Наставник»). */
const VISIBLE = 12;

/**
 * Наставник «рядом»: одна плавающая кнопка на любом экране. Открывает шторку с перепиской,
 * в которую автоматически передаётся то, что сейчас на экране (урок и шаг, задача, вопрос, ответ ученика).
 */
export function MentorDock({ raised, fallbackWhere }: { raised: boolean; fallbackWhere: string }) {
  const published = useCurrentScreen();
  const screen: ScreenInfo = published ?? { where: fallbackWhere };
  // Экран мог не сообщить о себе — тогда наставник знает хотя бы раздел.
  const current = (): ScreenInfo => getScreenInfo() ?? { where: fallbackWhere };
  const { chat, busy, send, clear, tutor } = useTutorChat();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  // Срез экрана фиксируется в момент открытия: пока шторка открыта, экран под ней не меняется.
  const [shot, setShot] = useState(screen);

  const ask = (text: string, intent: TutorIntent = intentForScreen(current())) => {
    if (!text.trim() || busy) return;
    setInput('');
    void send(text, { intent, screen: current() });
  };

  useEffect(
    () =>
      onOpenMentor((req) => {
        setShot(current());
        setOpen(true);
        if (req.question) ask(req.question, req.intent ?? intentForScreen(current()));
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [busy, send],
  );

  useEffect(() => {
    if (open) endRef.current?.scrollIntoView?.({ block: 'end' });
  }, [open, chat.length, busy]);

  const visible = chat.slice(-VISIBLE);

  return (
    <>
      {!open && (
        <button
          className={`mentor-fab ${raised ? 'raised' : ''}`}
          aria-label="Спросить наставника о том, что на экране"
          onClick={() => {
            setShot(current());
            setOpen(true);
          }}
        >
          <span aria-hidden="true">✦</span>
        </button>
      )}
      <Sheet open={open} onClose={() => setOpen(false)}>
        <div className="mentor-head">
          <div style={{ minWidth: 0 }}>
            <div className="eyebrow">Наставник {tutor.kind === 'demo' && <span className="tag demo">не ИИ</span>}</div>
            <div className="small dim mentor-where">{shot ? `Видит: ${shot.where}` : 'Спроси о чём угодно'}</div>
          </div>
          <button className="icon-btn" aria-label="Закрыть" onClick={() => setOpen(false)}>
            ×
          </button>
        </div>

        <div className="chat mentor-chat">
          {visible.map((m) => (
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

        {!busy && shot?.suggestions?.length ? (
          <div className="chips">
            {shot.suggestions.slice(0, 3).map((q) => (
              <button key={q} className="chip" onClick={() => ask(q)}>
                {q}
              </button>
            ))}
          </div>
        ) : null}

        <div className="composer" style={{ marginTop: 10 }}>
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={shot?.exam ? 'Спроси — подскажу, но ответ не назову' : 'Твой вопрос…'}
            rows={1}
            aria-label="Сообщение наставнику"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                ask(input);
              }
            }}
          />
          <button className="btn primary" style={{ minHeight: 48 }} disabled={!input.trim() || busy} onClick={() => ask(input)} aria-label="Отправить">
            ↑
          </button>
        </div>
        <div className="mentor-foot">
          {tutor.kind === 'demo' ? (
            <span className="faint small">Локальный режим: поиск по урокам, а не ИИ. Подключить ИИ — Настройки → ИИ-наставник.</span>
          ) : (
            <span className="faint small">Вопросы с «?» сохраняются в «Мои вопросы».</span>
          )}
          <span className="mentor-links">
            {chat.length > 0 && (
              <button className="btn ghost small" onClick={clear}>
                Очистить
              </button>
            )}
            <button
              className="btn ghost small"
              onClick={() => {
                setOpen(false);
                go('tutor');
              }}
            >
              Вся переписка
            </button>
          </span>
        </div>
      </Sheet>
    </>
  );
}
