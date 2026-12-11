import { useEffect, useRef } from 'react';
import { useMemory } from './MemoryContext';
import { finishedSinceAdapt } from '../core/learner/sessions';
import { adaptLocally } from '../core/learner/strategy';
import { aiAvailability } from '../core/ai/tutor';
import { buildAdaptPayload, requestAiAdaptation, applyAiAdaptation } from '../core/ai/adapt';
import type { Memory } from '../core/memory/schema';

/** Через сколько завершённых уроков пересматривать подстройку. */
export const ADAPT_EVERY = 3;

/**
 * Подстройка подачи под человека — сама, без кнопок:
 *  • после знакомства и затем каждые 3 завершённых урока;
 *  • сразу локально (правила, «не ИИ»); если включён ИИ и разрешено передавать сводку — ещё и через ИИ.
 * Ошибка ИИ ничего не ломает: остаётся локальная подстройка.
 */
export function useAutoAdapt() {
  const { memory, update, toast } = useMemory();
  const busy = useRef(false);
  const due = memory.profile.onboarded && !!memory.learner.intakeDone && (!memory.learner.strategy || finishedSinceAdapt(memory) >= ADAPT_EVERY);

  useEffect(() => {
    if (!due || busy.current) return;
    busy.current = true;
    const viaAi = canAdaptWithAi(memory);
    update((m) => adaptLocally(m));
    if (!viaAi) {
      busy.current = false;
      return;
    }
    void runAiAdaptation(memory, update)
      .then((msg) => msg && toast(`Подстройка обновлена: ${msg}`))
      .catch(() => undefined)
      .finally(() => (busy.current = false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [due]);
}

export function canAdaptWithAi(m: Memory): boolean {
  return m.consent.shareProfileWithAI && aiAvailability(m.settings, m.aiUsage).ai;
}

/** Запросить подстройку у ИИ и применить. Бросает ошибку с понятным текстом. */
export async function runAiAdaptation(m: Memory, update: <T>(fn: (d: Memory) => T) => T): Promise<string> {
  const payload = buildAdaptPayload(m);
  try {
    const r = await requestAiAdaptation(m.settings, payload);
    return update((d) => {
      d.aiUsage.push({
        date: new Date().toISOString(),
        intent: 'adapt',
        ok: true,
      });
      return applyAiAdaptation(d, r) || d.learner.strategy?.summary || '';
    });
  } catch (e) {
    update(
      (d) =>
        void d.aiUsage.push({
          date: new Date().toISOString(),
          intent: 'adapt',
          ok: false,
        }),
    );
    throw e;
  }
}
