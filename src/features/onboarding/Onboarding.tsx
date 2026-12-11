import { useState } from 'react';
import { useMemory } from '../../ui/MemoryContext';
import { DISCIPLINES } from '../../content/disciplines';
import type { ExplanationStyle, LearningGoal, StartLevel } from '../../core/memory/schema';
import { MODE_INFO, type DisciplineId, type LessonMode } from '../../core/types';
import { go } from '../../ui/router';
import { GOALS, LEVELS } from '../../core/personal';
import { parseImport, ImportError } from '../../core/memory/io';
import { SyncSettings } from '../profile/SyncSettings';
import { AccountSettings } from '../profile/AccountSettings';

const STYLES: { id: ExplanationStyle; label: string; hint: string }[] = [
  { id: 'analogies', label: 'Аналогии', hint: '«Это как…»' },
  { id: 'visual', label: 'Визуально', hint: 'схемы, симуляции' },
  { id: 'story', label: 'Истории', hint: 'люди и открытия' },
  { id: 'practical', label: 'Практика', hint: 'сразу попробовать' },
  { id: 'formal', label: 'Строго', hint: 'определения, логика' },
];

const STEPS = 5;

export function Onboarding() {
  const { update, replace, toast } = useMemory();
  const [step, setStep] = useState(0);
  const [interests, setInterests] = useState<DisciplineId[]>(['math', 'physics', 'astro']);
  const [styles, setStyles] = useState<ExplanationStyle[]>(['analogies', 'visual']);
  const [mode, setMode] = useState<LessonMode>('standard');
  const [goal, setGoal] = useState<LearningGoal>('understand');
  const [level, setLevel] = useState<StartLevel>('school');
  const [storeName, setStoreName] = useState(false);
  const [name, setName] = useState('');
  const [shareAI, setShareAI] = useState(true);
  const [storeChat, setStoreChat] = useState(true);

  const restoreFromFile = async (file: File) => {
    try {
      const next = parseImport(await file.text());
      await replace(next, 'Перед восстановлением при первом запуске');
      toast(next.profile.onboarded ? 'Прогресс восстановлен.' : 'Файл загружен, но в нём нет пройденного знакомства.');
    } catch (e) {
      toast(e instanceof ImportError ? e.message : 'Не удалось прочитать файл копии.');
    }
  };

  const toggle = <T,>(list: T[], v: T, set: (x: T[]) => void) => set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  const finish = () => {
    update((m) => {
      const now = new Date().toISOString();
      m.profile.interests = interests;
      m.profile.preferredStyles = styles;
      m.profile.preferredMode = mode;
      m.learner.chosenMode = mode;
      m.learner.chosenStyles = [...styles];
      m.profile.goal = goal;
      m.profile.startLevel = level;
      m.profile.onboarded = true;
      m.profile.programStart = now;
      m.consent.storeName = storeName;
      m.consent.shareProfileWithAI = shareAI;
      m.consent.storeChat = storeChat;
      if (storeName && name.trim()) m.profile.name = name.trim().slice(0, 40);
      m.planHistory.push({ date: now, description: 'Старт 30-дневной программы.', source: 'user' });
    });
    // Дальше — знакомство: GENESIS узнаёт, как этому человеку лучше учиться.
    go('intake');
  };

  return (
    <div className="screen no-tabbar">
      <div className="row between" style={{ marginBottom: 20 }}>
        <span className="wordmark">GENESIS</span>
        <span className="faint small">{step + 1} / {STEPS}</span>
      </div>
      <div className="progress" style={{ marginBottom: 28 }}>
        <i style={{ width: `${((step + 1) / STEPS) * 100}%` }} />
      </div>

      {step === 0 && (
        <div className="lesson-block">
          <div className="eyebrow">Personal Intelligence & Education System</div>
          <h1>Добро пожаловать во Вселенную знаний</h1>
          <p className="dim">Здесь нет школьной программы. Каждая тема начинается с вопроса, который хочется разгадать.</p>
          <div className="card">
            <p style={{ margin: 0, lineHeight: 1.9 }}>
              Любопытство → вопрос → понимание →<br />применение → проверка → углубление
            </p>
          </div>
          <p className="dim small">
            Прогресс засчитывается только за продемонстрированное понимание — ответы, объяснения своими словами и отложенные повторения. Не за прочитанный текст.
          </p>
          <details className="card">
            <summary style={{ fontWeight: 600 }}>Я уже занимался — вернуть мой прогресс</summary>
            <p className="small dim">
              Safari и иконка на экране «Домой» хранят данные отдельно, поэтому на новом месте GENESIS начинает с нуля. Верни прогресс одним из способов:
            </p>
            <label className="btn block">
              Загрузить файл резервной копии
              <input type="file" accept="application/json,.json" style={{ display: 'none' }} onChange={(e) => e.target.files?.[0] && void restoreFromFile(e.target.files[0])} />
            </label>
            <p className="small dim">или войди в свой аккаунт GENESIS:</p>
            <AccountSettings />
            <p className="small dim">или подключи синхронизацию через GitHub тем же токеном, что и на другом устройстве:</p>
            <SyncSettings />
          </details>
        </div>
      )}

      {step === 1 && (
        <div className="lesson-block">
          <h1>Что тебя зажигает?</h1>
          <p className="dim">Отметь галактики, которые хочется исследовать. Наставник будет связывать с ними новые темы.</p>
          <div className="stack" style={{ marginTop: 16 }}>
            {DISCIPLINES.map((d) => (
              <button
                key={d.id}
                className="option"
                aria-pressed={interests.includes(d.id)}
                style={interests.includes(d.id) ? { borderColor: d.color, boxShadow: `0 0 0 1px ${d.color}55 inset` } : undefined}
                onClick={() => toggle(interests, d.id, setInterests)}
              >
                <div className="row">
                  <span className="dot" style={{ background: d.color, boxShadow: `0 0 10px ${d.color}` }} />
                  <div>
                    <div style={{ fontWeight: 600 }}>{d.title}</div>
                    <div className="small dim">{d.tagline}</div>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="lesson-block">
          <h1>Как тебе лучше объяснять?</h1>
          <p className="dim">Можно выбрать несколько. Это не навсегда: наставник будет уточнять по твоим результатам.</p>
          <div className="grid2" style={{ marginTop: 12 }}>
            {STYLES.map((s) => (
              <button key={s.id} className={`option ${styles.includes(s.id) ? 'correct' : ''}`} aria-pressed={styles.includes(s.id)} onClick={() => toggle(styles, s.id, setStyles)}>
                <div style={{ fontWeight: 600 }}>{s.label}</div>
                <div className="small dim">{s.hint}</div>
              </button>
            ))}
          </div>
          <h2>Обычная длина урока</h2>
          <div className="grid2">
            {(Object.keys(MODE_INFO) as LessonMode[]).map((m) => (
              <button key={m} className={`option ${mode === m ? 'correct' : ''}`} aria-pressed={mode === m} onClick={() => setMode(m)}>
                <div style={{ fontWeight: 600 }}>{MODE_INFO[m].minutes} мин</div>
                <div className="small dim">{MODE_INFO[m].title}</div>
              </button>
            ))}
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="lesson-block">
          <h1>Зачем тебе это?</h1>
          <p className="dim">От цели зависит, какие примеры и связи будет подчёркивать GENESIS.</p>
          <div className="stack" style={{ marginTop: 12 }}>
            {GOALS.map((g) => (
              <button key={g.id} className={`option ${goal === g.id ? 'correct' : ''}`} aria-pressed={goal === g.id} onClick={() => setGoal(g.id)}>
                <div style={{ fontWeight: 600 }}>{g.label}</div>
                <div className="small dim">{g.hint}</div>
              </button>
            ))}
          </div>
          <h2>Математика и физика сейчас</h2>
          <div className="stack">
            {LEVELS.map((l) => (
              <button key={l.id} className={`option ${level === l.id ? 'correct' : ''}`} aria-pressed={level === l.id} onClick={() => setLevel(l.id)}>
                <div style={{ fontWeight: 600 }}>{l.label}</div>
                <div className="small dim">{l.hint}</div>
              </button>
            ))}
          </div>
          <p className="faint small">Честный ответ поможет: при «С нуля» ИИ-наставник будет начинать с основ и проверять каждое новое слово, при «Уверенно» — сразу переходить к сути.</p>
        </div>
      )}

      {step === 4 && (
        <div className="lesson-block">
          <h1>Твоя память — твои правила</h1>
          <p className="dim">Всё хранится только на этом устройстве (в Safari и в приложении с экрана «Домой» — отдельно). Ты можешь посмотреть, изменить, выгрузить или удалить любую запись.</p>
          <div className="card">
            <label className="check">
              <input type="checkbox" checked={storeName} onChange={(e) => setStoreName(e.target.checked)} />
              <span>Хранить моё имя (для обращений наставника)</span>
            </label>
            {storeName && <input type="text" placeholder="Имя" value={name} onChange={(e) => setName(e.target.value)} autoComplete="given-name" />}
            <label className="check">
              <input type="checkbox" checked={storeChat} onChange={(e) => setStoreChat(e.target.checked)} />
              <span>Хранить переписку с наставником</span>
            </label>
            <label className="check">
              <input type="checkbox" checked={shareAI} onChange={(e) => setShareAI(e.target.checked)} />
              <span>Передавать ИИ-серверу сводку прогресса (без неё ИИ не будет помнить, что ты уже изучил)</span>
            </label>
          </div>
          <p className="faint small">
            Похожее на личные данные (телефоны, адреса, email, сведения о здоровье) автоматически скрывается перед сохранением. Это можно изменить в «Настройках» → «Приватность».
          </p>
        </div>
      )}

      <div className="bottom-bar">
        <div className="bottom-bar-inner">
          {step > 0 && (
            <button className="btn" onClick={() => setStep(step - 1)}>
              Назад
            </button>
          )}
          {step < STEPS - 1 ? (
            <button className="btn primary block" onClick={() => setStep(step + 1)} disabled={step === 1 && interests.length === 0}>
              Дальше
            </button>
          ) : (
            <button className="btn primary block" onClick={finish}>
              Начать исследование
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
