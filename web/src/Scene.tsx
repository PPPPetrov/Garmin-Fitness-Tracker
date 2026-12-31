/**
 * The mountains behind the header: three ridges at dusk with haze lying between them, and the
 * light trail of a road climbing the nearest one. Only a band across the summits is shown. Drawn from fixed seeds, so it is the same
 * every time, and decorative, so it is hidden from assistive technology.
 */

const WIDTH = 1600;
const HEIGHT = 720;
const STEP = 5;

/** The part of the drawing that is shown, from over the summits to the foot of the road. */
const BAND = { top: 130, height: 270 };

/** A small seeded generator: the same seed always gives the same ridge. */
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

/**
 * Heights along a ridge. The first pass alternates summits and saddles, so the line always has
 * clear peaks; each finer pass adds rock to it at about half the size of the one before.
 * `shift` slides the line sideways, to put a summit where one is wanted.
 */
function heights(seed: number, amplitude: number, wavelength: number, shift = 0): number[] {
  const count = WIDTH / STEP + 1;
  const total = new Array<number>(count).fill(0);
  for (let pass = 0; pass < 6; pass++) {
    const next = random(seed + pass * 7919);
    const span = wavelength / 2 ** pass;
    const knots = Array.from({ length: Math.ceil((WIDTH + shift) / span) + 2 }, (_, k) =>
      pass > 0 ? next() - 0.5 : k % 2 === 0 ? 0.55 + next() * 0.45 : next() * 0.35,
    );
    for (let i = 0; i < count; i++) {
      const at = (i * STEP + shift) / span;
      const k = Math.floor(at);
      const t = at - k;
      total[i]! += ((knots[k]! * (1 - t) + knots[k + 1]! * t) * amplitude) / 2.1 ** pass;
    }
  }
  return total;
}

function ridge(base: number, tops: number[]): string {
  const line = tops.map((h, i) => `L${i * STEP} ${(base - h).toFixed(1)}`).join('');
  return `M0 ${HEIGHT}${line}L${WIDTH} ${HEIGHT}Z`;
}

/** The slope in front carries spruces: a row of narrow points standing on its line. */
function forest(base: number, tops: number[], seed: number): string {
  const next = random(seed);
  let d = `M0 ${HEIGHT}`;
  for (let x = 0; x < WIDTH; ) {
    const width = 6 + next() * 8;
    const ground = base - tops[Math.min(tops.length - 1, Math.round(x / STEP))]!;
    const tall = 9 + next() ** 2 * 30;
    d += `L${x.toFixed(1)} ${ground.toFixed(1)}L${(x + width / 2).toFixed(1)} ${(ground - tall).toFixed(1)}L${(x + width).toFixed(1)} ${ground.toFixed(1)}`;
    x += width;
  }
  return `${d}L${WIDTH} ${HEIGHT}Z`;
}

/** Each ridge is dark at its line and lighter at its foot, where the haze gathers. */
const LAYERS = [
  { id: 'far', from: 120, d: ridge(300, heights(41, 150, 250)), top: '#6d402a', foot: '#a05c34' },
  { id: 'mid', from: 170, d: ridge(345, heights(97, 150, 310)), top: '#3f281c', foot: '#6b4028' },
  { id: 'near', from: 200, d: ridge(392, heights(29, 165, 560, 290)), top: '#1f1711', foot: '#33231a' },
];
const FOREST = forest(425, heights(311, 95, 560), 5);

/** Headlights on the switchbacks, as a long exposure would hold them. */
const ROAD =
  'M1150 400C1200 372 1346 378 1352 354 1357 333 1226 340 1224 320 1222 303 1310 307 1313 291 1315 278 1254 281 1254 268 1254 259 1284 261 1286 252';

export function Scene() {
  return (
    <svg
      className="scene"
      viewBox={`0 ${BAND.top} ${WIDTH} ${BAND.height}`}
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="scene-sky" gradientUnits="userSpaceOnUse" cx="1010" cy="300" r="900">
          <stop offset="0" stopColor="#f2a35c" />
          <stop offset="0.16" stopColor="#c06a35" />
          <stop offset="0.34" stopColor="#6e3b22" />
          <stop offset="0.6" stopColor="#2a1b14" />
          <stop offset="1" stopColor="#0b0c0a" />
        </radialGradient>
        {LAYERS.map((layer) => (
          <linearGradient
            key={layer.id}
            id={`scene-${layer.id}`}
            gradientUnits="userSpaceOnUse"
            x1="0"
            y1={layer.from}
            x2="0"
            y2={layer.from + 190}
          >
            <stop offset="0" stopColor={layer.top} />
            <stop offset="1" stopColor={layer.foot} />
          </linearGradient>
        ))}
        <linearGradient id="scene-fade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0b0c0a" stopOpacity="0.5" />
          <stop offset="0.24" stopColor="#0b0c0a" stopOpacity="0.28" />
          <stop offset="0.5" stopColor="#0b0c0a" stopOpacity="0.2" />
          <stop offset="1" stopColor="#0b0c0a" />
        </linearGradient>
      </defs>

      <rect width={WIDTH} height={HEIGHT} fill="url(#scene-sky)" />
      {LAYERS.map((layer) => (
        <path key={layer.id} d={layer.d} fill={`url(#scene-${layer.id})`} />
      ))}
      <g fill="none" stroke="#ff7a3d" strokeLinecap="round" strokeLinejoin="round">
        <path d={ROAD} strokeWidth="12" opacity="0.1" />
        <path d={ROAD} strokeWidth="5" opacity="0.25" />
        <path d={ROAD} strokeWidth="1.6" stroke="#ffc08a" />
      </g>
      <path d={FOREST} fill="#0d0e0b" />
      <rect width={WIDTH} height={HEIGHT} fill="url(#scene-fade)" />
    </svg>
  );
}
