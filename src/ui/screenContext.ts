import { useEffect, useSyncExternalStore } from 'react';
import type { ScreenInfo } from '../core/ai/screen';
import type { TutorIntent } from '../core/ai/tutor';

/**
 * Общая шина «что на экране» и «позвать наставника».
 * Экран публикует свой срез через useScreenInfo; кнопка наставника читает его через useCurrentScreen.
 */

let current: ScreenInfo | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function setScreenInfo(s: ScreenInfo | null) {
  current = s;
  emit();
}

export function getScreenInfo(): ScreenInfo | null {
  return current;
}

export function useCurrentScreen(): ScreenInfo | null {
  return useSyncExternalStore(subscribe, () => current);
}

/** Экран сообщает, что на нём. key — строка, при изменении которой срез обновляется. */
export function useScreenInfo(info: ScreenInfo | null, key: string) {
  useEffect(() => {
    setScreenInfo(info);
    return () => {
      if (current === info) setScreenInfo(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}

/* ── Вызов наставника из любого места (например, кнопкой «Объясни по-другому» в результате урока) ── */

export interface MentorRequest {
  question?: string;
  intent?: TutorIntent;
}

let pending: MentorRequest | null = null;
const openListeners = new Set<(r: MentorRequest) => void>();

export function openMentor(req: MentorRequest = {}) {
  if (openListeners.size) openListeners.forEach((l) => l(req));
  else pending = req;
}

export function onOpenMentor(l: (r: MentorRequest) => void) {
  openListeners.add(l);
  if (pending) {
    const p = pending;
    pending = null;
    l(p);
  }
  return () => {
    openListeners.delete(l);
  };
}
