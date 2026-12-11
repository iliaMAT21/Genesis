import { Portrait } from './features/learner/Portrait';
import { Intake } from './features/learner/Intake';
import { useAutoAdapt } from './ui/useAutoAdapt';
import { useMemory } from './ui/MemoryContext';
import { useRoute, go } from './ui/router';
import { Starfield } from './ui/Starfield';
import { MORE, tabOf } from './ui/sections';
import { Onboarding } from './features/onboarding/Onboarding';
import { Today } from './features/today/Today';
import { KnowledgeMap } from './features/map/KnowledgeMap';
import { TopicScreen } from './features/map/TopicScreen';
import { LessonPlayer } from './features/lesson/LessonPlayer';
import { Lab } from './features/lab/Lab';
import { Tutor } from './features/tutor/Tutor';
import { MentorDock } from './features/tutor/MentorDock';
import { Profile } from './features/profile/Profile';
import { Settings } from './features/profile/Settings';
import { Review } from './features/review/Review';
import { Program } from './features/program/Program';
import { PlanDayScreen } from './features/plan/PlanDayScreen';
import { Ask } from './features/insight/Ask';
import { Hypotheses } from './features/insight/Hypotheses';
import { WeeklyReport } from './features/insight/WeeklyReport';
import { MemoryView } from './features/insight/MemoryView';
import { Mission } from './features/program/Mission';
import { Guide } from './features/guide/Guide';
import { useEffect } from 'react';
import { applyTextSize } from './core/personal';
import type { LessonMode } from './core/types';

/** Четыре вкладки: путь, карта, профиль (учёба и память), настройки (служебное). На компьютере дополнительные разделы — в свёрнутом «Ещё». */
const TABS = [
  { id: 'today', label: 'Сегодня', ico: '✦' },
  { id: 'map', label: 'Карта', ico: '◎' },
  { id: 'me', label: 'Профиль', ico: '◈' },
  { id: 'settings', label: 'Настройки', ico: '⚙\uFE0E' },
] as const;

/** Боковое меню для широкого экрана (на телефоне скрыто, там нижние вкладки). */
function Sidebar({ active, section }: { active: string; section: string }) {
  return (
    <nav className="sidebar" aria-label="Меню">
      <button className="wordmark sidebar-brand" onClick={() => go('today')}>
        GENESIS
      </button>
      {TABS.map((t) => (
        <button key={t.id} className={`side-item ${active === t.id ? 'active' : ''}`} onClick={() => go(t.id)} aria-current={active === t.id ? 'page' : undefined}>
          <span className="ico" aria-hidden="true">
            {t.ico}
          </span>
          {t.label}
        </button>
      ))}
      <div className="side-sep" />
      <details className="side-more" open={MORE.some((t) => t.id === section)}>
        <summary className="side-item small">Ещё</summary>
        {MORE.map((t) => (
          <button key={t.id} className={`side-item small ${section === t.id ? 'active' : ''}`} onClick={() => go(t.id)}>
            {t.label}
          </button>
        ))}
      </details>
      <SyncBadge />
      <div className="side-hint">Клавиши в уроке: Enter или → — дальше, ← — назад, 1–4 — вариант ответа</div>
    </nav>
  );
}

function SyncBadge() {
  const { memory, syncing } = useMemory();
  const s = memory.settings.sync;
  const on = s.provider === 'gist' && !!s.token;
  return (
    <button className="side-item small" onClick={() => go('settings')} title="Синхронизация телефона и компьютера">
      {!on ? '⇅ Синхронизация выключена' : syncing ? '⇅ Синхронизирую…' : s.lastError ? '⚠ Ошибка синхронизации' : `⇅ Синхронизировано ${s.lastSyncAt ? new Date(s.lastSyncAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) : ''}`}
    </button>
  );
}

