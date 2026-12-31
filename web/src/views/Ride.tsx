import { useState, type ReactNode } from 'react';
import { useApi, type RideDetail, type ZoneKind } from '../api';
import { RangeTrack, ZoneRows } from '../charts/Mini';
import { duration, durationLabel, fullRideName, pct, typeName, watts } from '../format';
import {
  Card,
  Info,
  LoadError,
  LoadingStrip,
  MetricStrip,
  More,
  Segments,
  type Metric,
} from '../ui';
import {
  comparedWith,
  dayNote,
  dayRows,
  effortRows,
  powerRows,
  rideFigures,
  rideWhen,
  tooFew,
  zoneKinds,
  zoneTime,
  type PowerRow,
} from './rideCopy';
import { hardShare, ZONES } from './zonesCopy';

/* The screen's question: was this ride hard or easy for me?

   Built on the dashboard-design skill, with the same differences as Overview.tsx. Its main figures
   stand beside the usual ride of its kind, and pick no chart. What a ride has no data for is not
   drawn, so a trainer ride without a strap and a mountain bike ride without power are both whole
   screens. */
export function Ride({ id }: { id: number }) {
  const ride = useApi<RideDetail>(`/api/activities/${id}`, [id]);

  return (
    <>
      <div className="title-row">
        <div className="title-block">
          {ride.state === 'ready' ? (
            <>
              <h1 className="ride-name">
                {fullRideName(
                  ride.data.activity.activity_name,
                  typeName(ride.data.activity.activity_type),
                )}
              </h1>
              <div className="subtitle fig">
                {[
                  rideWhen(ride.data.activity),
                  tooFew(ride.data.activity.activity_type, ride.data.compared),
                ]
                  .filter(Boolean)
                  .join(' · ')}
                <Info>{comparedWith(ride.data.activity.activity_type, ride.data.compared)}</Info>
              </div>
            </>
          ) : (
            <h1>Ride</h1>
          )}
        </div>
        <div className="title-actions">
          <More href="#activities" back>
            All rides
          </More>
        </div>
      </div>

      {ride.state === 'loading' && <Loading />}
      {ride.state === 'error' && <LoadError what="this ride" message={ride.message} />}
      {ride.state === 'ready' && <Cards ride={ride.data} />}
    </>
  );
}

function Cards({ ride }: { ride: RideDetail }) {
  const kinds = zoneKinds(ride.zones);
  const power = powerRows(ride.powerCurve);
  const effort = effortRows(ride.activity);

  const effortCard = effort.length > 0 && (
    <Card title="Effort">
      <div className="rows">
        {effort.map((r) => (
          <Row key={r.label} label={r.label} unit={r.unit}>
            {r.value}
          </Row>
        ))}
      </div>
    </Card>
  );
  const dayCard = ride.day != null && <DayCard ride={ride} day={ride.day} />;

  return (
    <div className="stack">
      <MetricStrip metrics={figuresOf(ride)} label="This ride" />

      {kinds.length + power.length > 0 ? (
        <div className="grid grid-2-1">
          <div className="column ride-column">
            {kinds.length > 0 && <ZonesCard zones={ride.zones} kinds={kinds} />}
            {power.length > 0 && <PowerCard rows={power} />}
            {/* Without the zones the power alone is shorter than the list beside it. */}
            {kinds.length === 0 && dayCard}
          </div>
          <div className="column ride-column">
            {effortCard}
            {kinds.length > 0 && dayCard}
          </div>
        </div>
      ) : (
        <div className="grid ride-facts">
          {effortCard}
          {dayCard}
        </div>
      )}
    </div>
  );
}

/** Each main figure with the line it stands on among the rides like it. */
function figuresOf(ride: RideDetail): Metric[] {
  return rideFigures(ride).map(({ title, figure, unit, aside, usual }) => ({
    id: title,
    name: title,
    figure,
    unit: unit ?? undefined,
    picture: usual && <RangeTrack dot={usual.dot} mark={usual.mark} label={usual.label} />,
    base: [usual?.text, aside].filter(Boolean).join(' · ') || undefined,
  }));
}

