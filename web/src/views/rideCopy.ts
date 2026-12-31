import type { RideDetail, RideRecord, Usual, ZoneKind } from '../api';
import { dayDate, duration, km, num, pickDurations, signed, typeName, watts } from '../format';
import { rideLoad } from './rideLoad';

/* What the screen for one ride says, worked out from the server's answer. What a ride has no
   data for is left out here, so the screen never has an empty place to draw. */

/** Mirrors `MIN_COMPARED` in src/calc/ride.ts. */
const MIN_COMPARED = 5;

export function rideWhen(ride: RideRecord): string {
  const year = ride.local_date.slice(0, 4);
  const time = ride.start_time_local.slice(11, 16);
  return [`${dayDate(ride.local_date)} ${year}, ${time}`, typeName(ride.activity_type), ride.location_name]
    .filter(Boolean)
    .join(' · ');
}

/** The one place on the screen that says what "usual" is taken from. */
export function comparedWith(type: string, compared: number): string {
  const rides = `${typeName(type).toLowerCase()} ride${compared === 1 || compared === 0 ? '' : 's'}`;
  if (compared === 0) return `No ${rides} in the year before to compare it with.`;
  if (compared < MIN_COMPARED) {
    return `Only ${compared} ${rides} in the year before, too few to say what is usual.`;
  }
  return `Against your ${num(compared)} ${rides} in the year before. The line goes from the lowest of them to the highest, the mark on it is the usual one, and the dot is this ride.`;
}

/** The same beside the date, only when there is nothing usual to draw. */
export function tooFew(type: string, compared: number): string | null {
  if (compared >= MIN_COMPARED) return null;
  return `${compared === 0 ? 'No' : 'Few'} ${typeName(type).toLowerCase()} rides to compare`;
}

/** Where this ride and the usual one stand on a line from the lowest to the highest, 0 to 1. */
export function placeOnTrack(value: number, usual: Usual): { dot: number; mark: number } {
  const low = Math.min(usual.low, value);
  const span = Math.max(usual.high, value) - low;
  if (span === 0) return { dot: 0.5, mark: 0.5 };
  return { dot: (value - low) / span, mark: (usual.median - low) / span };
}

export interface RideFigure {
  title: string;
  figure: string;
  unit: string | null;
  aside: string | null;
  usual: { text: string; label: string; dot: number; mark: number } | null;
}

/** The ride's four main figures, or as many of them as it has. */
export function rideFigures({ activity, measures }: RideDetail): RideFigure[] {
  const estimated = activity.estimated_load != null;
  const all = [
    { title: 'Time', measure: measures.time, print: duration },
    { title: 'Distance', measure: measures.distance, print: (v: number) => km(v), unit: 'km' },
    { title: 'Climb', measure: measures.climb, print: (v: number) => num(v), unit: 'm' },
    {
      title: 'Load',
      measure: measures.load,
      print: (v: number) => num(v),
      figure: rideLoad(activity).figure,
      aside: estimated ? '~ from power' : null,
    },
  ];

  return all.flatMap(({ title, measure: { value, usual }, print, unit, figure, aside }) => {
    if (value == null) return [];
    return {
      title,
      figure: figure ?? print(value),
      unit: unit ?? null,
      aside: aside ?? null,
      usual: usual && {
        text: `usual ${print(usual.median)}`,
        label: `Usual ${print(usual.median)}, from ${print(usual.low)} to ${print(usual.high)}`,
        ...placeOnTrack(value, usual),
      },
    };
  });
}

/** The kinds of zone the ride has time in, the one that recorded more of it first. */
export function zoneKinds(zones: RideDetail['zones']): ZoneKind[] {
  const time = (kind: ZoneKind) => zones[kind]?.zoneSeconds ?? 0;
  return (['heartRate', 'power'] as const)
    .filter((kind) => time(kind) > 0)
    .sort((a, b) => time(b) - time(a));
}

/** Time over a zone's column, where half a minute is not nothing. */
export function zoneTime(seconds: number): string {
  return seconds > 0 && seconds < 60 ? '<1m' : duration(seconds);
}

export interface EffortRow {
  label: string;
  value: string;
  unit: string | null;
}

export function effortRows(ride: RideRecord): EffortRow[] {
  /* A zero in these four is a sensor that was not there, not a figure. */
  const moving = ride.moving_duration_s || null;
  const metres = ride.distance_m || null;
  const calories = ride.calories || null;
  const cadence = ride.avg_cadence || null;
  const speed = moving != null && metres != null ? (metres / moving) * 3.6 : null;

  const row = (
    label: string,
    value: number | null,
    print: (v: number) => string,
    unit: string | null = null,
  ): EffortRow[] => (value == null ? [] : [{ label, value: print(value), unit }]);
  const whole = (v: number) => num(v);

  return [
    ...row('Average power', ride.avg_power, watts, 'W'),
    ...row('Normalized power', ride.normalized_power, watts, 'W'),
    ...row('FTP that day', ride.ftp_at_ride, watts, 'W'),
    ...row('Intensity', ride.intensity_factor, (v) => num(v, 2)),
    ...row('TSS', ride.training_stress_score, whole),
    ...row('Average heart rate', ride.avg_hr, whole, 'bpm'),
    ...row('Highest heart rate', ride.max_hr, whole, 'bpm'),
    ...row('Cadence', cadence, whole, 'rpm'),
    ...row('Average speed', speed, (v) => num(v, 1), 'km/h'),
    ...row('Moving time', moving, duration),
    ...row('Calories', calories, whole, 'kcal'),
  ];
}

export interface PowerRow {
  durationS: number;
  watts: number;
  /** Of the best held for as long in the year before; null with too few rides to say. */
  share: number | null;
  note: string | null;
}

export function powerRows(curve: RideDetail['powerCurve']): PowerRow[] {
  return pickDurations(curve).map(({ duration_s, watts, year_best }) => {
    if (year_best == null) return { durationS: duration_s, watts, share: null, note: null };
    const beaten = watts > year_best;
    const share = beaten ? 1 : watts / year_best;
    /* Floored, so 100% is never printed under a best that still stands. */
    const note = beaten ? 'Best in a year' : `${Math.floor(share * 100)}% of your best`;
    return { durationS: duration_s, watts, share, note };
  });
}

/**
 * Fitness, fatigue and form before and after the day. To one decimal, because a short ride moves
 * fitness by less than a point; and form is worked out from the two as printed, so the figures on
 * the card always add up.
 */
export function dayRows(
  day: NonNullable<RideDetail['day']>,
): { label: string; before: string; after: string }[] {
  const printed = ({ fitness, fatigue }: { fitness: number; fatigue: number }) => {
    const [fit, tired] = [Math.round(fitness * 10) / 10, Math.round(fatigue * 10) / 10];
    return { fitness: num(fit, 1), fatigue: num(tired, 1), form: signed(fit - tired, 1) };
  };
  const before = printed(day.before);
  const after = printed(day.after);
  return [
    { label: 'Fitness', before: before.fitness, after: after.fitness },
    { label: 'Fatigue', before: before.fatigue, after: after.fatigue },
    { label: 'Form', before: before.form, after: after.form },
  ];
}

/** What the figures of the day hold besides this ride, or leave out of it, in a few words. */
export function dayNote({ day, measures }: RideDetail): string | null {
  const notes = [
    day != null && day.rides > 1 && `${num(day.rides)} rides that day, together`,
    measures.load.value == null && 'This ride has no load, so it is not in here',
  ].filter(Boolean);
  return notes.length > 0 ? notes.join(' · ') : null;
}
