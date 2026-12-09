import { useMemory } from './ui/MemoryContext';
import { useRoute, go } from './ui/router';
import { Starfield } from './ui/Starfield';
import { Onboarding } from './features/onboarding/Onboarding';
import { Today } from './features/today/Today';
import { KnowledgeMap } from './features/map/KnowledgeMap';
import { TopicScreen } from './features/map/TopicScreen';
import { LessonPlayer } from './features/lesson/LessonPlayer';
import { Lab } from './features/lab/Lab';
import { Tutor } from './features/tutor/Tutor';
import { Profile } from './features/profile/Profile';
import { Review } from './features/review/Review';
import { Program } from './features/program/Program';
import { PlanDayScreen } from './features/plan/PlanDayScreen';
import { Ask } from './features/insight/Ask';
import { Hypotheses } from './features/insight/Hypotheses';
import { WeeklyReport } from './features/insight/WeeklyReport';
import { MemoryView } from './features/insight/MemoryView';
import { Mission } from './features/program/Mission';
import { Guide } from './features/guide/Guide';
import { Game } from './features/game/Game';
import { Blitz } from './features/game/Blitz';
import { useEffect } from 'react';
import { applyTextSize } from './core/personal';
import type { LessonMode } from './core/types';

const TABS = [
  { id: 'today', label: 'Сегодня', ico: '✦' },
  { id: 'map', label: 'Карта', ico: '◎' },
  { id: 'game', label: 'Игра', ico: '◆' },
  { id: 'tutor', label: 'Наставник', ico: '✧' },
  { id: 'me', label: 'Профиль', ico: '◈' },
] as const;

/** Дополнительные разделы: на компьютере видны в боковом меню сразу. */
const MORE = [
  { id: 'program', label: 'Программа 30 дней' },
  { id: 'review', label: 'Повторение' },
  { id: 'lab', label: 'Лаборатория' },
  { id: 'ask', label: 'Мой вопрос' },
  { id: 'hypotheses', label: 'Гипотезы' },
  { id: 'report', label: 'Отчёт за неделю' },
  { id: 'knows', label: 'Что GENESIS знает обо мне' },
  { id: 'guide', label: 'Как устроен GENESIS' },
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
      {MORE.map((t) => (
        <button key={t.id} className={`side-item small ${section === t.id ? 'active' : ''}`} onClick={() => go(t.id)}>
          {t.label}
        </button>
      ))}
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
    <button className="side-item small" onClick={() => go('me')} title="Синхронизация телефона и компьютера">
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

const MODES: LessonMode[] = ['quick', 'break', 'standard', 'deep'];

export function App() {
  const { memory } = useMemory();
  const route = useRoute();
  const reduce = memory.settings.reduceMotion;
  useEffect(() => applyTextSize(memory.settings.textSize), [memory.settings.textSize]);
  useKeyboardNav();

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
    case 'review':
      screen = <Review />;
      showTabs = false;
      break;
    case 'program':
      screen = <Program />;
      break;
    case 'game':
      screen = <Game />;
      break;
    case 'blitz':
      screen = <Blitz />;
      showTabs = false;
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

  const activeTab = section === 'topic' ? 'map' : section === 'program' || section === 'lab' || section === 'guide' || section === 'ask' || section === 'hypotheses' || section === 'report' ? 'today' : section === 'knows' ? 'me' : section;

  return (
    <div className={`app with-side ${reduce ? 'reduce-motion' : ''}`}>
      <Starfield still={reduce} />
      <Sidebar active={activeTab} section={section} />
      <main className={`screen ${showTabs ? '' : 'no-tabbar'}`} key={route.path.join('/')}>
        {screen}
      </main>
      {showTabs && (
        <nav className="tabbar" aria-label="Разделы">
          <div className="tabbar-inner">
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