/** Клавиатура на компьютере: Enter/→ — главная кнопка внизу, ← — назад, 1–4 — вариант ответа. */
function useKeyboardNav() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (t && (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      const click = (sel: string) => {
        const b = document.querySelector<HTMLButtonElement>(sel);
        if (b && !b.disabled) {
          e.preventDefault();
          b.click();
        }
      };
      if (e.key === 'ArrowRight' || (e.key === 'Enter' && !(t && t.tagName === 'BUTTON'))) click('.bottom-bar .btn.primary');
      else if (e.key === 'ArrowLeft') click('.bottom-bar [aria-label="Предыдущий шаг"]');
      else if (/^[1-4]$/.test(e.key)) {
        const opts = [...document.querySelectorAll<HTMLButtonElement>('main button.option:not(:disabled)')];
        const b = opts[Number(e.key) - 1];
        if (b && opts.length <= 6) {
          e.preventDefault();
          b.click();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

/** Что наставник знает об экране, если экран сам ничего не сообщил. */
const SECTION_LABEL: Record<string, string> = {
  today: 'Главный экран «Сегодня»',
  map: 'Карта знаний',
  me: 'Профиль',
  settings: 'Настройки',
  lab: 'Лаборатория',
  review: 'Повторение',
  program: 'Весь путь: 30 дней',
  guide: 'Как устроен GENESIS',
  ask: 'Мой вопрос',
  hypotheses: 'Гипотезы',
  report: 'Отчёт за неделю',
  knows: 'Что GENESIS знает обо мне',
  learning: 'Как я учусь: портрет и подстройка подачи',
  intake: 'Знакомство: вопросы о том, как ученику лучше учиться',
};

const MODES: LessonMode[] = ['quick', 'break', 'standard', 'deep'];

export function App() {
  const { memory } = useMemory();
  const route = useRoute();
  const reduce = memory.settings.reduceMotion;
  useEffect(() => applyTextSize(memory.settings.textSize), [memory.settings.textSize]);
  useKeyboardNav();
  useAutoAdapt();

  if (!memory.profile.onboarded) {
    return (
      <div className={`app ${reduce ? 'reduce-motion' : ''}`}>
        <Starfield still={reduce} />
        <Onboarding />
      </div>
    );
  }

  const [section, param] = route.path;
  let screen: React.ReactNode;
  let showTabs = true;

  switch (section) {
    case 'map':
      screen = <KnowledgeMap focus={param} />;
      break;
    case 'topic':
      screen = <TopicScreen topicId={param} />;
      break;
    case 'lesson': {
      const m = route.query.get('mode') as LessonMode | null;
      screen = <LessonPlayer key={`${param}-${m}`} lessonId={param} mode={m && MODES.includes(m) ? m : undefined} isReview={route.query.get('review') === '1'} />;
      showTabs = false;
      break;
    }
    case 'lab':
      screen = <Lab widget={param} />;
      break;
    case 'tutor':
      screen = <Tutor />;
      break;
    case 'me':
      screen = <Profile />;
      break;
    case 'settings':
      screen = <Settings />;
      break;
    case 'review':
      screen = <Review />;
      showTabs = false;
      break;
    case 'program':
      screen = <Program />;
      break;
    case 'guide':
      screen = <Guide />;
      break;
    case 'ask':
      screen = <Ask />;
      break;
    case 'hypotheses':
      screen = <Hypotheses />;
      break;
    case 'report':
      screen = <WeeklyReport />;
      break;
    case 'knows':
      screen = <MemoryView />;
      break;
    case 'learning':
      screen = <Portrait />;
      break;
    case 'intake':
      screen = <Intake />;
      showTabs = false;
      break;
    case 'day':
      screen = <PlanDayScreen dayId={param} />;
      showTabs = false;
      break;
    case 'mission':
      screen = <Mission topicId={param} />;
      showTabs = false;
      break;
    default:
      screen = <Today />;
  }

  const activeTab = tabOf(section);

  return (
    <div className={`app with-side ${reduce ? 'reduce-motion' : ''}`}>
      <Starfield still={reduce} />
      <Sidebar active={activeTab} section={section} />
      <main className={`screen ${showTabs ? '' : 'no-tabbar'} ${section !== 'tutor' ? 'with-fab' : ''}`} key={route.path.join('/')}>
        {screen}
      </main>
      {section !== 'tutor' && <MentorDock raised={!showTabs} fallbackWhere={SECTION_LABEL[section] ?? SECTION_LABEL.today} />}
      {showTabs && (
        <nav className="tabbar" aria-label="Разделы">
          <div className="tabbar-inner" style={{ gridTemplateColumns: `repeat(${TABS.length}, 1fr)` }}>
            {TABS.map((t) => (
              <button key={t.id} className={`tab ${activeTab === t.id ? 'active' : ''}`} onClick={() => go(t.id)} aria-current={activeTab === t.id ? 'page' : undefined}>
                <span className="ico" aria-hidden="true">
                  {t.ico}
                </span>
                {t.label}
              </button>
            ))}
          </div>
        </nav>
      )}
    </div>
  );
}
