import { useState } from 'react';
import {
  useApi,
  type LoadDay,
  type RideType,
  type Season,
  type Week,
  type ZoneKind,
  type ZoneReading,
  type ZonesData,
} from '../api';
import { LineChart, LineLegend } from '../charts/Line';
import {
  DASH,
  isoDaysAgo,
  longDate,
  monthYear,
  num,
  pct,
  shortDate,
  signed,
  typeName,
} from '../format';
import { seasonHref } from '../route';
import { Card, LoadError } from '../ui';
import { emptyText, trendsSubtitle } from './trendsCopy';
import { hardShare, mainZones, ZONES } from './zonesCopy';

const RANGES = [
  { id: '12w', label: '12 weeks', phrase: 'the last 12 weeks', days: 84 },
  { id: '1y', label: '1 year', phrase: 'the last year', days: 365 },
  { id: 'all', label: 'All', phrase: 'the whole history', days: 3000 },
] as const;

/* As tall as the two share cards stacked beside it, so the row ends on one line with no
   empty space under the chart. */
const FORM_PLOT_HEIGHT = 480;

/* As tall as the seven power zones beside it, for the same reason. */
const LOAD_PLOT_HEIGHT = 390;

/** The screen's question: how has the load moved over this period? */
export function Trends() {
  const [range, setRange] = useState<(typeof RANGES)[number]>(RANGES[1]);
  const from = isoDaysAgo(range.days);

  const load = useApi<{ rows: LoadDay[] }>(`/api/load?from=${from}`, [range.id]);
  const weeks = useApi<{ rows: Week[] }>(`/api/weeks?from=${from}`, [range.id]);
  const types = useApi<{ rows: RideType[] }>('/api/types');
  const seasons = useApi<{ rows: Season[] }>('/api/seasons');
  const zones = useApi<ZonesData>(`/api/zones?from=${from}`, [range.id]);
  /* Until one is chosen, the kind that saw more of the riding in this range. */
  const [chosenZones, setChosenZones] = useState<ZoneKind | null>(null);
  const zoneKind = chosenZones ?? (zones.state === 'ready' ? mainZones(zones.data) : 'heartRate');
  const zoneReading = zones.state === 'ready' ? zones.data[zoneKind] : null;

  const rows = load.state === 'ready' ? load.data.rows : [];
  const wide = range.days > 200;
  const axisLabels = rows.map((r) => (wide ? monthYear(r.local_date) : shortDate(r.local_date)));
  const tipLabels = rows.map((r) => longDate(r.local_date));

  const latest = rows[rows.length - 1] ?? null;
  const peakIndex = rows.reduce(
    (best, r, i) => (r.fitness > (rows[best]?.fitness ?? -Infinity) ? i : best),
    0,
  );
  const peak = rows[peakIndex] ?? null;
  const estimated = rows.filter((r) => r.is_estimated === 1).length;

  const weekRows = weeks.state === 'ready' ? weeks.data.rows : [];
  const rides = weekRows.reduce((total, w) => total + w.rides, 0);
  const hoursTotal = weekRows.reduce((total, w) => total + w.hours, 0);

  const biggest = [...weekRows].sort((a, b) => b.hours - a.hours).slice(0, 5);
  const typeRows = types.state === 'ready' ? types.data.rows : [];
  const noTypes = emptyText(types, 'No rides imported yet.');
  const noSeasons = emptyText(seasons, 'No rides imported yet.');
  const noWeeks = emptyText(weeks, 'No weeks in this range.');

  const seasonRows = seasons.state === 'ready' ? seasons.data.rows : [];
  /* The bar and the percentage beside it are the same number, so a row can never say
     two things: here the share of all rides, below the share of that type's own rides. */
  const typeTotal = typeRows.reduce((sum, t) => sum + t.n, 0);

  return (
    <>
      <div className="title-row">
        <div className="title-block">
          <h1>Trends</h1>
          <p className="subtitle">{trendsSubtitle(load, range.phrase)}</p>
        </div>
        <div className="title-actions">
          <div className="seg" role="group" aria-label="Date range">
            {RANGES.map((r) => (
              <button
                key={r.id}
                type="button"
                aria-pressed={r.id === range.id}
                onClick={() => setRange(r)}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="stack">
        <div className="grid grid-6">
          <Figure
            label="Fitness"
            value={latest ? num(latest.fitness) : DASH}
            note="42-day average"
          />
          <Figure
            label="Fatigue"
            value={latest ? num(latest.fatigue) : DASH}
            note="7-day average"
          />
          <Figure
            label="Form"
            value={latest ? signed(Math.round(latest.form)) : DASH}
            note="Fitness minus fatigue"
          />
          <Figure
            label="Peak fitness"
            value={peak ? num(peak.fitness) : DASH}
            note={
              peak
                ? `Reached ${longDate(peak.local_date)}`
                : (emptyText(load, 'No days in range') ?? '\u00a0')
            }
          />
          <Figure
            label="Rides"
            value={weeks.state === 'ready' ? num(rides) : DASH}
            note="In this range"
          />
          <Figure
            label="Hours"
            value={weeks.state === 'ready' ? num(hoursTotal, 0) : DASH}
            note="Garmin ride time"
          />
        </div>

        <div className="grid grid-2-1">
          <Card
            title="Training load"
            info="Fitness is the 42-day weighted average of daily training load; fatigue is the 7-day one, so it rises and falls first."
            aside={
              <LineLegend
                series={[
                  { name: 'Fitness', colour: 'var(--chart-1)' },
                  { name: 'Fatigue', colour: 'var(--chart-2)' },
                ]}
              />
            }
          >
            {load.state === 'loading' && (
              <div className="skeleton skeleton-plot" style={{ height: LOAD_PLOT_HEIGHT }} />
            )}
            {load.state === 'error' && <LoadError message={load.message} />}
            {load.state === 'ready' && rows.length === 0 && (
              <p className="state">No days in this range.</p>
            )}
            {load.state === 'ready' && rows.length > 0 && (
              <>
                <LineChart
                  labels={axisLabels}
                  tipLabels={tipLabels}
                  height={LOAD_PLOT_HEIGHT}
                  yUnit="points"
                  annotations={
                    peak
                      ? [
                          {
                            index: peakIndex,
                            value: peak.fitness,
                            label: `Peak ${num(peak.fitness)}`,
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
                  {estimated > 0 ? (
                    <>
                      <span className="fig">{num(estimated)}</span> of{' '}
                      <span className="fig">{num(rows.length)}</span> days are less sure: a ride in
                      the 42 days before them was estimated from power or not measured at all.
                    </>
                  ) : (
                    'Every ride behind this range has a measured load.'
                  )}
                </p>
              </>
            )}
          </Card>

          <Card
            title="Time in zone"
            info={
              <>
                What kind of riding this was, rather than how much. A ride can have heart rate,
                power or both, so neither has to cover all of it.
                Shares are of the time recorded in a zone, not of the ride. Where a zone begins is
                set in your Garmin profile.
              </>
            }
            aside={
              zoneReading != null &&
              zoneReading.period.rides > 0 && (
                <span>
                  <span className="fig">{num(zoneReading.period.rides)}</span> of{' '}
                  <span className="fig">{num(zoneReading.period.ridesTotal)}</span> rides
                </span>
              )
            }
          >
            <div className="seg seg-fill zone-kinds" role="group" aria-label="Zones by">
              {(['heartRate', 'power'] as const).map((kind) => (
                <button
                  key={kind}
                  type="button"
                  aria-pressed={kind === zoneKind}
                  onClick={() => setChosenZones(kind)}
                >
                  {ZONES[kind].tab}
                </button>
              ))}
            </div>
            {zones.state === 'error' && <LoadError message={zones.message} />}
            {zones.state === 'loading' && (
              <div className="skeleton skeleton-plot" style={{ height: 305 }} />
            )}
            {zoneReading != null && zoneReading.period.rides === 0 && (
              <p className="state">{ZONES[zoneKind].none}</p>
            )}
            {zoneReading != null && zoneReading.period.rides > 0 && (
              <>
                <div className={zoneKind === 'power' ? 'bars bars-tight' : 'bars'}>
                  {zoneReading.period.seconds.map((seconds, i) => (
                    <div key={i}>
                      <div className="bar-row-head">
                        <span className="bar-row-label">Zone {i + 1}</span>
                        <span className="bar-row-figures">
                          <span className="share">
                            {pct(seconds, zoneReading.period.zoneSeconds)}
                          </span>
                          <b>{num(seconds / 3600, 1)} h</b>
                        </span>
                      </div>
                      <div className="track">
                        <div
                          className="track-fill"
                          style={{
                            width: `${(seconds / Math.max(1, zoneReading.period.zoneSeconds)) * 100}%`,
                            background: `var(--zone-${i + 1})`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
                <p className="note">{zoneNote(zoneKind, zoneReading)}</p>
              </>
            )}
          </Card>
        </div>

        <div className="grid grid-2-1">
          <Card
            title="Form"
            info="Fitness minus fatigue, as both stood yesterday. Above the dashed line you are fresh; below it you are carrying the week's work."
          >
            {load.state === 'loading' && (
              <div className="skeleton skeleton-plot" style={{ height: FORM_PLOT_HEIGHT }} />
            )}
            {load.state === 'ready' && rows.length > 0 && (
              <LineChart
                labels={axisLabels}
                tipLabels={tipLabels}
                height={FORM_PLOT_HEIGHT}
                yUnit="points"
                reference={{ value: 0 }}
                format={(v) => signed(Math.round(v))}
                series={[
                  {
                    name: 'Form',
                    colour: 'var(--chart-1)',
                    width: 2,
                    values: rows.map((r) => r.form),
                  },
                ]}
              />
            )}
          </Card>

          <div className="column">
            <Card
              title="Rides by type"
              info="All time, as a share of every ride."
              aside="All time"
            >
              {types.state === 'error' && <LoadError message={types.message} />}
              {noTypes ? (
                <p className="state">{noTypes}</p>
              ) : (
                <div className="bars">
                  {typeRows.map((t) => (
                    <ShareBar
                      key={t.activity_type}
                      label={typeName(t.activity_type)}
                      share={t.n / Math.max(1, typeTotal)}
                      shareText={pct(t.n, typeTotal)}
                      figure={num(t.n)}
                    />
                  ))}
                </div>
              )}
            </Card>
            <Card
              title="Rides without a measured load"
              info="Rides with no training load from Garmin, or no heart-rate strap for more than ten minutes, as a share of each type's own. Those with a power meter are estimated from it; the rest are missing from the curve."
            >
              {types.state === 'error' && <LoadError message={types.message} />}
              {noTypes ? (
                <p className="state">{noTypes}</p>
              ) : (
                <div className="bars">
                  {typeRows.map((t) => {
                    const without = t.estimated + t.unmeasured;
                    return (
                      <ShareBar
                        key={t.activity_type}
                        label={typeName(t.activity_type)}
                        share={without / Math.max(1, t.n)}
                        shareText={pct(without, t.n)}
                        figure={num(without)}
                        muted
                      />
                    );
                  })}
                </div>
              )}
            </Card>
          </div>
        </div>

        <div className="grid grid-1-1">
          <Card
            title="Season by season"
            info="Each year counted only as far into it as today, so this one is not measured against twelve months of the last."
            aside="To this date in each year"
            flush
          >
            {seasons.state === 'error' && (
              <LoadError inset message={seasons.message} />
            )}
            {noSeasons && (
              <p className="state" style={{ margin: 16 }}>
                {noSeasons}
              </p>
            )}
            {seasonRows.length > 0 && (
              <table>
                <thead>
                  <tr>
                    <th>Year</th>
                    <th className="num">Rides</th>
                    <th className="num">Hours</th>
                    <th className="num">km</th>
                    <th className="num">Climb m</th>
                  </tr>
                </thead>
                <tbody>
                  {seasonRows.map((s) => (
                    <tr key={s.year} className="linked">
                      <td className="fig" style={{ fontWeight: 500 }}>
                        <a className="row-link" href={seasonHref(s.year)}>
                          {s.year}
                        </a>
                      </td>
                      <td className="num">{num(s.rides)}</td>
                      <td className="num">{num(s.hours, 0)}</td>
                      <td className="num">{num(s.km, 0)}</td>
                      <td className="num">{num(s.elevation_m, 0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>

          <Card
            title="Biggest weeks"
            info="The heaviest weeks in this range, by Garmin ride time."
            aside={
              range.id === 'all' ? 'All time' : range.id === '1y' ? 'Last year' : 'Last 12 weeks'
            }
            flush
          >
            {weeks.state === 'error' && (
              <LoadError inset message={weeks.message} />
            )}
            {noWeeks && (
              <p className="state" style={{ margin: 16 }}>
                {noWeeks}
              </p>
            )}
            {biggest.length > 0 && (
              <table>
                <thead>
                  <tr>
                    <th>Week of</th>
                    <th className="num">Rides</th>
                    <th className="num">Hours</th>
                    <th className="num">Load</th>
                  </tr>
                </thead>
                <tbody>
                  {biggest.map((w) => (
                    <tr key={w.week_start}>
                      <td className="fig" style={{ fontWeight: 500 }}>
                        {longDate(w.week_start)}
                      </td>
                      <td className="num">{num(w.rides)}</td>
                      <td className="num" style={{ fontWeight: 600 }}>
                        {num(w.hours, 1)}
                      </td>
                      <td className="num">{num(w.load_points)}</td>
                    </tr>
                  ))}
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
 * Whether the shape has moved, against the span of equal length immediately before this
 * one. Compared as shares, not hours: the two spans carry zones on different numbers of
 * rides, so the time behind them is not the same quantity.
 */
function zoneNote(kind: ZoneKind, { period, previous }: ZoneReading): React.ReactNode {
  const hard = ZONES[kind].hard;
  const now = hardShare(period);
  const then = hardShare(previous);

  return (
    <>
      The zones cover{' '}
      <span className="fig">{period.coverage == null ? DASH : pct(period.coverage, 1)}</span> of
      the time on those rides.
      {now != null && then != null && (
        <>
          {' '}
          {hard.replace('z', 'Z')} were <span className="fig">{pct(now, 1)}</span> of it, against{' '}
          <span className="fig">{pct(then, 1)}</span> in the span before.
        </>
      )}
    </>
  );
}

function ShareBar({
  label,
  share,
  shareText,
  figure,
  muted,
}: {
  label: string;
  share: number;
  shareText: string;
  figure: string;
  /** A share that is a problem, not a quantity: drawn in grey so it does not read as data won. */
  muted?: boolean;
}) {
  return (
    <div>
      <div className="bar-row-head">
        <span className="bar-row-label">{label}</span>
        <span className="bar-row-figures">
          <span className="share">{shareText}</span>
          <b>{figure}</b>
        </span>
      </div>
      <div className="track">
        <div
          className="track-fill"
          style={{
            width: `${share * 100}%`,
            background: muted ? 'var(--chart-2)' : undefined,
          }}
        />
      </div>
    </div>
  );
}

function Figure({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <Card title={label}>
      <div className="figure figure-sm">{value}</div>
      <div className="caption">{note}</div>
    </Card>
  );
}
