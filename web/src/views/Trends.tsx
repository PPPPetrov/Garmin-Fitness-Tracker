import { useState } from 'react';
import {
  useApi,
  type Async,
  type RideType,
  type Season,
  type Status,
  type Week,
  type ZoneKind,
  type ZonesData,
} from '../api';
import { ColumnLegend, Columns } from '../charts/Columns';
import { ZoneRows } from '../charts/Mini';
import {
  addDays,
  isoDaysAgo,
  longDate,
  mondayOf,
  monthYear,
  num,
  pct,
  shortDate,
  thisYear,
  typeName,
} from '../format';
import { seasonHref } from '../route';
import {
  Card,
  Delta,
  LoadError,
  LoadingStrip,
  MetricStrip,
  ScreenTitle,
  Segments,
  type Metric,
} from '../ui';
import { everyWeek, firstMonday, RANGES, totalOf, YEAR_OF_WEEKS, type Range } from './ranges';
import { biggestWeeks, loadSources, onYearBefore, TOTALS, type TotalId } from './trendsCopy';
import { hardShare, mainZones, ZONES } from './zonesCopy';

/* The screen's question: how much have I ridden, and what kind of riding was it?

   Built on the dashboard-design skill, with the same differences as Overview.tsx, and one more:
   the figures of a range are held against the same weeks a year before and not the span just
   before it, as twelve weeks of autumn against twelve of summer say only that it is autumn. */

const CHART_HEIGHT = 300;
const BIGGEST = 5;

export function Trends() {
  const today = isoDaysAgo(0);
  const monday = mondayOf(today);
  const yearAgo = addDays(today, -YEAR_OF_WEEKS);

  const weeks = useApi<{ rows: Week[] }>('/api/weeks');
  /* This week a year ago, only as far into it as today, so that both sides are as long. */
  const partWeek = useApi<{ rows: Week[] }>(
    `/api/weeks?from=${addDays(monday, -YEAR_OF_WEEKS)}&to=${yearAgo}`,
  );
  const [rangeId, setRangeId] = useState<Range['id']>('1y');
  const [picked, setPicked] = useState<TotalId>('hours');
  const range = RANGES.find((r) => r.id === rangeId)!;

  const title = (
    <ScreenTitle
      beside={
        <Segments options={RANGES} value={rangeId} onChange={setRangeId} label="Date range" />
      }
    >
      Trends
    </ScreenTitle>
  );

  if (weeks.state === 'error') {
    return (
      <>
        {title}
        <LoadError what="the weeks" message={weeks.message} />
      </>
    );
  }
  if (weeks.state === 'loading' || partWeek.state === 'loading') {
    return (
      <>
        {title}
        <Loading />
      </>
    );
  }

  const rows = weeks.data.rows;
  const first = rows[0]?.week_start;
  if (first == null) {
    return (
      <>
        {title}
        <p className="state">No rides imported yet.</p>
      </>
    );
  }

  const from = firstMonday(range, today) ?? first;
  const shown = everyWeek(rows, from, monday);
  const lastBefore = addDays(monday, -YEAR_OF_WEEKS);
  /* All of it has no year before, and neither has a rider in their first one. */
  const before =
    range.weeks == null || partWeek.state !== 'ready'
      ? null
      : everyWeek(
          [...rows.filter((w) => w.week_start < lastBefore), ...partWeek.data.rows],
          addDays(from, -YEAR_OF_WEEKS),
          lastBefore,
        );
  const now = totalOf(shown);
  const then = before && totalOf(before);

  const metrics: Metric<TotalId>[] = TOTALS.map(({ id, name, unit }) => {
    const change = then && onYearBefore(now, then, id);
    return {
      id,
      name,
      figure: num(now[id]),
      unit: unit === 'points' ? undefined : unit || undefined,
      base: change ? (
        /* More riding is neither better nor worse, so the change stays grey. */
        <>
          <Delta value={change.value} text={change.text} tone="even" />{' '}
          {change.value === 0 ? 'with' : 'on'} last year
        </>
      ) : range.weeks == null ? (
        `since ${monthYear(first, true)}`
      ) : (
        range.label
      ),
    };
  });

  return (
    <>
      {title}
      <div className="stack">
        <MetricStrip metrics={metrics} selected={picked} onSelect={setPicked} label="Total to chart" />
        <TotalCard
          id={picked}
          weeks={shown}
          before={then != null && then.rides > 0 ? before : null}
          range={range}
          monday={monday}
        />
        <div className="grid grid-1-1-1 trio">
          <ZonesCard range={range} from={from} />
          <TypesCard />
          <BiggestCard weeks={shown} range={range} />
        </div>
        <SeasonsCard />
      </div>
    </>
  );
}

const ABOUT: Partial<Record<TotalId, string>> = {
  hours: 'Garmin ride time, not moving time: a long café stop counts.',
  load_points:
    'Garmin training load, estimated from power on rides without heart rate.',
};

