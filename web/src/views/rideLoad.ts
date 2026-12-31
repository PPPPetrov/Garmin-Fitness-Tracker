import type { Activity } from '../api';
import { num } from '../format';

type Load = Pick<Activity, 'activity_training_load' | 'estimated_load' | 'avg_hr' | 'duration_s'>;

/**
 * The load a ride counts for and, when Garmin did not measure it, why. The same rules as the
 * load model (src/calc/rideLoad.ts), so a ride marked here is one the curve is less sure of.
 */
export function rideLoad(ride: Load): { figure: string | null; note: string | null } {
  if (ride.estimated_load != null) {
    return { figure: `~${num(ride.estimated_load)}`, note: 'Load estimated from power' };
  }
  if (ride.activity_training_load == null) return { figure: null, note: 'No training load' };
  const strapless = ride.avg_hr == null && (ride.duration_s ?? 0) > 600;
  return {
    figure: num(ride.activity_training_load),
    note: strapless ? 'No heart-rate strap' : null,
  };
}
