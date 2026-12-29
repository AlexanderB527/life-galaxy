import { useEffect, useState } from 'react';

export type Route = 'galaxy' | 'today' | 'results' | 'notes' | 'settings';

export const ROUTES: Route[] = ['galaxy', 'today', 'results', 'notes', 'settings'];

export function parseHash(hash: string): Route {
  const clean = hash.replace(/^#\/?/, '').split('?')[0]?.replace(/\/+$/, '');
  return (ROUTES as string[]).includes(clean ?? '') ? (clean as Route) : 'galaxy';
}

export function routeHref(route: Route): string {
  return `#/${route}`;
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));
  useEffect(() => {
    const onChange = () => setRoute(parseHash(window.location.hash));
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}
