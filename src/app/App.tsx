import { useEffect, useRef } from 'react';
import { CLOUD_CHANGED, readCloudKey, syncLifeGalaxy } from '../persistence/cloudClient';
import { useData } from './store';
import { routeHref, useRoute, type Route } from './router';
import { GalaxyPage } from '../features/galaxy/GalaxyPage';
import { TodayPage } from '../features/today/TodayPage';
import { TaskTools } from '../features/today/TaskTools';
import { ReviewPage } from '../features/review/ReviewPage';
import { NotesPage } from '../features/notes/NotesPage';
import { SettingsPage } from '../features/settings/SettingsPage';

const MAIN_NAV: { route: Route; label: string; short: string }[] = [
  { route: 'galaxy', label: 'Галактика', short: 'Галактика' },
  { route: 'today', label: 'Сегодня', short: 'Сегодня' },
  { route: 'results', label: 'Итоги', short: 'Итоги' },
  { route: 'notes', label: 'Заметки', short: 'Заметки' },
];

function CloudSync() {
  const store = useData();
  const current = useRef(store);
  current.current = store;
  const running = useRef(false);

  useEffect(() => {
    const sync = async () => {
      const key = readCloudKey();
      if (!key || !current.current.data || running.current) return;
      running.current = true;
      try {
        await syncLifeGalaxy(key, current.current);
        window.dispatchEvent(new CustomEvent('life-galaxy-cloud-status', { detail: 'Прогресс синхронизирован.' }));
      } catch (error) {
        const detail = error instanceof Error ? error.message : 'Синхронизация недоступна.';
        window.dispatchEvent(new CustomEvent('life-galaxy-cloud-status', { detail }));
      } finally {
        running.current = false;
      }
    };
    void sync();
    const timer = window.setInterval(sync, 30_000);
    const events = [CLOUD_CHANGED, 'focus', 'online'];
    events.forEach(event => window.addEventListener(event, sync));
    return () => {
      window.clearInterval(timer);
      events.forEach(event => window.removeEventListener(event, sync));
    };
  }, [Boolean(store.data)]);
  return null;
}

function NavIcon({ route }: { route: Route }) {
  switch (route) {
    case 'galaxy':
      return (
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
          <circle cx="12" cy="12" r="2.2" fill="currentColor" />
          <circle cx="5" cy="6" r="1.4" fill="currentColor" />
          <circle cx="19" cy="7" r="1.4" fill="currentColor" />
          <circle cx="18" cy="18" r="1.4" fill="currentColor" />
          <circle cx="6" cy="17" r="1.4" fill="currentColor" />
          <path
            d="M6 6.8 10.2 10.7M17.8 8.1 13.7 10.9M16.9 17 13.5 13.4M7.2 16.2 10.4 13.3"
            stroke="currentColor"
            strokeWidth="1.1"
            fill="none"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'today':
      return (
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
          <rect x="4" y="5" width="16" height="15" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path d="M4 10h16M8 3v4M16 3v4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <path d="m9 14.5 2 2 4-4" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'results':
      return (
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
          <path d="M5 19V5M5 19h14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <path d="m8 15 3.5-4 3 2.5L19 8" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'notes':
      return (
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
          <path d="M6 4h9l3 3v13H6z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M9 11h6M9 15h6M14 4v4h4" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" />
        </svg>
      );
    case 'settings':
      return (
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
          <circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <path
            d="M12 3.5v2.2M12 18.3v2.2M3.5 12h2.2M18.3 12h2.2M6 6l1.6 1.6M16.4 16.4 18 18M18 6l-1.6 1.6M7.6 16.4 6 18"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
      );
    default:
      return null;
  }
}

function activeProps(active: boolean) {
  return active ? { 'aria-current': 'page' as const, className: 'is-active' } : { className: undefined };
}

export function App() {
  const route = useRoute();
  const { loading, fatalError, reload } = useData();

  return (
    <div className="app-shell">
      <a
        className="skip-link"
        href="#main"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById('main')?.focus();
        }}
      >
        Перейти к содержанию
      </a>
      <header className="app-header">
        <div className="app-header-inner">
          <a href={routeHref('galaxy')} className="brand" aria-label="Life Galaxy — на главную">
            <span className="brand-mark" aria-hidden="true" />
            <span className="brand-name">Life Galaxy</span>
          </a>
          <nav className="desktop-nav" aria-label="Основная навигация">
            {MAIN_NAV.map((item) => (
              <a key={item.route} href={routeHref(item.route)} {...activeProps(route === item.route)}>
                {item.label}
              </a>
            ))}
          </nav>
          <a
            href={routeHref('settings')}
            className={`icon-btn${route === 'settings' ? ' is-active' : ''}`}
            aria-label="Настройки"
            aria-current={route === 'settings' ? 'page' : undefined}
            title="Настройки"
          >
            <NavIcon route="settings" />
          </a>
        </div>
      </header>

      <main id="main" className="app-main" tabIndex={-1}>
        <TaskTools />
        <CloudSync />
        {fatalError ? (
          <div className="app-state app-state--error" role="alert">
            <h1>Не удалось открыть локальное хранилище</h1>
            <p>{fatalError}</p>
            <button type="button" className="lg-btn lg-btn-primary" onClick={() => void reload()}>
              Повторить
            </button>
          </div>
        ) : loading ? (
          <div className="app-state" role="status">
            Загрузка…
          </div>
        ) : route === 'galaxy' ? (
          <GalaxyPage />
        ) : route === 'today' ? (
          <TodayPage />
        ) : route === 'results' ? (
          <ReviewPage />
        ) : route === 'notes' ? (
          <NotesPage />
        ) : (
          <SettingsPage />
        )}
      </main>

      <nav className="bottom-nav" aria-label="Основная навигация">
        {MAIN_NAV.map((item) => (
          <a key={item.route} href={routeHref(item.route)} {...activeProps(route === item.route)}>
            <NavIcon route={item.route} />
            <span>{item.short}</span>
          </a>
        ))}
      </nav>
    </div>
  );
}
