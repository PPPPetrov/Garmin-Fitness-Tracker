/**
 * The rides as a CSV file, one row a ride.
 *
 * There is no one form of CSV that opens everywhere. Where the decimal sign is a comma, a
 * spreadsheet takes `;` for the separator: given commas it puts the whole row in one cell, and it
 * reads 12.5 as a text or as the 12th of May. So the file follows the computer it is made on, which
 * is the one it is opened on.
 */

import { ZONE_COLUMNS, type ZoneKind } from '../calc/zones.js';

export interface CsvStyle {
  separator: ',' | ';';
  decimal: '.' | ',';
}

export type Cell = string | number | null;

type Figure = number | null;

type Zones = Record<`hr_zone_${1 | 2 | 3 | 4 | 5}_s` | `power_zone_${1 | 2 | 3 | 4 | 5 | 6 | 7}_s`, Figure>;

/** The columns of `activity` that the file is made from. */
export interface ExportedRide extends Zones {
  activity_id: number;
  activity_name: string | null;
  activity_type: string;
  start_time_local: string;
  local_date: string;
  location_name: string | null;
  duration_s: Figure;
  moving_duration_s: Figure;
  elapsed_duration_s: Figure;
  distance_m: Figure;
  elevation_gain_m: Figure;
  elevation_loss_m: Figure;
  avg_power: Figure;
  max_power: Figure;
  normalized_power: Figure;
  max_power_20min: Figure;
  ftp_at_ride: Figure;
  intensity_factor: Figure;
  training_stress_score: Figure;
  activity_training_load: Figure;
  estimated_load: Figure;
  training_effect: Figure;
  anaerobic_training_effect: Figure;
  avg_hr: Figure;
  max_hr: Figure;
  avg_cadence: Figure;
  avg_temperature: Figure;
  calories: Figure;
  vo2max: Figure;
}

/** The decimal sign this computer writes numbers with. */
function systemDecimal(): string {
  const parts = new Intl.NumberFormat().formatToParts(1.5);
  return parts.find((part) => part.type === 'decimal')?.value ?? '.';
}

export function csvStyle(decimal: string = systemDecimal()): CsvStyle {
  return decimal === ',' ? { separator: ';', decimal: ',' } : { separator: ',', decimal: '.' };
}

/** Group rides are named by other people, and a spreadsheet would run such a name. */
const FORMULA = /^[=+\-@\t\r]/;

/* Both separators, whichever is in use: a spreadsheet may be set to split on either. */
const NEEDS_QUOTES = /[",;\r\n]/;

function cellText(cell: Cell, { decimal }: CsvStyle): string {
  if (cell === null) return '';
  const text =
    typeof cell === 'number'
      ? String(cell).replace('.', decimal)
      : FORMULA.test(cell)
        ? `'${cell}`
        : cell;
  return NEEDS_QUOTES.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** Without the byte order mark Excel takes the file for its old encoding and garbles Cyrillic. */
export function csvText(rows: readonly (readonly Cell[])[], style: CsvStyle): string {
  const lines = rows.map((row) => row.map((cell) => cellText(cell, style)).join(style.separator));
  return `\uFEFF${lines.map((line) => `${line}\r\n`).join('')}`;
}

const rounded = (value: Figure, decimals = 0): Figure =>
  value === null ? null : Number(value.toFixed(decimals));

/** Hours, minutes and seconds: a form a spreadsheet can add up. */
function clock(seconds: Figure): string | null {
  if (seconds === null) return null;
  const total = Math.round(seconds);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${Math.floor(total / 3600)}:${two(Math.floor((total % 3600) / 60))}:${two(total % 60)}`;
}

/**
 * A zero in distance, moving time, descent, calories and cadence is a figure Garmin does not have:
 * every virtual ride has a descent of 0, whatever it climbed.
 */
const measured = (value: Figure): Figure => value || null;

const kilometres = (metres: Figure): Figure => (metres === null ? null : metres / 1000);

/** Garmin works the effect out from heart rate, and without it still gives one, too low. */
const effect = (ride: ExportedRide, value: Figure): Figure =>
  ride.avg_hr === null ? null : rounded(value, 1);

/** The figure the list shows. The same rules as the load model (src/calc/rideLoad.ts). */
function loadSource(ride: ExportedRide): string | null {
  if (ride.estimated_load !== null) return 'Estimated from power';
  if (ride.activity_training_load === null) return null;
  const strapless = ride.avg_hr === null && (ride.duration_s ?? 0) > 600;
  return strapless ? 'Garmin, without heart rate' : 'Garmin';
}

type Column = [header: string, value: (ride: ExportedRide) => Cell];

/** Five zeros are a virtual ride without a strap. One zero among others is a zone not reached. */
function zoneColumns(kind: ZoneKind, label: string): Column[] {
  const names = ZONE_COLUMNS[kind] as (keyof Zones)[];
  return names.map((name, i) => [
    `${label} zone ${i + 1}`,
    (ride) => (names.some((zone) => ride[zone]) ? clock(ride[name]) : null),
  ]);
}

const COLUMNS: Column[] = [
  ['Ride ID', (r) => r.activity_id],
  ['Date', (r) => r.local_date],
  ['Start', (r) => r.start_time_local.slice(11, 16)],
  ['Name', (r) => r.activity_name],
  ['Type', (r) => r.activity_type.replaceAll('_', ' ')],
  ['Place', (r) => r.location_name],
  ['Distance (km)', (r) => rounded(kilometres(measured(r.distance_m)), 2)],
  ['Time', (r) => clock(r.duration_s)],
  ['Moving time', (r) => clock(measured(r.moving_duration_s))],
  ['Elapsed time', (r) => clock(r.elapsed_duration_s)],
  ['Climb (m)', (r) => rounded(r.elevation_gain_m)],
  ['Descent (m)', (r) => rounded(measured(r.elevation_loss_m))],
  ['Average power (W)', (r) => rounded(r.avg_power)],
  ['Highest power (W)', (r) => rounded(r.max_power)],
  ['Normalized power (W)', (r) => rounded(r.normalized_power)],
  ['Best 20 min power (W)', (r) => rounded(r.max_power_20min)],
  ['FTP (W)', (r) => rounded(r.ftp_at_ride)],
  ['Intensity factor', (r) => rounded(r.intensity_factor, 2)],
  ['TSS', (r) => rounded(r.training_stress_score, 1)],
  ['Load', (r) => rounded(r.estimated_load ?? r.activity_training_load, 1)],
  ['Load source', loadSource],
  ['Aerobic effect', (r) => effect(r, r.training_effect)],
  ['Anaerobic effect', (r) => effect(r, r.anaerobic_training_effect)],
  ['Average heart rate', (r) => rounded(r.avg_hr)],
  ['Highest heart rate', (r) => rounded(r.max_hr)],
  ['Cadence', (r) => rounded(measured(r.avg_cadence))],
  ['Temperature (°C)', (r) => rounded(r.avg_temperature, 1)],
  ['Calories', (r) => rounded(measured(r.calories))],
  ['VO2 max', (r) => rounded(r.vo2max, 1)],
  ...zoneColumns('heartRate', 'Heart rate'),
  ...zoneColumns('power', 'Power'),
];

export const HEADERS: string[] = COLUMNS.map(([header]) => header);

export function rideCells(ride: ExportedRide): Cell[] {
  return COLUMNS.map(([, value]) => value(ride));
}

export function ridesCsv(rides: readonly ExportedRide[], style: CsvStyle): string {
  return csvText([HEADERS, ...rides.map(rideCells)], style);
}
