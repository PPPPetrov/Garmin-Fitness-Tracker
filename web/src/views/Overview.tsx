import { useState } from 'react';
import {
  useApi,
  type Activity,
  type Async,
  type FormPosition,
  type FormReading,
  type LoadDay,
  type PerformanceReport,
  type Season,
  type Status,
  type Week,
} from '../api';
import { Columns } from '../charts/Columns';
import { LESS_SURE, LineChart, LineLegend } from '../charts/Line';
import { CalendarLegend, LoadCalendar, LOAD_STEPS } from '../charts/LoadCalendar';
import { FifthsScale } from '../charts/Mini';
import {
  addDays,
  DASH,
  duration,
  isoDaysAgo,
  km,
  longDate,
  mondayOf,
  monthYear,
  num,
  rideName,
  shortDate,
  signed,
  typeName,
} from '../format';
import { seasonHref } from '../route';
import {
  Card,
  Delta,
  LoadError,
  LoadingStrip,
  MetricStrip,
  More,
  Notice,
  RideLink,
  ScreenTitle,
  Segments,
  type Metric,
} from '../ui';
import { EfficiencyCaption, EfficiencyChart } from './Efficiency';
import {
  dayRank,
  formStep,
  noRidesNote,
  nothingYet,
  overviewNotice,
  seasonBase,
  seasonPair,
} from './overviewCopy';
import { EFFICIENCY_INFO, efficiencyEmptyText, performanceParts } from './performanceCopy';
import { everyWeek, firstMonday, RANGES, usualHours, type Range } from './ranges';
import { rideLoad } from './rideLoad';

/* The screen's question: am I fitter than I was, and how tired am I today?

   It is built on the dashboard-design skill, with these on purpose:
   - the look is the app's own dark glass and amber, not the skill's light house style;
   - the definition of a figure is under the info mark of the chart that draws it, not on its tile,
     as a tile is a button and a phone has no hover;
   - a week in progress is solid orange, as everywhere in the app, not a dashed outline;
   - on a very wide monitor the page stops at 1760px, with the mountains running on past it. */

interface OverviewData {
  today: LoadDay | null;
  weeks: Week[];
  recent: Activity[];
}

type MetricId = 'fitness' | 'fatigue' | 'form' | 'week' | 'efficiency';

/** The days fitness is averaged over, and so the rides it rests on. */
const FITNESS_WINDOW_DAYS = 42;
const CALENDAR_WEEKS = 13;
const RECENT_ROWS = 6;
const CHART_HEIGHT = 300;

