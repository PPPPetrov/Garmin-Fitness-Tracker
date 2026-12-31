import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { DataVersion, syncApi, type Status } from './api';
import { isoDaysAgo, monthYear, num } from './format';
import {
  ActivitiesIcon,
  CalendarIcon,
  OverviewIcon,
  PerformanceIcon,
  PlanningIcon,
  SearchIcon,
  SyncIcon,
  TrendsIcon,
} from './icons';
import { placeOf, scrollAfter, type Place, type ScreenId } from './route';
import { Scene } from './Scene';
import { setupScreen } from './setup';
import { createSyncFollower } from './syncFollower';
import { Activities } from './views/Activities';
import { Overview } from './views/Overview';
import { freshness } from './views/overviewCopy';
import { Performance } from './views/Performance';
import { Planning } from './views/Planning';
import { Ride } from './views/Ride';
import { Season } from './views/Season';
import { Setup } from './views/Setup';
import { Trends } from './views/Trends';

const VIEWS: { id: ScreenId; label: string; icon: () => JSX.Element }[] = [
  { id: 'overview', label: 'Overview', icon: OverviewIcon },
  { id: 'trends', label: 'Trends', icon: TrendsIcon },
  { id: 'performance', label: 'Performance', icon: PerformanceIcon },
  { id: 'planning', label: 'Planning', icon: PlanningIcon },
  { id: 'activities', label: 'Activities', icon: ActivitiesIcon },
];

