/**
 * Round, even steps with the top tick above the maximum.
 *
 * A single value — one month of efficiency, drawn without zero — has no span to divide, so
 * it is padded by a tenth either side to sit inside the plot. An all-zero series keeps a
 * 0–1 scale so it still reads from zero.
 *
 * `finest` is what the figure is given to, 0.1 for one decimal. Every step is then a whole number of
 * it, or the axis would name values the chart itself never prints.
 */
export function niceScale(
  min: number,
  max: number,
  finest = 0,
): { lo: number; hi: number; ticks: number[] } {
  if (!Number.isFinite(min) || !Number.isFinite(max) || (min === 0 && max === 0)) {
    return { lo: 0, hi: 1, ticks: [0, 1] };
  }
  if (min === max) {
    const pad = Math.abs(min) * 0.1;
    return niceScale(min - pad, max + pad, finest);
  }
  const span = max - min;
  const rawStep = Math.max(span / 4, finest);
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const step =
    [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= rawStep && fits(s, finest)) ??
    magnitude * 10;

  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil((max + step * 0.01) / step) * step;
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v * 1000) / 1000);
  return { lo, hi, ticks };
}

/** Whether a step is a whole number of `finest`, give or take what a binary fraction loses. */
function fits(step: number, finest: number): boolean {
  if (finest === 0) return true;
  const times = step / finest;
  return Math.abs(times - Math.round(times)) < 1e-6;
}

/** A tick on the scale: thousands as "10k", so that the widest of them fits beside the plot. */
export function tickText(value: number): string {
  const text = Math.abs(value) >= 1000 ? `${Math.round(value / 100) / 10}k` : String(value);
  return text.replace('-', '−');
}

/** The room the ticks need left of the plot: the same for most charts, more for a long one. */
export function axisWidth(ticks: readonly number[]): number {
  return Math.max(40, 12 + 7 * Math.max(0, ...ticks.map((t) => tickText(t).length)));
}

/**
 * Which columns to name along the axis: every one where there is room, otherwise every so many,
 * counted back from the last, which is the one a rider looks for first.
 */
export function namedColumns(count: number, band: number, labelWidth: number): number[] {
  const every = Math.max(1, Math.ceil(labelWidth / band));
  return Array.from({ length: count }, (_, i) => i).filter((i) => (count - 1 - i) % every === 0);
}
