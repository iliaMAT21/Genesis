import { AccountSettings } from './AccountSettings';
import { useEffect, useRef, useState } from 'react';
import { forget, mergeMemory } from '../../core/sync/merge';
import { Packs } from './Packs';
import { SyncSettings } from './SyncSettings';
import { AiSettings } from './AiSettings';
import { useMemory } from '../../ui/MemoryContext';
import { LESSON_BY_ID } from '../../content/lessons';
import { parseImport, ImportError } from '../../core/memory/io';
import { exportBackup } from '../../ui/backup';
import { listBackups, restoreBackup, storageInfo, type StorageInfo } from '../../core/memory/db';
import { createEmptyMemory } from '../../core/memory/defaults';
import { MASTERY_LABEL } from '../../core/learning/mastery';
import { Fold, formatDate, formatDateTime } from '../../ui/components';
import { go } from '../../ui/router';
import { SETTINGS_LINKS } from '../../ui/sections';
import { TEXT_SIZES } from '../../core/personal';

/**
 * «Настройки» — всё служебное, что раньше было в «Профиле»: ИИ, синхронизация, копии, экран, приватность,
 * пакеты знаний, журнал, удаление. Каждый раздел свёрнут в строку, чтобы на экране не было лишних кнопок.
 */
export function Settings() {
  const { memory, update, replace, toast } = useMemory();
  const fileRef = useRef<HTMLInputElement>(null);
  const mergeRef = useRef<HTMLInputElement>(null);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [backups, setBackups] = useState<{ key: IDBValidKey; date: string; reason: string }[]>([]);
  const [includeChat, setIncludeChat] = useState(true);
  const [store, setStore] = useState<StorageInfo | null>(null);

  useEffect(() => {
    listBackups().then(setBackups).catch(() => {});
  }, [memory]);
  useEffect(() => {
    storageInfo().then(setStore).catch(() => {});
  }, []);

  const cards = Object.values(memory.cards).sort((a, b) => (a.due ?? '').localeCompare(b.due ?? ''));
  const s = memory.settings;
  const syncOn = s.sync.provider === 'gist' && !!s.sync.token;
  const aiOn = s.mentorMode === 'ai' && !!s.aiServerUrl.trim();

  const onMerge = async (file: File) => {
    try {
      const other = parseImport(await file.text());
      await replace(mergeMemory(memory, other), 'Перед объединением с другим устройством');
      toast('Объединено: прогресс с обоих устройств сохранён.');
    } catch (e) {
      toast(e instanceof ImportError ? e.message : 'Не удалось объединить файл.');
    }
  };

  const onImport = async (file: File) => {
    try {
      const next = parseImport(await file.text());
      await replace(next, 'Перед импортом');
      toast('Память импортирована. Предыдущая версия сохранена в резервных копиях.');
    } catch (e) {
      toast(e instanceof ImportError ? e.message : 'Не удалось импортировать файл.');
    }
  };

  return (
    <>
      <div className="eyebrow">Служебное</div>
      <h1>Настройки</h1>
      <p className="dim small">Наставник, копии, синхронизация и вид приложения. Учёба и память о тебе — в «Профиле».</p>

      <div className="card group">
        <Fold title="Аккаунт" meta={s.account?.token ? s.account.login : 'не вошёл'}>
          <AccountSettings />
        </Fold>
        <Fold title="ИИ-наставник" meta={aiOn ? 'ИИ' : 'Локальный'}>
          <AiSettings />
        </Fold>
        <Fold title="Телефон и компьютер без аккаунта" meta={syncOn ? 'вкл.' : 'выкл.'}>
          <SyncSettings />
        </Fold>
        <Fold title="Резервная копия" meta={s.lastExportAt ? formatDate(s.lastExportAt) : 'не было'}>
          <p className="small" style={{ marginTop: 0 }}>
            Прогресс хранится только на этом устройстве. Если удалить приложение или очистить данные Safari, восстановить его можно <b>только из файла копии</b>. Сохраняй копию раз в неделю: «Сохранить копию» → «Сохранить в Файлы».
          </p>
          {store && (
            <p className="faint small">
              Память создана {formatDateTime(memory.profile.createdAt)} · открыто {store.standalone ? 'с экрана «Домой»' : 'в браузере'} ·{' '}
              {store.mode === 'session' ? 'сохранение недоступно' : store.persisted ? 'хранилище постоянное' : 'браузер может очистить данные'}
            </p>
          )}
          {store && !store.standalone && store.mode !== 'session' && (
            <p className="small" style={{ color: 'var(--amber)' }}>
              Safari стирает данные сайтов, которые не открывали 7 дней, и не хранит их в режиме «Частный доступ». Надёжнее открывать GENESIS с иконки на экране «Домой». У иконки своё хранилище: сохрани здесь копию и загрузи её там при первом запуске.
            </p>
          )}
          <p className="faint small">Последняя копия: {s.lastExportAt ? formatDateTime(s.lastExportAt) : 'ещё не сохранялась'}.</p>
          <label className="check">
            <input type="checkbox" checked={includeChat} onChange={(e) => setIncludeChat(e.target.checked)} />
            <span>Включить переписку с наставником</span>
          </label>
          <div className="stack">
            <button className="btn block" onClick={() => exportBackup(memory, update, toast, includeChat)}>
              ⇩ Сохранить копию (JSON)
            </button>
            <button className="btn block" onClick={() => fileRef.current?.click()}>
              ⇧ Восстановить из файла
            </button>
            <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => e.target.files?.[0] && onImport(e.target.files[0])} />
            <button className="btn block" onClick={() => mergeRef.current?.click()}>
              ⇄ Объединить с копией другого устройства
            </button>
            <input ref={mergeRef} type="file" accept="application/json,.json" hidden onChange={(e) => e.target.files?.[0] && onMerge(e.target.files[0])} />
          </div>
          <p className="faint small">В файле есть контрольная сумма: повреждённый файл не будет импортирован. Токен доступа к серверу в копию не попадает. Перед восстановлением текущая память сохраняется во внутренние копии ниже.</p>
          {backups.length > 0 && (
            <>
              <div className="small dim" style={{ marginTop: 8 }}>
                Внутренние копии на устройстве
              </div>
              {backups.map((b) => (
                <button
                  key={String(b.key)}
                  className="option"
                  onClick={async () => {
                    const m = await restoreBackup(b.key);
                    if (m) {
                      await replace(m, 'Перед восстановлением');
                      toast('Восстановлено.');
                    }
                  }}
                >
                  ↺ {formatDateTime(b.date)} — {b.reason}
                </button>
              ))}
            </>
          )}
        </Fold>
        <Fold title="Текст и анимация" meta={TEXT_SIZES.find((t) => t.id === s.textSize)?.label}>
          <div className="small dim" style={{ marginBottom: 8 }}>
            Размер текста в уроках и ответах наставника
          </div>
          <div className="grid3">
            {TEXT_SIZES.map((t) => (
              <button key={t.id} className={`btn small ${s.textSize === t.id ? 'primary' : ''}`} style={{ fontSize: 14 * t.scale }} onClick={() => update((m) => void (m.settings.textSize = t.id))}>
                {t.label}
              </button>
            ))}
          </div>
          <p style={{ marginTop: 12 }}>Так будет выглядеть текст урока. Читай в своём темпе: звука в приложении нет.</p>
          <label className="check">
            <input type="checkbox" checked={s.reduceMotion} onChange={(e) => update((m) => void (m.settings.reduceMotion = e.target.checked))} />
            <span>Уменьшить анимацию</span>
          </label>
        </Fold>
        <Fold title="Приватность">
          {(
            [
              ['storeName', 'Хранить моё имя'],
              ['storeChat', 'Хранить переписку с наставником'],
              ['shareProfileWithAI', 'Передавать ИИ-серверу сводку прогресса'],
              ['storeSensitive', 'Разрешить хранить личные данные (телефоны, адреса, здоровье) без скрытия'],
            ] as const
          ).map(([key, label]) => (
            <label className="check" key={key}>
              <input
                type="checkbox"
                checked={memory.consent[key]}
                onChange={(e) =>
                  update((m) => {
                    m.consent[key] = e.target.checked;
                    if (key === 'storeName' && !e.target.checked) delete m.profile.name;
                    if (key === 'storeChat' && !e.target.checked) {
                      for (const c of m.chat) forget(m, c.id);
                      m.chat = [];
                    }
                  })
                }
              />
              <span>{label}</span>
            </label>
          ))}
        </Fold>
        <Fold title="Пакеты знаний">
          <Packs />
        </Fold>
      </div>

      <div className="card group">
        {SETTINGS_LINKS.map((t) => (
          <button key={t.id} className="section-row" onClick={() => go(t.id)}>
            <span>{t.label}</span>
            <span className="faint">›</span>
          </button>
        ))}
        <Fold title="Журнал: повторения и изменения пути" meta={cards.length + memory.planHistory.length}>
          <div className="small dim" style={{ marginBottom: 4 }}>
            Даты повторения карточек
          </div>
          {cards.length === 0 && <p className="faint small">Пока нет.</p>}
          {cards.map((c) => (
            <div key={c.cardId} className="row between small" style={{ padding: '5px 0' }}>
              <span>{LESSON_BY_ID[c.lessonId]?.cards.find((x) => x.id === c.cardId)?.front ?? c.cardId}</span>
              <span className="faint">{c.due ? formatDate(c.due) : '—'}</span>
            </div>
          ))}
          <div className="small dim" style={{ margin: '14px 0 4px' }}>
            Как менялась программа
          </div>
          {memory.planHistory.length === 0 && <p className="faint small">Пока не менялась.</p>}
          {[...memory.planHistory].reverse().map((h, i) => (
            <div key={i} className="small" style={{ padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
              <span className="faint">
                {formatDateTime(h.date)} · {h.source === 'adaptive' ? 'адаптация' : h.source === 'user' ? 'ты' : 'система'}
              </span>
              <div>{h.description}</div>
            </div>
          ))}
        </Fold>
        <Fold title="Удалить всю память">
          {!confirmWipe ? (
            <button className="btn block danger" onClick={() => setConfirmWipe(true)}>
              Удалить всю память
            </button>
          ) : (
            <>
              <p className="small">Будут удалены прогресс, ответы, вопросы и переписка. Текущая память сохранится в резервную копию на этом устройстве.</p>
              <div className="row">
                <button className="btn" onClick={() => setConfirmWipe(false)}>
                  Отмена
                </button>
                <button
                  className="btn danger block"
                  onClick={async () => {
                    await replace(createEmptyMemory(), 'Перед удалением памяти');
                    setConfirmWipe(false);
                    go('today');
                  }}
                >
                  Да, удалить
                </button>
              </div>
            </>
          )}
        </Fold>
      </div>

      <p className="faint small" style={{ textAlign: 'center', marginTop: 20 }}>
        GENESIS 1.3 · {MASTERY_LABEL.mastered} = тест ≥ 80% + объяснение своими словами
      </p>
    </>
  );
}
