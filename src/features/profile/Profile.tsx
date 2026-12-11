import { MORE } from '../../ui/sections';
import { forget, mergeMemory } from '../../core/sync/merge';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Packs } from './Packs';
import { SyncSettings } from './SyncSettings';
import { AiSettings } from './AiSettings';
import { useMemory } from '../../ui/MemoryContext';
import { DISCIPLINES, TOPIC_BY_ID } from '../../content/disciplines';
import { LESSON_BY_ID } from '../../content/lessons';
import { parseImport, ImportError } from '../../core/memory/io';
import { exportBackup } from '../../ui/backup';
import { listBackups, restoreBackup, storageInfo, type StorageInfo } from '../../core/memory/db';
import { createEmptyMemory } from '../../core/memory/defaults';
import { masteryState, understandingScore, MASTERY_LABEL } from '../../core/learning/mastery';
import { MODE_INFO, type DisciplineId, type LessonMode } from '../../core/types';
import type { ExplanationStyle } from '../../core/memory/schema';
import { formatDate, formatDateTime, StateDot } from '../../ui/components';
import { go } from '../../ui/router';
import { GOALS, LEVELS, TEXT_SIZES, GOAL_BY_ID } from '../../core/personal';

function Section({ title, count, children, open }: { title: string; count?: number; children: ReactNode; open?: boolean }) {
  return (
    <details className="card" open={open}>
      <summary style={{ listStyle: 'none', display: 'flex', justifyContent: 'space-between', alignItems: 'center', minHeight: 32, fontWeight: 600 }}>
        <span>{title}</span>
        <span className="faint small">{count !== undefined ? count : ''} ›</span>
      </summary>
      <div style={{ marginTop: 12 }}>{children}</div>
    </details>
  );
}

const STYLE_LABEL: Record<ExplanationStyle, string> = { analogies: 'Аналогии', visual: 'Визуально', story: 'Истории', practical: 'Практика', formal: 'Строго' };