export function Overview({ onSync, syncing }: { onSync: () => void; syncing: boolean }) {
  const overview = useApi<OverviewData>('/api/overview');
  /* The whole history, so that another range is drawn at once and nothing is read again. */
  const load = useApi<{ rows: LoadDay[] }>('/api/load');
  const allWeeks = useApi<{ rows: Week[] }>('/api/weeks');
  const status = useApi<Status>('/api/status');
  const reading = useApi<FormReading>('/api/form');
  const seasons = useApi<{ rows: Season[] }>('/api/seasons');
  const performance = useApi<PerformanceReport>('/api/performance');

  const [picked, setPicked] = useState<MetricId>('fitness');
  const [rangeId, setRangeId] = useState<Range['id']>('1y');

  const failed =
    overview.state === 'error'
      ? { what: 'the overview', message: overview.message }
      : load.state === 'error'
        ? { what: 'the load curve', message: load.message }
        : allWeeks.state === 'error'
          ? { what: 'the weeks', message: allWeeks.message }
          : null;
  if (failed) {
    return (
      <>
        <ScreenTitle>Overview</ScreenTitle>
        <LoadError what={failed.what} message={failed.message} />
      </>
    );
  }
  if (
    overview.state !== 'ready' ||
    load.state !== 'ready' ||
    allWeeks.state !== 'ready' ||
    status.state === 'loading' ||
    reading.state === 'loading' ||
    performance.state === 'loading'
  ) {
    return (
      <>
        <ScreenTitle>Overview</ScreenTitle>
        <Loading />
      </>
    );
  }

  const { today, recent } = overview.data;
  if (today == null) {
    const { title, detail } = nothingYet(status.state === 'ready' ? status.data.otherSports : 0);
    return (
      <>
        <ScreenTitle>Overview</ScreenTitle>
        <Card title={title}>
          <p className="state">{detail}</p>
        </Card>
      </>
    );
  }

  const days = load.data.rows;
  const weeks = allWeeks.data.rows;
  const todayIso = isoDaysAgo(0);
  const monday = mondayOf(todayIso);
  const position = reading.state === 'ready' ? reading.data.position : null;
  const step = formStep(position);
  const efficiency = performance.state === 'ready' ? performance.data.efficiency : null;
  /* On an error the tile stays, and its chart says what went wrong. */
  const showsEfficiency =
    performance.state !== 'ready' ||
    performanceParts({
      poweredRides: performance.data.poweredRides,
      efficiencyRides: performance.data.efficiency.rides,
    }).efficiency;

  /* Every figure below is rounded once, here, and the deltas are the difference of the
     values as displayed, so the arithmetic on screen always closes. */
  const fitness = Math.round(today.fitness);
  const fatigue = Math.round(today.fatigue);
  const form = Math.round(today.form);
  const on = (date: string) => days.find((d) => d.local_date === date) ?? null;

  /* The honest comparison for "am I fitter": the same day a year ago. Twelve weeks, read in
     October, measures a rider against their own August. A day still inside the 42-day warm-up
     is nothing to compare with. */
  const yearAgo = on(isoDaysAgo(365));
  const onYear =
    yearAgo != null && yearAgo.is_warmup === 0 ? fitness - Math.round(yearAgo.fitness) : null;
  const weekAgo = on(isoDaysAgo(7));
  const onWeek = weekAgo == null ? null : fatigue - Math.round(weekAgo.fatigue);

  const syncedOn = status.state === 'ready' ? status.data.syncedOn : null;
  const inWindow = days.slice(-FITNESS_WINDOW_DAYS);
  const notice = overviewNotice({
    syncedOn,
    today: todayIso,
    recent: {
      rides: inWindow.reduce((sum, r) => sum + r.ride_count, 0),
      unmeasured: inWindow.reduce((sum, r) => sum + r.unmeasured_rides, 0),
    },
  });

  const thisWeek = weeks.find((w) => w.week_start === monday) ?? null;
  const usual = usualHours(weeks, monday);

  const metrics: Metric<MetricId>[] = [
    {
      id: 'fitness',
      name: 'Fitness',
      figure: num(fitness),
      base:
        onYear == null ? (
          '42-day average'
        ) : (
          <>
            <Delta
              value={onYear}
              text={onYear === 0 ? 'level' : num(Math.abs(onYear))}
              tone={onYear < 0 ? 'bad' : 'good'}
            />{' '}
            {onYear === 0 ? 'with' : 'on'} last year
          </>
        ),
    },
    {
      id: 'fatigue',
      name: 'Fatigue',
      figure: num(fatigue),
      base:
        onWeek == null ? (
          '7-day average'
        ) : (
          /* Tired is what training does, so more of it is neither good nor bad. */
          <>
            <Delta
              value={onWeek}
              text={onWeek === 0 ? 'level' : num(Math.abs(onWeek))}
              tone="even"
            />{' '}
            {onWeek === 0 ? 'with' : 'on'} a week ago
          </>
        ),
    },
    {
      id: 'form',
      name: 'Form',
      figure: signed(form),
      base: step?.toLowerCase() ?? 'this morning',
    },
    {
      id: 'week',
      name: 'This week',
      figure: num(thisWeek?.hours ?? 0, 1),
      unit: 'h',
      base:
        thisWeek == null
          ? noRidesNote(syncedOn, monday)
          : usual == null
            ? 'so far'
            : `${num(usual, 1)} h usual`,
    },
  ];
  if (showsEfficiency) {
    metrics.push({
      id: 'efficiency',
      name: 'Efficiency',
      figure: efficiency?.recent == null ? DASH : efficiency.recent.toFixed(2),
      unit: 'W/beat',
      base: efficiency && <EfficiencyCaption efficiency={efficiency} />,
    });
  }
  /* A sync can take the efficiency away from under the choice. */
  const metric = metrics.some((m) => m.id === picked) ? picked : 'fitness';

  /* Efficiency has a point a month, and twelve weeks of those are no line. */
  const monthly = metric === 'efficiency';
  const range = RANGES.find((r) => r.id === (monthly && rangeId === '12w' ? '1y' : rangeId))!;

  const calendarDays = days.filter(
    (r) => r.local_date >= addDays(monday, -7 * (CALENDAR_WEEKS - 1)),
  );

  return (
    <>
      <ScreenTitle
        beside={
          <Segments
            options={RANGES.map((r) => ({
              id: r.id,
              label: r.label,
              off: monthly && r.id === '12w' ? 'Efficiency has one point a month' : undefined,
            }))}
            value={range.id}
            onChange={setRangeId}
            label="Date range"
          />
        }
      >
        Overview
      </ScreenTitle>
      <div className="stack">
        {notice && (
          <Notice title={notice.title} detail={notice.detail}>
            {notice.sync && (
              <button type="button" className="btn-quiet" onClick={onSync} disabled={syncing}>
                Sync
              </button>
            )}
          </Notice>
        )}

        <MetricStrip metrics={metrics} selected={metric} onSelect={setPicked} label="Figure to chart" />

        {metric === 'week' ? (
          <WeeksCard weeks={weeks} range={range} today={todayIso} usual={usual} />
        ) : metric === 'efficiency' ? (
          <EfficiencyCard report={performance} range={range} today={todayIso} />
        ) : (
          <LoadCard metric={metric} days={days} range={range} />
        )}

        <div className="grid grid-1-1-1 trio">
          <Card
            title="Load by day"
            info={`Each square is a day, filled by its Garmin training load: under ${LOAD_STEPS[0]}, ${LOAD_STEPS[0]}–${LOAD_STEPS[1]! - 1}, ${LOAD_STEPS[1]}–${LOAD_STEPS[2]! - 1}, and ${LOAD_STEPS[2]} points or more. A dashed edge is a ride without heart rate, its load estimated from power. A hatched square is a ride with neither, so its work is missing.`}
            aside={`${CALENDAR_WEEKS} weeks`}
          >
            <div className="calendar-fit">
              <LoadCalendar days={calendarDays} today={todayIso} weeks={CALENDAR_WEEKS} />
              <CalendarLegend />
            </div>
          </Card>

          <FormCard reading={reading} position={position} step={step} form={form} />

          <SeasonCard seasons={seasons} year={Number(todayIso.slice(0, 4))} />
        </div>

        <RecentCard
          rides={recent}
          total={status.state === 'ready' ? status.data.coverage.total : null}
        />
      </div>
    </>
  );
}

