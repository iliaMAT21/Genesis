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

const MODES: LessonMode[] = ['quick', 'break', 'standard', 'deep'];

export function App() {
  const { memory } = useMemory();
  const route = useRoute();
  const reduce = memory.settings.reduceMotion;
  useEffect(() => applyTextSize(memory.settings.textSize), [memory.settings.textSize]);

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
    <div className={`app ${reduce ? 'reduce-motion' : ''}`}>
      <Starfield still={reduce} />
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
