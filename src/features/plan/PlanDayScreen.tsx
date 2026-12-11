import { useScreenInfo } from '../../ui/screenContext';
import { useMemo, useState } from 'react';
import { useMemory } from '../../ui/MemoryContext';
import { TopBar } from '../../ui/components';
import { go } from '../../ui/router';
import { TOPIC_BY_ID } from '../../content/disciplines';
import { LESSON_BY_TOPIC } from '../../content/lessons';
import { completePlanDay, recordAnswer, recordProjectCheck } from '../../core/learning/engine';
import { masteryState, MASTERY_LABEL } from '../../core/learning/mastery';
import { ProblemView } from '../lesson/ProblemView';
import { ChoiceQuestionView } from '../lesson/BlockView';
import { buildDiagnostic, recordDiagnostic, type DiagnosticItem } from '../../core/learning/diagnostic';

/** День программы без отдельного урока: проект недели, исследование, повторение, итоговая диагностика. */
export function PlanDayScreen({ dayId }: { dayId: string }) {
  const { memory, update, toast } = useMemory();
  const day = memory.plan.find((d) => d.id === dayId);
  const [report, setReport] = useState('');
  const doneAt = day ? memory.planDone[day.id] : undefined;
  const key = `day:${dayId}`;
  const prev = memory.answers.filter((a) => a.lessonId === key);
  useScreenInfo(
    day
      ? {
          where: `День ${day.day}: «${day.title}»`,
          topicId: day.topicIds[0],
          lessonId: day.lessonId,
          content: [day.mission && `Задание: ${day.mission}`, day.check && `Контрольная задача: ${day.check.prompt}`].filter(Boolean).join('\n') || undefined,
          exam: !!day.check && !doneAt,
          suggestions: ['Зачем этот день?', 'С чего начать?', 'Дай подсказку, но не ответ'],
        }
      : null,
    `${dayId}-${!!doneAt}`,
  );

  if (!day) {
    return (
      <>
        <TopBar title="День программы" />
        <p className="dim">Такого дня в плане нет. Возможно, план обновился.</p>
      </>
    );
  }
  if (day.kind === 'checkpoint' && !day.mission) return <Diagnostic dayId={day.id} />;

  const finish = () => {
    update((m) => completePlanDay(m, day.id));
    toast('День отмечен выполненным.');
    go('program');
  };
  const saveReport = () => {
    const res = update((m) => recordAnswer(m, { lessonId: key, kind: day.kind === 'research' ? 'hypothesis' : 'project', prompt: day.title, text: report }));
    if (res.redacted.length) toast(`Скрыто перед сохранением: ${res.redacted.join(', ')}`);
    setReport('');
  };
  const checkDone = memory.log.some((l) => l.event.startsWith(`project-check:${day.id}:`));

  return (
    <>
      <TopBar title={`День ${day.day}`} onBack={() => go('program')} />
      <div className="eyebrow">{day.kind === 'project' ? 'Проект недели' : day.kind === 'research' ? 'Самостоятельное исследование' : 'Повторение'}</div>
      <h1>{day.title}</h1>
      {doneAt && <div className="banner">✓ Выполнено. Можно вернуться и дописать выводы.</div>}

      {day.kind === 'review' && <ReviewDay topicIds={day.topicIds} />}

      {day.mission && (
        <div className="card" style={{ whiteSpace: 'pre-wrap' }}>
          {day.mission}
        </div>
      )}

      {day.check && (
        <ProblemView
          eyebrow="Контрольная задача проекта"
          prompt={day.check.prompt}
          answer={day.check.answer}
          tolerance={day.check.tolerance}
          unit={day.check.unit}
          hints={['Перечитай шаги проекта выше: расчёт описан там.', 'Проверь единицы: секунды, минуты, метры, ньютоны.']}
          solution={`Ожидаемый ответ: около ${day.check.answer.toLocaleString('ru-RU')} ${day.check.unit ?? ''} (допуск ±${day.check.tolerance.toLocaleString('ru-RU')}). Если у тебя другое — найди шаг, где разошлось.`}
          done={checkDone}
          onResult={(correct) => {
            update((m) => recordProjectCheck(m, day.id, correct));
            if (correct) toast('Контрольная задача решена: это доказательство синтеза для тем проекта.');
          }}
        />
      )}

      {day.kind !== 'review' && (
        <>
          <h2>{day.kind === 'research' ? 'Моё исследование' : 'Отчёт по проекту'}</h2>
          {prev.map((a) => (
            <div key={a.id} className="card small" style={{ whiteSpace: 'pre-wrap' }}>
              {a.text}
            </div>
          ))}
          <textarea value={report} onChange={(e) => setReport(e.target.value)} placeholder="Гипотеза, расчёт, результат. Что факт, что предположение? Что получилось не так, как ожидал?" aria-label="Отчёт" />
          <button className="btn block" style={{ marginTop: 8 }} disabled={report.trim().length < 20} onClick={saveReport}>
            Сохранить
          </button>
          <p className="small faint">Свободный текст хранится как наблюдение, а не как доказательство понимания. Доказательство — решённая контрольная задача и тесты.</p>
        </>
      )}

      {!doneAt && (
        <button className="btn primary block" style={{ marginTop: 14 }} disabled={day.kind !== 'review' && prev.length === 0} onClick={finish}>
          {day.kind !== 'review' && prev.length === 0 ? 'Сначала сохрани отчёт' : 'Завершить день'}
        </button>
      )}
    </>
  );
}

