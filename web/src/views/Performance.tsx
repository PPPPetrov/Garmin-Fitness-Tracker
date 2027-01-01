import { useState, type ReactNode } from 'react';
import {
  useApi,
  type Async,
  type LoadDay,
  type PerformanceReport,
  type PowerCurve,
  type Vo2maxMonth,
} from '../api';
import { LESS_SURE, LineChart, LineLegend } from '../charts/Line';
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
import {
  Card,
  Delta,
  LoadError,
  LoadingStrip,
  MetricStrip,
  Row,
  ScreenTitle,
  type Metric,
} from '../ui';
import { EfficiencyCaption, EfficiencyChart } from './Efficiency';
import {
  EFFICIENCY_INFO,
  efficiencyEmptyText,
  noEstimateReason,
  noPowerFilesText,
  performanceParts,
  rampFlag,
  rampPlace,
  rampSeries,
  vo2maxReading,
} from './performanceCopy';

/* The screen's question: is my body getting stronger, not just busier?

   Built on the dashboard-design skill, with the same differences as Overview.tsx. Best power is
   one table with a column for each span of time, so that "best 5 minutes" cannot be read as two
   different answers on two different cards. */

type MetricId = 'cp' | 'efficiency' | 'ramp' | 'vo2max';

const CHART_HEIGHT = 300;

export function Performance({ syncing }: { syncing: boolean }) {
  const report = useApi<PerformanceReport>('/api/performance');
  const [picked, setPicked] = useState<MetricId | null>(null);

  if (report.state === 'error') {
    return (
      <>
        <ScreenTitle>Performance</ScreenTitle>
        <LoadError what="the performance figures" message={report.message} />
      </>
    );
  }
  if (report.state === 'loading') return <Loading />;

  const { poweredRides, efficiency, criticalPower, ramp, vo2max } = report.data;
  const shows = performanceParts({ poweredRides, efficiencyRides: efficiency.rides });
  const vo2maxNow = vo2maxReading(vo2max);
  const latest = criticalPower.months.at(-1) ?? null;

  const metrics: Metric<MetricId>[] = [];
  if (shows.power) {
    metrics.push({
      id: 'cp',
      name: 'Critical power',
      figure: watts(latest?.cp),
      unit: 'W',
      base: criticalPowerBase(latest),
    });
  }
  if (shows.efficiency) {
    metrics.push({
      id: 'efficiency',
      name: 'Efficiency',
      figure: efficiency.recent == null ? DASH : efficiency.recent.toFixed(2),
      unit: 'W/beat',
      base: <EfficiencyCaption efficiency={efficiency} />,
    });
  }
  metrics.push({
    id: 'ramp',
    name: 'Ramp rate',
    figure: ramp == null ? DASH : signed(ramp.perWeek, 1),
    unit: 'a week',
    base: ramp == null ? 'comes seven weeks after your first ride' : rampPlace(ramp),
    flag: ramp == null ? undefined : rampFlag(ramp),
  });
  if (vo2maxNow) {
    const { change } = vo2maxNow;
    metrics.push({
      id: 'vo2max',
      name: 'VO2 max',
      figure: vo2maxNow.figure,
      unit: 'ml/kg/min',
      /* The month always stands here: after a winter without values it is not a recent one. */
      base: (
        <>
          {vo2maxNow.month}
          {change && (
            <>
              {' '}
              · <Delta value={change.value} text={change.text} tone={change.tone} /> {change.on}
            </>
          )}
        </>
      ),
    });
  }
  const metric = metrics.find((m) => m.id === picked)?.id ?? metrics[0]!.id;

  return (
    <>
      <ScreenTitle>Performance</ScreenTitle>
      <div className="stack">
        <MetricStrip metrics={metrics} selected={metric} onSelect={setPicked} label="Figure to chart" />

        {metric === 'cp' && <CriticalPowerCard report={report.data} syncing={syncing} />}
        {metric === 'efficiency' && (
          <Card title="Efficiency by month" info={EFFICIENCY_INFO}>
            {efficiency.months.length === 0 ? (
              <p className="state">{efficiencyEmptyText(efficiency.thisMonth)}</p>
            ) : (
              <EfficiencyChart months={efficiency.months} height={CHART_HEIGHT} />
            )}
          </Card>
        )}
        {metric === 'ramp' && <RampCard />}
        {metric === 'vo2max' && <Vo2maxCard months={vo2max} label={vo2maxNow?.label} />}

        {shows.power && (
          <div className="grid grid-2-1">
            <BestPowerCard window={criticalPower.window} syncing={syncing} />
            <BehindCard report={report.data} efficiency={shows.efficiency} />
          </div>
        )}

        {shows.note && <p className="state">{shows.note}</p>}
      </div>
    </>
  );
}

