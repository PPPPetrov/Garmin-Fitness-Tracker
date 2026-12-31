import { pct } from '../format';

/* The small pictures on cards. They carry the shape and no axes: the figures beside are the values. */

/**
 * Where one ride stands among the others: a line from the lowest of them to the highest, a grey
 * mark at the usual one, and this one as a dot. `dot` and `mark` are shares of the line, 0 to 1.
 */
export function RangeTrack({ dot, mark, label }: { dot: number; mark: number; label: string }) {
  return (
    <div className="range" role="img" aria-label={label} title={label}>
      <div className="range-line">
        <i className="range-mark" style={{ left: `${mark * 100}%` }} />
        <i className="range-dot" style={{ left: `${dot * 100}%` }} />
      </div>
    </div>
  );
}

/** A row per zone: its share of the recorded time as a bar and a figure, and the time itself. */
export function ZoneRows({
  seconds,
  zoneSeconds,
  print,
}: {
  seconds: number[];
  zoneSeconds: number;
  print: (seconds: number) => string;
}) {
  return (
    <div className="zone-rows fig">
      {seconds.map((time, i) => {
        const share = time / Math.max(1, zoneSeconds);
        return (
          <div key={i}>
            <span>Z{i + 1}</span>
            <div className="track">
              <div
                className="track-fill"
                style={{ width: `${share * 100}%`, background: `var(--zone-${i + 1})` }}
              />
            </div>
            <span className="share">{pct(share, 1)}</span>
            <b>{print(time)}</b>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Five even steps from the hardest days to the freshest, a fifth of the rider's own days in each,
 * and today's form standing among them. `place` is the share of days below it, 0 to 1.
 */
export function FifthsScale({
  place,
  figure,
  ends,
  label,
}: {
  place: number;
  figure: string;
  ends: [string, string];
  label: string;
}) {
  const at = Math.max(0, Math.min(1, place));
  const fifth = Math.min(4, Math.floor(at * 5));
  return (
    <div className="fifths" role="img" aria-label={label}>
      <div className="fifths-track">
        {/* Kept a little off both ends, where the figure would hang over the edge of the card. */}
        <b style={{ left: `clamp(16px, ${at * 100}%, calc(100% - 16px))` }}>{figure}</b>
        {Array.from({ length: 5 }, (_, i) => (
          <i key={i} className={i === fifth ? 'here' : undefined} />
        ))}
        <span style={{ left: `clamp(5px, ${at * 100}%, calc(100% - 5px))` }} />
      </div>
      <div className="fifths-ends">
        <span>{ends[0]}</span>
        <span>{ends[1]}</span>
      </div>
    </div>
  );
}
