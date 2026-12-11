import { useState } from 'react';
import type { ChoiceQuestion, LessonBlock } from '../../core/types';
import { EIGHT_QUESTIONS, type EightKey } from '../../core/types';
import { ClaimTag } from '../../ui/components';
import { TOPIC_BY_ID } from '../../content/disciplines';
import { WIDGETS } from '../lab/widgets';
import { go } from '../../ui/router';
import { ProblemView } from './ProblemView';
import { ChallengeView } from './ChallengeView';

export function ChoiceQuestionView({ q, onAnswer, answered }: { q: ChoiceQuestion; onAnswer: (chosen: number) => void; answered?: number }) {
  return (
    <div>
      <h3 style={{ fontSize: 'calc(18px * var(--read, 1))', lineHeight: 1.35 }}>{q.prompt}</h3>
      {q.options.map((o, i) => {
        const cls = answered === undefined ? '' : i === q.correct ? 'correct' : i === answered ? 'wrong' : 'muted';
        return (
          <div key={i}>
            <button className={`option ${cls}`} disabled={answered !== undefined} onClick={() => onAnswer(i)}>
              {o.text}
            </button>
            {answered !== undefined && (i === answered || (i === q.correct && answered !== q.correct)) && (
              <div className={`feedback ${i === q.correct ? 'good' : 'bad'}`}>
                {i === q.correct ? '✓ ' : '✗ '}
                {o.feedback}
                {i === answered && o.misconception && (
                  <div className="faint small" style={{ marginTop: 6 }}>
                    Ловушка мышления: {o.misconception}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

interface Props {
  block: LessonBlock;
  /** Ответ на встроенную проверку. */
  onCheck?: (questionId: string, chosen: number) => void;
  checkAnswer?: number;
  onExplain?: (text: string, covered: number, total: number) => void;
  onTask?: (text: string) => void;
  /** История «кто и когда» открыта сразу (подстройка под человека). */
  historyOpen?: boolean;
  /** Человек открыл необязательное: history — история, more — доп. вопросы «Суть темы». */
  onPeek?: (what: 'history' | 'more') => void;
  onProblem?: (problemId: string, correct: boolean, hintsUsed: number) => void;
  /** «Сделай сам»: цель достигнута (predicted — индекс догадки, если она была). */
  onChallenge?: (predicted?: number) => void;
  saved?: boolean;
}

export function BlockView({ block, onCheck, checkAnswer, onExplain, onTask, onProblem, onChallenge, saved, historyOpen, onPeek }: Props) {
  const [text, setText] = useState('');
  const [covered, setCovered] = useState<boolean[]>([]);
  const [compare, setCompare] = useState(false);

  switch (block.type) {
    case 'hook':
      return (
        <div className="lesson-block">
          <div className="eyebrow">Загадка</div>
          <div className="hook-title">{block.title}</div>
          <p style={{ fontSize: 17.5 }}>{block.text}</p>
        </div>
      );
    case 'eight':
      return (
        <div className="lesson-block">
          <div className="eyebrow">Суть темы</div>
          <h2 style={{ marginTop: 6 }}>Сначала — зачем</h2>
          {/* Главное открыто сразу; остальное — по нажатию, чтобы не было стены текста. */}
          {(['what', 'why'] as EightKey[])
            .filter((k) => block.answers[k])
            .map((k) => (
              <div key={k} style={{ marginBottom: 12 }}>
                <div className="small faint">{EIGHT_QUESTIONS[k]}</div>
                <p style={{ margin: '4px 0 0' }}>{block.answers[k]}</p>
              </div>
            ))}
          <div className="eight">
            {(['how', 'where', 'me', 'opens'] as EightKey[])
              .filter((k) => block.answers[k])
              .map((k) => (
                <details key={k} onToggle={(e) => (e.currentTarget as HTMLDetailsElement).open && onPeek?.('more')}>
                  <summary>{EIGHT_QUESTIONS[k]}</summary>
                  <p>{block.answers[k]}</p>
                </details>
              ))}
          </div>
          {(block.answers.who || block.answers.when) && (
            <details className="history" open={historyOpen} onToggle={(e) => (e.currentTarget as HTMLDetailsElement).open && !historyOpen && onPeek?.('history')}>
              <summary>📜 История: кто и когда</summary>
              <p className="faint" style={{ marginTop: 0 }}>
                Если интересно. Можно пропустить — урок от этого не пострадает.
              </p>
              {block.answers.who && <p>{block.answers.who}</p>}
              {block.answers.when && <p>{block.answers.when}</p>}
            </details>
          )}
        </div>
      );
    case 'text':
      return (
        <div className="lesson-block">
          {block.title && <h2 style={{ marginTop: 0 }}>{block.title}</h2>}
          {block.paragraphs.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </div>
      );
    case 'claim':
      return (
        <div className="lesson-block card">
          <ClaimTag kind={block.kind} />
          <p style={{ marginTop: 12, marginBottom: 0 }}>{block.text}</p>
        </div>
      );
    case 'analogy':
      return (
        <div className="lesson-block">
          <div className="eyebrow">Аналогия</div>
          <p className="analogy" style={{ marginTop: 10, fontSize: 17 }}>
            {block.text}
          </p>
        </div>
      );
    case 'widget': {
      const W = WIDGETS[block.widget];
      return (
        <div className="lesson-block">
          <div className="eyebrow">Эксперимент</div>
          <p className="dim" style={{ marginTop: 8 }}>
            {block.caption}
          </p>
          {W ? <W.Component /> : null}
        </div>
      );
    }
    case 'challenge':
      return <ChallengeView block={block} onDone={onChallenge} />;
    case 'check':
      return (
        <div className="lesson-block">
          <div className="eyebrow">Проверь себя</div>
          <div style={{ marginTop: 10 }}>
            <ChoiceQuestionView q={block.question} answered={checkAnswer} onAnswer={(c) => onCheck?.(block.question.id, c)} />
          </div>
        </div>
      );
    case 'explain':
      return (
        <div className="lesson-block">
          <div className="eyebrow">Объясни своими словами</div>
          <h3 style={{ marginTop: 10, fontSize: 18, lineHeight: 1.35 }}>{block.prompt}</h3>
          <p className="faint small">Объяснение — самый сильный способ понять. Без него тема не считается освоенной.</p>
          {saved ? (
            <>
              <div className="feedback good">Сохранено в память. Позже ты сможешь сравнить, как изменилось твоё понимание.</div>
              {block.reference && (
                <div className="card" style={{ marginTop: 10 }}>
                  <div className="small faint">Эталонное объяснение — сравни со своим</div>
                  <p style={{ margin: '6px 0 0' }}>{block.reference}</p>
                </div>
              )}
            </>
          ) : (
            <>
              <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Пиши как другу, простыми словами…" aria-label="Твоё объяснение" />
              {!compare && (
                <button className="btn block" style={{ marginTop: 10 }} disabled={text.trim().length < 15} onClick={() => setCompare(true)}>
                  {text.trim().length < 15 ? 'Сначала напиши хотя бы пару фраз' : 'Сравнить с ключевыми идеями'}
                </button>
              )}
              {compare && (
                <>
                  <div className="card" style={{ marginTop: 10 }}>
                    <div className="small dim" style={{ marginBottom: 4 }}>
                      Честно отметь, что из этого есть в твоём объяснении. Можно дописать текст выше, прежде чем сохранять.
                    </div>
                    {block.keyIdeas.map((idea, i) => (
                      <label className="check" key={i}>
                        <input type="checkbox" checked={!!covered[i]} onChange={(e) => setCovered((c) => Object.assign([...c], { [i]: e.target.checked }))} />
                        <span>{idea}</span>
                      </label>
                    ))}
                  </div>
                  <button className="btn block" disabled={text.trim().length < 15} onClick={() => onExplain?.(text, covered.filter(Boolean).length, block.keyIdeas.length)}>
                    Сохранить объяснение
                  </button>
                </>
              )}
            </>
          )}
        </div>
      );
    case 'task':
      return (
        <div className="lesson-block">
          <div className="eyebrow">Практика</div>
          <h2 style={{ marginTop: 6 }}>{block.title}</h2>
          <p>{block.prompt}</p>
          {block.hint && (
            <details className="card">
              <summary className="dim small">Подсказка</summary>
              <p className="small" style={{ marginTop: 8 }}>
                {block.hint}
              </p>
            </details>
          )}
          {saved ? (
            <div className="feedback good">Результат сохранён.</div>
          ) : (
            <>
              <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Мой результат (можно вернуться позже)…" aria-label="Результат задания" />
              <button className="btn block" style={{ marginTop: 8 }} disabled={text.trim().length < 10} onClick={() => onTask?.(text)}>
                Сохранить результат
              </button>
            </>
          )}
        </div>
      );
    case 'problem':
      return (
        <ProblemView
          title={block.title}
          prompt={block.prompt}
          answer={block.answer}
          tolerance={block.tolerance}
          unit={block.unit}
          hints={block.hints}
          solution={block.solution}
          done={saved}
          onResult={(correct, hints) => onProblem?.(block.id, correct, hints)}
        />
      );
    case 'interpretations':
      return (
        <div className="lesson-block">
          <div className="eyebrow">Несколько интерпретаций</div>
          <h2 style={{ marginTop: 6 }}>{block.question}</h2>
          {block.views.map((v, i) => (
            <div className="card" key={i}>
              <h3>{v.name}</h3>
              <p className="dim" style={{ margin: 0 }}>
                {v.text}
              </p>
            </div>
          ))}
        </div>
      );
    case 'connections':
      return (
        <div className="lesson-block">
          <div className="eyebrow">Связи во Вселенной знаний</div>
          <h2 style={{ marginTop: 6 }}>Куда ведёт эта тема</h2>
          {block.links.map((l) => (
            <button key={l.topicId} className="card tap" onClick={() => go(`topic/${l.topicId}`)}>
              <div style={{ fontWeight: 600 }}>{TOPIC_BY_ID[l.topicId]?.title ?? l.topicId}</div>
              <div className="small dim">{l.why}</div>
            </button>
          ))}
        </div>
      );
  }
}
