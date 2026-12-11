import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useMemory } from '../../ui/MemoryContext';
import { createTutor, aiAvailability, wakeServer, aiEndpoint, type TutorIntent } from '../../core/ai/tutor';
import { buildTutorContext, screenOnlyContext, type TutorContext } from '../../core/ai/context';
import { compactScreen, type ScreenInfo } from '../../core/ai/screen';
import { recordQuestion, uid } from '../../core/learning/engine';
import { sanitizeForStorage } from '../../core/memory/privacy';
import { forget } from '../../core/sync/merge';
import type { ChatMessage } from '../../core/memory/schema';

/* Переписка без сохранения (если хранение запрещено): общая для страницы «Наставник» и шторки на любом экране. */
let sessionChat: ChatMessage[] = [];
const sessionListeners = new Set<() => void>();
const setSession = (next: ChatMessage[]) => {
  sessionChat = next;
  sessionListeners.forEach((l) => l());
};
const subscribeSession = (l: () => void) => {
  sessionListeners.add(l);
  return () => sessionListeners.delete(l);
};

export interface SendOptions {
  intent?: TutorIntent;
  /** Сохранять ли в «Мои вопросы» (если в тексте есть «?»). */
  saveAsQuestion?: boolean;
  /** Срез экрана, с которого спрашивают. */
  screen?: ScreenInfo | null;
  /** Урок для сводки контекста (страница «Наставник» после отступления из урока). */
  lesson?: { id: string; title: string };
}

/** Логика разговора с наставником: ИИ через сервер или честный локальный режим. */
export function useTutorChat() {
  const { memory, update, toast } = useMemory();
  const tutor = useMemo(() => createTutor(memory.settings, memory.aiUsage), [memory.settings, memory.aiUsage]);
  const availability = aiAvailability(memory.settings, memory.aiUsage);
  const session = useSyncExternalStore(subscribeSession, () => sessionChat);
  const chat = memory.consent.storeChat ? memory.chat : session;
  const [busy, setBusy] = useState(false);

  // Бесплатный хостинг засыпает: будим сервер, пока ученик набирает вопрос.
  useEffect(() => {
    if (availability.ai) wakeServer(aiEndpoint(memory.settings).url);
  }, [availability.ai, memory.settings]);

  const pushMessage = (msg: ChatMessage) => {
    if (memory.consent.storeChat) {
      update((m) => {
        m.chat.push(msg);
        if (m.chat.length > 300) m.chat.splice(0, m.chat.length - 300);
      });
    } else setSession([...sessionChat, msg]);
  };

  const send = async (raw: string, opts: SendOptions = {}) => {
    const { intent = 'chat', saveAsQuestion = true, screen, lesson } = opts;
    const text = raw.trim();
    if (!text || busy) return;
    const clean = sanitizeForStorage(text, memory.consent.storeSensitive);
    if (clean.redacted.length) toast(`Скрыто перед отправкой: ${clean.redacted.join(', ')}`);
    const userMsg: ChatMessage = { id: uid('m'), role: 'user', text: clean.text, date: new Date().toISOString() };
    pushMessage(userMsg);
    if (saveAsQuestion && text.includes('?')) update((m) => recordQuestion(m, clean.text, screen?.topicId));
    setBusy(true);
    try {
      const shot = screen ? compactScreen(screen) : undefined;
      const lessonRef = lesson ?? (shot?.lessonId ? { id: shot.lessonId, title: shot.where } : undefined);
      // ИИ получает только нужный срез памяти и только с согласия; срез экрана — всегда (это и есть вопрос).
      let context: TutorContext | null = null;
      if (memory.consent.shareProfileWithAI || tutor.kind === 'demo') context = { ...buildTutorContext(memory, lessonRef, new Date(), { minimal: tutor.kind === 'remote' }), screen: shot };
      else if (shot) context = screenOnlyContext(shot);
      const reply = await tutor.reply([...chat, userMsg], context, intent);
      if (tutor.kind === 'remote') {
        update((m) => {
          m.aiUsage.push({ date: new Date().toISOString(), intent, ok: !reply.fallbackReason, inputTokens: reply.usage?.inputTokens, outputTokens: reply.usage?.outputTokens });
          if (m.aiUsage.length > 2000) m.aiUsage.splice(0, m.aiUsage.length - 2000);
        });
      }
      pushMessage({ id: uid('m'), role: 'tutor', text: reply.text, date: new Date().toISOString(), demo: reply.demo });
    } catch (e) {
      const err = e instanceof Error ? e.message : String(e);
      pushMessage({ id: uid('m'), role: 'tutor', text: `Не удалось связаться с ИИ-сервером: ${err}. Проверь адрес и токен в разделе «Настройки → ИИ-наставник». Вопрос сохранён.`, date: new Date().toISOString(), demo: true });
    } finally {
      setBusy(false);
    }
  };

  const clear = () => {
    if (memory.consent.storeChat)
      update((m) => {
        for (const c of m.chat) forget(m, c.id);
        m.chat = [];
      });
    else setSession([]);
  };

  return { chat, busy, send, clear, tutor, availability };
}

/** Текст ответа без служебной строки локального режима (она заменяется меткой «не ИИ»). */
export function bubbleText(m: ChatMessage): string {
  return m.role === 'tutor' && m.demo && m.text.startsWith('Локальный режим') ? m.text.split('\n\n').slice(1).join('\n\n') || m.text : m.text;
}