/** One total by week, with the same weeks of the year before behind it. */
function TotalCard({
  id,
  weeks,
  before,
  range,
  monday,
}: {
  id: TotalId;
  weeks: Week[];
  before: Week[] | null;
  range: Range;
  monday: string;
}) {
  const { name, unit, decimals } = TOTALS.find((t) => t.id === id)!;
  const axis = weeks.map((w) =>
    range.weeks == null ? monthYear(w.week_start) : shortDate(w.week_start),
  );
  return (
    <Card
      title={`${name} by week`}
      info={`${ABOUT[id] ?? ''} Weeks start on Monday.${
        before ? ' Behind each week, in grey, is the same one a year before.' : ''
      }`.trim()}
      aside={
        <ColumnLegend
          marks={[
            { name, colour: 'var(--chart-1)' },
            { name: 'This week', colour: 'var(--accent)' },
            ...(before ? [{ name: 'Last year', colour: 'var(--chart-2-dim)' }] : []),
          ]}
        />
      }
    >
      <Columns
        labels={axis}
        short={axis}
        tipLabels={weeks.map(
          (w) => `Week of ${longDate(w.week_start)}${w.week_start === monday ? ' · so far' : ''}`,
        )}
        name={name}
        values={weeks.map((w) => w[id])}
        colour="var(--chart-1)"
        current={weeks.length - 1}
        behind={before && { name: 'Last year', values: before.map((w) => w[id]) }}
        unit={unit}
        decimals={decimals}
        summary={`${name} in each of the last ${weeks.length} weeks, ${num(totalOf(weeks)[id])} ${unit} in all${before ? `, against ${num(totalOf(before)[id])} in the same weeks a year before` : ''}`}
        height={CHART_HEIGHT}
      />
    </Card>
  );
}

/** The range as a card says it, where "All" alone would leave the question of what. */
const spanName = (range: Range) => (range.weeks == null ? 'All time' : range.label);

function ZonesCard({ range, from }: { range: Range; from: string }) {
  const zones = useApi<ZonesData>(`/api/zones?from=${from}`, [from]);
  /* Until one is chosen, the kind that saw more of the riding in this range. */
  const [chosen, setChosen] = useState<ZoneKind | null>(null);
  const kind = chosen ?? (zones.state === 'ready' ? mainZones(zones.data) : 'heartRate');
  const reading = zones.state === 'ready' ? zones.data[kind] : null;
  const hard = reading && hardShare(reading.period);
  const hardBefore = reading && range.weeks != null ? hardShare(reading.previous) : null;

  return (
    <Card
      title="Time in zone"
      info={`Shares are of the time recorded in a zone, not of the ride.${
        reading?.period.coverage == null
          ? ''
          : ` The zones cover ${pct(reading.period.coverage, 1)} of the time on the rides that have them.`
      } A ride can have heart rate, power or both. Where a zone begins is set in your Garmin profile.`}
      aside={
        reading != null &&
        reading.period.rides > 0 && (
          <span className="fig">
            {num(reading.period.rides)} of {num(reading.period.ridesTotal)} rides
          </span>
        )
      }
    >
      <div className="zone-kinds">
        <Segments
          options={[
            { id: 'heartRate', label: ZONES.heartRate.tab },
            { id: 'power', label: ZONES.power.tab },
          ]}
          value={kind}
          onChange={setChosen}
          label="Zones by"
          fill
        />
      </div>
      {zones.state === 'error' && <LoadError message={zones.message} />}
      {zones.state === 'loading' && (
        <div className="skeleton skeleton-plot" style={{ height: 250 }} />
      )}
      {reading != null && hard == null && <p className="state">{ZONES[kind].none}</p>}
      {reading != null && hard != null && (
        <>
          <div className="figure figure-mid">
            {pct(hard, 1)}
            <span className="unit">{ZONES[kind].hard}</span>
          </div>
          <div className="caption fig">
            {hardBefore == null ? spanName(range) : `${pct(hardBefore, 1)} in ${range.before}`}
          </div>
          <ZoneRows
            seconds={reading.period.seconds}
            zoneSeconds={reading.period.zoneSeconds}
            print={(seconds) => `${num(seconds / 3600, 1)} h`}
          />
        </>
      )}
    </Card>
  );
}

const SOURCES = [
  { id: 'measured', name: 'Measured' },
  { id: 'estimated', name: 'Estimated' },
  { id: 'unmeasured', name: 'Not measured' },
] as const;