const LOAD_CHARTS = {
  fitness: {
    title: 'Fitness',
    info: 'The 42-day weighted average of daily Garmin training load: what months of riding have built. Fatigue is the 7-day one, so it rises and falls first.',
  },
  fatigue: {
    title: 'Fatigue',
    info: 'The 7-day weighted average of daily Garmin training load: how much of the last week you are still carrying. Fitness is the 42-day one.',
  },
  form: {
    title: 'Form',
    info: 'Yesterday’s fitness minus yesterday’s fatigue: what you carry into today, before today’s ride. So it is not the difference of the two figures beside it, which count today. Above zero you are fresher than your training. It is not a measurement of recovery.',
  },
} as const;

/** One of the three load curves. Each keeps its own line, whichever of them the chart is about. */
function LoadCard({
  metric,
  days,
  range,
}: {
  metric: keyof typeof LOAD_CHARTS;
  days: LoadDay[];
  range: Range;
}) {
  const from = range.weeks == null ? '' : isoDaysAgo(range.id === '1y' ? 365 : range.weeks * 7);
  const rows = days.filter((d) => d.local_date >= from);
  const unsure = rows.map((r) => r.is_estimated === 1);
  const { title, info } = LOAD_CHARTS[metric];
  const long = range.id === 'all';

  const fitness = { name: 'Fitness', colour: 'var(--chart-1)', values: rows.map((r) => r.fitness) };
  const fatigue = { name: 'Fatigue', colour: 'var(--chart-2)', values: rows.map((r) => r.fatigue) };
  const form = { name: 'Form', colour: 'var(--chart-1)', values: rows.map((r) => r.form) };
  const series =
    metric === 'fitness'
      ? [
          { ...fatigue, width: 1.5, dashed: true },
          { ...fitness, width: 2.5, lead: true },
        ]
      : metric === 'fatigue'
        ? [
            { ...fitness, width: 1.5, dashed: true },
            { ...fatigue, colour: 'var(--text)', width: 2, lead: true },
          ]
        : [{ ...form, width: 2, lead: true }];

  const shown = rows.map((r) => r[metric]);
  const peak = shown.indexOf(Math.max(...shown));
  const print = (v: number) => (metric === 'form' ? signed(Math.round(v)) : num(v));
  const peakDate = rows[peak]?.local_date;

  return (
    <Card
      title={title}
      info={info}
      aside={
        <LineLegend
          series={[
            ...[...series].reverse().map((s) => ({
              name: s.name,
              colour: s.colour,
              dashed: 'dashed' in s && s.dashed,
            })),
            ...(unsure.includes(true) ? [LESS_SURE] : []),
          ]}
        />
      }
    >
      <LineChart
        labels={rows.map((r) => (long ? monthYear(r.local_date) : shortDate(r.local_date)))}
        tipLabels={rows.map((r) => longDate(r.local_date))}
        height={CHART_HEIGHT}
        format={print}
        lessSure={unsure}
        reference={metric === 'form' ? { value: 0 } : undefined}
        annotations={
          peakDate == null
            ? []
            : [
                {
                  index: peak,
                  value: shown[peak]!,
                  label: `${print(shown[peak]!)} · ${long ? longDate(peakDate) : shortDate(peakDate)}`,
                },
              ]
        }
        series={series}
        summary={
          peakDate == null
            ? title
            : `${title} from ${longDate(rows[0]!.local_date)} to ${longDate(rows.at(-1)!.local_date)}, now ${print(shown.at(-1)!)}, highest ${print(shown[peak]!)} on ${longDate(peakDate)}`
        }
      />
    </Card>
  );
}

