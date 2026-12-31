import { useState } from 'react';
import { useApi, type RideDetail, type ZoneKind } from '../api';
import { RangeTrack, ZoneColumns } from '../charts/Mini';
import { duration, durationLabel, fullRideName, pct, typeName, watts } from '../format';
import { Card, More } from '../ui';
import {
  comparedWith,
  dayNote,
  dayRows,
  effortRows,
  powerRows,
  rideFigures,
  rideWhen,
  zoneKinds,
  zoneTime,
  type RideFigure,
} from './rideCopy';
import { hardShare, ZONES } from './zonesCopy';

/**
 * The screen's question: was this ride hard or easy for me? Its main figures stand beside the
 * usual ride of its kind. What a ride has no data for is not drawn, so a trainer ride without a
 * strap and a mountain bike ride without power are both whole screens.
 */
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
              <p className="subtitle fig">{rideWhen(ride.data.activity)}</p>
              <p className="subtitle fig">
                {comparedWith(ride.data.activity.activity_type, ride.data.compared)}
              </p>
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
      {ride.state === 'error' && (
        <p className="state state-error">Could not load this ride: {ride.message}</p>
      )}
      {ride.state === 'ready' && <Cards ride={ride.data} />}
    </>
  );
}

function Cards({ ride }: { ride: RideDetail }) {
  const kinds = zoneKinds(ride.zones);
  const power = powerRows(ride.powerCurve);
  const effort = effortRows(ride.activity);

  const facts = (
    <>
      {effort.length > 0 && (
        <Card title="Effort">
          <div className="rows">
            {effort.map((r) => (
              <div className="row row-tight" key={r.label}>
                <span>{r.label}</span>
                <div className="row-figure">
                  {r.value}
                  {r.unit != null && <span className="unit">{r.unit}</span>}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
      {ride.day != null && <DayCard ride={ride} day={ride.day} />}
    </>
  );

  return (
    <div className="stack">
      <div className="grid ride-figures">
        {rideFigures(ride).map((f) => (
          <FigureCard key={f.title} figure={f} />
        ))}
      </div>

      {kinds.length + power.length > 0 ? (
        <div className="grid grid-2-1">
          <div className="column">
            {kinds.length > 0 && <ZonesCard zones={ride.zones} kinds={kinds} />}
            {power.length > 0 && (
              <Card
                title="Best power in this ride"
                info="Against the best power you held for as long in the year before, on any ride with a power meter."
              >
                <div className="bars">
                  {power.map((r) => (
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
                  ))}
                </div>
              </Card>
            )}
          </div>
          <div className="column">{facts}</div>
        </div>
      ) : (
        <div className="grid ride-facts">{facts}</div>
      )}
    </div>
  );
}

function FigureCard({ figure: { title, figure, unit, aside, usual } }: { figure: RideFigure }) {
  return (
    <Card title={title} aside={aside}>
      <div className="figure">
        {figure}
        {unit != null && <span className="unit">{unit}</span>}
      </div>
      {usual != null && (
        <>
          <RangeTrack dot={usual.dot} mark={usual.mark} label={usual.label} />
          <div className="caption fig">{usual.text}</div>
        </>
      )}
    </Card>
  );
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
      info="Shares are of the time recorded in a zone, not of the whole ride: paused time falls into none. The boundaries sit in the Garmin profile and are not read yet."
      aside={kinds.length === 1 ? ZONES[kind].tab : undefined}
    >
      {kinds.length > 1 && (
        <div className="seg seg-fill zone-kinds" role="group" aria-label="Zones by">
          {(['heartRate', 'power'] as const).map((k) => (
            <button key={k} type="button" aria-pressed={k === kind} onClick={() => setChosen(k)}>
              {ZONES[k].tab}
            </button>
          ))}
        </div>
      )}
      <div className="lead">
        <ZoneColumns shares={seconds.map((s) => s / zoneSeconds)} values={seconds.map(zoneTime)} />
        <div>
          <div className="figure">{pct(hard ?? 0, 1)}</div>
          <div className="caption fig">
            in {ZONES[kind].hard}, of {duration(zoneSeconds)} recorded
          </div>
        </div>
      </div>
    </Card>
  );
}

function DayCard({ ride, day }: { ride: RideDetail; day: NonNullable<RideDetail['day']> }) {
  const note = dayNote(ride);
  return (
    <Card
      title="Fitness and form"
      info="Fitness is the 42-day weighted average of daily training load and fatigue the 7-day one; form is the first minus the second. One ride moves fitness by less than a point, so these have a decimal."
      aside="Before → after"
    >
      <div className="rows">
        {dayRows(day).map((r) => (
          <div className="row row-tight" key={r.label}>
            <span>{r.label}</span>
            <div className="row-figure">
              <span className="row-before">{r.before} →</span> {r.after}
            </div>
          </div>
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
      <div className="grid ride-figures">
        {['Time', 'Distance', 'Climb', 'Load'].map((title) => (
          <Card title={title} key={title}>
            <div className="skeleton skeleton-value" />
            <div className="skeleton skeleton-row" />
          </Card>
        ))}
      </div>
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