/** Every ride by its type, each bar split by how the load of its rides came to be. */
function TypesCard() {
  const types = useApi<{ rows: RideType[] }>('/api/types');
  const status = useApi<Status>('/api/status');
  const rows = types.state === 'ready' ? types.data.rows : [];
  const sources = loadSources(rows);
  const most = Math.max(1, ...rows.map((t) => t.n));
  const otherSports = status.state === 'ready' ? status.data.otherSports : 0;

  return (
    <Card
      title="Rides by type"
      info="Split by where the training load of a ride comes from. Garmin works it out from heart rate; without that it is estimated from power, on a scale taken from your own rides that have both. A ride with neither is missing from fitness, fatigue and form."
      aside="All time"
    >
      {types.state === 'loading' && (
        <div className="skeleton skeleton-plot" style={{ height: 300 }} />
      )}
      {types.state === 'error' && <LoadError message={types.message} />}
      {rows.length > 0 && (
        <>
          <div className="bars bars-spread">
            {rows.map((t) => {
              const split = {
                measured: t.n - t.estimated - t.unmeasured,
                estimated: t.estimated,
                unmeasured: t.unmeasured,
              };
              return (
                <div key={t.activity_type}>
                  <div className="bar-row-head">
                    <span className="bar-row-label">{typeName(t.activity_type)}</span>
                    <span className="bar-row-figures">
                      <span className="share">{pct(t.n, sources.total)}</span>
                      <b>{num(t.n)}</b>
                    </span>
                  </div>
                  <div
                    className="track split"
                    role="img"
                    aria-label={SOURCES.map((s) => `${split[s.id]} ${s.name.toLowerCase()}`).join(', ')}
                    title={SOURCES.map((s) => `${num(split[s.id])} ${s.name.toLowerCase()}`).join(' · ')}
                  >
                    {SOURCES.map(
                      (s) =>
                        split[s.id] > 0 && (
                          <i
                            key={s.id}
                            className={s.id}
                            style={{ width: `${(split[s.id] / most) * 100}%` }}
                          />
                        ),
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="split-legend fig">
            {SOURCES.map((s) => (
              <div key={s.id}>
                <span className="split">
                  <i className={s.id} />
                </span>
                {s.name}
                <b>{num(sources[s.id])}</b>
              </div>
            ))}
            {otherSports > 0 && (
              <div>
                <span />
                Other sports, not counted
                <b>{num(otherSports)}</b>
              </div>
            )}
          </div>
        </>
      )}
    </Card>
  );
}

function BiggestCard({ weeks, range }: { weeks: Week[]; range: Range }) {
  const rows = biggestWeeks(weeks, BIGGEST);
  return (
    <Card
      title="Biggest weeks"
      info="By Garmin ride time, Monday to Sunday."
      aside={spanName(range)}
      flush
    >
      {rows.length === 0 ? (
        <p className="state" style={{ margin: 16 }}>
          No rides in this range.
        </p>
      ) : (
        <table className={rows.length === BIGGEST ? 'fill' : undefined}>
          <thead>
            <tr>
              <th>Week of</th>
              <th className="num">Rides</th>
              <th className="num">Load</th>
              <th className="num">Hours</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((w) => (
              <tr key={w.week_start}>
                <td className="fig" style={{ fontWeight: 500 }}>
                  {longDate(w.week_start)}
                </td>
                <td className="num">{num(w.rides)}</td>
                <td className="num">{num(w.load_points)}</td>
                <td className="num" style={{ fontWeight: 600 }}>
                  {num(w.hours, 1)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}

function SeasonsCard() {
  const seasons: Async<{ rows: Season[] }> = useApi('/api/seasons');
  const rows = seasons.state === 'ready' ? seasons.data.rows : [];
  const most = Math.max(1, ...rows.map((s) => s.km));
  return (
    <Card
      title="Season by season"
      info="Each year counted only as far into it as today, so this one is not measured against twelve months of the last."
      aside="To this day of each year"
      flush
    >
      {seasons.state === 'error' && <LoadError inset message={seasons.message} />}
      {rows.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Year</th>
              <th className="season-bar hide-phone" aria-hidden="true" />
              <th className="num">km</th>
              <th className="num">Hours</th>
              <th className="num">Climb m</th>
              <th className="num">Rides</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.year} className="linked">
                <td className="fig" style={{ fontWeight: 500 }}>
                  <a className="row-link" href={seasonHref(s.year)}>
                    {s.year}
                  </a>
                </td>
                <td className="season-bar hide-phone" aria-hidden="true">
                  <div className="track">
                    <div
                      className="track-fill"
                      style={{
                        width: `${(s.km / most) * 100}%`,
                        background: s.year === thisYear() ? undefined : 'var(--chart-2)',
                      }}
                    />
                  </div>
                </td>
                <td className="num" style={{ fontWeight: 600 }}>
                  {num(s.km)}
                </td>
                <td className="num">{num(s.hours)}</td>
                <td className="num">{num(s.elevation_m)}</td>
                <td className="num">{num(s.rides)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}

/** The final layout with each value a flat bar at its real size: nothing shifts. */
function Loading() {
  return (
    <div className="stack">
      <LoadingStrip names={TOTALS.map((t) => t.name)} />
      <Card title="Hours by week">
        <div className="skeleton skeleton-plot" style={{ height: CHART_HEIGHT }} />
      </Card>
      <div className="grid grid-1-1-1 trio">
        {['Time in zone', 'Rides by type', 'Biggest weeks'].map((name) => (
          <Card title={name} key={name}>
            <div className="skeleton skeleton-plot" style={{ height: 300 }} />
          </Card>
        ))}
      </div>
    </div>
  );
}