/** Hours by week, the one in progress in orange, against a usual week. */
function WeeksCard({
  weeks,
  range,
  today,
  usual,
}: {
  weeks: Week[];
  range: Range;
  today: string;
  usual: number | null;
}) {
  const monday = mondayOf(today);
  const shown = everyWeek(weeks, firstMonday(range, today) ?? weeks[0]?.week_start ?? monday, monday);
  const names = shown.map((w) =>
    range.id === 'all' ? monthYear(w.week_start) : shortDate(w.week_start),
  );
  return (
    <Card
      title="Hours by week"
      info="Garmin ride time, not moving time: a long café stop counts. Weeks start on Monday. The usual one is the average of the 25 before this one, those without a ride included."
      aside={
        usual != null && (
          <LineLegend
            series={[{ name: `${num(usual, 1)} h usual`, colour: 'var(--text)', dashed: true }]}
          />
        )
      }
    >
      <Columns
        labels={names}
        short={names}
        tipLabels={shown.map(
          (w) => `Week of ${longDate(w.week_start)}${w.week_start === monday ? ' · so far' : ''}`,
        )}
        name="Hours"
        values={shown.map((w) => w.hours)}
        colour="var(--chart-1)"
        current={shown.length - 1}
        behind={null}
        unit="h"
        usual={usual}
        summary={`Hours ridden in each of the last ${shown.length} weeks, ${num(shown.at(-1)?.hours, 1)} in this one${usual == null ? '' : ` against ${num(usual, 1)} in a usual one`}`}
        height={CHART_HEIGHT}
      />
    </Card>
  );
}

/** Watts per heartbeat: the figure that moves only when the engine does. */
function EfficiencyCard({
  report,
  range,
  today,
}: {
  report: Async<PerformanceReport>;
  range: Range;
  today: string;
}) {
  const efficiency = report.state === 'ready' ? report.data.efficiency : null;
  const from = (firstMonday(range, today) ?? '').slice(0, 7);
  return (
    <Card
      title="Efficiency"
      info={EFFICIENCY_INFO}
      aside={<More href="#performance">Performance</More>}
    >
      {report.state === 'error' && <LoadError message={report.message} />}
      {efficiency != null &&
        (efficiency.months.length === 0 ? (
          <p className="state">{efficiencyEmptyText(efficiency.thisMonth)}</p>
        ) : (
          <EfficiencyChart
            months={efficiency.months.filter((m) => m.month >= from)}
            height={CHART_HEIGHT}
          />
        ))}
    </Card>
  );
}

/** Where today's form stands among the rider's own days. */
function FormCard({
  reading,
  position,
  step,
  form,
}: {
  reading: Async<FormReading>;
  position: FormPosition | null;
  step: string | null;
  form: number;
}) {
  return (
    <Card
      title="Form among your days"
      info="Every day you have a figure for, from the most tired to the freshest, in five equal parts. The words say which part today falls in. The usual limits for form belong to somebody else’s history; these are yours."
    >
      {reading.state === 'error' && <LoadError message={reading.message} />}
      {reading.state === 'ready' && position == null && (
        <p className="state">The first six weeks are still settling.</p>
      )}
      {position != null && step == null && (
        <p className="state">Too few weeks yet to say what is usual.</p>
      )}
      {position != null && step != null && (
        <>
          <FifthsScale
            place={position.percentile / 100}
            figure={signed(form)}
            ends={['Most tired', 'Freshest']}
            label={`Form ${signed(form)}, fresher than ${position.percentile}% of your days`}
          />
          <div className="form-place">
            <strong>{step}</strong>
            <div className="caption fig">{dayRank(position)}</div>
          </div>
          <div className="rows fill">
            <KeyValue label="Fresher than" value={`${position.percentile}% of days`} />
            <KeyValue
              label={`Over ${position.change.days} days`}
              value={signed(position.change.form)}
            />
            <KeyValue
              label="Last this fresh or tired"
              value={position.lastInBand ? longDate(position.lastInBand) : 'Never before'}
            />
          </div>
        </>
      )}
    </Card>
  );
}

