/** Which rides a list or a file of them holds. */
export interface ActivityFilter {
  type?: string;
  /** Part of the ride's name or of its place. */
  search?: string;
  /** Both days are included. */
  from?: string;
  to?: string;
}

/** The filter as a `WHERE` clause, empty when it lets every ride through, and its parameters. */
export function activityFilter({ type, search, from, to }: ActivityFilter): {
  clause: string;
  params: string[];
} {
  const where: string[] = [];
  const params: string[] = [];
  if (type) {
    where.push('activity_type = ?');
    params.push(type);
  }
  if (search) {
    where.push('(activity_name LIKE ? OR location_name LIKE ?)');
    params.push(`%${search}%`, `%${search}%`);
  }
  if (from) {
    where.push('local_date >= ?');
    params.push(from);
  }
  if (to) {
    where.push('local_date <= ?');
    params.push(to);
  }
  return { clause: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}
