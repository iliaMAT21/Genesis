import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Memory } from '../core/memory/schema';
import { loadMemory, saveMemory, saveMirrorNow, backupMemory, weeklySnapshot } from '../core/memory/db';
import { loadInstalledPacks } from '../content/packs';
import { rebalanceAfterBreak } from '../core/learning/engine';
import { mergeMemory } from '../core/sync/merge';
import { syncWithGist } from '../core/sync/gist';
import { syncWithAccount, AccountError } from '../core/sync/account';

interface MemoryApi {
  memory: Memory;
  /** Изменить память: fn получает черновик-копию; результат сохраняется в IndexedDB. Возвращает значение fn. */
  update: <T>(fn: (draft: Memory) => T) => T;
  /** Полностью заменить память (импорт, восстановление) — с автоматическим снимком текущей. */
  replace: (next: Memory, reason: string) => Promise<void>;
  toast: (text: string) => void;
  /** Синхронизировать с другими устройствами сейчас (если настроено). Возвращает текст ошибки или null. */
  syncNow: () => Promise<string | null>;
  syncing: boolean;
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
    // Сначала синхронная копия: она переживёт закрытие приложения, даже если IndexedDB не успеет записать.
    saveMirrorNow(m);
    saveQueue.current = saveQueue.current.then(() => saveMemory(m)).catch((e) => console.error('Не удалось сохранить память', e));
  }, []);

  const update = useCallback(
    <T,>(fn: (draft: Memory) => T): T => {
      const current = memRef.current;
      if (!current) throw new Error('Память ещё не загружена');
      const draft = structuredClone(current);
      const result = fn(draft);
      draft.updatedAt = new Date().toISOString();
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

  /* ── Синхронизация между устройствами ── */
  const [syncing, setSyncing] = useState(false);
  const syncBusy = useRef(false);
  const commit = useCallback(
    (m: Memory) => {
      memRef.current = m;
      setMemory(m);
      persist(m);
    },
    [persist],
  );
  const syncGist = useCallback(async (): Promise<string | null> => {
    const start = memRef.current!;
    const s = start.settings.sync;
    try {
      // Перед первым объединением — снимок на всякий случай.
      if (!s.lastSyncAt) await backupMemory(start, 'Перед первой синхронизацией');
      const res = await syncWithGist(
        s.token,
        s.gistId,
        (remote) => (remote ? mergeMemory(memRef.current!, remote) : structuredClone(memRef.current!)),
        (m) => m.consent.storeChat,
      );
      // Объединяем ещё раз с текущей памятью: вдруг что-то изменилось, пока шла загрузка.
      const cur = memRef.current!;
      const fin = mergeMemory(cur, res.merged);
      fin.settings = { ...cur.settings, sync: { ...cur.settings.sync, gistId: res.gistId, lastSyncAt: new Date().toISOString(), lastError: undefined } };
      loadInstalledPacks(fin);
      commit(fin);
      return null;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const cur = memRef.current!;
      commit({ ...cur, settings: { ...cur.settings, sync: { ...cur.settings.sync, lastError: msg } } });
      return msg;
    }
  }, [commit]);

  /** Аккаунт на сервере GENESIS: та же схема — скачать, объединить без потерь, записать. */
  const syncAccount = useCallback(async (): Promise<string | null> => {
    const start = memRef.current!;
    const acc = start.settings.account!;
    try {
      if (!acc.lastSyncAt) await backupMemory(start, 'Перед первой синхронизацией с аккаунтом');
      const res = await syncWithAccount(
        acc,
        (remote) => (remote ? mergeMemory(memRef.current!, remote) : structuredClone(memRef.current!)),
        (m) => m.consent.storeChat,
      );
      const cur = memRef.current!;
      const fin = mergeMemory(cur, res.merged);
      fin.settings = { ...cur.settings, account: { ...cur.settings.account!, rev: res.rev, lastSyncAt: new Date().toISOString(), lastError: undefined } };
      loadInstalledPacks(fin);
      commit(fin);
      return null;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const cur = memRef.current!;
      // Вход отменён или истёк — токен больше не годится.
      const expired = e instanceof AccountError && e.status === 401;
      if (cur.settings.account) commit({ ...cur, settings: { ...cur.settings, account: { ...cur.settings.account, token: expired ? '' : cur.settings.account.token, lastError: msg } } });
      return msg;
    }
  }, [commit]);

  const syncNow = useCallback(async (): Promise<string | null> => {
    const start = memRef.current;
    if (!start || syncBusy.current) return null;
    const gist = start.settings.sync.provider === 'gist' && !!start.settings.sync.token;
    const account = !!start.settings.account?.token;
    if (!gist && !account) return null;
    syncBusy.current = true;
    setSyncing(true);
    try {
      const errors: string[] = [];
      if (account) {
        const e = await syncAccount();
        if (e) errors.push(e);
      }
      if (gist) {
        const e = await syncGist();
        if (e) errors.push(e);
      }
      return errors.length ? errors.join(' ') : null;
    } finally {
      syncBusy.current = false;
      setSyncing(false);
    }
  }, [syncAccount, syncGist]);

  // Автоматически: при открытии, при возвращении в приложение и через 15 секунд после изменений.
  const configured = !!memory && ((memory.settings.sync.provider === 'gist' && !!memory.settings.sync.token) || !!memory.settings.account?.token);
  const updatedAt = memory?.updatedAt;
  useEffect(() => {
    if (!configured) return;
    const onVis = () => document.visibilityState === 'visible' && void syncNow();
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [configured, syncNow]);
  useEffect(() => {
    if (configured) void syncNow();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [configured]);
  useEffect(() => {
    if (!configured || !updatedAt) return;
    const t = window.setTimeout(() => void syncNow(), 15_000);
    return () => window.clearTimeout(t);
  }, [configured, updatedAt, syncNow]);

  const api = useMemo(() => (memory ? { memory, update, replace, toast, syncNow, syncing } : null), [memory, update, replace, toast, syncNow, syncing]);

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
