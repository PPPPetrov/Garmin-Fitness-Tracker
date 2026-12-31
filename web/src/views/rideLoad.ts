import type { Activity } from '../api';
import { num } from '../format';

type Load = Pick<Activity, 'activity_training_load' | 'estimated_load' | 'avg_hr' | 'duration_s'>;

/**
 * The load a ride counts for and, when there is none to trust, why. A load estimated from power
 * carries a `~`, which the table's header explains: it is every ride on the trainer, so a line
 * under each would say the same thing all winter. The same rules as the load model
 * (src/calc/rideLoad.ts).
 */
export function rideLoad(ride: Load): { figure: string | null; note: string | null } {
  if (ride.estimated_load != null) {
    return { figure: `~${num(ride.estimated_load)}`, note: null };
  }
  if (ride.activity_training_load == null) return { figure: null, note: 'No training load' };
  const strapless = ride.avg_hr == null && (ride.duration_s ?? 0) > 600;
  return {
    figure: num(ride.activity_training_load),
    note: strapless ? 'No heart-rate strap' : null,
  };
}
