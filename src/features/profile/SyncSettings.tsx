import { useState } from 'react';
import { useMemory } from '../../ui/MemoryContext';
import { formatDateTime } from '../../ui/components';

const TOKEN_URL = 'https://github.com/settings/tokens/new?scopes=gist&description=GENESIS%20sync';

/** Синхронизация телефона и компьютера через секретный gist в своём GitHub. */
export function SyncSettings() {
  const { memory, update, toast, syncNow, syncing } = useMemory();
  const s = memory.settings.sync;
  const [token, setToken] = useState('');
  const on = s.provider === 'gist' && !!s.token;

  const connect = async () => {
    const t = token.trim();
    if (!/^(ghp_|github_pat_|gho_)/.test(t)) return toast('Это не похоже на токен GitHub: он начинается с ghp_ или github_pat_.');
    update((m) => void (m.settings.sync = { ...m.settings.sync, provider: 'gist', token: t, lastError: undefined }));
    setToken('');
    const err = await syncNow();
    toast(err ? err : 'Синхронизация включена.');
  };

  return (
    <div className="card">
      {!on ? (
        <>
          <p className="small" style={{ marginTop: 0 }}>
            Чтобы заниматься и на телефоне, и на компьютере, включи синхронизацию на обоих устройствах с одним и тем же токеном. Прогресс хранится в <b>секретном gist</b> твоего GitHub: бесплатно и без нового аккаунта.
          </p>
          <ol className="small dim" style={{ paddingLeft: 18 }}>
            <li>
              Открой{' '}
              <a href={TOKEN_URL} target="_blank" rel="noreferrer">
                создание токена GitHub
              </a>{' '}
              (право gist уже отмечено), выбери срок «No expiration» или год и нажми «Generate token».
            </li>
            <li>Скопируй токен (ghp_…) и вставь сюда. На втором устройстве — тот же токен.</li>
          </ol>
          <input type="password" placeholder="ghp_…" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" autoCapitalize="off" aria-label="Токен GitHub" />
          <button className="btn primary block" style={{ marginTop: 8 }} disabled={!token.trim() || syncing} onClick={connect}>
            {syncing ? 'Подключаю…' : 'Включить синхронизацию'}
          </button>
          <p className="small faint">
            Токен хранится только на этом устройстве и не попадает в резервные копии. Секретный gist не виден в поиске, но открыт любому, у кого есть его ссылка, — поэтому личные данные в нём уже очищены фильтром, а переписка уходит только если её хранение включено.
          </p>
        </>
      ) : (
        <>
          <div className="row between">
            <b>{syncing ? 'Синхронизирую…' : s.lastError ? 'Ошибка синхронизации' : 'Синхронизация включена'}</b>
            <span className="small faint">{s.lastSyncAt ? formatDateTime(s.lastSyncAt) : 'ещё не было'}</span>
          </div>
          {s.lastError && <div className="banner danger small">{s.lastError}</div>}
          <p className="small dim">Прогресс объединяется автоматически: при открытии приложения, при возвращении к нему и через 15 секунд после изменений. Ничего не перезаписывается: записи с обоих устройств складываются.</p>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn" style={{ flex: 1 }} disabled={syncing} onClick={async () => toast((await syncNow()) ?? 'Готово: устройства синхронизированы.')}>
              ⇅ Синхронизировать сейчас
            </button>
            <button className="btn ghost danger" onClick={() => update((m) => void (m.settings.sync = { provider: 'none', token: '' }))}>
              Выключить
            </button>
          </div>
        </>
      )}
    </div>
  );
}