/** The year so far against the same days of the year before. */
function SeasonCard({ seasons, year }: { seasons: Async<{ rows: Season[] }>; year: number }) {
  return (
    <Card
      title={`Season ${year}`}
      info="Each year counted only as far into it as today, so this one is not measured against twelve months of the last."
      aside={<More href={seasonHref('latest')}>Season review</More>}
    >
      {seasons.state === 'loading' && (
        <div className="skeleton skeleton-plot" style={{ height: 220 }} />
      )}
      {seasons.state === 'error' && <LoadError message={seasons.message} />}
      {seasons.state === 'ready' && <SeasonFigures {...seasonPair(seasons.data.rows, year)} />}
    </Card>
  );
}

function SeasonFigures({ now, before }: { now: Season; before: Season | null }) {
  const longest = Math.max(1, now.km, before?.km ?? 0);
  const gap = before == null ? null : Math.round(now.km) - Math.round(before.km);
  return (
    <>
      <div className="figure figure-mid">
        {num(now.km)}
        <span className="unit">km</span>
      </div>
      <div className="caption fig">
        {/* More riding is not better riding, so the change stays grey. */}
        {gap != null && (
          <Delta value={gap} text={gap === 0 ? 'level' : num(Math.abs(gap))} tone="even" />
        )}{' '}
        {seasonBase({ now, before })}
      </div>
      <div className="season-bars fig">
        {[now, ...(before ? [before] : [])].map((s) => (
          <SeasonBar key={s.year} season={s} longest={longest} current={s === now} />
        ))}
      </div>
      <div className="rows fill">
        <KeyValue label="Hours" value={num(now.hours)} before={before && num(before.hours)} />
        <KeyValue
          label="Climb"
          value={`${num(now.elevation_m)} m`}
          before={before && num(before.elevation_m)}
        />
        <KeyValue label="Rides" value={num(now.rides)} before={before && num(before.rides)} />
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
      <div className="track">
        <div
          className="track-fill"
          style={{
            width: `${(season.km / longest) * 100}%`,
            background: current ? 'var(--chart-1)' : 'var(--chart-2)',
          }}
        />
      </div>
      <span className="season-km">{num(season.km)}</span>
    </>
  );
}

function RecentCard({ rides, total }: { rides: Activity[]; total: number | null }) {
  return (
    <Card
      title="Recent rides"
      aside="~ estimated from power"
      flush
      foot={<More href="#activities">View all {num(total)} rides</More>}
    >
      <table>
        <thead>
          <tr>
            <th className="hide-phone">Date</th>
            <th>Ride</th>
            <th className="hide-phone">Type</th>
            <th className="num hide-phone">Time</th>
            <th className="num hide-phone">km</th>
            <th className="num hide-phone">Climb m</th>
            <th className="num">Load</th>
          </tr>
        </thead>
        <tbody>
          {rides.slice(0, RECENT_ROWS).map((a) => {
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
                <td className="num hide-phone">
                  {a.elevation_gain_m == null ? (
                    <span className="dash">{DASH}</span>
                  ) : (
                    num(a.elevation_gain_m)
                  )}
                </td>
                <td className="num" style={{ fontWeight: 600 }}>
                  {load.figure ?? <span className="dash">{DASH}</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Card>
  );
}

function KeyValue({
  label,
  value,
  before,
}: {
  label: string;
  value: string;
  /** The same of the year before, in grey ahead of it. */
  before?: string | null;
}) {
  return (
    <div className="row row-tight">
      <span>{label}</span>
      <div className="row-figure">
        {before != null && <span className="row-before">{before} →</span>} {value}
      </div>
    </div>
  );
}

/** The final layout with each value a flat bar at its real size: nothing shifts. */
function Loading() {
  return (
    <div className="stack">
      <LoadingStrip names={['Fitness', 'Fatigue', 'Form', 'This week', 'Efficiency']} />
      <Card title="Fitness">
        <div className="skeleton skeleton-plot" style={{ height: CHART_HEIGHT }} />
      </Card>
      <div className="grid grid-1-1-1 trio">
        {['Load by day', 'Form among your days', 'Season'].map((title) => (
          <Card title={title} key={title}>
            <div className="skeleton skeleton-plot" style={{ height: 240 }} />
          </Card>
        ))}
      </div>
    </div>
  );
}