/** Garmin's own figure beside ours. A gap between two estimates is not a change, so no arrow. */
function criticalPowerBase(
  latest: PerformanceReport['criticalPower']['months'][number] | null,
): ReactNode {
  if (latest == null) return 'No power files yet';
  if (latest.cp == null) return noEstimateReason(latest.rides);
  return latest.garminFtp == null ? 'last 90 days' : `Garmin’s FTP ${watts(latest.garminFtp)} W`;
}

function CriticalPowerCard({
  report: { criticalPower },
  syncing,
}: {
  report: PerformanceReport;
  syncing: boolean;
}) {
  const months = criticalPower.months;
  const current = months.at(-1)?.month;
  return (
    <Card
      title="Critical power"
      info="The power you could in principle hold for very long, fitted from your best 2, 5, 10 and 20 minutes of the 90 days before. It knows only the efforts you rode: without a hard 5 and 20 minutes in those days it reads low. Garmin’s FTP is as it stood at the time."
      aside={
        <LineLegend
          series={[
            { name: 'Critical power', colour: 'var(--chart-1)' },
            { name: 'Garmin’s FTP', colour: 'var(--chart-2)', dashed: true },
          ]}
        />
      }
    >
      {months.length === 0 ? (
        <p className="state">{noPowerFilesText(syncing)}</p>
      ) : (
        <LineChart
          labels={months.map((m) => monthYear(`${m.month}-01`))}
          tipLabels={months.map((m) =>
            m.month === current
              ? `to ${shortDate(criticalPower.window.to)}`
              : monthYear(`${m.month}-01`, true),
          )}
          height={CHART_HEIGHT}
          yUnit="watts"
          format={(v) => `${Math.round(v)} W`}
          series={[
            {
              name: 'Garmin’s FTP',
              colour: 'var(--chart-2)',
              width: 1.5,
              dashed: true,
              values: months.map((m) => m.garminFtp),
            },
            {
              name: 'Critical power',
              colour: 'var(--chart-1)',
              width: 2.5,
              lead: true,
              values: months.map((m) => m.cp),
            },
          ]}
        />
      )}
    </Card>
  );
}

/** A year of it, and the week more that its first day is counted from. */
const RAMP_DAYS = 365;

function RampCard() {
  const load = useApi<{ rows: LoadDay[] }>(`/api/load?from=${isoDaysAgo(RAMP_DAYS + 7)}`);
  const days = load.state === 'ready' ? load.data.rows : [];
  const all = rampSeries(days);
  /* A short history has no seven days to spare at its start, and there the line has a gap. */
  const skip = Math.max(0, days.length - RAMP_DAYS - 1);
  const shown = days.slice(skip);
  const unsure = shown.map((d) => d.is_estimated === 1);
  return (
    <Card
      title="Ramp rate"
      info="How much fitness changed over the seven days before each day, in Garmin load points. The usual ramp limits are in TSS, which is another scale, so today is placed among your own weeks."
      aside={
        unsure.includes(true) ? (
          <LineLegend series={[{ name: 'Ramp rate', colour: 'var(--chart-1)' }, LESS_SURE]} />
        ) : (
          '1 year'
        )
      }
    >
      {load.state === 'loading' && (
        <div className="skeleton skeleton-plot" style={{ height: CHART_HEIGHT }} />
      )}
      {load.state === 'error' && <LoadError message={load.message} />}
      {load.state === 'ready' &&
        (all.every((v) => v == null) ? (
          <p className="state">The first six weeks are still settling. The line starts after them.</p>
        ) : (
          <LineChart
            labels={shown.map((d) => shortDate(d.local_date))}
            tipLabels={shown.map((d) => longDate(d.local_date))}
            height={CHART_HEIGHT}
            format={(v) => signed(v, 1)}
            reference={{ value: 0 }}
            lessSure={unsure}
            series={[
              {
                name: 'Ramp rate',
                colour: 'var(--chart-1)',
                width: 2,
                lead: true,
                values: all.slice(skip),
              },
            ]}
          />
        ))}
    </Card>
  );
}

