import type { ReactNode } from 'react';
import { useApi, type Async, type PerformanceReport, type PowerCurve } from '../api';
import { LineChart, LineLegend } from '../charts/Line';
import { MiniLines } from '../charts/Mini';
import {
  DASH,
  durationLabel,
  heldBackNote,
  isoDaysAgo,
  longDate,
  monthYear,
  num,
  shortDate,
  signed,
  thisYear,
  watts,
} from '../format';
import { Card, Delta, LoadError } from '../ui';
import { EfficiencyCaption } from './EfficiencyCaption';
import {
  efficiencyEmptyText,
  noEstimateReason,
  noFindingText,
  noPowerFilesText,
  noPowerFinding,
  noSeasonPowerText,
  performanceParts,
  spanLabel,
  vo2maxReading,
  type Vo2maxReading,
} from './performanceCopy';

/** The grid for one to four figures side by side. */
const FIGURE_GRID = ['', 'grid-1-1', 'grid-1-1-1', 'grid-1-1-1-1'];

/** The screen's question: is my body getting stronger, not just busier? */
export function Performance({ syncing }: { syncing: boolean }) {
  const report = useApi<PerformanceReport>('/api/performance');

  if (report.state === 'error') return <Failed message={report.message} />;
  if (report.state === 'loading') return <Loading />;

  const { poweredRides, efficiency, criticalPower, ramp, vo2max, heldBack } = report.data;
  const shows = performanceParts({ poweredRides, efficiencyRides: efficiency.rides });
  const vo2maxNow = vo2maxReading(vo2max);
  const figures = [shows.power, shows.efficiency, true, vo2maxNow != null].filter(Boolean).length;
  const cpMonths = criticalPower.months;
  const latest = cpMonths[cpMonths.length - 1] ?? null;
  const currentMonth = latest?.month;
  const effMonths = efficiency.months;

  return (
    <>
      <div className="title-row">
        <div className="title-block">
          <h1>Performance</h1>
          <p className="subtitle">{performanceFinding(report.data)}</p>
        </div>
      </div>

      <div className="stack">
        <div className={`grid ${FIGURE_GRID[figures - 1]}`}>
          {shows.power && (
            <Card
              title="Critical power"
              info="The power you could in principle hold indefinitely, fitted from your best 2, 5, 10 and 20 minutes of the last 90 days. W′ is the store of work above it."
            >
              <div className="figure">
                {latest?.cp == null ? DASH : watts(latest.cp)}
                {latest?.cp != null && <span className="unit"> W</span>}
              </div>
              <div className="caption">{criticalPowerCaption(latest)}</div>
            </Card>
          )}

          {shows.efficiency && (
            <Card
              title="Efficiency"
              info="Normalized power per heartbeat on road rides, over the latest three full months with 5 rides that have both. More watts for the same heartbeat means a better aerobic engine."
            >
              <div className="figure">
                {efficiency.recent == null ? DASH : efficiency.recent.toFixed(2)}
                {efficiency.recent != null && <span className="unit"> W per beat</span>}
              </div>
              <div className="caption">
                <EfficiencyCaption efficiency={efficiency} />
              </div>
            </Card>
          )}

          <Card
            title="Ramp rate"
            info="How much fitness changed over the last seven days, placed against every week you have measured. The usual ramp limits are in TSS, a different scale from Garmin's load points."
            aside={ramp ? shortDate(ramp.date) : undefined}
          >
            <div className="figure">
              {ramp == null ? DASH : signed(ramp.perWeek, 1)}
              {ramp != null && <span className="unit"> a week</span>}
            </div>
            <div className="caption">
              {ramp == null
                ? 'Comes seven weeks after your first ride'
                : `${
                    ramp.perWeek >= 0
                      ? `Faster than ${ramp.percentile}% of your weeks`
                      : `Steeper fall than ${ramp.percentAbove}% of your weeks`
                  }`}
            </div>
          </Card>

          {vo2maxNow && (
            <Card
              title="VO2 max"
              info="Garmin's own estimate, which it gives on rides with both power and heart rate. Each month is the median of its rides, and needs 3 of them."
              aside={vo2maxNow.month}
            >
              <div className="figure-line">
                <div>
                  <div className="figure">
                    {vo2maxNow.figure}
                    <span className="unit"> ml/kg/min</span>
                  </div>
                  <div className="caption">
                    <Vo2maxCaption change={vo2maxNow.change} />
                  </div>
                </div>
                {vo2maxNow.change && (
                  <MiniLines
                    height={52}
                    includeZero={false}
                    label={vo2maxNow.label}
                    series={[
                      {
                        name: 'VO2 max',
                        colour: 'var(--chart-1)',
                        values: vo2max.map((m) => m.median),
                      },
                    ]}
                  />
                )}
              </div>
            </Card>
          )}
        </div>

        {shows.power && (
          <div className="grid grid-2-1">
            <Card
              title="Critical power and Garmin's FTP"
              info="Ours from your own best efforts, Garmin's as it stood on the same day. It only knows the efforts you rode: without a hard 5- and 20-minute effort in the last 90 days it reads low."
              aside={
                <LineLegend
                  series={[
                    { name: 'Critical power', colour: 'var(--chart-1)' },
                    { name: "Garmin's FTP", colour: 'var(--chart-2)' },
                  ]}
                />
              }
            >
              {cpMonths.length === 0 ? (
                <p className="state">{noPowerFilesText(syncing)}</p>
              ) : (
                <>
                  <LineChart
                    labels={cpMonths.map((m) => monthYear(`${m.month}-01`))}
                    tipLabels={cpMonths.map((m) =>
                      m.month === currentMonth
                        ? `to ${shortDate(criticalPower.window.to)}`
                        : monthYear(`${m.month}-01`, true),
                    )}
                    height={300}
                    yUnit="watts"
                    format={(v) => `${Math.round(v)} W`}
                    series={[
                      {
                        name: "Garmin's FTP",
                        colour: 'var(--chart-2)',
                        width: 1.5,
                        values: cpMonths.map((m) => m.garminFtp),
                      },
                      {
                        name: 'Critical power',
                        colour: 'var(--chart-1)',
                        width: 2.5,
                        values: cpMonths.map((m) => m.cp),
                      },
                    ]}
                  />
                  <p className="note">
                    {latest?.cp == null ? (
                      `${noEstimateReason(latest?.rides ?? 0)}, so there is no estimate for now.`
                    ) : (
                      <>
                        From <span className="fig">{num(latest.rides)}</span> rides in the 90 days to{' '}
                        {shortDate(criticalPower.window.to)}.
                      </>
                    )}
                  </p>
                </>
              )}
            </Card>

            <PowerBySeason filesRead={cpMonths.length > 0} syncing={syncing} />
          </div>
        )}

        {shows.power && (
          <div className={shows.efficiency ? 'grid grid-2-1' : 'grid'}>
            {shows.efficiency && (
              <Card
                title="Efficiency by month"
                info="The median of each month's road rides with heart rate, in watts per beat. Indoor rides are left out because heart rate runs differently on a trainer, and heat raises heart rate, so a hot month reads lower."
              >
                {effMonths.length === 0 ? (
                  <p className="state">{efficiencyEmptyText(efficiency.thisMonth)}</p>
                ) : (
                  <>
                    <LineChart
                      labels={effMonths.map((m) => monthYear(`${m.month}-01`))}
                      tipLabels={effMonths.map((m) => monthYear(`${m.month}-01`, true))}
                      height={300}
                      yUnit="W per beat"
                      includeZero={false}
                      format={(v) => v.toFixed(2)}
                      series={[
                        {
                          name: 'Efficiency',
                          colour: 'var(--chart-1)',
                          width: 2.5,
                          values: effMonths.map((m) => m.median),
                        },
                      ]}
                    />
                    <p className="note">
                      <span className="fig">{num(efficiency.rides)}</span> road rides with heart rate since{' '}
                      {monthYear(`${effMonths[0]!.month}-01`, true)}. Months with fewer than 3 are left
                      out.{' '}
                      {efficiency.thisMonth.rides > 0 && (
                        <>
                          {monthYear(`${efficiency.thisMonth.month}-01`, true).split(' ')[0]} so far:{' '}
                          <span className="fig">
                            {efficiency.thisMonth.median == null
                              ? DASH
                              : efficiency.thisMonth.median.toFixed(2)}
                          </span>{' '}
                          from <span className="fig">{num(efficiency.thisMonth.rides)}</span>{' '}
                          {efficiency.thisMonth.rides === 1 ? 'ride' : 'rides'}.
                        </>
                      )}
                    </p>
                  </>
                )}
              </Card>
            )}

            <Card
              title="What these rest on"
              info="The efforts behind today's critical power, the rides behind efficiency, and whether the ramp rate rests on measured rides."
            >
              <div className="rows">
                {[120, 300, 600, 1200].map((duration) => {
                  const best = criticalPower.window.bests.find((b) => b.durationS === duration);
                  return (
                    <div className="row" key={duration}>
                      <div className="row-main">
                        <div className="row-name">Best {durationLabel(duration)}</div>
                        <div className="row-sub">{best ? longDate(best.date) : 'None in 90 days'}</div>
                      </div>
                      <div className="row-figure">
                        {best ? (
                          <>
                            {watts(best.watts)}
                            <span className="unit"> W</span>
                          </>
                        ) : (
                          <span className="dash">{DASH}</span>
                        )}
                      </div>
                    </div>
                  );
                })}
                {shows.efficiency && (
                  <div className="row">
                    <div className="row-main">
                      <div className="row-name">Efficiency rides</div>
                      <div className="row-sub">This month, of all with heart rate</div>
                    </div>
                    <div className="row-figure">
                      {num(efficiency.thisMonth.rides)}
                      <span className="unit"> of {num(efficiency.rides)}</span>
                    </div>
                  </div>
                )}
                {ramp?.estimated && (
                  <div className="row">
                    <div className="row-main">
                      <div className="row-name">Ramp rate</div>
                      <div className="row-sub">Not every ride was measured</div>
                    </div>
                    <div className="row-figure">Less sure</div>
                  </div>
                )}
                <div className="row">
                  <div className="row-main">
                    <div className="row-name">Left out</div>
                    <div className="row-sub">Rides whose power does not match Garmin's</div>
                  </div>
                  <div className="row-figure">{num(heldBack)}</div>
                </div>
              </div>
            </Card>
          </div>
        )}

        {shows.note && <p className="note">{shows.note}</p>}
      </div>
    </>
  );
}

