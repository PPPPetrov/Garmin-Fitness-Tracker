/**
 * What the address says is open. The screens are plain hashes; a ride has its id after a slash and
 * a season its year, so each can be linked, opened in a tab and gone back from.
 */
export const SCREENS = ['overview', 'trends', 'performance', 'planning', 'activities'] as const;

export type ScreenId = (typeof SCREENS)[number];

/** A year, the whole history, or whichever season is the newest with a ride. */
export type SeasonId = number | 'all' | 'latest';

export type Place =
  | { screen: ScreenId }
  | { screen: 'ride'; rideId: number }
  | { screen: 'season'; season: SeasonId };

export function placeOf(hash: string): Place {
  const name = hash.replace('#', '');
  const ride = /^ride\/(\d+)$/.exec(name);
  if (ride) return { screen: 'ride', rideId: Number(ride[1]) };
  const season = /^season(?:\/(\d{4}|all))?$/.exec(name);
  if (season) {
    const id = season[1];
    return { screen: 'season', season: id == null ? 'latest' : id === 'all' ? id : Number(id) };
  }
  return { screen: SCREENS.find((s) => s === name) ?? 'overview' };
}

export function rideHref(id: number): string {
  return `#ride/${id}`;
}

export function seasonHref(season: SeasonId): string {
  return season === 'latest' ? '#season' : `#season/${season}`;
}

/**
 * Where the page is scrolled to on arriving somewhere: a screen opens at its top, and the list of
 * rides, on the way back from one, where it was left.
 */
export function scrollAfter(from: Place, to: Place, listScroll: number): number {
  return from.screen === 'ride' && to.screen === 'activities' ? listScroll : 0;
}