function ZonesCard({ zones, kinds }: { zones: RideDetail['zones']; kinds: ZoneKind[] }) {
  /* Until one is chosen, the kind that recorded more of the ride. */
  const [chosen, setChosen] = useState<ZoneKind | null>(null);
  const kind = chosen != null && kinds.includes(chosen) ? chosen : kinds[0]!;
  const { seconds, zoneSeconds } = zones[kind]!;
  const hard = hardShare({ seconds, zoneSeconds });

  return (
    <Card
      title="Time in zone"
      info="Shares are of the time recorded in a zone, not of the whole ride: paused time falls into none. Where a zone begins is set in your Garmin profile."
      aside={kinds.length === 1 ? ZONES[kind].tab : undefined}
    >
      {kinds.length > 1 && (
        <div className="zone-kinds">
          <Segments
            options={(['heartRate', 'power'] as const).map((k) => ({ id: k, label: ZONES[k].tab }))}
            value={kind}
            onChange={setChosen}
            label="Zones by"
            fill
          />
        </div>
      )}
      <div className="figure figure-mid">
        {pct(hard ?? 0, 1)}
        <span className="unit">{ZONES[kind].hard}</span>
      </div>
      <div className="caption fig">of {duration(zoneSeconds)} recorded</div>
      <ZoneRows seconds={seconds} zoneSeconds={zoneSeconds} print={zoneTime} />
    </Card>
  );
}

/** Bars against the best of the year before, or a plain list when there is no such year. */
function PowerCard({ rows }: { rows: PowerRow[] }) {
  const compared = rows.some((r) => r.share != null);
  return (
    <Card
      title="Best power in this ride"
      info="Against the best power you held for as long in the year before, on any ride with a power meter."
    >
      <div className={compared ? 'bars' : 'rows'}>
        {rows.map((r) =>
          compared ? (
            <div key={r.durationS}>
              <div className="bar-row-head">
                <span className="bar-row-label">{durationLabel(r.durationS)}</span>
                <span className="bar-row-figures">
                  {r.note != null && <span className="share">{r.note}</span>}
                  <b>{watts(r.watts)} W</b>
                </span>
              </div>
              {r.share != null && (
                <div className="track">
                  <div className="track-fill" style={{ width: `${r.share * 100}%` }} />
                </div>
              )}
            </div>
          ) : (
            <Row key={r.durationS} label={durationLabel(r.durationS)} unit="W">
              {watts(r.watts)}
            </Row>
          ),
        )}
      </div>
    </Card>
  );
}

function Row({
  label,
  unit,
  children,
}: {
  label: string;
  unit?: string | null;
  children: ReactNode;
}) {
  return (
    <div className="row row-tight">
      <span>{label}</span>
      <div className="row-figure">
        {children}
        {unit != null && <span className="unit">{unit}</span>}
      </div>
    </div>
  );
}

function DayCard({ ride, day }: { ride: RideDetail; day: NonNullable<RideDetail['day']> }) {
  const note = dayNote(ride);
  return (
    <Card
      title="Fitness and form"
      info="Fitness is the 42-day weighted average of daily training load and fatigue the 7-day one; form is the first minus the second. A short ride moves fitness by less than a point, so these have a decimal."
      aside="Before → after"
    >
      <div className="rows">
        {dayRows(day).map((r) => (
          <Row key={r.label} label={r.label}>
            <span className="row-before">{r.before} →</span> {r.after}
          </Row>
        ))}
      </div>
      {note != null && <p className="note">{note}</p>}
    </Card>
  );
}

/** The final layout with each value a flat bar at its real size: nothing shifts. */
function Loading() {
  return (
    <div className="stack">
      <LoadingStrip names={['Time', 'Distance', 'Climb', 'Load']} />
      <div className="grid grid-2-1">
        <Card title="Time in zone">
          <div className="skeleton skeleton-plot" style={{ height: 270 }} />
        </Card>
        <Card title="Effort">
          <div className="skeleton skeleton-plot" style={{ height: 270 }} />
        </Card>
      </div>
    </div>
  );
}