/** The one fact on this screen that most needs attention, by these rules in order. */
function performanceFinding({
  poweredRides,
  efficiency,
  criticalPower,
  ramp,
}: PerformanceReport): ReactNode {
  const latest = criticalPower.months[criticalPower.months.length - 1] ?? null;

  if (ramp != null && ramp.percentile >= 90) {
    return (
      <>
        Fitness is building faster than on 9 in 10 of your weeks:{' '}
        <strong className="fig">{signed(ramp.perWeek, 1)}</strong> a week.
      </>
    );
  }
  if (poweredRides === 0) return noPowerFinding(ramp?.perWeek ?? null);
  /* A finding is about now, so a figure from before a winter without heart rate is not one. */
  if (
    efficiency.current &&
    efficiency.change != null &&
    efficiency.recent != null &&
    efficiency.before != null &&
    Math.abs(efficiency.change) >= 0.03
  ) {
    return (
      <>
        Efficiency is {efficiency.change > 0 ? 'up' : 'down'}{' '}
        <strong className="fig">{Math.round(Math.abs(efficiency.change) * 100)}%</strong> on{' '}
        {spanLabel(efficiency.beforeSpan, thisYear())}: <strong className="fig">{efficiency.recent.toFixed(2)}</strong> watts
        per beat against <span className="fig">{efficiency.before.toFixed(2)}</span>.
      </>
    );
  }
  if (latest?.cp != null) {
    if (latest.garminFtp == null) {
      return (
        <>
          Critical power is <strong className="fig">{watts(latest.cp)} W</strong>.
        </>
      );
    }
    const gap = Math.round(latest.cp) - Math.round(latest.garminFtp);
    return (
      <>
        Critical power is <strong className="fig">{watts(latest.cp)} W</strong>
        {gap === 0 ? (
          ", level with Garmin's estimate."
        ) : (
          <>
            , <span className="fig">{Math.abs(gap)} W</span> {gap < 0 ? 'under' : 'over'} Garmin's
            estimate.
          </>
        )}
      </>
    );
  }
  if (efficiency.current && efficiency.recent != null && efficiency.before != null) {
    return (
      <>
        Efficiency is level with {spanLabel(efficiency.beforeSpan, thisYear())}:{' '}
        <strong className="fig">{efficiency.recent.toFixed(2)}</strong> watts per beat.
      </>
    );
  }
  return noFindingText(criticalPower.months.length > 0, latest?.rides ?? 0);
}

