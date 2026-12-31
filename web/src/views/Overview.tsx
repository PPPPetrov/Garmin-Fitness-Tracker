import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  useApi,
  type Activity,
  type Async,
  type FormPosition,
  type FormReading,
  type LoadDay,
  type PerformanceReport,
  type PowerCurve,
  type Season,
  type Status,
  type Week,
  type ZonesData,
} from '../api';
import { Gauge, Ring } from '../charts/Gauge';
import { LineChart, LineLegend } from '../charts/Line';
import { CalendarLegend, LoadCalendar, LOAD_STEPS } from '../charts/LoadCalendar';
import { MiniBars, MiniLines, ZoneColumns } from '../charts/Mini';
import {
  addDays,
  DASH,
  duration,
  durationLabel,
  heldBackNote,
  isoDaysAgo,
  km,
  longDate,
  mondayOf,
  monthYear,
  num,
  pct,
  pickDurations,
  rideName,
  shortDate,
  signed,
  typeName,
  watts,
} from '../format';
import { BikeIcon, HeartIcon, PowerIcon, TrendIcon } from '../icons';
import { seasonHref } from '../route';
import { Card, Delta, More, RideLink } from '../ui';
import { EfficiencyCaption } from './EfficiencyCaption';
import { BAND_NAME, noRidesNote, overviewHeadline, seasonNote, seasonPair } from './overviewCopy';
import { performanceParts } from './performanceCopy';
import { rideLoad } from './rideLoad';
import { hardShare, mainZones, ZONES } from './zonesCopy';

interface OverviewData {
  today: LoadDay | null;
  weeks: Week[];
  recent: Activity[];
}

/** How many weeks the hours card draws, and how many days the two small charts cover. */
const WEEKS_SHOWN = 26;
const RECENT_DAYS = 90;

/** The days fitness is averaged over, and so the rides it rests on. */
const FITNESS_WINDOW_DAYS = 42;

/**
 * The screen's question: am I fitter than I was, and what am I carrying into today?
 * Its headline goes into the header, above the search.
 */
