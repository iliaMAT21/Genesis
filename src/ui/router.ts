import { useEffect, useState } from 'react';

/**
 * Минимальный hash-роутер (без зависимостей; hash-маршруты работают в PWA офлайн и на любом статическом хостинге).
 * Маршруты:
 *   #/today  #/map  #/lab  #/tutor  #/me
 *   #/lesson/:id?mode=quick|break|standard|deep&review=1
 *   #/review  #/program  #/mission/:topicId  #/topic/:id  #/lab/:widget
 */
export interface Route {
  path: string[];
  query: URLSearchParams;
}

export function parseHash(hash: string): Route {
  const raw = hash.replace(/^#\/?/, '');
  const [p, q = ''] = raw.split('?');
  const path = p.split('/').filter(Boolean).map(decodeURIComponent);
  return { path: path.length ? path : ['today'], query: new URLSearchParams(q) };
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(window.location.hash));
  useEffect(() => {
    const on = () => {
      setRoute(parseHash(window.location.hash));
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

export function go(path: string) {
  window.location.hash = path.startsWith('#') ? path : '#/' + path.replace(/^\//, '');
}

export function back(fallback = 'today') {
  if (window.history.length > 1) window.history.back();
  else go(fallback);
}
