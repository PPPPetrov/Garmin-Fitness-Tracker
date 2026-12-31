import { useEffect, useState } from 'react';
import { DataVersion, syncApi, type Status } from './api';
import { isoDaysAgo, monthYear, num } from './format';
import {
  BikeIcon,
  CalendarIcon,
  FlagIcon,
  GaugeIcon,
  HomeIcon,
  SearchIcon,
  SyncIcon,
  TrendIcon,
} from './icons';
import { Scene } from './Scene';
import { createSyncFollower } from './syncFollower';
import { Activities } from './views/Activities';
import { Overview } from './views/Overview';
import { freshness } from './views/overviewCopy';
import { Performance } from './views/Performance';
import { Planning } from './views/Planning';
import { Trends } from './views/Trends';

const VIEWS = [
  { id: 'overview', label: 'Overview', icon: HomeIcon },
  { id: 'trends', label: 'Trends', icon: TrendIcon },
  { id: 'performance', label: 'Performance', icon: GaugeIcon },
  { id: 'planning', label: 'Planning', icon: FlagIcon },
  { id: 'activities', label: 'Activities', icon: BikeIcon },
] as const;

/** How often a running sync is asked whether it has finished. */
const SYNC_POLL_MS = 2000;

type ViewId = (typeof VIEWS)[number]['id'];

function currentView(): ViewId {
  const hash = window.location.hash.replace('#', '');
  return VIEWS.some((v) => v.id === hash) ? (hash as ViewId) : 'overview';
}

/** The mark: the fitness curve rising to a point. */
function Mark() {
  return (
    <svg width="44" height="44" viewBox="0 0 30 30" aria-hidden="true">
      <circle cx="15" cy="15" r="15" fill="var(--accent)" />
      <path
        d="M7.5 19.5 12 14.5l3.5 2L21.5 9.5"
        fill="none"
        stroke="var(--on-accent)"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="21.5" cy="9.5" r="2.2" fill="var(--on-accent)" />
    </svg>
  );
}

export function App() {
  const [view, setView] = useState<ViewId>(currentView);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<Status | null>(null);
  const [version, setVersion] = useState(0);
  const [pressed, setPressed] = useState(false);
  const [syncProblem, setSyncProblem] = useState<string | null>(null);
  const [follower] = useState(() =>
    createSyncFollower(syncApi, {
      onStatus: (next) => {
        setStatus(next);
        setSyncProblem(null);
      },
      onNewData: () => setVersion((n) => n + 1),
      pause: () => new Promise((resolve) => setTimeout(resolve, SYNC_POLL_MS)),
    }),
  );
  /* Where Overview puts its headline. It belongs above the search, and the search has to stay
     mounted across screens or it would lose the caret on the first letter typed. */
  const [headlineSlot, setHeadlineSlot] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const onHashChange = () => {
      setView(currentView());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  /* Opening the app and coming back to it both ask for a sync. The server starts one only when
     the last attempt is old enough, so asking often costs nothing at Garmin. */
  useEffect(() => {
    const open = () => {
      if (document.visibilityState === 'visible') void follower.open();
    };
    open();
    document.addEventListener('visibilitychange', open);
    window.addEventListener('focus', open);
    return () => {
      document.removeEventListener('visibilitychange', open);
      window.removeEventListener('focus', open);
    };
  }, [follower]);

  async function sync() {
    setPressed(true);
    setSyncProblem(null);
    try {
      await follower.press();
    } catch (error) {
      setSyncProblem(error instanceof Error ? error.message : String(error));
    } finally {
      setPressed(false);
    }
  }

  /** The search finds rides, so it always answers on the Activities screen. */
  function searchRides(term: string) {
    setSearch(term);
    if (view !== 'activities' && term.trim() !== '') window.location.hash = 'activities';
  }

  const coverage = status?.coverage ?? null;
  const fresh = status ? freshness(status, isoDaysAgo(0)) : { text: '…', warn: false };

  return (
    <>
      <Scene />
      <div className="app">
        <header className={view === 'overview' ? 'top top-hero' : 'top'}>
          <a className="brand" href="#overview">
            <Mark />
            <span>
              <span className="brand-name">Fitness Tracker</span>
              <span className="brand-sub fig">
                {coverage?.start
                  ? `${num(coverage.total)} rides since ${monthYear(coverage.start, true)}`
                  : 'Local database'}
              </span>
            </span>
          </a>

          <div className="top-centre">
            <div ref={setHeadlineSlot} />
            <label className="search">
              <SearchIcon />
              <input
                type="search"
                placeholder="Find a ride by name or place"
                aria-label="Find a ride by name or place"
                value={search}
                onChange={(e) => searchRides(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && searchRides(search)}
              />
            </label>
          </div>

          <div className="top-actions">
            <span className={syncProblem || fresh.warn ? 'stamp stamp-stale' : 'stamp'}>
              <CalendarIcon />
              {syncProblem ?? fresh.text}
            </span>
            <button
              className="btn"
              type="button"
              onClick={sync}
              disabled={pressed || status?.syncing}
            >
              <SyncIcon />
              Sync
            </button>
          </div>
        </header>

        <nav className="rail" aria-label="Screens">
          {VIEWS.map(({ id, label, icon: ViewIcon }) => (
            <a
              key={id}
              className="rail-item"
              href={`#${id}`}
              aria-current={id === view ? 'page' : undefined}
            >
              <span className="rail-icon">
                <ViewIcon />
              </span>
              <span className="rail-label">{label}</span>
            </a>
          ))}
        </nav>

        <main className="page">
          <DataVersion.Provider value={version}>
            {view === 'overview' && <Overview headlineSlot={headlineSlot} />}
            {view === 'trends' && <Trends />}
            {view === 'performance' && <Performance />}
            {view === 'planning' && <Planning />}
            {view === 'activities' && <Activities search={search} />}
          </DataVersion.Provider>
        </main>
      </div>
    </>
  );
}
