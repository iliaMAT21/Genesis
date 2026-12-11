import { useMemo, useState } from 'react';
import { LESSON_BY_ID } from '../../content/lessons';
import { MODE_INFO, CONTENT_STATUS_LABEL, type ChoiceQuestion, type LessonMode } from '../../core/types';
import { useMemory } from '../../ui/MemoryContext';
import { TopBar, Sheet } from '../../ui/components';
import { go } from '../../ui/router';
import { BlockView, ChoiceQuestionView } from './BlockView';
import { recordQuiz, recordAnswer, recordQuestion, recordProblem, saveLessonPosition, type QuizOutcome } from '../../core/learning/engine';
import { QuizResult } from './QuizResult';
import { whyForLesson, PATH_STAGES } from '../../content/path';

interface Props {
  lessonId: string;
  mode?: LessonMode;
  isReview?: boolean;
}

/** Выбор вопросов для итоговой проверки: при повторении — перемешиваем, чтобы не запоминать порядок. */
export function pickQuiz(all: ChoiceQuestion[], size: number, shuffle: boolean): ChoiceQuestion[] {
  const list = shuffle ? [...all].sort(() => Math.random() - 0.5) : all;
  return list.slice(0, Math.min(size, list.length));
}

export function LessonPlayer({ lessonId, mode: modeProp, isReview }: Props) {
  const lesson = LESSON_BY_ID[lessonId];
  const { memory, update, toast } = useMemory();
  const unfinished = memory.unfinished[lessonId];
  const [mode, setMode] = useState<LessonMode | undefined>(isReview ? 'quick' : modeProp);
  const [step, setStep] = useState(() => (!isReview && unfinished && (!modeProp || modeProp === unfinished.mode) ? unfinished.blockIndex : 0));
  const [phase, setPhase] = useState<'blocks' | 'quiz' | 'result'>(isReview ? 'quiz' : 'blocks');
  const [checks, setChecks] = useState<Record<string, number>>({});
  const [savedBlocks, setSavedBlocks] = useState<Record<number, boolean>>({});
  const [quizIdx, setQuizIdx] = useState(0);
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});
  const [outcome, setOutcome] = useState<QuizOutcome | null>(null);
  const [askOpen, setAskOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [attempt, setAttempt] = useState(0);
  // Время урока по умолчанию — из профиля: без лишнего выбора на входе. Сменить можно на первом шаге.
  const [choosing, setChoosing] = useState(false);

  const effectiveMode: LessonMode | undefined = choosing ? undefined : (mode ?? (unfinished?.mode as LessonMode | undefined) ?? memory.profile.preferredMode);
  const pos = useMemo(() => (isReview ? undefined : whyForLesson(memory.plan, lessonId)), [memory.plan, lessonId, isReview]);
  const blocks = useMemo(() => (lesson && effectiveMode ? lesson.blocks.filter((b) => MODE_INFO[effectiveMode].levels.includes(b.level)) : []), [lesson, effectiveMode]);
  const quiz = useMemo(() => (lesson && effectiveMode ? pickQuiz(lesson.quiz, isReview ? 3 : MODE_INFO[effectiveMode].quizSize, !!isReview || attempt > 0) : []), [lesson, effectiveMode, isReview, attempt]);

  if (!lesson) {
    return (
      <>
        <TopBar title="Урок не найден" />
        <p className="dim">Такого урока нет. Возможно, ссылка устарела.</p>
      </>
    );
  }

  /* ── Выбор режима ── */
  if (!effectiveMode) {
    return (
      <>
        <TopBar title={lesson.title} />
        <div style={{ fontSize: 44, marginTop: 8 }}>{lesson.glyph}</div>
        <h1>{lesson.title}</h1>
        <p className="dim">{lesson.subtitle}</p>
        <span className={`status-badge ${lesson.status === 'verified' ? 'verified' : lesson.status === 'needs-fix' ? 'needs-fix' : ''}`}>
          {CONTENT_STATUS_LABEL[lesson.status ?? 'unverified']}
          {lesson.contentVersion ? ` · версия ${lesson.contentVersion}` : ''}
        </span>
        {unfinished && (
          <button
            className="card tap glow"
            onClick={() => {
              setChoosing(false);
              setMode(unfinished.mode);
            }}
          >
            <div style={{ fontWeight: 600 }}>▶ Продолжить с места остановки</div>
            <div className="small dim">{MODE_INFO[unfinished.mode].title}</div>
          </button>
        )}
        <h2>Сколько у тебя времени?</h2>
        <div className="stack">
          {(Object.keys(MODE_INFO) as LessonMode[]).map((m) => (
            <button
              key={m}
              className="card tap"
              onClick={() => {
                setStep(0);
                setChoosing(false);
                setMode(m);
              }}
            >
              <div className="row between">
                <div>
                  <div style={{ fontWeight: 600 }}>{MODE_INFO[m].title}</div>
                  <div className="small dim">
                    {m === 'quick' && 'Суть, одна проверка, объяснение своими словами'}
                    {m === 'break' && 'Суть + теория + эксперимент'}
                    {m === 'standard' && 'Полный урок с практикой и итоговой проверкой'}
                    {m === 'deep' && 'Всё + интерпретации, история, полный тест'}
                  </div>
                </div>
                <span className="tag">{MODE_INFO[m].minutes} мин</span>
              </div>
            </button>
          ))}
        </div>
      </>
    );
  }

  const total = blocks.length + quiz.length;
  const progress = phase === 'blocks' ? step / total : phase === 'quiz' ? (blocks.length + quizIdx) / total : 1;
  const block = blocks[step];

  const goNext = () => {
    if (step + 1 < blocks.length) {
      setStep(step + 1);
      update((m) => saveLessonPosition(m, lesson.id, effectiveMode, step + 1));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      setPhase('quiz');
      setQuizIdx(0);
      window.scrollTo({ top: 0 });
    }
  };

  const finishQuiz = (answers: Record<string, number>) => {
    const result = update((m) =>
      recordQuiz(
        m,
        lesson.id,
        effectiveMode,
        quiz.map((q) => ({ questionId: q.id, chosen: answers[q.id] })),
        new Date(),
        { isReview },
      ),
    );
    setOutcome(result);
    setPhase('result');
    window.scrollTo({ top: 0 });
  };

  const saveQuestion = () => {
    const res = update((m) => recordQuestion(m, question, lesson.topicId));
    if (res.redacted.length) toast(`Скрыто перед сохранением: ${res.redacted.join(', ')}`);
    setAskOpen(false);
    return res.question;
  };

  const blockIsGate = block && block.type === 'check' && checks[block.question.id] === undefined;

  return (
    <>
      <TopBar
        title={lesson.title}
        onBack={() => go('today')}
        right={
          <button className="icon-btn" aria-label="Задать вопрос" onClick={() => setAskOpen(true)}>
            ?
          </button>
        }
      />
      <div className="progress" style={{ marginBottom: 20 }}>
        <i style={{ width: `${progress * 100}%` }} />
      </div>
      {phase !== 'result' && (
        <div className="step-meta">
          <span>{phase === 'blocks' ? `Шаг ${step + 1} из ${blocks.length}` : `Проверка: вопрос ${quizIdx + 1} из ${quiz.length}`}</span>
          {phase === 'blocks' && step === 0 && !isReview ? (
            <button className="lesson-time" onClick={() => setChoosing(true)} aria-label="Сменить время урока">
              ⏱ {MODE_INFO[effectiveMode].minutes} мин · сменить
            </button>
          ) : (
            <span>≈ {Math.max(1, Math.round(MODE_INFO[effectiveMode].minutes * (1 - progress)))} мин осталось</span>
          )}
        </div>
      )}

      {phase === 'blocks' && step === 0 && pos?.why && (
        <div className="why-line">
          <b style={{ color: 'var(--text)' }}>
            Этап {pos.stageNumber} из {PATH_STAGES.length} · {pos.stage.title}.
          </b>{' '}
          {pos.why}
        </div>
      )}

      {phase === 'blocks' && block && (
        <BlockView
          key={step}
          block={block}
          checkAnswer={block.type === 'check' ? checks[block.question.id] : undefined}
          onCheck={(id, c) => {
            setChecks((x) => ({ ...x, [id]: c }));
            // Встроенная проверка тоже — доказательство; записываем её как мини-попытку не будем (чтобы не смешивать с итоговым тестом), но тема помечается начатой.
            update((m) => saveLessonPosition(m, lesson.id, effectiveMode, step));
          }}
          saved={savedBlocks[step]}
          onExplain={(text, covered, totalIdeas) => {
            const res = update((m) =>
              recordAnswer(m, {
                lessonId: lesson.id,
                kind: 'explanation',
                prompt: block.type === 'explain' ? block.prompt : '',
                text,
                keyIdeasCovered: covered,
                keyIdeasTotal: totalIdeas,
              }),
            );
            if (res.redacted.length) toast(`Скрыто перед сохранением: ${res.redacted.join(', ')}`);
            if (covered < Math.ceil(totalIdeas / 2)) toast('Сохранено. Попробуй позже раскрыть больше ключевых идей — тогда объяснение засчитается.');
            setSavedBlocks((s) => ({ ...s, [step]: true }));
          }}
          onProblem={(id, correct, hints) => {
            update((m) => recordProblem(m, lesson.topicId, id, correct, hints));
            setSavedBlocks((s) => ({ ...s, [step]: true }));
          }}
          onTask={(text) => {
            const res = update((m) =>
              recordAnswer(m, {
                lessonId: lesson.id,
                kind: 'task',
                prompt: block.type === 'task' ? block.prompt : '',
                text,
              }),
            );
            if (res.redacted.length) toast(`Скрыто перед сохранением: ${res.redacted.join(', ')}`);
            setSavedBlocks((s) => ({ ...s, [step]: true }));
          }}
        />
      )}

      {phase === 'quiz' && quiz[quizIdx] && (
        <div className="lesson-block" key={quiz[quizIdx].id}>
          <div className="eyebrow">
            {isReview ? 'Отложенная проверка' : 'Итоговая проверка'} · {quizIdx + 1} из {quiz.length}
          </div>
          <div style={{ marginTop: 12 }}>
            <ChoiceQuestionView q={quiz[quizIdx]} answered={quizAnswers[quiz[quizIdx].id]} onAnswer={(c) => setQuizAnswers((a) => ({ ...a, [quiz[quizIdx].id]: c }))} />
          </div>
        </div>
      )}

      {phase === 'result' && outcome && (
        <QuizResult
          lesson={lesson}
          outcome={outcome}
          onRetry={() => {
            setAttempt((a) => a + 1);
            setQuizAnswers({});
            setQuizIdx(0);
            setPhase('quiz');
          }}
        />
      )}

      {phase !== 'result' && (
        <div className="bottom-bar">
          <div className="bottom-bar-inner">
            {phase === 'blocks' && step > 0 && (
              <button className="btn" onClick={() => setStep(step - 1)} aria-label="Предыдущий шаг">
                ‹
              </button>
            )}
            {phase === 'blocks' && (
              <button className="btn primary block" onClick={goNext} disabled={!!blockIsGate}>
                {blockIsGate ? 'Выбери ответ' : step + 1 < blocks.length ? 'Дальше' : 'К проверке понимания'}
              </button>
            )}
            {phase === 'quiz' && (
              <button
                className="btn primary block"
                disabled={quizAnswers[quiz[quizIdx]?.id] === undefined}
                onClick={() => {
                  if (quizIdx + 1 < quiz.length) {
                    setQuizIdx(quizIdx + 1);
                    window.scrollTo({ top: 0 });
                  } else finishQuiz(quizAnswers);
                }}
              >
                {quizAnswers[quiz[quizIdx]?.id] === undefined ? 'Выбери ответ' : quizIdx + 1 < quiz.length ? 'Следующий вопрос' : 'Узнать результат'}
              </button>
            )}
          </div>
        </div>
      )}

      <Sheet open={askOpen} onClose={() => setAskOpen(false)}>
        <h3>Возник вопрос?</h3>
        <p className="dim small">Любопытство — главный двигатель. Вопрос сохранится в памяти и повлияет на следующие уроки.</p>
        <textarea value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Например: а почему свет вообще имеет скорость?" autoFocus />
        <div className="stack" style={{ marginTop: 10 }}>
          <button
            className="btn primary block"
            disabled={question.trim().length < 3}
            onClick={() => {
              const q = saveQuestion();
              if (q) {
                sessionStorage.setItem(
                  'genesis-detour',
                  JSON.stringify({
                    question: q.text,
                    lessonId: lesson.id,
                    mode: effectiveMode,
                  }),
                );
                go('tutor');
              }
            }}
          >
            Исследовать сейчас с наставником
          </button>
          <button
            className="btn block"
            disabled={question.trim().length < 3}
            onClick={() => {
              saveQuestion();
              setQuestion('');
              toast('Вопрос сохранён. Вернёмся к нему позже.');
            }}
          >
            Сохранить и продолжить урок
          </button>
        </div>
      </Sheet>
    </>
  );
}