/** How often a running sync is asked whether it has finished. */
const SYNC_POLL_MS = 2000;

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
  const [place, setPlace] = useState<Place>(() => placeOf(window.location.hash));
  const [search, setSearch] = useState('');
  const [recordType, setRecordType] = useState<string | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [version, setVersion] = useState(0);
  const [pressed, setPressed] = useState(false);
  const [syncProblem, setSyncProblem] = useState<string | null>(null);
  const [stopped, setStopped] = useState(false);
  /* Whether the rider asked for the setup screen by pressing Sync, or put it away. */
  const [setup, setSetup] = useState({ asked: false, closed: false });
  const [follower] = useState(() =>
    createSyncFollower(syncApi, {
      onStatus: (next) => {
        setStatus(next);
        setSyncProblem(null);
        setStopped(false);
      },
      onSilence: () => setStopped(true),
      onNewData: () => setVersion((n) => n + 1),
      pause: () => new Promise((resolve) => setTimeout(resolve, SYNC_POLL_MS)),
    }),
  );
  /* Where Overview puts its headline. It belongs above the search, and the search has to stay
     mounted across screens or it would lose the caret on the first letter typed. */
  const [headlineSlot, setHeadlineSlot] = useState<HTMLElement | null>(null);

  /* The list of rides keeps its filter, its page and its place while one of them is open. */
  const open = useRef(place);
  const listScroll = useRef(0);
  const arriveAt = useRef<number | null>(null);

  useEffect(() => {
    const onHashChange = () => {
      const from = open.current;
      const to = placeOf(window.location.hash);
      if (to.screen === 'ride' && from.screen !== 'ride') {
        listScroll.current = from.screen === 'activities' ? window.scrollY : 0;
      }
      arriveAt.current = scrollAfter(from, to, listScroll.current);
      open.current = to;
      setPlace(to);
    };
    /* On back and forward the browser would scroll the page too, before this hears of the change
       and again after it. Handed back on leaving, so that a reload still opens where it was. */
    window.history.scrollRestoration = 'manual';
    const onPageHide = () => {
      window.history.scrollRestoration = 'auto';
    };
    window.addEventListener('hashchange', onHashChange);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('hashchange', onHashChange);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, []);

  /* Only once the new screen stands is the page as tall as the place it goes back to. */
  useLayoutEffect(() => {
    if (arriveAt.current != null) window.scrollTo(0, arriveAt.current);
    arriveAt.current = null;
  }, [place]);

  /* Opening the app and coming back to it both ask for a sync. The server starts one only when
     the last attempt is old enough, so asking often costs nothing at Garmin. */
  useEffect(() => {
    const ask = () => {
      if (document.visibilityState === 'visible') void follower.open();
    };
    ask();
    document.addEventListener('visibilitychange', ask);
    window.addEventListener('focus', ask);
    return () => {
      document.removeEventListener('visibilitychange', ask);
      window.removeEventListener('focus', ask);
    };
  }, [follower]);

  async function sync() {
    setPressed(true);
    setSyncProblem(null);
    try {
      await follower.press();
    } catch (error) {
      /* A status read clears the problem, so it is read first. */
      await follower.open();
      setSyncProblem(error instanceof Error ? error.message : String(error));
    } finally {
      setPressed(false);
    }
  }

  /** Without a key that works a sync can only fail, so the button asks for one instead. */
  function pressSync() {
    if (status && status.key !== 'ok') setSetup({ asked: true, closed: false });
    else void sync();
  }

  function connected() {
    setSetup({ asked: false, closed: false });
    void sync();
  }

  /** The search finds rides, so it always answers on the Activities screen. */
  function searchRides(term: string) {
    setSearch(term);
    if (place.screen === 'activities') return;
    /* Changed while a ride is open, even to nothing, it asks for other rides than the list had:
       theirs starts at its top. */
    listScroll.current = 0;
    if (term.trim() !== '') window.location.hash = 'activities';
  }

  /* A ride is part of the list of them, and a season one of those on Trends: the rail keeps
     that screen marked. */
  const marked =
    place.screen === 'ride' ? 'activities' : place.screen === 'season' ? 'trends' : place.screen;
  const coverage = status?.coverage ?? null;
  const syncing = pressed || status?.syncing === true;
  const fresh = status ? freshness(status, isoDaysAgo(0)) : { text: '…', warn: false };

  const brand = (
    <a className="brand" href="#overview">
      <Mark />
      <span>
        <span className="brand-name">Fitness Tracker</span>
        <span className="brand-sub fig">
          {coverage?.start
            ? `${num(coverage.total)} rides since ${monthYear(coverage.start, true)}`
            : 'On this computer'}
        </span>
      </span>
    </a>
  );
  const stamp = (
    <span className={stopped || syncProblem || fresh.warn ? 'stamp stamp-stale' : 'stamp'}>
      <CalendarIcon />
      {stopped ? 'The app has stopped' : (syncProblem ?? fresh.text)}
    </span>
  );

  const inFront = status && setupScreen(status, setup);
  if (inFront) {
    return (
      <>
        <Scene />
        <div className="app app-setup">
          <header className="top top-setup">
            {brand}
            <div className="top-actions">{stamp}</div>
          </header>
          <main className="page">
            <Setup
              screen={inFront}
              status={status}
              stopped={stopped}
              onConnected={connected}
              onGoOn={() => void sync()}
              onClose={() => setSetup({ asked: false, closed: true })}
            />
          </main>
        </div>
      </>
    );
  }

  return (
    <>
      <Scene />
      <div className="app">
        <header className={place.screen === 'overview' ? 'top top-hero' : 'top'}>
          {brand}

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
            {stamp}
            <button
              className="btn"
              type="button"
              onClick={pressSync}
              disabled={syncing}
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
              aria-current={id === marked ? 'page' : undefined}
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
            {place.screen === 'overview' && <Overview headlineSlot={headlineSlot} syncing={syncing} />}
            {place.screen === 'trends' && <Trends />}
            {place.screen === 'season' && (
              <Season
                season={place.season}
                recordType={recordType}
                onRecordType={setRecordType}
              />
            )}
            {place.screen === 'performance' && <Performance syncing={syncing} />}
            {place.screen === 'planning' && <Planning />}
            {marked === 'activities' && (
              <div hidden={place.screen === 'ride'}>
                <Activities search={search} />
              </div>
            )}
            {place.screen === 'ride' && <Ride key={place.rideId} id={place.rideId} />}
          </DataVersion.Provider>
        </main>
      </div>
    </>
  );
}