export function Profile() {
  const { memory, update, replace, toast } = useMemory();
  const now = new Date();
  const fileRef = useRef<HTMLInputElement>(null);
  const mergeRef = useRef<HTMLInputElement>(null);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [backups, setBackups] = useState<{ key: IDBValidKey; date: string; reason: string }[]>([]);
  const [includeChat, setIncludeChat] = useState(true);

  useEffect(() => {
    listBackups().then(setBackups).catch(() => {});
  }, [memory]);
  const [store, setStore] = useState<StorageInfo | null>(null);
  useEffect(() => {
    storageInfo().then(setStore).catch(() => {});
  }, []);

  const progress = Object.values(memory.progress).sort((a, b) => (b.lastStudiedAt ?? '').localeCompare(a.lastStudiedAt ?? ''));
  const attempts = progress.flatMap((p) => p.attempts.map((a) => ({ ...a, topicId: p.topicId }))).sort((a, b) => b.date.localeCompare(a.date));
  const cards = Object.values(memory.cards).sort((a, b) => (a.due ?? '').localeCompare(b.due ?? ''));

  const toggleInterest = (id: DisciplineId) =>
    update((m) => {
      m.profile.interests = m.profile.interests.includes(id) ? m.profile.interests.filter((x) => x !== id) : [...m.profile.interests, id];
    });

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
      <div className="eyebrow">Профиль и долговременная память</div>
      <h1>Профиль</h1>
      <p className="dim small">Всё, что GENESIS знает о твоём обучении. Хранится только на этом устройстве. Любую запись можно изменить или удалить.</p>

      <div className="grid2">
        <div className="card" style={{ margin: 0 }}>
          <div className="stat">
            <span>Тем начато</span>
            <b>{progress.length}</b>
          </div>
        </div>
        <div className="card" style={{ margin: 0 }}>
          <div className="stat">
            <span>Освоено</span>
            <b>{progress.filter((p) => ['mastered', 'advanced'].includes(masteryState(p, now))).length}</b>
          </div>
        </div>
      </div>

      <div className="card sections">
        {MORE.map((t) => (
          <button key={t.id} className="section-row" onClick={() => go(t.id)}>
            <span>{t.label}</span>
            <span className="faint">›</span>
          </button>
        ))}
      </div>

      <h2>Профиль ученика</h2>
      <Section title="Интересы" count={memory.profile.interests.length}>
        <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
          {DISCIPLINES.map((d) => (
            <button key={d.id} className="tag" style={memory.profile.interests.includes(d.id) ? { borderColor: d.color, color: 'var(--text)' } : undefined} onClick={() => toggleInterest(d.id)} aria-pressed={memory.profile.interests.includes(d.id)}>
              {d.title}
            </button>
          ))}
        </div>
      </Section>
      <Section title="Цель и уровень" count={undefined}>
        <div className="small dim" style={{ marginBottom: 6 }}>
          Зачем учусь{memory.profile.goal ? `: ${GOAL_BY_ID[memory.profile.goal].label.toLowerCase()}` : ''}
        </div>
        <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
          {GOALS.map((g) => (
            <button key={g.id} className="tag" aria-pressed={memory.profile.goal === g.id} style={memory.profile.goal === g.id ? { borderColor: 'var(--violet)', color: 'var(--text)' } : undefined} onClick={() => update((m) => void (m.profile.goal = g.id))}>
              {g.label}
            </button>
          ))}
        </div>
        <div className="small dim" style={{ margin: '14px 0 6px' }}>
          Математика и физика сейчас
        </div>
        <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
          {LEVELS.map((l) => (
            <button key={l.id} className="tag" aria-pressed={memory.profile.startLevel === l.id} style={memory.profile.startLevel === l.id ? { borderColor: 'var(--violet)', color: 'var(--text)' } : undefined} onClick={() => update((m) => void (m.profile.startLevel = l.id))}>
              {l.label}
            </button>
          ))}
        </div>
      </Section>
      <Section title="Формат объяснений">
        <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
          {(Object.keys(STYLE_LABEL) as ExplanationStyle[]).map((s) => (
            <button
              key={s}
              className="tag"
              aria-pressed={memory.profile.preferredStyles.includes(s)}
              style={memory.profile.preferredStyles.includes(s) ? { borderColor: 'var(--violet)', color: 'var(--text)' } : undefined}
              onClick={() =>
                update((m) => {
                  const list = m.profile.preferredStyles;
                  m.profile.preferredStyles = list.includes(s) ? list.filter((x) => x !== s) : [...list, s];
                })
              }
            >
              {STYLE_LABEL[s]}
            </button>
          ))}
        </div>
        <div className="small dim" style={{ margin: '14px 0 6px' }}>
          Длина урока по умолчанию
        </div>
        <div className="grid2">
          {(Object.keys(MODE_INFO) as LessonMode[]).map((md) => (
            <button key={md} className={`btn small ${memory.profile.preferredMode === md ? 'primary' : ''}`} onClick={() => update((m) => void (m.profile.preferredMode = md))}>
              {MODE_INFO[md].minutes} мин
            </button>
          ))}
        </div>
        {memory.consent.storeName && (
          <>
            <div className="small dim" style={{ margin: '14px 0 6px' }}>
              Имя
            </div>
            <input type="text" defaultValue={memory.profile.name ?? ''} onBlur={(e) => update((m) => void (m.profile.name = e.target.value.trim().slice(0, 40) || undefined))} />
          </>
        )}
      </Section>

      <h2>Знания</h2>
      <Section title="Уровень понимания тем" count={progress.length}>
        {progress.length === 0 && <p className="dim small">Пока пусто — начни первый урок.</p>}
        {progress.map((p) => (
          <button key={p.topicId} className="row" style={{ width: '100%', background: 'none', border: 'none', padding: '8px 0', textAlign: 'left' }} onClick={() => go(`topic/${p.topicId}`)}>
            <StateDot state={masteryState(p, now)} />
            <span className="spacer">{TOPIC_BY_ID[p.topicId]?.title ?? p.topicId}</span>
            <span className="small faint">{Math.round(understandingScore(p, now) * 100)}%</span>
          </button>
        ))}
      </Section>
      <Section title="Результаты тестов" count={attempts.length}>
        {attempts.slice(0, 50).map((a, i) => (
          <div key={i} className="row between small" style={{ padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
            <span>{LESSON_BY_ID[a.lessonId]?.title ?? a.lessonId}</span>
            <span className={a.correct / a.total >= 0.8 ? '' : 'dim'}>
              {a.correct}/{a.total} · {formatDate(a.date)}
            </span>
          </div>
        ))}
      </Section>
      <Section title="Ошибки и заблуждения" count={memory.misconceptions.filter((m) => !m.resolved).length}>
        {memory.misconceptions.length === 0 && <p className="dim small">Не обнаружено.</p>}
        {memory.misconceptions.map((mc) => (
          <div key={mc.id} className="row" style={{ padding: '8px 0', borderBottom: '1px solid var(--border)', alignItems: 'flex-start' }}>
            <div className="spacer">
              <div style={{ textDecoration: mc.resolved ? 'line-through' : 'none' }}>{mc.text}</div>
              <div className="small faint">
                {TOPIC_BY_ID[mc.topicId]?.title} · ×{mc.count} · {mc.resolved ? 'исправлено' : 'активно'}
              </div>
            </div>
            <button className="btn small ghost danger" aria-label="Удалить" onClick={() => update((m) => {
              m.misconceptions = m.misconceptions.filter((x) => x.id !== mc.id);
              forget(m, `mc:${mc.topicId}|${mc.text}`);
            })}>
              ✕
            </button>
          </div>
        ))}
      </Section>
      <Section title="Пробелы в знаниях" count={memory.gaps.filter((g) => !g.resolved).length}>
        {memory.gaps.length === 0 && <p className="dim small">Не обнаружено.</p>}
        {memory.gaps.map((g, i) => (
          <div key={i} className="row" style={{ padding: '8px 0', alignItems: 'flex-start' }}>
            <div className="spacer">
              <div>{TOPIC_BY_ID[g.topicId]?.title}</div>
              <div className="small faint">{g.reason}</div>
            </div>
            <button className="btn small ghost danger" aria-label="Удалить" onClick={() => update((m) => {
              m.gaps.splice(i, 1);
              forget(m, `gap:${g.topicId}|${g.reason}`);
            })}>
              ✕
            </button>
          </div>
        ))}
      </Section>
      <Section title="Мои вопросы" count={memory.questions.length}>
        {memory.questions.length === 0 && <p className="dim small">Задавай вопросы в уроках (кнопка «?») или наставнику.</p>}
        {[...memory.questions].reverse().map((q) => (
          <div key={q.id} className="row" style={{ padding: '8px 0', borderBottom: '1px solid var(--border)', alignItems: 'flex-start' }}>
            <div className="spacer">
              <div>{q.text}</div>
              <div className="small faint">
                {formatDate(q.askedAt)} · {q.status === 'open' ? 'открыт' : 'исследован'}
              </div>
            </div>
            {q.status === 'open' && (
              <button className="btn small ghost" aria-label="Отметить исследованным" onClick={() => update((m) => void (m.questions.find((x) => x.id === q.id)!.status = 'explored'))}>
                ✓
              </button>
            )}
            <button className="btn small ghost danger" aria-label="Удалить" onClick={() => update((m) => {
              m.questions = m.questions.filter((x) => x.id !== q.id);
              forget(m, q.id);
            })}>
              ✕
            </button>
          </div>
        ))}
      </Section>
      <Section title="Мои ответы и объяснения" count={memory.answers.length}>
        {[...memory.answers].reverse().map((a) => (
          <div key={a.id} style={{ padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
            <div className="row between small faint">
              <span>
                {a.kind === 'explanation' ? 'Объяснение' : 'Практика'} · {LESSON_BY_ID[a.lessonId]?.title ?? TOPIC_BY_ID[a.lessonId.replace('mission:', '')]?.title ?? a.lessonId}
              </span>
              <button className="btn small ghost danger" aria-label="Удалить" onClick={() => update((m) => {
                m.answers = m.answers.filter((x) => x.id !== a.id);
                forget(m, a.id);
              })}>
                ✕
              </button>
            </div>
            <div style={{ whiteSpace: 'pre-wrap', fontSize: 15 }}>{a.text}</div>
          </div>
        ))}
      </Section>
      <Section title="Даты повторения" count={cards.length}>
        {cards.map((c) => (
          <div key={c.cardId} className="row between small" style={{ padding: '5px 0' }}>
            <span>{LESSON_BY_ID[c.lessonId]?.cards.find((x) => x.id === c.cardId)?.front ?? c.cardId}</span>
            <span className="faint">{c.due ? formatDate(c.due) : '—'}</span>
          </div>
        ))}
      </Section>
      <Section title="Незавершённые уроки" count={Object.keys(memory.unfinished).length}>
        {Object.values(memory.unfinished).map((u) => (
          <button key={u.lessonId} className="option" onClick={() => go(`lesson/${u.lessonId}?mode=${u.mode}`)}>
            ▶ {LESSON_BY_ID[u.lessonId]?.title} · {MODE_INFO[u.mode].title}
          </button>
        ))}
      </Section>
      <Section title="История изменений программы" count={memory.planHistory.length}>
        {[...memory.planHistory].reverse().map((h, i) => (
          <div key={i} className="small" style={{ padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
            <span className="faint">{formatDateTime(h.date)} · {h.source === 'adaptive' ? 'адаптация' : h.source === 'user' ? 'ты' : 'система'}</span>
            <div>{h.description}</div>
          </div>
        ))}
      </Section>

      <h2>ИИ-наставник</h2>
      <AiSettings />

      <h2>Приватность</h2>
      <div className="card">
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
      </div>

      <h2>Чтение</h2>
      <div className="card">
        <div className="small dim" style={{ marginBottom: 8 }}>
          Размер текста в уроках и ответах наставника
        </div>
        <div className="grid3">
          {TEXT_SIZES.map((t) => (
            <button key={t.id} className={`btn small ${memory.settings.textSize === t.id ? 'primary' : ''}`} style={{ fontSize: 14 * t.scale }} onClick={() => update((m) => void (m.settings.textSize = t.id))}>
              {t.label}
            </button>
          ))}
        </div>
        <p style={{ marginTop: 12 }}>Так будет выглядеть текст урока. Читай в своём темпе: звука в приложении нет.</p>
        <button className="btn block small" onClick={() => go('guide')}>
          Как устроен GENESIS
        </button>
      </div>

      <h2>Анимация</h2>
      <div className="card">
        <label className="check">
          <input type="checkbox" checked={memory.settings.reduceMotion} onChange={(e) => update((m) => void (m.settings.reduceMotion = e.target.checked))} />
          <span>Уменьшить анимацию</span>
        </label>
      </div>

      <h2>Телефон и компьютер</h2>
      <SyncSettings />

      <h2>Резервная копия</h2>
      <div className="card">
        <p className="small" style={{ marginTop: 0 }}>
          Прогресс хранится только на этом iPhone. Если удалить приложение или очистить данные Safari, восстановить его можно <b>только из файла копии</b>. Сохраняй копию раз в неделю: «Сохранить копию» → «Сохранить в Файлы».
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
        <p className="faint small">Последняя копия: {memory.settings.lastExportAt ? formatDateTime(memory.settings.lastExportAt) : 'ещё не сохранялась'}.</p>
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
              Резервные копии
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
      </div>

      <h2>Пакеты знаний</h2>
      <Packs />

      <h2>Удаление</h2>
      <div className="card">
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
      </div>
      <p className="faint small" style={{ textAlign: 'center', marginTop: 20 }}>
        GENESIS 1.0 · {MASTERY_LABEL.mastered} = тест ≥ 80% + объяснение своими словами
      </p>
    </>
  );
}
