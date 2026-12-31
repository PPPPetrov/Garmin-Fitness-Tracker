import { useContext, useEffect, useRef, useState } from 'react';
import {
  clearPlan,
  DataVersion,
  planningPath,
  savePlan,
  useApi,
  type PlanningReport,
  type SavedPlan,
} from '../api';
import { LineChart, LineLegend, type Annotation } from '../charts/Line';
import { addDays, DASH, dayDate, num, shortDate, signed } from '../format';
import {
  Card,
  Delta,
  LoadError,
  LoadingStrip,
  MetricStrip,
  Notice,
  Row,
  ScreenTitle,
  Segments,
  type Metric,
} from '../ui';
import { PlanProgressCards } from './PlanProgress';
import { formCaption, planningFinding, pointsText, wayRows } from './planningCopy';
import {
  cleanName,
  isAnotherPlan,
  ISO_DATE,
  lastDays,
  levelsWith,
  moveEvent,
  planIsSettled,
  PRESETS,
  presetOf,
  presetPhases,
  switchFor,
  TAPER_DAYS,
  TAPER_PCT,
  type Preset,
} from './planningScenario';

/** How far ahead an event may be, as the server checks it. */
const HORIZON_DAYS = 180;

/** How long a name may be, as the server checks it. */
const NAME_MAX = 60;

/** How long the controls wait for the rider to stop changing them before saving. */
const DEBOUNCE_MS = 400;

const INFO = {
  projection:
    "The same arithmetic as the history, fed an assumed load instead of a measured one. It says what would happen if you rode exactly like this, not what to ride. Form is what you carry into a day, before that day's riding, as on Overview.",
  way: "Form and fitness as you carry them into each day, before that day's riding.",
  scenario:
    'Rest, Usual and Taper are names for common shapes, not advice. The load is spread evenly across the days. Real riding is not, and a hard ride a day or two before the event leaves form lower than shown. The usual is your own last four weeks, not a target, and a saved plan keeps the one it began with. Every change is saved.',
};

/* The screen's question: where will I be on the day that matters?

   Built on the dashboard-design skill, with the same differences as Overview.tsx. The figures of
   the strip pick no chart here: they are all read off the one projection under them. */

const CHART_HEIGHT = 300;
const FIGURES = ['Form on the day', 'Fitness on the day', 'Peak form', 'To go'];