function criticalPowerCaption(
  latest: PerformanceReport['criticalPower']['months'][number] | null,
): ReactNode {
  if (latest == null) return 'No power files yet';
  if (latest.cp == null || latest.wPrimeJ == null) return noEstimateReason(latest.rides);
  const wPrime = `W′ ${(latest.wPrimeJ / 1000).toFixed(1)} kJ`;
  if (latest.garminFtp == null) return wPrime;
  const gap = Math.round(latest.cp) - Math.round(latest.garminFtp);
  return (
    <>
      {wPrime} ·{' '}
      {/* Ours under Garmin's is not bad training, so a gap below stays grey. */}
      <Delta value={gap} text={`${Math.abs(gap)} W`} tone={gap > 0 ? 'good' : 'even'} />{' '}
      {gap === 0 ? "level with Garmin's FTP" : `${gap < 0 ? 'under' : 'over'} Garmin's FTP`}
    </>
  );
}

function Vo2maxCaption({ change }: { change: Vo2maxReading['change'] }) {
  if (change == null) return <>Nothing earlier to compare</>;
  return (
    <>
      <Delta value={change.value} text={change.text} tone={change.tone} /> {change.on}
    </>
  );
}

/** The six durations a rider actually talks about. */
const PEAK_DURATIONS = [5, 60, 300, 600, 1200, 3600];

