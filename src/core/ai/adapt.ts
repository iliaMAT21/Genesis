import type { Memory, PortraitNote, Settings } from '../memory/schema';
import { DISCIPLINE_BY_ID } from '../../content/disciplines';
import { GOAL_BY_ID, LEVEL_BY_ID } from '../personal';
import { redactSensitive } from '../memory/privacy';
import { portrait, sanitizeStrategy, currentStrategy, adoptStrategy, localStrategy } from '../learner/strategy';
import { learningStats } from '../learner/portrait';
import { aiEndpoint, timeoutSignal, TUTOR_TIMEOUT_MS } from './tutor';
import { LESSON_BY_ID } from '../../content/lessons';

/**
 * Подстройка подачи через ИИ (/api/adapt на ВАШЕМ сервере).
 * В запрос уходит только портрет обучения: цифры, ответы знакомства, текущая подстройка.
 * Без имени, без переписки, без текстов ответов на уроках. Только при согласии shareProfileWithAI.
 */
export function buildAdaptPayload(m: Memory, now: Date = new Date()) {
  const p = portrait(m, now);
  const clean = (s: string) => (m.consent.storeSensitive ? s : redactSensitive(s).text);
  const st = learningStats(m);
  return {
    profile: {
      goal: m.profile.goal ? GOAL_BY_ID[m.profile.goal]?.label : undefined,
      startLevel: m.profile.startLevel ? LEVEL_BY_ID[m.profile.startLevel]?.label : undefined,
      interests: m.profile.interests.map((d) => DISCIPLINE_BY_ID[d as keyof typeof DISCIPLINE_BY_ID]?.title ?? d),
      chosenMode: m.learner.chosenMode ?? m.profile.preferredMode,
      chosenStyles: m.learner.chosenStyles ?? m.profile.preferredStyles,
    },
    measured: p.measured.map((n) => ({ text: n.text, evidence: n.evidence })),
    secondsPerBlockGroup: st.secondsPerGroup,
    self: m.learner.intake.map((x) => ({ q: x.q, a: clean(x.a) })),
    hypotheses: p.hypotheses.filter((n) => !n.rejected).map((n) => ({ text: n.text, source: n.source })),
    rejected: p.hypotheses.filter((n) => n.rejected).map((n) => n.text),
    current: m.learner.strategy ? { ...currentStrategy(m), reasons: undefined } : null,
    locked: m.learner.locked,
    sessions: m.learner.sessions.slice(-15).map((s) => ({
      lesson: LESSON_BY_ID[s.lessonId]?.title ?? s.lessonId,
      mode: s.mode,
      finished: s.finished,
      quiz: s.quiz,
      blocks: s.blocks.length,
      peeks: s.peeks,
    })),
    openMisconceptions: m.misconceptions.filter((x) => !x.resolved).length,
  };
}

export interface AiAdaptation {
  strategy: unknown;
  hypotheses: { text: string; evidence: string }[];
  message: string;
}

export async function requestAiAdaptation(settings: Settings, payload: ReturnType<typeof buildAdaptPayload>, f: typeof fetch = fetch): Promise<AiAdaptation> {
  const ep = aiEndpoint(settings);
  const res = await f(ep.url + '/api/adapt', {
    method: 'POST',
    signal: timeoutSignal(TUTOR_TIMEOUT_MS),
    headers: {
      'Content-Type': 'application/json',
      ...(ep.token ? { Authorization: `Bearer ${ep.token}` } : {}),
    },
    body: JSON.stringify({
      portrait: payload,
      model: settings.aiModel || undefined,
    }),
  });
  if (!res.ok) {
    let detail = '';
    try {
      detail = (await res.json()).error ?? '';
    } catch {
      /* не JSON */
    }
    throw new Error(detail || `Сервер ИИ ответил ошибкой ${res.status}`);
  }
  const data = (await res.json()) as { result?: AiAdaptation };
  if (!data.result || typeof data.result !== 'object') throw new Error('Пустой ответ сервера.');
  return data.result;
}

/** Применить ответ ИИ: каждое поле проверено, закреплённое человеком не меняется. Возвращает сообщение для человека. */
export function applyAiAdaptation(m: Memory, r: AiAdaptation, now: Date = new Date()): string {
  const raw = (typeof r.strategy === 'object' && r.strategy ? { ...(r.strategy as Record<string, unknown>) } : {}) as Record<string, unknown>;
  if (raw.textSize === 'keep') delete raw.textSize;
  const fallback = m.learner.strategy ?? localStrategy(m, now).strategy;
  const strategy = sanitizeStrategy(raw, { ...fallback, textSize: undefined }, 'ai', now);
  const hyps: PortraitNote[] = (Array.isArray(r.hypotheses) ? r.hypotheses : [])
    .filter((h) => h && typeof h.text === 'string' && h.text.trim())
    .slice(0, 4)
    .map((h, i) => ({
      id: `ai:${now.getTime().toString(36)}:${i}`,
      kind: 'hypothesis',
      text: h.text.trim().slice(0, 300),
      evidence: typeof h.evidence === 'string' ? h.evidence.trim().slice(0, 300) : undefined,
      source: 'ai',
      createdAt: now.toISOString(),
    }));
  // Отклонённое человеком не возвращается, даже если ИИ сформулировал то же самое.
  const rejected = new Set(m.learner.notes.filter((n) => n.rejected).map((n) => n.text.toLowerCase()));
  adoptStrategy(
    m,
    strategy,
    hyps.filter((h) => !rejected.has(h.text.toLowerCase())),
    now,
  );
  return typeof r.message === 'string' ? r.message.trim().slice(0, 400) : '';
}
