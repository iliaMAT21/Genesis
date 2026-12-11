import { useEffect, useMemo, useRef, useState } from 'react';
import { LESSON_BY_ID } from '../../content/lessons';
import { MODE_INFO, CONTENT_STATUS_LABEL, type ChoiceQuestion, type LessonMode } from '../../core/types';
import { useMemory } from '../../ui/MemoryContext';
import { TopBar } from '../../ui/components';
import { useScreenInfo } from '../../ui/screenContext';
import { describeBlock, describeQuizQuestion, describeChoice, type ScreenInfo } from '../../core/ai/screen';
import { go } from '../../ui/router';
import { BlockView, ChoiceQuestionView } from './BlockView';
import { recordQuiz, recordAnswer, recordProblem, recordChallenge, saveLessonPosition, type QuizOutcome } from '../../core/learning/engine';
import { QuizResult } from './QuizResult';
import { whyForLesson, PATH_STAGES } from '../../content/path';
import { arrangeBlocks } from '../../core/learner/strategy';
import { startSession, recordBlockTime, finishSession, recordPeek } from '../../core/learner/sessions';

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
  const [attempt, setAttempt] = useState(0);
  // Время урока по умолчанию — из профиля: без лишнего выбора на входе. Сменить можно на первом шаге.
  const [choosing, setChoosing] = useState(false);

  const effectiveMode: LessonMode | undefined = choosing ? undefined : (mode ?? (unfinished?.mode as LessonMode | undefined) ?? memory.profile.preferredMode);
  const pos = useMemo(() => (isReview ? undefined : whyForLesson(memory.plan, lessonId)), [memory.plan, lessonId, isReview]);
  // Подача под человека: порядок блоков и доля практики — из подстройки (темы и проверки те же).
  const strategy = memory.learner.strategy;
  const blocks = useMemo(() => (lesson && effectiveMode ? arrangeBlocks(lesson.blocks, effectiveMode, strategy) : []), [lesson, effectiveMode, strategy]);

  // Наблюдение: сколько времени на каждом блоке и дошёл ли до конца (для портрета «Как я учусь»).
  const sessionRef = useRef<string | null>(null);
  const blockStart = useRef(Date.now());
  useEffect(() => {
    if (!lesson || !effectiveMode || isReview || sessionRef.current) return;
    sessionRef.current = update((m) => startSession(m, lesson.id, effectiveMode));
    blockStart.current = Date.now();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lesson?.id, effectiveMode, isReview]);
  const noteBlockTime = () => {
    const b = blocks[step];
    const id = sessionRef.current;
    if (b && id) update((m) => recordBlockTime(m, id, b.type, Date.now() - blockStart.current));
    blockStart.current = Date.now();
  };
  const quiz = useMemo(() => (lesson && effectiveMode ? pickQuiz(lesson.quiz, isReview ? 3 : MODE_INFO[effectiveMode].quizSize, !!isReview || attempt > 0) : []), [lesson, effectiveMode, isReview, attempt]);

  // Наставник видит текущий шаг урока: текст блока, вопрос, ответ ученика (правильный ответ — только после попытки).
  const screenInfo = useMemo((): ScreenInfo | null => {
    if (!lesson || !effectiveMode) return lesson ? { where: `Урок «${lesson.title}» · выбор времени урока`, lessonId: lesson.id, topicId: lesson.topicId } : null;
    const base = { lessonId: lesson.id, topicId: lesson.topicId };
    if (phase === 'blocks' && blocks[step]) {
      const b = blocks[step];
      return { ...base, where: `Урок «${lesson.title}» · шаг ${step + 1} из ${blocks.length}`, ...describeBlock(b, { chosen: b.type === 'check' ? checks[b.question.id] : undefined, solved: !!savedBlocks[step] }) };
    }
    if (phase === 'quiz' && quiz[quizIdx]) return { ...base, where: `Урок «${lesson.title}» · итоговая проверка, вопрос ${quizIdx + 1} из ${quiz.length}`, ...describeQuizQuestion(quiz[quizIdx]) };
    if (phase === 'result' && outcome)
      return {
        ...base,
        where: `Урок «${lesson.title}» · результат проверки`,
        content: `Результат: ${outcome.correct} из ${outcome.total}.${outcome.wrong.length ? '\nОшибки:\n' + outcome.wrong.map((w) => `${w.question.prompt} — ${describeChoice(w.question, w.chosen)}`).join('\n') : ''}`,
        suggestions: outcome.wrong.length ? ['Разбери мою ошибку', 'Объясни главную идею по-другому'] : ['Что изучить дальше?', 'Где это применить на практике?'],
      };
    return { ...base, where: `Урок «${lesson.title}»` };
  }, [lesson, effectiveMode, phase, blocks, step, checks, savedBlocks, quiz, quizIdx, outcome]);
  useScreenInfo(screenInfo, JSON.stringify(screenInfo));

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
    noteBlockTime();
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
    const sid = sessionRef.current;
    if (sid) update((m) => finishSession(m, sid, { correct: result.correct, total: result.total }));
    setOutcome(result);
    setPhase('result');
    window.scrollTo({ top: 0 });
  };

  const blockIsGate = block && block.type === 'check' && checks[block.question.id] === undefined;

  return (
    <>
      <TopBar
        title={lesson.title}
        onBack={() => go('today')}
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
          historyOpen={strategy?.history === 'open'}
          onPeek={(what) => {
            const sid = sessionRef.current;
            if (sid) update((m) => recordPeek(m, sid, what));
          }}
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
          onChallenge={(predicted) => {
            if (block.type !== 'challenge') return;
            const p = block.predict;
            update((m) =>
              recordChallenge(m, {
                topicId: lesson.topicId,
                challengeId: block.id,
                widget: block.widget,
                predicted,
                correct: p?.correct,
                misconception: predicted !== undefined ? p?.options[predicted]?.misconception : undefined,
              }),
            );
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

    </>
  );
}