/** This year's bests against the same months of last year. Moved here from Trends. */
function PowerBySeason({ filesRead, syncing }: { filesRead: boolean; syncing: boolean }) {
  /* A season in progress is held against the same span of the one before it. */
  const todayIso = isoDaysAgo(0);
  const year = thisYear();
  const monthDay = todayIso.slice(4);

  const thisSeason = useApi<PowerCurve>(`/api/power-curve?since=${year}-01-01`);
  const lastSeason = useApi<PowerCurve>(
    `/api/power-curve?since=${year - 1}-01-01&to=${year - 1}${monthDay}`,
  );

  const failed = thisSeason.state === 'error' ? thisSeason : lastSeason;

  const powerBySeason = PEAK_DURATIONS.map((duration) => ({
    duration,
    now: peakAt(thisSeason, duration),
    before: peakAt(lastSeason, duration),
  })).filter((p) => p.now != null || p.before != null);
  const heldBack =
    (thisSeason.state === 'ready' ? thisSeason.data.heldBack : 0) +
    (lastSeason.state === 'ready' ? lastSeason.data.heldBack : 0);

  return (
    <Card
      title="Best power by season"
      info="This year against the same months of last year, from the original ride files. Only rides with a power meter are in it."
      flush
    >
      {failed.state === 'error' && <LoadError inset message={failed.message} />}
      {powerBySeason.length === 0 ? (
        thisSeason.state === 'ready' &&
        lastSeason.state === 'ready' &&
        heldBack === 0 && (
          <p className="state" style={{ margin: 16 }}>
            {noSeasonPowerText({ filesRead, syncing, year })}
          </p>
        )
      ) : (
        <table>
          <thead>
            <tr>
              <th>Duration</th>
              <th className="num">{year}</th>
              <th className="num">{year - 1}</th>
              <th className="num">Change</th>
            </tr>
          </thead>
          <tbody>
            {powerBySeason.map((p) => (
              <tr key={p.duration}>
                <td style={{ fontWeight: 500 }}>{durationLabel(p.duration)}</td>
                <td className="num" style={{ fontWeight: 600 }}>
                  {p.now == null ? <span className="dash">{DASH}</span> : `${watts(p.now)} W`}
                </td>
                <td className="num">
                  {p.before == null ? <span className="dash">{DASH}</span> : `${watts(p.before)} W`}
                </td>
                <td className="num">
                  {p.now == null || p.before == null ? (
                    <span className="dash">{DASH}</span>
                  ) : (
                    /* The difference of the two figures as displayed, not of the
                       raw ones: 268.5 and 226.3 are shown as 269 and 226, and a
                       change of 42 beside them does not close. */
                    <span className={p.now < p.before ? 'bad' : 'good'}>
                      {signed(Math.round(p.now) - Math.round(p.before))}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {heldBack > 0 && (
        <p className="note" style={{ margin: '4px 16px 12px' }}>
          {heldBackNote(heldBack)}
        </p>
      )}
    </Card>
  );
}

function peakAt(curve: Async<PowerCurve>, duration: number): number | null {
  if (curve.state !== 'ready') return null;
  return curve.data.rows.find((r) => r.duration_s === duration)?.watts ?? null;
}

function Failed({ message }: { message: string }) {
  return (
    <>
      <div className="title-row">
        <div className="title-block">
          <h1>Performance</h1>
          <p className="subtitle">Your figures could not be loaded.</p>
        </div>
      </div>
      <LoadError what="the performance figures" message={message} />
    </>
  );
}

/** The final layout with each value a flat bar at its real size: nothing shifts. */
function Loading() {
  return (
    <>
      <div className="title-row">
        <div className="title-block">
          <h1>Performance</h1>
          <p className="subtitle">Loading your figures…</p>
        </div>
      </div>
      <div className="stack">
        <div className="grid grid-1-1-1-1">
          {['Critical power', 'Efficiency', 'Ramp rate', 'VO2 max'].map((label) => (
            <Card title={label} key={label}>
              <div className="skeleton skeleton-value" />
              <div className="caption">&nbsp;</div>
            </Card>
          ))}
        </div>
        <div className="grid grid-2-1">
          <Card title="Critical power and Garmin's FTP">
            <div className="skeleton skeleton-plot" style={{ height: 300 }} />
          </Card>
          <Card title="Best power by season">
            <div className="skeleton skeleton-plot" style={{ height: 300 }} />
          </Card>
        </div>
        <div className="grid grid-2-1">
          <Card title="Efficiency by month">
            <div className="skeleton skeleton-plot" style={{ height: 220 }} />
          </Card>
          <Card title="What these rest on">
            {Array.from({ length: 6 }, (_, i) => (
              <div className="skeleton skeleton-row" key={i} style={{ width: '100%' }} />
            ))}
          </Card>
        </div>
      </div>
    </>
  );
}
