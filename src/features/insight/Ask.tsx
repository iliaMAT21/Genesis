import { useMemo, useState } from 'react';
import { useMemory } from '../../ui/MemoryContext';
import { TopBar } from '../../ui/components';
import { go } from '../../ui/router';
import { searchTopics, routeTo } from '../../core/insight/search';
import { searchLessons } from '../../core/ai/tutor';
import { recordQuestion } from '../../core/learning/engine';
import { TOPIC_BY_ID, DISCIPLINE_BY_ID } from '../../content/disciplines';
import { masteryState, MASTERY_LABEL } from '../../core/learning/mastery';

/** «Мой вопрос»: локальный поиск по темам и урокам, маршрут к ответу, сохранение вопросов без ответа. Работает без ИИ. */
export function Ask() {
  const { memory, update, toast } = useMemory();
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const hits = useMemo(() => (query ? searchTopics(query) : []), [query]);
  const snippets = useMemo(() => (query ? searchLessons(query, 2) : []), [query]);
  const open = memory.questions.filter((q) => q.status === 'open');
  const now = new Date();

  const save = (topicId?: string) => {
    const r = update((m) => recordQuestion(m, query, topicId));
    if (r.redacted.length) toast(`Скрыто перед сохранением: ${r.redacted.join(', ')}`);
    toast('Вопрос сохранён. Он появится в «Моих вопросах» и в недельном отчёте.');
    setText('');
    setQuery('');
  };

  return (
    <>
      <TopBar title="Мой вопрос" />
      <h1>Что тебе интересно?</h1>
      <p className="dim small">Поиск идёт по темам и урокам на устройстве, без ИИ. Если ответа нет — вопрос сохранится, и к нему можно вернуться.</p>
      <textarea style={{ minHeight: 70 }} value={text} onChange={(e) => setText(e.target.value)} placeholder="Например: почему спутник не падает?" aria-label="Вопрос" />
      <button className="btn primary block" style={{ marginTop: 8 }} disabled={text.trim().length < 3} onClick={() => setQuery(text.trim())}>
        Найти
      </button>

      {query && (
        <>
          {snippets.length > 0 && <h2>Нашлось в уроках</h2>}
          {snippets.map((s, i) => (
            <button key={i} className="card tap" onClick={() => go(`lesson/${s.lesson.id}`)}>
              <div className="small faint">
                {s.lesson.title} · {s.label}
              </div>
              <div className="small" style={{ marginTop: 4 }}>
                {s.text.length > 220 ? s.text.slice(0, 220) + '…' : s.text}
              </div>
            </button>
          ))}

          {hits.length > 0 && <h2>Темы и маршрут</h2>}
          {hits.map((h) => {
            const route = routeTo(memory, h.topic.id, now);
            return (
              <div key={h.topic.id} className="card">
                <button className="row between" style={{ width: '100%', background: 'none', border: 'none', padding: 0, textAlign: 'left' }} onClick={() => go(`topic/${h.topic.id}`)}>
                  <div>
                    <div className="small" style={{ color: DISCIPLINE_BY_ID[h.topic.discipline]?.color }}>
                      {DISCIPLINE_BY_ID[h.topic.discipline]?.title}
                    </div>
                    <div style={{ fontWeight: 600 }}>{h.topic.title}</div>
                  </div>
                  <span className="small faint">{h.hasLesson ? 'есть урок' : 'без урока'}</span>
                </button>
                {route.length > 1 && (
                  <div className="small dim" style={{ marginTop: 8 }}>
                    Путь: {route.map((id) => TOPIC_BY_ID[id]?.title ?? id).join(' → ')}
                  </div>
                )}
                {route.length > 1 && <div className="small faint">Сначала: {MASTERY_LABEL[masteryState(memory.progress[route[0]], now)].toLowerCase()} — «{TOPIC_BY_ID[route[0]]?.title}»</div>}
              </div>
            );
          })}

          {!hits.length && !snippets.length && <div className="banner">Ничего не нашлось в материалах GENESIS. Это честный ответ: в офлайн-режиме я не придумываю.</div>}

          <button className="btn block" style={{ marginTop: 12 }} onClick={() => save(hits[0]?.topic.id)}>
            Сохранить вопрос{hits.length || snippets.length ? '' : ' без ответа'}
          </button>
        </>
      )}

      {open.length > 0 && (
        <>
          <h2>Вопросы без ответа</h2>
          {[...open].reverse().slice(0, 10).map((q) => (
            <div key={q.id} className="card row between">
              <div className="small" style={{ flex: 1 }}>
                {q.text}
              </div>
              <button className="btn small ghost" onClick={() => update((m) => void (m.questions.find((x) => x.id === q.id)!.status = 'explored'))} aria-label="Отметить исследованным">
                ✓
              </button>
            </div>
          ))}
        </>
      )}
    </>
  );
}
