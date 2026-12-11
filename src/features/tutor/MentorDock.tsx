import '../../styles/mentor.css';
import { useEffect, useRef, useState } from 'react';
import { useCurrentScreen, onOpenMentor, getScreenInfo } from '../../ui/screenContext';
import { intentForScreen, type ScreenInfo } from '../../core/ai/screen';
import { go } from '../../ui/router';
import type { TutorIntent } from '../../core/ai/tutor';
import { canSpeak, speak, stopSpeaking, startListening } from '../../ui/voice';
import { useTutorChat, bubbleText } from './useTutorChat';

/** Сколько последних сообщений показывать в окне (вся переписка — на странице «Наставник»). */
const VISIBLE = 20;

/**
 * Наставник «рядом»: одна кнопка ✦ на любом экране открывает окно разговора на весь экран.
 * Спросить можно голосом (микрофон) или текстом. Наставник уже знает, что на экране.
 * Ответ можно прослушать — только по нажатию, сам по себе звук никогда не включается.
 */
export function MentorDock({ raised, fallbackWhere }: { raised: boolean; fallbackWhere: string }) {
  const published = useCurrentScreen();
  const current = (): ScreenInfo => getScreenInfo() ?? { where: fallbackWhere };
  const { chat, busy, send, clear, tutor } = useTutorChat();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState('');
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  // Срез экрана фиксируется в момент открытия: пока окно открыто, экран под ним не меняется.
  const [shot, setShot] = useState<ScreenInfo>(published ?? { where: fallbackWhere });

  const ask = (text: string, intent: TutorIntent = intentForScreen(current())) => {
    if (!text.trim() || busy) return;
    stopRef.current?.();
    setInput('');
    setVoiceNote('');
    void send(text, { intent, screen: current() });
  };

  const show = () => {
    setShot(current());
    setOpen(true);
  };

  const close = () => {
    stopRef.current?.();
    stopSpeaking();
    setSpeakingId(null);
    setOpen(false);
  };

  useEffect(
    () =>
      onOpenMentor((req) => {
        show();
        if (req.question) ask(req.question, req.intent ?? intentForScreen(current()));
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [busy, send],
  );

  // Окно поверх экрана: страница под ним не прокручивается.
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (open) endRef.current?.scrollIntoView?.({ block: 'end' });
  }, [open, chat.length, busy]);

  const toggleMic = () => {
    if (listening) {
      stopRef.current?.();
      return;
    }
    stopSpeaking();
    setSpeakingId(null);
    setVoiceNote('');
    const before = input.trim();
    setListening(true);
    stopRef.current = startListening({
      onText: (t) => setInput(before ? `${before} ${t}` : t),
      onEnd: () => {
        setListening(false);
        stopRef.current = null;
      },
      onError: (msg, unsupported) => {
        setVoiceNote(msg);
        setListening(false);
        if (unsupported) inputRef.current?.focus();
      },
    });
  };

  const toggleSpeak = (id: string, text: string) => {
    if (speakingId === id) {
      stopSpeaking();
      setSpeakingId(null);
      return;
    }
    if (speak(id, text, () => setSpeakingId((s) => (s === id ? null : s)))) setSpeakingId(id);
  };

  const visible = chat.slice(-VISIBLE);
  const hasText = !!input.trim();

  return (
    <>
      {!open && (
        <button className={`mentor-fab ${raised ? 'raised' : ''}`} aria-label="Спросить наставника о том, что на экране" onClick={show}>
          <span aria-hidden="true">✦</span>
        </button>
      )}
      {open && (
        <>
          <div className="mentor-backdrop" onClick={close} />
          <section className="mentor-panel" role="dialog" aria-modal="true" aria-label="Наставник">
            <header className="mentor-top">
              <div className="mentor-avatar" aria-hidden="true">
                ✦
              </div>
              <div className="mentor-title">
                <b>Наставник</b>
                <span className={tutor.kind === 'demo' ? 'mentor-status demo' : 'mentor-status'}>{tutor.kind === 'demo' ? 'Локальный режим · не ИИ' : 'ИИ на связи'}</span>
              </div>
              <button className="mentor-close" aria-label="Закрыть" onClick={close}>
                ×
              </button>
            </header>

            <div className="mentor-where" title={shot.where}>
              <span aria-hidden="true">◉</span> Видит: {shot.where}
            </div>

            <div className="mentor-scroll">
              {visible.length === 0 && !busy && (
                <div className="mentor-empty">
                  <div className="mentor-orb" aria-hidden="true">
                    ✦
                  </div>
                  <h2>Спроси голосом или текстом</h2>
                  <p>Я вижу, где ты сейчас, поэтому можно просто сказать «объясни это». На проверках подскажу, но ответ не назову.</p>
                </div>
              )}
              {visible.map((m) => (
                <div key={m.id} className={`mentor-msg ${m.role}`}>
                  <div className="mentor-bubble">
                    {m.role === 'tutor' && m.demo && <span className="tag demo mentor-tag">не ИИ</span>}
                    {bubbleText(m)}
                  </div>
                  {m.role === 'tutor' && canSpeak() && (
                    <button className={`mentor-listen ${speakingId === m.id ? 'on' : ''}`} onClick={() => toggleSpeak(m.id, bubbleText(m))} aria-label={speakingId === m.id ? 'Остановить чтение' : 'Прослушать ответ'}>
                      {speakingId === m.id ? '■ Остановить' : '▶ Прослушать'}
                    </button>
                  )}
                </div>
              ))}
              {busy && (
                <div className="mentor-msg tutor">
                  <div className="mentor-bubble mentor-typing" aria-label="Наставник думает">
                    <i />
                    <i />
                    <i />
                  </div>
                </div>
              )}
              <div ref={endRef} />
            </div>

            <footer className="mentor-bottom">
              {!busy && !listening && shot.suggestions?.length ? (
                <div className="mentor-chips">
                  {shot.suggestions.slice(0, 3).map((q) => (
                    <button key={q} className="chip" onClick={() => ask(q)}>
                      {q}
                    </button>
                  ))}
                </div>
              ) : null}
              {listening && (
                <div className="mentor-listening" role="status">
                  <span className="mentor-wave" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                    <i />
                  </span>
                  Слушаю… говори, затем нажми «Готово»
                </div>
              )}
              {voiceNote && <div className="mentor-note">{voiceNote}</div>}
              <div className="mentor-compose">
                <textarea
                  ref={inputRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder={listening ? 'Говори…' : 'Напиши вопрос…'}
                  rows={1}
                  aria-label="Сообщение наставнику"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      ask(input);
                    }
                  }}
                />
                <button className={`mentor-mic ${listening ? 'on' : ''}`} onClick={toggleMic} aria-label={listening ? 'Готово, остановить запись' : 'Сказать голосом'} aria-pressed={listening}>
                  {listening ? 'Готово' : <MicIcon />}
                </button>
                <button className="mentor-send" disabled={!hasText || busy} onClick={() => ask(input)} aria-label="Отправить">
                  ↑
                </button>
              </div>
              <div className="mentor-links">
                {tutor.kind === 'demo' && (
                  <button
                    className="link"
                    onClick={() => {
                      close();
                      go('settings');
                    }}
                  >
                    Подключить ИИ
                  </button>
                )}
                <button
                  className="link"
                  onClick={() => {
                    close();
                    go('tutor');
                  }}
                >
                  Вся переписка
                </button>
                {chat.length > 0 && (
                  <button className="link" onClick={clear}>
                    Очистить
                  </button>
                )}
              </div>
            </footer>
          </section>
        </>
      )}
    </>
  );
}

function MicIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
    </svg>
  );
}
