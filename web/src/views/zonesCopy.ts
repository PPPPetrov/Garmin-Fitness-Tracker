import type { ZoneKind, ZonesData, ZoneTotals } from '../api';

/** From here up a zone is hard riding: threshold and above, in Garmin's five and in its seven. */
const HARD_FROM = 4;

/** What each kind of zone is called, and what to say of a period without any. */
export const ZONES: Record<ZoneKind, { title: string; tab: string; hard: string; none: string }> = {
  heartRate: {
    title: 'Heart-rate zones',
    tab: 'Heart rate',
    hard: 'zones 4 and 5',
    none: 'No ride in this period has heart-rate zones. They need heart rate, and older rides may come without them.',
  },
  power: {
    title: 'Power zones',
    tab: 'Power',
    hard: 'zones 4 to 7',
    none: 'No ride in this period has power zones. They need a power meter, and older rides may come without them.',
  },
};

/**
 * The kind of zone that saw more of the riding. In a winter on the trainer, ridden without a
 * strap, that is power; in a summer of mountain biking, which has no power meter, heart rate.
 */
export function mainZones(zones: ZonesData): ZoneKind {
  return zones.power.period.zoneSeconds > zones.heartRate.period.zoneSeconds ? 'power' : 'heartRate';
}

/** The share of the recorded time spent in the hard zones, or null when none was recorded. */
export function hardShare({
  seconds,
  zoneSeconds,
}: Pick<ZoneTotals, 'seconds' | 'zoneSeconds'>): number | null {
  if (zoneSeconds <= 0) return null;
  return seconds.slice(HARD_FROM - 1).reduce((a, b) => a + b, 0) / zoneSeconds;
}
