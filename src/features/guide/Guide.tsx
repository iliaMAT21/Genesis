import { useEffect, useState } from 'react';
import { useMemory } from '../../ui/MemoryContext';
import { go } from '../../ui/router';
import { TopBar, StateDot } from '../../ui/components';
import { MASTERY_LABEL } from '../../core/learning/mastery';
import { GOAL_BY_ID, LEVEL_BY_ID } from '../../core/personal';

const STATES = [
  { id: 'unseen', text: 'тема ещё не открыта' },
  { id: 'started', text: 'ты начал урок, но понимание ещё не проверено' },
  { id: 'review', text: 'пора повторить: знание начинает забываться' },
  { id: 'mastered', text: 'тест на 80% и больше и объяснение своими словами' },
  { id: 'advanced', text: 'три отложенных повторения (через неделю и позже) плюс практика или глубокий урок' },
] as const;

const TABS = [
  { ico: '✦', name: 'Сегодня', text: 'один следующий шаг пути и объяснение, почему именно он. Начинай отсюда. Загадка, факт и эксперимент дня спрятаны в «Ещё на сегодня».' },
  { ico: '◎', name: 'Карта', text: '12 галактик-наук. Звёзды — темы, цвет показывает, насколько ты их понимаешь. Для свободного исследования.' },
  { ico: '◈', name: 'Профиль', text: 'весь путь, повторение, свой вопрос, гипотезы, отчёт — и вся память о твоём обучении: интересы, знания, ошибки, вопросы. Любую запись можно исправить или удалить.' },
  { ico: '⚙\uFE0E', name: 'Настройки', text: 'ИИ-наставник, синхронизация телефона и компьютера, резервная копия, размер текста, приватность. Наставник ✦ есть на каждом экране.' },
];

/** Экран «Как устроен GENESIS»: что делать каждый день и что значат пометки. */
export function Guide() {
  const { memory, update } = useMemory();
  // Запоминаем при открытии: отметка «показано» ставится сразу, а вид экрана не должен меняться.
  const [firstTime] = useState(() => !memory.settings.guideSeen);
  const goal = memory.profile.goal ? GOAL_BY_ID[memory.profile.goal] : undefined;
  const level = memory.profile.startLevel ? LEVEL_BY_ID[memory.profile.startLevel] : undefined;

  useEffect(() => {
    if (firstTime) update((m) => void (m.settings.guideSeen = true));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      {!firstTime && <TopBar title="Как устроен GENESIS" onBack={() => go('today')} />}
      <div className="eyebrow" style={{ marginTop: firstTime ? 8 : 0 }}>
        Как это работает
      </div>
      <h1>Один день в GENESIS</h1>
      <p className="dim">
        Здесь нет оценок за прочитанное. Тема считается понятой, только когда ты сам это показал. Всё читается глазами, в своём темпе; звук включается, только если ты сам нажмёшь «Прослушать» у ответа наставника.
      </p>

      <div className="card">
        <ol className="steps">
          <li>
            <b>Следующий шаг.</b> Путь из четырёх этапов уже выбран: «Как думать» → «Язык изменений» → «Космос» → «Создавать». Решать, с чего начать, не нужно: на «Сегодня» нажми «Начать». Время урока меняется на его первом шаге: 5, 10, 20 или 60 минут. Урок начинается с загадки и того, зачем тема нужна; история открытия свёрнута — читай, если интересно.
          </li>
          <li>
            <b>Объясни своими словами.</b> Это самый важный шаг. Сначала напиши, потом сравни с ключевыми идеями. Без объяснения тема не засчитывается.
          </li>
          <li>
            <b>Проверка.</b> Короткий тест в конце. Ошибки не страшны: приложение запоминает, что именно было непонятно, и вставит в план мини-урок на этот пробел.
          </li>
          <li>
            <b>Повторение.</b> Через день, через неделю, через месяц GENESIS попросит вспомнить тему. Это занимает 2–3 минуты и держит знание в голове.
          </li>
        </ol>
      </div>

      {(goal || level) && (
        <div className="card small">
          <div className="eyebrow" style={{ marginBottom: 8 }}>
            Настроено под тебя
          </div>
          {goal && (
            <p className="small" style={{ margin: '0 0 6px' }}>
              Цель: <b>{goal.label}</b>. Акцент: {goal.focus}.
            </p>
          )}
          {level && (
            <p className="small" style={{ margin: 0 }}>
              Старт: <b>{level.label}</b>, {level.hint}.
            </p>
          )}
          <p className="faint small" style={{ margin: '8px 0 0' }}>
            Изменить можно в разделе «Профиль».
          </p>
        </div>
      )}

      <h2>Что значат цвета тем</h2>
      <div className="card">
        {STATES.map((s) => (
          <div className="row" key={s.id} style={{ alignItems: 'flex-start', padding: '6px 0' }}>
            <StateDot state={s.id} />
            <div className="small">
              <b>{MASTERY_LABEL[s.id]}</b>: {s.text}
            </div>
          </div>
        ))}
      </div>

      <h2>Разделы</h2>
      <div className="card">
        {TABS.map((t) => (
          <div className="row" key={t.name} style={{ alignItems: 'flex-start', padding: '6px 0' }}>
            <span style={{ fontSize: 20, width: 26, textAlign: 'center' }}>{t.ico}</span>
            <div className="small">
              <b>{t.name}</b>: {t.text}
            </div>
          </div>
        ))}
      </div>

      <h2>30 дней</h2>
      <p className="dim small">
        Маршрут начинается с вводного модуля: что такое знание, математика, физика, Вселенная, жизнь, мозг, мышление. Потом приоритет у математики, физики и астрономии. План меняется по твоим результатам; его видно по кнопке «День N из 30» и можно переставлять дни.
      </p>

      <button className="btn primary block" style={{ marginTop: 18 }} onClick={() => go('today')}>
        {firstTime ? 'Понятно, начинаем' : 'К плану на сегодня'}
      </button>
    </>
  );
}