function Vo2maxCard({ months, label }: { months: Vo2maxMonth[]; label: string | undefined }) {
  return (
    <Card
      title="VO2 max"
      info="Garmin’s own estimate, which it gives for days with a ride that has both power and heart rate. Each month is the median of those days, and needs 3 of them."
    >
      <LineChart
        labels={months.map((m) => monthYear(`${m.month}-01`))}
        tipLabels={months.map((m) => monthYear(`${m.month}-01`, true))}
        height={CHART_HEIGHT}
        includeZero={false}
        finest={0.1}
        format={(v) => num(v, 1)}
        summary={label}
        series={[
          {
            name: 'VO2 max',
            colour: 'var(--chart-1)',
            width: 2.5,
            lead: true,
            values: months.map((m) => m.median),
          },
        ]}
      />
    </Card>
  );
}

/** The durations a rider talks about, and the four that critical power is fitted from. */
const PEAK_DURATIONS = [5, 60, 120, 300, 600, 1200, 3600];

/** The best power held for each duration, once for each span of time it is asked about. */
function BestPowerCard({
  window,
  syncing,
}: {
  window: PerformanceReport['criticalPower']['window'];
  syncing: boolean;
}) {
  const year = thisYear();
  /* A season in progress is held against the same days of the one before it. */
  const monthDay = isoDaysAgo(0).slice(4);
  const recent = useApi<PowerCurve>(`/api/power-curve?since=${window.from}&to=${window.to}`);
  const season = useApi<PowerCurve>(`/api/power-curve?since=${year}-01-01`);
  const before = useApi<PowerCurve>(
    `/api/power-curve?since=${year - 1}-01-01&to=${year - 1}${monthDay}`,
  );
  const ever = useApi<PowerCurve>('/api/power-curve');

  const curves = [recent, season, before, ever];
  const failed = curves.find((c) => c.state === 'error');
  const rows = PEAK_DURATIONS.map((duration) => ({
    duration,
    recent: peakAt(recent, duration),
    season: peakAt(season, duration),
    before: peakAt(before, duration),
    ever: peakAt(ever, duration),
  })).filter((r) => r.ever != null);
  const heldBack = ever.state === 'ready' ? ever.data.heldBack : 0;

  return (
    <Card
      title="Best power"
      info={`The highest average power held for each duration, from the original ride files. ${year - 1} is counted to the same day as ${year}. ${heldBackNote(heldBack)}`}
      aside="W"
      flush
    >
      {failed?.state === 'error' && <LoadError inset message={failed.message} />}
      {curves.some((c) => c.state === 'loading') && (
        <div className="skeleton skeleton-plot" style={{ height: 340, margin: 16, width: 'auto' }} />
      )}
      {curves.every((c) => c.state === 'ready') && rows.length === 0 && (
        <p className="state" style={{ margin: 16 }}>
          {/* Files that are here and left out are not missing, and another sync may not mend them. */}
          {heldBack > 0 ? heldBackNote(heldBack) : noPowerFilesText(syncing)}
        </p>
      )}
      {curves.every((c) => c.state === 'ready') && rows.length > 0 && (
        <table className="fill">
          <thead>
            <tr>
              <th>Held for</th>
              <th className="num">90 days</th>
              <th className="num">{year}</th>
              <th className="num hide-phone">{year - 1}</th>
              <th className="num hide-phone">Change</th>
              <th className="num">All time</th>
              <th className="num hide-phone">Set on</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              /* The difference of the two figures as displayed: 268.5 and 226.3 are shown as 269
                 and 226, and a change of 42 beside them does not close. */
              const change =
                r.season == null || r.before == null
                  ? null
                  : Math.round(r.season.watts) - Math.round(r.before.watts);
              return (
                <tr key={r.duration}>
                  <td style={{ fontWeight: 500 }}>{durationLabel(r.duration)}</td>
                  <td className="num">
                    <Peak value={r.recent} />
                  </td>
                  <td className="num" style={{ fontWeight: 600 }}>
                    <Peak value={r.season} />
                  </td>
                  <td className="num hide-phone">
                    <Peak value={r.before} />
                  </td>
                  <td className="num hide-phone">
                    {change == null ? (
                      <span className="dash">{DASH}</span>
                    ) : (
                      <span className={change < 0 ? 'bad' : change > 0 ? 'good' : 'even'}>
                        {signed(change)}
                      </span>
                    )}
                  </td>
                  <td className="num" style={{ fontWeight: 600 }}>
                    <Peak value={r.ever} />
                  </td>
                  <td className="num date hide-phone">{longDate(r.ever!.local_date)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </Card>
  );
}

type PeakPoint = PowerCurve['rows'][number] | null;

function Peak({ value }: { value: PeakPoint }) {
  return value == null ? <span className="dash">{DASH}</span> : <>{watts(value.watts)}</>;
}

function peakAt(curve: Async<PowerCurve>, duration: number): PeakPoint {
  if (curve.state !== 'ready') return null;
  return curve.data.rows.find((r) => r.duration_s === duration) ?? null;
}

/** How much riding each figure rests on. */
function BehindCard({
  report: { criticalPower, efficiency, ramp, heldBack },
  efficiency: hasEfficiency,
}: {
  report: PerformanceReport;
  efficiency: boolean;
}) {
  const latest = criticalPower.months.at(-1) ?? null;
  const { thisMonth } = efficiency;
  return (
    <Card
      title="Behind the figures"
      info="How many rides each figure rests on. W′ is the store of work above critical power, which a hard effort spends and an easy spell refills. A ride is left out when the power in its file does not match Garmin’s."
    >
      <div className="rows fill rows-top">
        {latest?.wPrimeJ != null && (
          <Row
            name="W′"
            sub="Above critical power"
            figure={num(latest.wPrimeJ / 1000, 1)}
            unit="kJ"
          />
        )}
        <Row
          name="Critical power"
          sub={`90 days to ${shortDate(criticalPower.window.to)}`}
          figure={num(latest?.rides ?? 0)}
          unit="rides"
        />
        {hasEfficiency && (
          <>
            <Row
              name="Efficiency"
              sub="Road, with heart rate"
              figure={num(efficiency.rides)}
              unit="rides"
            />
            <Row
              name="Efficiency this month"
              sub={`${num(thisMonth.rides)} ${thisMonth.rides === 1 ? 'ride' : 'rides'} so far`}
              figure={thisMonth.median == null ? DASH : thisMonth.median.toFixed(2)}
            />
          </>
        )}
        {ramp != null && (
          <Row
            name="Ramp rate"
            sub="Last six weeks"
            figure={ramp.estimated ? 'Less sure' : 'All measured'}
          />
        )}
        <Row
          name="Left out"
          sub="Power does not match Garmin’s"
          figure={num(heldBack)}
          unit="rides"
        />
      </div>
    </Card>
  );
}

/** The final layout with each value a flat bar at its real size: nothing shifts. */
function Loading() {
  return (
    <>
      <ScreenTitle>Performance</ScreenTitle>
      <div className="stack">
        <LoadingStrip names={['Critical power', 'Efficiency', 'Ramp rate', 'VO2 max']} />
        <Card title="Critical power">
          <div className="skeleton skeleton-plot" style={{ height: CHART_HEIGHT }} />
        </Card>
        <div className="grid grid-2-1">
          {['Best power', 'Behind the figures'].map((title) => (
            <Card title={title} key={title}>
              <div className="skeleton skeleton-plot" style={{ height: 340 }} />
            </Card>
          ))}
        </div>
      </div>
    </>
  );
}
