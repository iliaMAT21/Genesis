import { useRef } from 'react';
import { useMemory } from '../../ui/MemoryContext';
import { formatDateTime } from '../../ui/components';
import { installPackFromJson, rollbackPack, setPackEnabled, deletePack } from '../../content/packs';

/** Пакеты знаний: темы и уроки из файла JSON (формат genesis-content) без изменения кода. */
export function Packs() {
  const { memory, update, toast } = useMemory();
  const fileRef = useRef<HTMLInputElement>(null);

  const onFile = async (file: File) => {
    const text = await file.text();
    let errors: string[] = [];
    update((m) => {
      errors = installPackFromJson(m, text).errors;
    });
    toast(errors.length ? `Пакет не подключён: ${errors.slice(0, 2).join(' ')}` : 'Пакет подключён. Новые темы появились на карте.');
  };

  return (
    <div className="card">
      <p className="small" style={{ marginTop: 0 }}>
        Новые темы и уроки можно добавить файлом JSON (формат genesis-content) — без обновления приложения. Перед подключением файл проверяется: структура, ссылки на темы, циклы в предпосылках. Структурная проверка не доказывает
        научную верность: статус материала показывается в уроке.
      </p>
      {memory.contentPacks.length === 0 && <p className="small faint">Пакетов пока нет. Встроенные 62 темы и 26 уроков работают без них.</p>}
      {memory.contentPacks.map((p) => (
        <div key={p.id} style={{ padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
          <div className="row between">
            <b>{p.title}</b>
            <span className="small faint">v{p.version}</span>
          </div>
          <div className="small faint">
            {formatDateTime(p.installedAt)} · {p.enabled ? 'включён' : 'выключен'} · история: {p.history.length}
          </div>
          <div className="row" style={{ gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
            <button className="btn small" onClick={() => update((m) => setPackEnabled(m, p.id, !p.enabled))}>
              {p.enabled ? 'Выключить' : 'Включить'}
            </button>
            {p.history.length > 0 && (
              <button className="btn small" onClick={() => update((m) => void rollbackPack(m, p.id))}>
                ↺ Откатить к v{p.history[0].version}
              </button>
            )}
            <button className="btn small ghost danger" onClick={() => update((m) => deletePack(m, p.id))}>
              Удалить
            </button>
          </div>
        </div>
      ))}
      <button className="btn block" style={{ marginTop: 10 }} onClick={() => fileRef.current?.click()}>
        + Подключить пакет из файла
      </button>
      <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
      <p className="small faint">Удаление пакета не удаляет прогресс по его темам.</p>
    </div>
  );
}