function ReviewDay({ topicIds }: { topicIds: string[] }) {
  const { memory } = useMemory();
  const now = new Date();
  return (
    <>
      <p className="dim">Повторение укрепляет память лучше, чем новое чтение. Пройди быструю проверку по темам — можно не все сразу.</p>
      <button className="btn block" onClick={() => go('review')}>
        Карточки на сегодня
      </button>
      {topicIds.map((id) => {
        const t = TOPIC_BY_ID[id];
        const l = LESSON_BY_TOPIC[id];
        if (!t) return null;
        const st = masteryState(memory.progress[id], now);
        return (
          <div className="card row between" key={id}>
            <div>
              <div style={{ fontWeight: 600 }}>{t.title}</div>
              <div className="small faint">{MASTERY_LABEL[st]}</div>
            </div>
            {l && (
              <button className="btn small" onClick={() => go(`lesson/${l.id}?review=1`)}>
                Проверка
              </button>
            )}
          </div>
        );
      })}
    </>
  );
}

function Diagnostic({ dayId }: { dayId: string }) {
  const { memory, update } = useMemory();
  const items = useMemo<DiagnosticItem[]>(() => buildDiagnostic(memory.plan), [memory.plan]);
  const [idx, setIdx] = useState(-1);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [results, setResults] = useState<{ topicId: string; correct: boolean }[]>([]);
  const last = memory.diagnostics[memory.diagnostics.length - 1];

  if (idx === -1) {
    return (
      <>
        <TopBar title="Итоговая диагностика" onBack={() => go('program')} />
        <h1>Что ты действительно знаешь</h1>
        <p className="dim">
          {items.length} заданий по всему месяцу: {items.filter((i) => i.kind === 'choice').length} вопросов и {items.filter((i) => i.kind === 'problem').length} задачи с числовым ответом. Без подсказок
          и без наставника. Цель — честно увидеть, что закрепилось, а что нужно повторить. Это не тест IQ и не оценка способностей.
        </p>
        {last && (
          <div className="banner">
            Прошлый результат: {last.score} из {last.total}. Повторная попытка покажет, что изменилось.
          </div>
        )}
        <button className="btn primary block" onClick={() => setIdx(0)} disabled={!items.length}>
          Начать
        </button>
      </>
    );
  }

  if (idx >= items.length) {
    const score = results.filter((r) => r.correct).length;
    const weak = [...new Set(results.filter((r) => !r.correct).map((r) => r.topicId))];
    return (
      <>
        <TopBar title="Итоги" onBack={() => go('program')} />
        <h1>
          {score} из {results.length}
        </h1>
        <p className="dim">{score / results.length >= 0.8 ? 'Фундамент заложен. Дальше — углубление и перенос в свои проекты.' : 'Есть темы, которые стоит повторить. Это нормально: повторение через время — главный способ закрепить знания.'}</p>
        {weak.length > 0 && <h2>Повторить</h2>}
        {weak.map((id) => (
          <button key={id} className="card tap" onClick={() => go(`topic/${id}`)}>
            {TOPIC_BY_ID[id]?.title ?? id}
          </button>
        ))}
        <button className="btn primary block" style={{ marginTop: 12 }} onClick={() => go('program')}>
          К программе
        </button>
      </>
    );
  }

  const item = items[idx];
  const next = (correct: boolean) => {
    const r = [...results, { topicId: item.topicId, correct }];
    setResults(r);
    if (idx + 1 >= items.length)
      update((m) => {
        recordDiagnostic(m, r);
        completePlanDay(m, dayId);
      });
    setIdx(idx + 1);
  };

  return (
    <>
      <TopBar title={`Задание ${idx + 1} из ${items.length}`} onBack={() => go('program')} />
      <div className="progress" style={{ marginBottom: 16 }}>
        <i style={{ width: `${(idx / items.length) * 100}%` }} />
      </div>
      <div className="small faint">Тема: {item.lessonTitle}</div>
      {item.kind === 'choice' ? (
        <div className="lesson-block" key={idx}>
          <ChoiceQuestionView q={item.question} answered={answers[idx]} onAnswer={(c) => setAnswers((a) => ({ ...a, [idx]: c }))} />
          {answers[idx] !== undefined && (
            <button className="btn primary block" style={{ marginTop: 12 }} onClick={() => next(answers[idx] === item.question.correct)}>
              Дальше
            </button>
          )}
        </div>
      ) : (
        <DiagProblem key={idx} item={item} onDone={next} />
      )}
    </>
  );
}

function DiagProblem({ item, onDone }: { item: Extract<DiagnosticItem, { kind: 'problem' }>; onDone: (correct: boolean) => void }) {
  const [res, setRes] = useState<boolean | null>(null);
  const p = item.problem;
  return (
    <>
      <ProblemView title={p.title} prompt={p.prompt} answer={p.answer} tolerance={p.tolerance} unit={p.unit} hints={[]} solution={p.solution} onResult={(c) => setRes(c)} />
      {res !== null && (
        <button className="btn primary block" onClick={() => onDone(res)}>
          Дальше
        </button>
      )}
    </>
  );
}