export function Planning() {
  /* The saved plan or the default, read on the first load, after a clear and after a sync. Every
     change is saved, and the save returns the report, so nothing else is read. */
  const [loads, setLoads] = useState(0);
  const latest = useApi<PlanningReport | null>(planningPath(null), [loads]);

  /* The report on the page: the last one loaded, or the one the last save returned. It stays
     while the next save is on its way or when it is refused, so the skeletons show only on
     the first load. Undefined until the first report; null when there is no history. */
  const [shown, setShown] = useState<PlanningReport | null | undefined>(undefined);
  const [draft, setDraft] = useState<SavedPlan | null>(null);
  /* The preset the rider chose. Kept apart from the draft, because a custom scenario can
     match a preset and must still show its controls. */
  const [preset, setPreset] = useState<Preset>('rest');
  /* What the next report is for. 'replace' puts it on the controls: the first load, and a clear.
     'refresh' brings the figures up to date after a sync, and leaves the controls alone unless
     they no longer show the plan the figures are of. */
  const awaited = useRef<'replace' | 'refresh' | null>('replace');
  const version = useContext(DataVersion);
  const shownVersion = useRef(version);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /* Counts the saves sent, so a reply that has been overtaken by a later one is dropped. */
  const sent = useRef(0);
  /* A change waiting out the debounce, or a save on its way. */
  const [pending, setPending] = useState(false);
  const [saving, setSaving] = useState(0);
  const [clearing, setClearing] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (latest.state !== 'ready' || !awaited.current) return;
    const report = latest.data;
    const day = report ? addDays(report.start.date, 1) : '';
    /* The controls hold dates counted from today, so on a new day they are set again too. */
    const sameDay = report != null && shown?.start.date === report.start.date;
    const figuresOnly =
      awaited.current === 'refresh' && sameDay && draft != null && !isAnotherPlan(draft, report, day);
    awaited.current = null;
    setShown(report);
    if (figuresOnly) return;
    const next = report ? draftFrom(report, day) : null;
    setDraft(next);
    if (next) setPreset(presetOf(next, day));
    setClearing(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latest]);

  /* New rides change the projection. A change not saved yet is left alone: its own save will
     bring the new figures. */
  useEffect(() => {
    if (shownVersion.current === version) return;
    shownVersion.current = version;
    if (awaited.current === null && planIsSettled({ draft, pending, saving, saveError })) {
      awaited.current = 'refresh';
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);

  useEffect(() => () => clearTimeout(timer.current), []);

  /** Change the controls, and save once they have been still for a moment. */
  function edit(next: SavedPlan) {
    if (awaited.current === 'refresh') awaited.current = null;
    setDraft(next);
    setSaveError(null);
    clearTimeout(timer.current);
    /* A date field part-way through being typed is not a date yet: wait for one. */
    if (!ISO_DATE.test(next.eventDate)) {
      setPending(false);
      return;
    }
    setPending(true);
    timer.current = setTimeout(() => {
      setPending(false);
      void save(next);
    }, DEBOUNCE_MS);
  }

  async function save(plan: SavedPlan) {
    sent.current += 1;
    const n = sent.current;
    setSaving((count) => count + 1);
    try {
      const saved = await savePlan({ ...plan, name: cleanName(plan.name) });
      if (n === sent.current) setShown(saved);
    } catch (error) {
      if (n === sent.current) setSaveError(error instanceof Error ? error.message : String(error));
    } finally {
      setSaving((count) => count - 1);
    }
  }

  async function clear() {
    setSaveError(null);
    clearTimeout(timer.current);
    setPending(false);
    setClearing(true);
    try {
      await clearPlan();
      awaited.current = 'replace';
      setLoads((n) => n + 1);
    } catch (error) {
      setClearing(false);
      setSaveError(error instanceof Error ? error.message : String(error));
    }
  }

  if (shown === undefined) {
    if (latest.state !== 'error') return <Loading />;
    return (
      <>
        <ScreenTitle>Planning</ScreenTitle>
        <LoadError what="the projection" message={latest.message} />
      </>
    );
  }
  if (shown === null || !draft) {
    return (
      <>
        <ScreenTitle>Planning</ScreenTitle>
        <p className="state">No rides yet, so there is nothing to project from.</p>
      </>
    );
  }

  const report = shown;
  const { usual, event, peak } = report;
  /* Today from the report's own dates, not the browser clock: the day after the start. */
  const today = addDays(report.start.date, 1);
  const name = cleanName(draft.name);
  const busy = pending || saving > 0;
  const datesOk = ISO_DATE.test(draft.eventDate);
  /* At most a day short of today, so the first share always holds a day. */
  const maxLast = datesOk ? Math.max(0, daysBetween(today, draft.eventDate) - 1) : 0;
  const last = datesOk ? lastDays(draft) : 0;

  function choose(next: Preset) {
    setPreset(next);
    if (next !== 'custom' && draft && datesOk) {
      edit({ ...draft, ...presetPhases(next, draft.eventDate, today) });
    }
  }

  const toGo = daysBetween(today, event.date);
  const change = Number(event.fitnessChange.toFixed(1));
  const metrics: Metric[] = [
    {
      id: 'form',
      name: FIGURES[0]!,
      figure: signed(event.form, 1),
      base: formCaption(event),
    },
    {
      id: 'fitness',
      name: FIGURES[1]!,
      figure: num(event.fitness, 1),
      /* A fall in a hypothetical is neither good nor bad, so the change stays grey. */
      base: (
        <>
          <Delta
            value={change}
            text={change === 0 ? 'level' : num(Math.abs(change), 1)}
            tone="even"
          />{' '}
          {change === 0 ? 'with' : 'on'} this morning
        </>
      ),
    },
    {
      id: 'peak',
      name: FIGURES[2]!,
      figure: signed(peak.form, 1),
      base: peak.date === event.date ? 'on the day itself' : shortDate(peak.date),
    },
    {
      id: 'togo',
      name: FIGURES[3]!,
      figure: num(toGo),
      unit: toGo === 1 ? 'day' : 'days',
      base: `${dayDate(event.date)}${name ? ` · ${name}` : ''}`,
    },
  ];

  return (
    <>
      <ScreenTitle>Planning</ScreenTitle>

      <div className="stack">
        {report.past && (
          <Notice
            title={`Your event on ${shortDate(report.past)} has passed`}
            detail="What stands here is a scenario to start from, not your saved plan. Change it, and it becomes the new plan."
          />
        )}

        <MetricStrip metrics={metrics} label="On the day" />

        <div className="grid grid-2-1">
          <Card
            title="Projection"
            info={INFO.projection}
            aside={
              <LineLegend
                series={[
                  { name: 'Form', colour: 'var(--chart-1)' },
                  { name: 'Fitness', colour: 'var(--chart-2)', dashed: true },
                  {
                    name: 'Projected',
                    colour: 'var(--chart-1-dim)',
                    title: 'An assumed load, not a measured one',
                  },
                ]}
              />
            }
          >
            <ProjectionChart report={report} today={today} name={name} />
          </Card>

          <Card title="Scenario" info={INFO.scenario}>
            <div className="controls">
              <label className="control">
                <span className="control-label">Name</span>
                <input
                  className="field"
                  type="text"
                  maxLength={NAME_MAX}
                  placeholder="What the day is"
                  value={draft.name ?? ''}
                  onChange={(e) => edit({ ...draft, name: e.target.value })}
                />
              </label>

              <label className="control">
                <span className="control-label">Event date</span>
                <input
                  className="field"
                  type="date"
                  min={addDays(today, 1)}
                  max={addDays(today, HORIZON_DAYS)}
                  value={draft.eventDate}
                  onChange={(e) => {
                    const eventDate = e.target.value;
                    if (!ISO_DATE.test(eventDate)) return edit({ ...draft, eventDate });
                    /* Move from the last whole date, so a half-typed one does not count. */
                    const from = datesOk ? draft : { ...draft, eventDate: report.scenario.eventDate };
                    edit({ ...draft, ...moveEvent(from, preset, eventDate, today) });
                  }}
                />
              </label>

              <div className="control">
                <span className="control-label">Plan</span>
                <Segments options={PRESETS} value={preset} onChange={choose} label="Plan" fill />
                {preset !== 'custom' && (
                  <span className="caption">{presetCaption(preset, usual.perWeek)}</span>
                )}
              </div>

              {preset === 'custom' && (
                <>
                  <Phase
                    label="Ride"
                    value={draft.beforePct}
                    perWeek={usual.perWeek}
                    onChange={(beforePct) => edit({ ...draft, beforePct })}
                  />
                  <label className="control">
                    <span className="control-label">Last days</span>
                    <input
                      className="field"
                      type="number"
                      min={0}
                      max={maxLast}
                      step={1}
                      disabled={!datesOk}
                      value={last}
                      onChange={(e) => {
                        const days = Number(e.target.value);
                        if (e.target.value === '' || !Number.isFinite(days)) return;
                        const clamped = Math.min(maxLast, Math.max(0, Math.round(days)));
                        edit({ ...draft, switchDate: switchFor(draft.eventDate, clamped, today) });
                      }}
                    />
                    <span className="caption">
                      {last === 0
                        ? 'No change: the same share to the day'
                        : `${num(last)} ${last === 1 ? 'day' : 'days'} from ${shortDate(draft.switchDate)}, at the share below`}
                    </span>
                  </label>
                  {last > 0 && (
                    <Phase
                      label="Then ride"
                      value={draft.afterPct}
                      perWeek={usual.perWeek}
                      onChange={(afterPct) => edit({ ...draft, afterPct })}
                    />
                  )}
                </>
              )}

              {saveError && (
                <p className="state state-error" role="alert">
                  {saveError}
                </p>
              )}

              <div className="control-actions">
                <span className="caption">
                  {busy ? 'Saving…' : savedText(report, today)}
                </span>
                {report.plan && (
                  <button
                    className="text-button"
                    type="button"
                    onClick={clear}
                    disabled={clearing || busy}
                  >
                    Clear plan
                  </button>
                )}
              </div>
            </div>
          </Card>
        </div>

        {report.progress && (
          <PlanProgressCards progress={report.progress} name={report.plan?.name ?? null} />
        )}

        <div className="grid grid-2-1">
          <WayCard report={report} today={today} />
          <Card
            title="What this rests on"
            info="The usual is your own last four weeks."
          >
            <div className="rows fill rows-top">
              <Row
                name="The usual"
                sub={`${num(usual.rides)} ${usual.rides === 1 ? 'ride' : 'rides'}, ${shortDate(usual.from)} to ${shortDate(usual.to)}`}
                figure={num(usual.perWeek)}
                unit="a week"
              />
              {usual.unmeasured > 0 && (
                <Row
                  name="Not measured"
                  sub="No load, so the usual reads low"
                  figure={num(usual.unmeasured)}
                  unit={usual.unmeasured === 1 ? 'ride' : 'rides'}
                />
              )}
              <Row
                name="Less sure"
                sub="Estimated or unmeasured rides in the six weeks before"
                figure={
                  report.lessSureUntil == null ? 'No' : `until ${shortDate(report.lessSureUntil)}`
                }
              />
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}

/** The days worth a look between now and the event. */
function WayCard({ report, today }: { report: PlanningReport; today: string }) {
  const cell = (value: number | null, print: (v: number) => string) =>
    value == null ? <span className="dash">{DASH}</span> : print(value);
  return (
    <Card title="Along the way" info={INFO.way} flush>
      <table className="fill">
        <thead>
          <tr>
            <th>Day</th>
            <th>Date</th>
            <th className="num">Form</th>
            <th className="num">Fitness</th>
          </tr>
        </thead>
        <tbody>
          {wayRows(report, today).map((row) => (
            <tr key={row.name}>
              <td style={{ fontWeight: 500 }}>{row.name}</td>
              <td className="date fig">{row.date == null ? 'Not before it' : dayDate(row.date)}</td>
              <td className="num" style={{ fontWeight: 600 }}>
                {cell(row.form, (v) => signed(v, 1))}
              </td>
              <td className="num">{cell(row.fitness, (v) => num(v, 1))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

/**
 * The first draft of the controls: what was projected, named after the saved plan when that
 * is what was projected. The dates come from the projection, so a saved switch that has gone
 * by reads as today, as the server projected it.
 */
function draftFrom(report: PlanningReport, today: string): SavedPlan {
  const { eventDate, switchDate, beforePct, afterPct, source } = report.scenario;
  const name = source === 'saved' ? (report.plan?.name ?? null) : null;
  const draft = { name, eventDate, switchDate, beforePct, afterPct };
  /* A custom scenario that switches today has an empty first phase, which the custom
     controls would still show. Say it as its one share to the day instead: the same days. */
  if (switchDate === today && presetOf(draft, today) === 'custom') {
    return { ...draft, beforePct: afterPct, switchDate: eventDate };
  }
  return draft;
}

/** Whether the controls hold the saved plan, and the day it is counted from. */
function savedText({ plan, scenario }: PlanningReport, today: string): string {
  /* Once its event has been, the saved plan is no longer the one on the controls. */
  if (scenario.source !== 'saved') return 'Changes are saved as you make them';
  const from = plan?.phases[0]?.from;
  if (from === undefined) return 'Saved';
  const day = from === today ? 'today' : from === addDays(today, 1) ? 'tomorrow' : shortDate(from);
  return `Saved, counted from ${day}`;
}

/** What a preset rides, in points. */
function presetCaption(preset: Exclude<Preset, 'custom'>, perWeek: number): string {
  if (preset === 'rest') return 'No riding from today';
  if (preset === 'usual') return `${pointsText(100, perWeek)}, to the day`;
  return `${pointsText(100, perWeek)}, then ${pointsText(TAPER_PCT, perWeek)} for the last ${TAPER_DAYS} days`;
}

/** Whole days from one ISO date to another, in UTC so no daylight-saving hour counts. */
function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86_400_000);
}

/** Form and fitness through the last 42 days and on to the event, the projection dimmed. */
function ProjectionChart({
  report,
  today,
  name,
}: {
  report: PlanningReport;
  today: string;
  name: string | null;
}) {
  const { series, scenario } = report;
  const last = series.length - 1;
  const firstProjected = series.findIndex((d) => d.projected);
  const dimFrom = firstProjected < 0 ? undefined : firstProjected;
  const at = (date: string) => series.findIndex((d) => d.date === date);

  const annotations: Annotation[] = [];
  const todayIndex = at(today);
  if (todayIndex >= 0) {
    annotations.push({ index: todayIndex, value: series[todayIndex]!.form, label: 'today' });
  }
  /* No switch marker when the switch is today (the today marker is it) or the event day
     (the after phase is empty, and the event marker is there). */
  const switchIndex = at(scenario.switchDate);
  if (scenario.switchDate !== today && switchIndex >= 0 && switchIndex !== last) {
    annotations.push({
      index: switchIndex,
      value: series[switchIndex]!.form,
      label: `${scenario.afterPct}%`,
    });
  }
  annotations.push({ index: last, value: series[last]!.form, label: name ?? 'event' });

  return (
    <LineChart
      labels={series.map((d) => shortDate(d.date))}
      tipLabels={series.map((d) => `${dayDate(d.date)}${d.projected ? ' · projected' : ''}`)}
      height={CHART_HEIGHT}
      summary={planningFinding(report, today)}
      format={(v) => num(v, 1)}
      annotations={annotations}
      series={[
        {
          name: 'Fitness',
          colour: 'var(--chart-2)',
          width: 1.5,
          dashed: true,
          values: series.map((d) => d.fitness),
          dimFrom,
          dimColour: 'var(--chart-2-dim)',
        },
        {
          name: 'Form',
          colour: 'var(--chart-1)',
          width: 2.5,
          values: series.map((d) => d.form),
          dimFrom,
          dimColour: 'var(--chart-1-dim)',
        },
      ]}
    />
  );
}

/** One share of the usual load, as a few segments, with what the choice is in points. */
function Phase({
  label,
  value,
  perWeek,
  onChange,
}: {
  label: string;
  value: number;
  perWeek: number;
  onChange: (pct: number) => void;
}) {
  return (
    <div className="control">
      <span className="control-label">{label}</span>
      <Segments
        options={levelsWith(value).map((pct) => ({ id: String(pct), label: `${pct}%` }))}
        value={String(value)}
        onChange={(pct) => onChange(Number(pct))}
        label={label}
        fill
      />
      <span className="caption">{pointsText(value, perWeek)}</span>
    </div>
  );
}

/** The final layout with each value a flat bar at its real size: nothing shifts. */
function Loading() {
  return (
    <>
      <ScreenTitle>Planning</ScreenTitle>
      <div className="stack">
        <LoadingStrip names={FIGURES} />
        <div className="grid grid-2-1">
          <Card title="Projection">
            <div className="skeleton skeleton-plot" style={{ height: CHART_HEIGHT }} />
          </Card>
          <Card title="Scenario">
            {Array.from({ length: 4 }, (_, i) => (
              <div className="skeleton skeleton-row" key={i} style={{ width: '100%' }} />
            ))}
          </Card>
        </div>
        <div className="grid grid-2-1">
          {['Along the way', 'What this rests on'].map((title) => (
            <Card title={title} key={title}>
              <div className="skeleton skeleton-plot" style={{ height: 200 }} />
            </Card>
          ))}
        </div>
      </div>
    </>
  );
}
