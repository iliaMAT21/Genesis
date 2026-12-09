import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Memory } from '../core/memory/schema';
import { loadMemory, saveMemory, backupMemory, weeklySnapshot } from '../core/memory/db';
import { loadInstalledPacks } from '../content/packs';
import { rebalanceAfterBreak } from '../core/learning/engine';

interface MemoryApi {
  memory: Memory;
  /** Изменить память: fn получает черновик-копию; результат сохраняется в IndexedDB. Возвращает значение fn. */
  update: <T>(fn: (draft: Memory) => T) => T;
  /** Полностью заменить память (импорт, восстановление) — с автоматическим снимком текущей. */
  replace: (next: Memory, reason: string) => Promise<void>;
  toast: (text: string) => void;
}

const Ctx = createContext<MemoryApi | null>(null);

export function MemoryProvider({ children }: { children: ReactNode }) {
  const [memory, setMemory] = useState<Memory | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toastText, setToastText] = useState<string | null>(null);
  const memRef = useRef<Memory | null>(null);
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const toastTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    loadMemory()
      .then((loaded) => {
        // Пакеты знаний подключаются до первого показа, чтобы их уроки были доступны сразу.
        loadInstalledPacks(loaded);
        const m = structuredClone(loaded);
        // Перерыв в занятиях: программа пересчитывается мягко (не больше одного дня повторения).
        const changed = m.profile.onboarded ? rebalanceAfterBreak(m) : null;
        memRef.current = m;
        setMemory(m);
        if (changed) saveMemory(m).catch(() => {});
        weeklySnapshot(m).catch(() => {});
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
    // Просим браузер не удалять данные при нехватке места (iOS 17+ поддерживает persist для установленных PWA).
    navigator.storage?.persist?.().catch(() => {});
  }, []);

  const persist = useCallback((m: Memory) => {
    saveQueue.current = saveQueue.current.then(() => saveMemory(m)).catch((e) => console.error('Не удалось сохранить память', e));
  }, []);

  const update = useCallback(
    <T,>(fn: (draft: Memory) => T): T => {
      const current = memRef.current;
      if (!current) throw new Error('Память ещё не загружена');
      const draft = structuredClone(current);
      const result = fn(draft);
      memRef.current = draft;
      setMemory(draft);
      persist(draft);
      return result;
    },
    [persist],
  );

  const replace = useCallback(
    async (next: Memory, reason: string) => {
      if (memRef.current) await backupMemory(memRef.current, reason);
      memRef.current = next;
      setMemory(next);
      persist(next);
    },
    [persist],
  );

  const toast = useCallback((text: string) => {
    setToastText(text);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastText(null), 3200);
  }, []);

  const api = useMemo(() => (memory ? { memory, update, replace, toast } : null), [memory, update, replace, toast]);

  if (error) {
    return (
      <div className="screen no-tabbar">
        <h1>Не удалось открыть память</h1>
        <p className="dim">{error}</p>
        <p className="dim small">Возможно, браузер в приватном режиме или хранилище заблокировано. Откройте GENESIS в обычном режиме Safari.</p>
      </div>
    );
  }
  if (!api) {
    return (
      <div className="screen no-tabbar" style={{ display: 'grid', placeItems: 'center', minHeight: '80vh' }}>
        <div className="wordmark" style={{ animation: 'pulse 1.6s infinite' }}>GENESIS</div>
      </div>
    );
  }
  return (
    <Ctx.Provider value={api}>
      {children}
      {toastText && (
        <div className="toast" role="status">
          {toastText}
        </div>
      )}
    </Ctx.Provider>
  );
}

export function useMemory(): MemoryApi {
  const v = useContext(Ctx);
  if (!v) throw new Error('useMemory вне MemoryProvider');
  return v;
}