export function Overview({ headlineSlot }: { headlineSlot: HTMLElement | null }) {
  const overview = useApi<OverviewData>('/api/overview');
  const load = useApi<{ rows: LoadDay[] }>(`/api/load?from=${isoDaysAgo(365)}`);
  const status = useApi<Status>('/api/status');
  const power = useApi<PowerCurve>('/api/power-curve');
  const reading = useApi<FormReading>('/api/form');
  const zones = useApi<ZonesData>(`/api/zones?from=${isoDaysAgo(RECENT_DAYS)}`);
  const seasons = useApi<{ rows: Season[] }>('/api/seasons');
  const performance = useApi<PerformanceReport>('/api/performance');

  const headline = (title: string, detail: string) =>
    headlineSlot != null &&
    createPortal(
      <>
        <h1 className="headline">{title}</h1>
        <p className="headline-detail fig">{detail}</p>
      </>,
      headlineSlot,
    );

  const failed =
    overview.state === 'error'
      ? { what: 'the overview', message: overview.message }
      : load.state === 'error'
        ? { what: 'the load curve', message: load.message }
        : null;
  if (failed) {
    return (
      <>
        {headline('Overview', 'The figures could not be read from the local database.')}
        <p className="state state-error">
          Could not load {failed.what}: {failed.message}. The API server may not be running. Start
          it with&nbsp;<code>npm run dev</code>.
        </p>
      </>
    );
  }
  if (
    overview.state !== 'ready' ||
    load.state !== 'ready' ||
    status.state === 'loading' ||
    reading.state === 'loading' ||
    performance.state === 'loading'
  ) {
    return (
      <>
        {headline('Overview', 'Reading the local database…')}
        <Loading />
      </>
    );
  }

  const { today, weeks, recent } = overview.data;
  const rows = load.data.rows;
  const todayIso = isoDaysAgo(0);

  /* Every figure below is rounded once, here, and the deltas are the difference of the
     values as displayed — so the arithmetic on screen always closes. */
  const fitness = today ? Math.round(today.fitness) : null;
  const fatigue = today ? Math.round(today.fatigue) : null;
  const form = today ? Math.round(today.form) : null;
  const position = reading.state === 'ready' ? reading.data.position : null;

  /* The honest comparison for "am I fitter": the same day a year ago. Twelve weeks, read
     in October, measures a rider against their own August. The curve is fetched from 365 days
     back, so its first row is that day, unless the history is shorter than a year or that
     day still sat inside the 42-day warm-up, when there is nothing to compare with. */
  const yearAgo = rows[0] ?? null;
  const comparable =
    yearAgo != null && yearAgo.local_date <= isoDaysAgo(358) && yearAgo.is_warmup === 0;
  const change = fitness != null && comparable ? fitness - Math.round(yearAgo.fitness) : null;

  const syncedOn = status.state === 'ready' ? status.data.syncedOn : null;
  const otherSports = status.state === 'ready' ? status.data.otherSports : 0;

  /* On an error the cards stay, to say what went wrong. */
  const shows =
    performance.state === 'ready'
      ? performanceParts({
          poweredRides: performance.data.poweredRides,
          efficiencyRides: performance.data.efficiency.rides,
        })
      : { power: true, efficiency: true };
  const inWindow = rows.slice(-FITNESS_WINDOW_DAYS);
  const { title, detail } = overviewHeadline({
    fitness,
    change,
    form,
    band: position?.band ?? null,
    syncedOn,
    recent: {
      rides: inWindow.reduce((sum, r) => sum + r.ride_count, 0),
      unmeasured: inWindow.reduce((sum, r) => sum + r.unmeasured_rides, 0),
    },
    otherSports,
    today: todayIso,
  });

  const peak = rows.reduce(
    (best, r, i) => (r.fitness > (rows[best]?.fitness ?? -Infinity) ? i : best),
    0,
  );
  const estimated = rows.filter((r) => r.is_estimated === 1).length;
  const lately = rows.slice(-RECENT_DAYS);

  /* Monday-weeks, including the ones without a ride, which the rollup leaves out. */
  const monday = mondayOf(todayIso);
  const weekHours = new Map(weeks.map((w) => [w.week_start, w.hours]));
  const mondays = Array.from({ length: WEEKS_SHOWN }, (_, k) =>
    addDays(monday, -7 * (WEEKS_SHOWN - 1 - k)),
  );
  const hoursByWeek = mondays.map((m) => weekHours.get(m) ?? 0);
  const fullWeeks = hoursByWeek.slice(0, -1);
  const averageHours = fullWeeks.reduce((sum, h) => sum + h, 0) / Math.max(1, fullWeeks.length);
  const thisWeek = weeks.find((w) => w.week_start === monday) ?? null;

  /* The calendar's thirteen weeks, totalled from the same rows it draws. */
  const calendarStart = addDays(monday, -7 * 12);
  const calendarDays = rows.filter((r) => r.local_date >= calendarStart);
  const calendarRides = calendarDays.reduce((sum, r) => sum + r.ride_count, 0);
  const ridingDays = calendarDays.filter((r) => r.ride_count > 0).length;
  const unmeasuredDays = calendarDays.filter((r) => r.unmeasured_rides > 0).length;
  const estimatedDays = calendarDays.filter(
    (r) => r.estimated_rides > 0 && r.unmeasured_rides === 0,
  ).length;

  const coverage = status.state === 'ready' ? status.data.fieldCoverage : null;
  const measured = coverage
    ? coverage.total - coverage.estimatedLoad - coverage.unmeasuredLoad
    : null;

  const bests = power.state === 'ready' ? pickDurations(power.data.rows) : [];

  return (
    <>
      {headline(title, detail)}
      <div className="stack">
        <div className="grid bento">
          <Card
            className="third"
            title="This week"
            icon={<BikeIcon />}
            info="Garmin ride time since Monday, not moving time: a long café stop counts. Each bar is a week, and this one, still in progress, is orange."
            aside={`${WEEKS_SHOWN} weeks`}
          >
            <div className="lead">
              <MiniBars
                values={hoursByWeek}
                titles={mondays.map(
                  (m, i) =>
                    `Week of ${longDate(m)} · ${num(hoursByWeek[i], 1)} h${m === monday ? ' so far' : ''}`,
                )}
                label={`Hours ridden in each of the last ${WEEKS_SHOWN} weeks, ${num(averageHours, 1)} on average`}
              />
              <div>
                <div className="figure">
                  {num(thisWeek?.hours ?? 0, 1)}
                  <span className="unit">h</span>
                </div>
                <div className="caption fig">
                  {thisWeek == null
                    ? noRidesNote(syncedOn, monday)
                    : `${num(thisWeek.rides)} ride${thisWeek.rides === 1 ? '' : 's'}, ${num(thisWeek.km)} km`}
                  {' · '}
                  {num(averageHours, 1)} h in a usual week
                </div>
              </div>
            </div>
          </Card>

          <Card
            className="third"
            title="Fitness"
            icon={<TrendIcon />}
            info="Fitness is the 42-day weighted average of daily Garmin training load: what months of riding have built. Fatigue is the 7-day one: how much of the last week you are still carrying."
            aside={`${RECENT_DAYS} days`}
          >
            <div className="lead">
              <MiniLines
                label={`Fitness and fatigue over the last ${RECENT_DAYS} days, now ${num(fitness)} and ${num(fatigue)}`}
                series={[
                  {
                    name: 'Fatigue',
                    colour: 'var(--chart-2)',
                    dashed: true,
                    values: lately.map((r) => r.fatigue),
                  },
                  {
                    name: 'Fitness',
                    colour: 'var(--chart-1)',
                    values: lately.map((r) => r.fitness),
                  },
                ]}
              />
              <div>
                <div className="figure">{num(fitness)}</div>
                <div className="caption fig">
                  {change != null && (
                    <>
                      <Delta
                        value={change}
                        text={num(Math.abs(change))}
                        tone={change < 0 ? 'bad' : 'good'}
                      />{' '}
                      on last year ·{' '}
                    </>
                  )}
                  fatigue {num(fatigue)}, dashed
                </div>
              </div>
            </div>
          </Card>

          <ZonesCard zones={zones} />
          <SeasonCard
            seasons={seasons}
            todayIso={todayIso}
            since={status.state === 'ready' ? status.data.coverage.start : null}
            wide={!shows.efficiency}
          />
          {shows.efficiency && <EfficiencyCard report={performance} power={power} />}

          <Card
            className="tall"
            title="Form"
            info="Fitness minus fatigue, lagged a day, placed among every measured day of your own history. Above zero you are fresher than your training; below it you are carrying the work. It is not a measurement of recovery."
            aside={<More href="#trends">Trends</More>}
          >
            {reading.state === 'error' && <p className="state state-error">{reading.message}</p>}
            {reading.state === 'ready' && position == null && (
              <p className="state">
                The history is still inside its 42-day warm-up, so there is nothing to place today
                against yet.
              </p>
            )}
            {position != null && (
              <div className="form-card">
                <Gauge
                  value={position.percentile / 100}
                  label={`Form is higher than ${position.percentile}% of measured days`}
                  ends={['Hardest', 'Freshest']}
                  centre={
                    <>
                      <div className="figure">{signed(form ?? 0)}</div>
                      <div className="caption fig">Above {position.percentile}% of days</div>
                    </>
                  }
                />
                <div className="form-place">
                  <strong>Your {BAND_NAME[position.band]}</strong>
                  <div className="caption">{placing(position)}</div>
                </div>
                <div className="rows">
                  <KeyValue
                    label={`Form over ${position.change.days} days`}
                    value={signed(position.change.form)}
                  />
                  <KeyValue
                    label={`Fitness over ${position.change.days} days`}
                    value={signed(position.change.fitness)}
                    tone={
                      position.change.fitness < 0
                        ? 'bad'
                        : position.change.fitness > 0
                          ? 'good'
                          : undefined
                    }
                  />
                  <KeyValue
                    label="Last this fresh or tired"
                    value={position.lastInBand ? longDate(position.lastInBand) : 'Never before'}
                  />
                </div>
              </div>
            )}
          </Card>
        </div>

        <div className={shows.power ? 'grid grid-2-1' : 'grid'}>
          <Card
            title="Fitness and fatigue"
            info="In Garmin training-load points. Fitness is the 42-day weighted average of daily load and fatigue the 7-day one, so fatigue moves first."
            aside={
              <LineLegend
                series={[
                  { name: 'Fitness', colour: 'var(--chart-1)' },
                  { name: 'Fatigue', colour: 'var(--chart-2)' },
                ]}
              />
            }
          >
            <LineChart
              labels={rows.map((r) => shortDate(r.local_date))}
              tipLabels={rows.map((r) => longDate(r.local_date))}
              height={300}
              yUnit="points"
              annotations={
                rows[peak]
                  ? [
                      {
                        index: peak,
                        value: rows[peak].fitness,
                        label: `Peak ${num(rows[peak].fitness)} · ${shortDate(rows[peak].local_date)}`,
                      },
                    ]
                  : []
              }
              series={[
                {
                  name: 'Fatigue',
                  colour: 'var(--chart-2)',
                  width: 1.5,
                  values: rows.map((r) => r.fatigue),
                },
                {
                  name: 'Fitness',
                  colour: 'var(--chart-1)',
                  width: 2.5,
                  values: rows.map((r) => r.fitness),
                },
              ]}
            />
            <p className="note">
              Last 12 months.
              {estimated > 0 && (
                <>
                  {' '}
                  <span className="fig">{num(estimated)}</span> of these{' '}
                  <span className="fig">{num(rows.length)}</span> days are less sure: a ride in the
                  42 days before them was estimated from power or not measured at all.
                </>
              )}
            </p>
          </Card>

          {shows.power && (
            <Card
              title="Best power held"
              info="The highest average power held for each duration, from the original ride files. Only rides with a power meter count."
              aside="All time"
              foot={<More href="#performance">Power by season</More>}
            >
              {power.state === 'error' && <p className="state state-error">{power.message}</p>}
              {power.state === 'ready' && bests.length === 0 && (
                <p className="state">
                  No ride files parsed yet. Run <code>npm run sync:fit</code>.
                </p>
              )}
              <div className="rows">
                {bests.map((p) => (
                  <div className="row" key={p.duration_s}>
                    <div className="row-main">
                      <div className="row-name">{durationLabel(p.duration_s)}</div>
                      <div className="row-sub">{longDate(p.local_date)}</div>
                    </div>
                    <div className="row-figure">
                      {watts(p.watts)}
                      <span className="unit"> W</span>
                    </div>
                  </div>
                ))}
              </div>
              {power.state === 'ready' && power.data.heldBack > 0 && (
                <p className="note">{heldBackNote(power.data.heldBack)}</p>
              )}
            </Card>
          )}
        </div>

        <div className="grid grid-1-2">
          <div className="column">
            <Card
              title="Load by day"
              info={`Each square is a day, filled by its Garmin training load: under ${LOAD_STEPS[0]}, ${LOAD_STEPS[0]}–${LOAD_STEPS[1]! - 1}, ${LOAD_STEPS[1]}–${LOAD_STEPS[2]! - 1}, and ${LOAD_STEPS[2]} points or more. A dashed edge is a ride without heart rate, its load estimated from power. A hatched square is a ride with neither, so its work is missing.`}
              aside="Last 13 weeks"
              bodyClassName="calendar-body"
            >
              <div className="calendar-layout">
                <div className="summary">
                  <div className="figure">
                    {num(calendarRides)}
                    <span className="unit">rides</span>
                  </div>
                  <div className="caption">
                    on <span className="fig">{num(ridingDays)}</span> days ·{' '}
                    <span className="fig">{num(estimatedDays)}</span> estimated
                    {unmeasuredDays > 0 && (
                      <>
                        {' · '}
                        <span className="fig">{num(unmeasuredDays)}</span> not measured
                      </>
                    )}
                  </div>
                </div>
                <LoadCalendar days={calendarDays} today={todayIso} />
                <CalendarLegend />
              </div>
            </Card>

            <Card
              title="What the model can see"
              info="Garmin works training load out from heart rate. Where a ride has none, the load is estimated from its power, on a scale taken from your own rides that have both. A ride with neither stays out of the count."
              aside="All rides"
            >
              {coverage == null ? (
                <div className="skeleton skeleton-plot" style={{ height: 84 }} />
              ) : (
                <>
                  <div className="ring-block">
                    <Ring
                      share={(measured ?? 0) / Math.max(1, coverage.total)}
                      label={`${num(measured)} of ${num(coverage.total)} rides have a measured load`}
                    />
                    <div>
                      <div className="figure figure-sm">
                        {num(measured)}
                        <span className="unit">of {num(coverage.total)}</span>
                      </div>
                      <div className="caption">rides have a measured load</div>
                    </div>
                  </div>
                  <div className="rows">
                    <KeyValue label="Estimated from power" value={num(coverage.estimatedLoad)} />
                    <KeyValue label="Not measured at all" value={num(coverage.unmeasuredLoad)} />
                    <KeyValue label="With a power-based TSS" value={num(coverage.withTss)} />
                    {otherSports > 0 && (
                      <KeyValue label="Other sports, not counted" value={num(otherSports)} />
                    )}
                  </div>
                </>
              )}
            </Card>
          </div>

          <Card
            title="Recent rides"
            aside="~ estimated from power"
            flush
            foot={
              <More href="#activities">
                View all {num(status.state === 'ready' ? status.data.coverage.total : null)} rides
              </More>
            }
          >
            {recent.length === 0 ? (
              <p className="state" style={{ margin: 16 }}>
                No rides imported yet.
              </p>
            ) : (
              <table className={recent.length >= RECENT_ROWS ? 'fill' : undefined}>
                <thead>
                  <tr>
                    <th className="hide-phone">Date</th>
                    <th>Ride</th>
                    <th className="hide-phone">Type</th>
                    <th className="num hide-phone">Time</th>
                    <th className="num hide-phone">km</th>
                    <th className="num">Load</th>
                  </tr>
                </thead>
                <tbody>
                  {recent.slice(0, RECENT_ROWS).map((a) => {
                    const load = rideLoad(a);
                    return (
                      <tr key={a.activity_id} className="linked">
                        <td className="date hide-phone fig">{shortDate(a.local_date)}</td>
                        <td className="name">
                          <div className="cell-name">
                            <RideLink id={a.activity_id}>
                              {rideName(a.activity_name, typeName(a.activity_type))}
                            </RideLink>
                          </div>
                          {load.note && <div className="sub hide-phone">{load.note}</div>}
                          <div className="sub phone-only">
                            {shortDate(a.local_date)} · {typeName(a.activity_type)} ·{' '}
                            {duration(a.duration_s)} · {km(a.distance_m, 0)} km
                          </div>
                        </td>
                        <td className="hide-phone">
                          <span className="pill">{typeName(a.activity_type)}</span>
                        </td>
                        <td className="num hide-phone">{duration(a.duration_s)}</td>
                        <td className="num hide-phone">{km(a.distance_m)}</td>
                        <td className="num" style={{ fontWeight: 600 }}>
                          {load.figure ?? <span className="dash">{DASH}</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}

/**
 * What kind of riding the last weeks held: the share spent working hard, by heart rate or by
 * power, whichever saw more of it.
 */
function ZonesCard({ zones }: { zones: Async<ZonesData> }) {
  const kind = zones.state === 'ready' ? mainZones(zones.data) : 'heartRate';
  const period = zones.state === 'ready' ? zones.data[kind].period : null;
  const hard = period && hardShare(period);

  return (
    <Card
      className="third"
      title={ZONES[kind].title}
      icon={kind === 'power' ? <PowerIcon /> : <HeartIcon />}
      info="Shares of the time recorded in a zone, not of the ride. A ride can have heart rate, power or both, and the card shows whichever saw more of these 90 days. Trends has both."
      aside={`${RECENT_DAYS} days`}
    >
      {zones.state === 'loading' && (
        <div className="skeleton skeleton-plot" style={{ height: 140 }} />
      )}
      {zones.state === 'error' && <p className="state state-error">{zones.message}</p>}
      {period != null && hard == null && (
        <p className="state">
          No ride in the last {RECENT_DAYS} days has heart-rate or power zones.
        </p>
      )}
      {period != null && hard != null && (
        <div className="lead">
          <ZoneColumns shares={period.seconds.map((s) => s / period.zoneSeconds)} />
          <div>
            <div className="figure">{pct(hard, 1)}</div>
            <div className="caption fig">
              in {ZONES[kind].hard}, from {num(period.rides)} of {num(period.ridesTotal)} rides
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}

/** The year so far against the same days of the year before. */
function SeasonCard({
  seasons,
  todayIso,
  since,
  wide,
}: {
  seasons: Async<{ rows: Season[] }>;
  todayIso: string;
  /** The day of the first ride of all. */
  since: string | null;
  /** Takes the whole row when no efficiency card stands beside it. */
  wide: boolean;
}) {
  const year = Number(todayIso.slice(0, 4));

  return (
    <Card
      className={wide ? 'whole' : 'half'}
      title={`Season ${year}`}
      info="Each year counted only as far into it as today, so this one is not measured against twelve months of the last."
      aside={<More href={seasonHref('latest')}>Season review</More>}
    >
      {seasons.state === 'loading' && (
        <div className="skeleton skeleton-plot" style={{ height: 180 }} />
      )}
      {seasons.state === 'error' && <p className="state state-error">{seasons.message}</p>}
      {seasons.state === 'ready' && <SeasonFigures {...seasonPair(seasons.data.rows, year)} since={since} />}
    </Card>
  );
}

function SeasonFigures({
  now,
  before,
  since,
}: {
  now: Season;
  before: Season | null;
  since: string | null;
}) {
  const longest = Math.max(1, now.km, before?.km ?? 0);

  return (
    <>
      <div className="centred">
        <div className="figure">{num(now.km)}</div>
        <div className="centred-name">km ridden</div>
        <div className="caption fig">
          {seasonNote({ now, before }, since)}
        </div>
      </div>
      <div className="season-bars fig">
        {[now, ...(before ? [before] : [])].map((s) => (
          <SeasonBar key={s.year} season={s} longest={longest} current={s === now} />
        ))}
      </div>
      <div className="pair">
        <div>
          <small>Hours</small>
          {num(now.hours)}
        </div>
        <div>
          <small>Climb</small>
          {num(now.elevation_m)} m
        </div>
      </div>
    </>
  );
}

function SeasonBar({
  season,
  longest,
  current,
}: {
  season: Season;
  longest: number;
  current: boolean;
}) {
  return (
    <>
      <span>{season.year}</span>
      <div className="track" title={`${season.year} · ${num(season.km)} km`}>
        <div
          className="track-fill"
          style={{
            width: `${(season.km / longest) * 100}%`,
            background: current ? 'var(--accent)' : 'var(--chart-2)',
          }}
        />
      </div>
    </>
  );
}

/** Watts per heartbeat: the figure that moves only when the engine does. */
function EfficiencyCard({
  report,
  power,
}: {
  report: Async<PerformanceReport>;
  power: Async<PowerCurve>;
}) {
  const efficiency = report.state === 'ready' ? report.data.efficiency : null;
  const ftp =
    report.state === 'ready'
      ? (report.data.criticalPower.months.filter((m) => m.garminFtp != null).at(-1)?.garminFtp ?? null)
      : null;
  const best =
    power.state === 'ready'
      ? (power.data.rows.find((r) => r.duration_s === 300)?.watts ?? null)
      : null;

  return (
    <Card
      className="half"
      title="Efficiency"
      info="Normalized power per heartbeat on road rides, over the latest three full months with 5 rides that have both. More watts for the same heartbeat means a better aerobic engine. The line is one point a month."
      aside={<More href="#performance">Performance</More>}
    >
      {report.state === 'loading' && (
        <div className="skeleton skeleton-plot" style={{ height: 180 }} />
      )}
      {report.state === 'error' && <p className="state state-error">{report.message}</p>}
      {efficiency != null && (
        <>
          <div className="centred">
            <div className="figure">
              {efficiency.recent == null ? DASH : efficiency.recent.toFixed(2)}
            </div>
            <div className="centred-name">watts per beat</div>
            <div className="caption fig">
              <EfficiencyCaption efficiency={efficiency} />
            </div>
          </div>
          <MiniLines
            height={56}
            includeZero={false}
            label={efficiencyLabel(efficiency.months)}
            series={[
              {
                name: 'Efficiency',
                colour: 'var(--chart-1)',
                values: efficiency.months.map((m) => m.median),
              },
            ]}
          />
          <div className="pair">
            <div>
              <small>Best 5 min</small>
              {best == null ? DASH : `${watts(best)} W`}
            </div>
            <div>
              <small>Garmin’s FTP</small>
              {ftp == null ? DASH : `${watts(ftp)} W`}
            </div>
          </div>
        </>
      )}
    </Card>
  );
}

function efficiencyLabel(months: PerformanceReport['efficiency']['months']): string {
  const known = months.filter((m) => m.median != null);
  const first = known[0];
  const last = known.at(-1);
  if (!first || !last) return 'Efficiency by month: no month with enough rides yet';
  return `Efficiency by month, from ${first.median!.toFixed(2)} in ${monthYear(`${first.month}-01`, true)} to ${last.median!.toFixed(2)} in ${monthYear(`${last.month}-01`, true)}`;
}

/* As many rides as the two cards beside them are tall, so the row ends on one line. */
const RECENT_ROWS = 10;

function ordinal(n: number): string {
  const rest = n % 100;
  if (rest >= 11 && rest <= 13) return `${n}th`;
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
}

/**
 * Where today stands. At either extreme the rank is the vivid and honest figure —
 * "the 5th freshest day in 1,430" says something a percentile rounds away — and in
 * the broad middle the percentile and the band, both already on the card, say enough.
 */
function placing(p: FormPosition): ReactNode {
  const total = <span className="fig">{num(p.measuredDays)}</span>;
  const where =
    p.rank <= 10 ? (
      <>
        The <span className="fig">{ordinal(p.rank)}</span> freshest day in {total}, and the{' '}
      </>
    ) : p.rank > p.measuredDays - 10 ? (
      <>
        The <span className="fig">{ordinal(p.measuredDays - p.rank + 1)}</span> hardest day in{' '}
        {total}, and the{' '}
      </>
    ) : (
      'The '
    );

  return (
    <>
      {where}
      <span className="fig">{ordinal(p.streak)}</span> day running{' '}
      {p.form >= 0 ? 'above' : 'below'} zero.
    </>
  );
}

function KeyValue({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  /* Good or bad, never up or down: fitness falling is bad, fatigue falling is not. */
  tone?: 'good' | 'bad';
}) {
  return (
    <div className="row row-tight">
      <span>{label}</span>
      <div className={tone ? `row-figure ${tone}` : 'row-figure'}>{value}</div>
    </div>
  );
}

/** The final layout with each value a flat bar at its real size: nothing shifts. */
function Loading() {
  return (
    <div className="stack">
      <div className="grid bento">
        {['This week', 'Fitness', 'Time in zone'].map((title) => (
          <Card title={title} key={title} className="third">
            <div className="skeleton skeleton-plot" style={{ height: 142 }} />
          </Card>
        ))}
        {['Season', 'Efficiency'].map((title) => (
          <Card title={title} key={title} className="half">
            <div className="skeleton skeleton-plot" style={{ height: 200 }} />
          </Card>
        ))}
        <Card title="Form" className="tall">
          <div className="skeleton skeleton-plot" style={{ height: 160 }} />
        </Card>
      </div>
      <div className="grid grid-2-1">
        <Card title="Fitness and fatigue">
          <div className="skeleton skeleton-plot" style={{ height: 300 }} />
        </Card>
        <Card title="Best power held">
          <div className="skeleton skeleton-plot" style={{ height: 300 }} />
        </Card>
      </div>
    </div>
  );
}
