import { openMentor, useScreenInfo } from '../../ui/screenContext';
import { useState } from 'react';
import { useMemory } from '../../ui/MemoryContext';
import { TOPIC_BY_ID, DISCIPLINE_BY_ID } from '../../content/disciplines';
import { missionKey, recordAnswer } from '../../core/learning/engine';
import { TopBar } from '../../ui/components';
import { go } from '../../ui/router';

/** Исследовательская миссия: тема без полного урока. Результат сохраняется как практика. */
export function Mission({ topicId }: { topicId: string }) {
  const { memory, update, toast } = useMemory();
  const t = TOPIC_BY_ID[topicId];
  const day = memory.plan.find((d) => d.topicIds[0] === topicId && d.mission);
  const prev = memory.answers.filter((a) => a.lessonId === missionKey(topicId));
  const [text, setText] = useState('');
  useScreenInfo(
    t && day ? { where: `День ${day.day}: миссия «${day.title}»`, topicId, content: `Тема: ${t.title}. Миссия: ${day.mission ?? ''}`, suggestions: ['С чего начать исследование?', 'Зачем эта миссия?'] } : null,
    `${topicId}-${day?.id}`,
  );

  if (!t || !day) {
    return (
      <>
        <TopBar title="Миссия" />
        <p className="dim">Миссия не найдена.</p>
      </>
    );
  }
  const d = DISCIPLINE_BY_ID[t.discipline];

  return (
    <>
      <TopBar title={`День ${day.day}`} onBack={() => go('program')} />
      <div className="eyebrow" style={{ color: d.color }}>
        Исследовательская миссия · {d.title}
      </div>
      <h1>{day.title}</h1>
      <p className="dim">{t.summary}</p>
      <div className="card glow">
        <p style={{ margin: 0 }}>{day.mission}</p>
      </div>
      <p className="small faint">
        Как исследовать: 1) запиши, что думаешь сейчас (гипотеза); 2) найди ответ — в источниках, у наставника или в эксперименте; 3) отметь, что оказалось фактом, а что — предположением.
      </p>
      <button
        className="btn block"
        onClick={() => {
          openMentor({ intent: 'explore-question', question: `Миссия «${day.title}»: ${day.mission} Помоги мне исследовать это, задавая вопросы по одному.` });
        }}
      >
        ✧ Исследовать с наставником
      </button>
      <h2>Мои выводы</h2>
      {prev.map((a) => (
        <div key={a.id} className="card small" style={{ whiteSpace: 'pre-wrap' }}>
          {a.text}
        </div>
      ))}
      <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Что я выяснил? Что факт, что гипотеза? Что осталось непонятным?" />
      <button
        className="btn primary block"
        style={{ marginTop: 10 }}
        disabled={text.trim().length < 20}
        onClick={() => {
          const res = update((m) => recordAnswer(m, { lessonId: missionKey(topicId), kind: 'task', prompt: day.mission ?? '', text }));
          if (res.redacted.length) toast(`Скрыто перед сохранением: ${res.redacted.join(', ')}`);
          setText('');
          toast('Миссия выполнена и сохранена в память.');
          go('program');
        }}
      >
        Сохранить и завершить миссию
      </button>
    </>
  );
}
