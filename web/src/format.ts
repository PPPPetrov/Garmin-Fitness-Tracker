/** A missing value is a grey dash at label size, never a zero and never "--". */
export const DASH = '–';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function num(value: number | null | undefined, decimals = 0): string {
  if (value == null || !Number.isFinite(value)) return DASH;
  return value.toLocaleString('en-GB', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function km(metres: number | null | undefined, decimals = 1): string {
  return metres == null ? DASH : num(metres / 1000, decimals);
}

export function hours(seconds: number | null | undefined, decimals = 1): string {
  return seconds == null ? DASH : num(seconds / 3600, decimals);
}

export function duration(seconds: number | null | undefined): string {
  if (seconds == null) return DASH;
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
}

export function watts(value: number | null | undefined): string {
  return value == null ? DASH : num(Math.round(value));
}

export function signed(value: number, decimals = 0): string {
  const formatted = num(Math.abs(value), decimals);
  if (value > 0) return `+${formatted}`;
  if (value < 0) return `−${formatted}`;
  return formatted;
}

export function pct(part: number, whole: number, decimals = 0): string {
  if (!whole) return num(0, decimals) + '%';
  return `${num((part / whole) * 100, decimals)}%`;
}

const TYPE_NAMES: Record<string, string> = {
  road_biking: 'Road',
  mountain_biking: 'Mountain',
  indoor_cycling: 'Indoor',
  virtual_ride: 'Virtual',
  gravel_cycling: 'Gravel',
  cycling: 'Cycling',
};

/**
 * Ride names come from Garmin and the Zwift ones carry a prefix every row shares
 * ("Zwift - Group Ride: Love Riding s 2.0wkg Coffee Ride (D)"). Drop what is common.
 */
export function fullRideName(name: string | null, fallback: string): string {
  const trimmed = (name ?? '')
    .replace(/^zwift\s*[-–]\s*group ride:\s*/i, '')
    .replace(/^zwift\s*[-–]\s*/i, '')
    .trim();
  return trimmed || fallback;
}

/**
 * The name in a table: capped, and the same short name at every width, so the identity column
 * is never the one cut off.
 */
export function rideName(name: string | null, fallback: string): string {
  const full = fullRideName(name, fallback);
  return full.length > 46 ? `${full.slice(0, 45).trimEnd()}…` : full;
}

export function typeName(key: string): string {
  return TYPE_NAMES[key] ?? key.replace(/_/g, ' ');
}

/** "4 Oct" — for axis labels and dense rows. */
export function shortDate(iso: string): string {
  const [, month, day] = iso.split('-');
  return `${Number(day)} ${MONTHS[Number(month) - 1]}`;
}

/** "4 Oct 2026" — where the year matters, such as a record set years ago. */
export function longDate(iso: string): string {
  const [year, month, day] = iso.split('-');
  return `${Number(day)} ${MONTHS[Number(month) - 1]} ${year}`;
}

/** "Oct 26" — for an axis that spans years; "Oct 2026" where there is room. */
export function monthYear(iso: string, fullYear = false): string {
  const [year, month] = iso.split('-');
  return `${MONTHS[Number(month) - 1]} ${fullYear ? year : year?.slice(2)}`;
}

/** "Mon 19 Oct" — a single day in a tooltip, where the weekday is the point. */
export function dayDate(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number);
  const weekday = WEEKDAYS[(new Date(Date.UTC(year!, month! - 1, day!)).getUTCDay() + 6) % 7];
  return `${weekday} ${day} ${MONTHS[month! - 1]}`;
}

export function monthName(iso: string): string {
  return MONTHS[Number(iso.split('-')[1]) - 1] ?? '';
}

/** Monday first, the way Garmin and the weekly SQL rollups count a week. */
export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** Calendar arithmetic on ISO dates, in UTC so no daylight-saving hour moves a day. */
export function addDays(iso: string, days: number): string {
  const [year, month, day] = iso.split('-').map(Number);
  const d = new Date(Date.UTC(year!, month! - 1, day! + days));
  return d.toISOString().slice(0, 10);
}

/** The Monday of the week an ISO date falls in. */
export function mondayOf(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number);
  const weekday = (new Date(Date.UTC(year!, month! - 1, day!)).getUTCDay() + 6) % 7;
  return addDays(iso, -weekday);
}

/** Six durations a rider actually talks about, from whatever a power curve holds. */
export function pickDurations<T extends { duration_s: number }>(rows: T[]): T[] {
  return [5, 60, 300, 600, 1200, 3600]
    .map((d) => rows.find((r) => r.duration_s === d))
    .filter((r): r is T => r != null);
}

export function durationLabel(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${seconds / 60} min`;
  return `${seconds / 3600} h`;
}

/**
 * A freshness stamp: the time for today, the date before that. Recency is read in
 * words, so "today 08:03" beats a second ISO timestamp next to the coverage range.
 */
export function stamp(isoInstant: string): string {
  const then = new Date(isoInstant);
  if (Number.isNaN(then.getTime())) return DASH;

  const time = then.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const today = new Date();
  const sameDay =
    then.getFullYear() === today.getFullYear() &&
    then.getMonth() === today.getMonth() &&
    then.getDate() === today.getDate();

  if (sameDay) return `today ${time}`;

  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const wasYesterday =
    then.getFullYear() === yesterday.getFullYear() &&
    then.getMonth() === yesterday.getMonth() &&
    then.getDate() === yesterday.getDate();

  if (wasYesterday) return `yesterday ${time}`;
  return `${then.getDate()} ${MONTHS[then.getMonth()]} ${time}`;
}

/** Today in the browser's local calendar, as the API's `local_date` is written. */
export function isoDaysAgo(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${month}-${day}`;
}

export function thisYear(): number {
  return new Date().getFullYear();
}

/** Why a power record may be missing a ride. Empty when none is held back. */
export function heldBackNote(rides: number): string {
  if (rides === 0) return '';
  return rides === 1
    ? "1 ride is left out: its file disagrees with Garmin's own figures, and it returns once a FIT sync parses it again."
    : `${rides} rides are left out: their files disagree with Garmin's own figures, and they return once a FIT sync parses them again.`;
}
