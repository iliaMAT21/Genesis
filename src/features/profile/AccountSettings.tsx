import { useState } from 'react';
import { useMemory } from '../../ui/MemoryContext';
import { formatDateTime } from '../../ui/components';
import { serverInfo, register, login, logout, changePassword, deleteAccount, AccountError, type ServerInfo } from '../../core/sync/account';

/**
 * Аккаунт на сервере GENESIS: вход по логину и паролю, прогресс хранится на сервере
 * и одинаков на всех устройствах. Пароль на устройстве не хранится — только токен входа.
 */
export function AccountSettings() {
  const { memory, update, toast, syncNow, syncing } = useMemory();
  const acc = memory.settings.account;
  const loggedIn = !!acc?.token;
  const [server, setServer] = useState(acc?.server || memory.settings.aiServerUrl || '');
  const [info, setInfo] = useState<ServerInfo | null>(null);
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [name, setName] = useState(acc?.login ?? '');
  const [password, setPassword] = useState('');
  const [invite, setInvite] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const check = async () => {
    setBusy(true);
    setErr(null);
    try {
      const i = await serverInfo(server);
      setInfo(i);
      if (!i.accounts) setErr('На этом сервере аккаунты не включены (нет базы данных). См. docs/ACCOUNTS.md.');
      else if (i.registration === 'closed') setTab('login');
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = tab === 'register' ? await register(server, name, password, invite) : await login(server, name, password);
      update(
        (m) =>
          void (m.settings.account = {
            server: server.trim().replace(/\/+$/, ''),
            login: r.user.login,
            token: r.token,
            rev: 0,
          }),
      );
      setPassword('');
      setInvite('');
      toast(tab === 'register' ? 'Аккаунт создан. Прогресс этого устройства сохраняется в нём.' : 'Вход выполнен. Объединяю прогресс…');
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  if (loggedIn && acc) {
    const aiViaAccount = memory.settings.mentorMode === 'ai';
    return (
      <div className="card">
        <div className="row between">
          <b>{acc.login}</b>
          <span className="small faint">{syncing ? 'Синхронизирую…' : acc.lastSyncAt ? formatDateTime(acc.lastSyncAt) : 'ещё не было'}</span>
        </div>
        <div className="small dim" style={{ marginTop: 4 }}>
          {acc.server}
        </div>
        {acc.lastError && <div className="banner danger small">{acc.lastError}</div>}
        <p className="small dim">
          Прогресс хранится в аккаунте и объединяется без потерь со всеми устройствами, где ты вошёл: при открытии, при возвращении в приложение и через 15 секунд после изменений.
        </p>
        {!aiViaAccount && (
          <button
            className="btn block"
            style={{ marginBottom: 8 }}
            onClick={() =>
              update((m) => {
                m.settings.mentorMode = 'ai';
                if (!m.settings.aiServerUrl.trim()) m.settings.aiServerUrl = acc.server;
              })
            }
          >
            ✦ Включить ИИ-наставника через этот сервер
          </button>
        )}
        <div className="row" style={{ gap: 8 }}>
          <button className="btn" style={{ flex: 1 }} disabled={syncing} onClick={async () => toast((await syncNow()) ?? 'Готово: прогресс сохранён в аккаунте.')}>
            ⇅ Синхронизировать
          </button>
          <button
            className="btn ghost"
            onClick={async () => {
              await logout(acc).catch(() => undefined);
              update(
                (m) =>
                  void (m.settings.account = {
                    ...acc,
                    token: '',
                    lastError: undefined,
                  }),
              );
              toast('Ты вышел. Прогресс остался и на этом устройстве, и в аккаунте.');
            }}
          >
            Выйти
          </button>
        </div>
        <PasswordChange />
        <DeleteAccount />
      </div>
    );
  }

  return (
    <div className="card">
      <p className="small" style={{ marginTop: 0 }}>
        Аккаунт хранит прогресс на сервере GENESIS: войди на любом устройстве — и всё на месте. Без аккаунта приложение тоже работает полностью, данные остаются на устройстве.
      </p>
      <label className="small dim">Адрес сервера GENESIS</label>
      <div className="row" style={{ gap: 8 }}>
        <input
          type="url"
          placeholder="https://genesis-ai.example.com"
          value={server}
          onChange={(e) => setServer(e.target.value)}
          autoCapitalize="off"
          autoCorrect="off"
          style={{ flex: 1 }}
        />
        <button className="btn" disabled={busy || !/^https?:\/\//.test(server.trim())} onClick={check}>
          Проверить
        </button>
      </div>
      {info?.accounts && (
        <>
          <div className="row" style={{ gap: 6, margin: '12px 0 8px' }}>
            <button className={`btn small ${tab === 'login' ? 'primary' : ''}`} onClick={() => setTab('login')}>
              Войти
            </button>
            {info.registration !== 'closed' && (
              <button className={`btn small ${tab === 'register' ? 'primary' : ''}`} onClick={() => setTab('register')}>
                Создать аккаунт
              </button>
            )}
          </div>
          <input
            type="text"
            placeholder="Логин (латиница, цифры)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="username"
            autoCapitalize="off"
            autoCorrect="off"
          />
          <input
            type="password"
            placeholder="Пароль (от 8 символов)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={tab === 'register' ? 'new-password' : 'current-password'}
          />
          {tab === 'register' && info.registration === 'invite' && (
            <input type="text" placeholder="Код приглашения" value={invite} onChange={(e) => setInvite(e.target.value)} autoCapitalize="off" autoCorrect="off" />
          )}
          <button className="btn primary block" style={{ marginTop: 8 }} disabled={busy || name.trim().length < 3 || password.length < 8} onClick={submit}>
            {busy ? 'Подождите…' : tab === 'register' ? 'Создать аккаунт' : 'Войти'}
          </button>
          {tab === 'register' && <p className="small faint">Прогресс, который уже есть на этом устройстве, перейдёт в новый аккаунт.</p>}
        </>
      )}
      {busy && !info && <p className="small dim">Бесплатный сервер может просыпаться до минуты…</p>}
      {err && (
        <div className="banner danger small" style={{ marginTop: 8 }}>
          {err}
        </div>
      )}
    </div>
  );
}

function PasswordChange() {
  const { memory, update, toast } = useMemory();
  const [oldPw, setOld] = useState('');
  const [newPw, setNew] = useState('');
  const acc = memory.settings.account!;
  return (
    <details style={{ marginTop: 12 }}>
      <summary className="small">Сменить пароль</summary>
      <input type="password" placeholder="Старый пароль" value={oldPw} onChange={(e) => setOld(e.target.value)} autoComplete="current-password" />
      <input type="password" placeholder="Новый пароль (от 8 символов)" value={newPw} onChange={(e) => setNew(e.target.value)} autoComplete="new-password" />
      <button
        className="btn small"
        disabled={newPw.length < 8 || !oldPw}
        onClick={async () => {
          try {
            const r = await changePassword(acc, oldPw, newPw);
            update((m) => void (m.settings.account = { ...acc, token: r.token }));
            setOld('');
            setNew('');
            toast('Пароль изменён. На других устройствах нужно войти заново.');
          } catch (e) {
            toast(e instanceof AccountError ? e.message : String(e));
          }
        }}
      >
        Сменить
      </button>
    </details>
  );
}

function DeleteAccount() {
  const { memory, update, toast } = useMemory();
  const [pw, setPw] = useState('');
  const acc = memory.settings.account!;
  return (
    <details style={{ marginTop: 8 }}>
      <summary className="small" style={{ color: 'var(--danger, #ff6b81)' }}>
        Удалить аккаунт
      </summary>
      <p className="small dim">Аккаунт и прогресс в нём будут удалены с сервера навсегда. Прогресс на этом устройстве останется. Сначала лучше сохранить резервную копию.</p>
      <input type="password" placeholder="Пароль для подтверждения" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" />
      <button
        className="btn small ghost danger"
        disabled={!pw}
        onClick={async () => {
          try {
            await deleteAccount(acc, pw);
            update((m) => void delete m.settings.account);
            toast('Аккаунт удалён с сервера.');
          } catch (e) {
            toast(e instanceof AccountError ? e.message : String(e));
          }
        }}
      >
        Удалить навсегда
      </button>
    </details>
  );
}
