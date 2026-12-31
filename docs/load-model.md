# The load model

Three numbers come out of this project: **fitness**, **fatigue** and **form**. They are
arithmetic over one Garmin field, with an estimate from power where that field is no use. This document says exactly what that arithmetic is, what it
can and cannot see, and what the tests hold still.

The code is [`src/calc/load.ts`](../src/calc/load.ts); the tests are
[`src/calc/load.test.ts`](../src/calc/load.test.ts).

## The input: why training load and not TSS

Garmin reports two measures of how hard a ride was.

**`trainingStressScore`** is derived from power. It is the better number, and it is present on
only about a third of this history: 132 of 423 rides. Mountain biking — 245 rides, 58% of
everything — has no power meter at all.

**`activityTrainingLoad`** is derived from EPOC, which Garmin estimates from heart rate (and
from power when it is there). It is present on the whole history.

A curve built on TSS would read the biggest days of the year — long days in the hills, on the
mountain bike — as rest. So the model is built on `activityTrainingLoad`, and power stands in
for it only on the rides where it is missing or wrong, brought to the same scale first.

Only cycling enters it. A run or a swim stays in the database and none of the figures reads it, so
the curves are about riding: the fatigue of a hard run is not in them.

## The formula

Fitness and fatigue are exponentially weighted moving averages of each day's total training
load, over 42 and 7 days:

```
fitness(d) = fitness(d−1) + (load(d) − fitness(d−1)) / 42
fatigue(d) = fatigue(d−1) + (load(d) − fatigue(d−1)) / 7
form(d)    = fitness(d−1) − fatigue(d−1)
```

Both series start at zero on the first day of the history.

**Form is lagged a day on purpose.** It is meant to answer "what am I carrying into today",
which is yesterday's state, before today's ride is in it.

**Every calendar day gets a row**, including rest days. A rest day is a zero, not a gap: it is
what makes both curves decay. Through a rest, fatigue falls roughly six times faster than
fitness, which is the whole point of the pair.

**Several rides on one day are summed** before the day enters the series.

Under a steady daily load both curves converge on it, with fatigue arriving first. That
property is a test, not an assumption.

`FORMULA_VERSION` (`ewma-atl7-ctl42-v3`) is stored on every row, so rows computed by an older
version can be told apart. Change the maths and bump the version: the next request, or
`npx tsx src/cli.ts recompute`, computes the series again. Version 2 added the estimates below, and version 3 counts cycling alone.

## Always up to today

A sync is what computes the series, so its last row used to be the day of the last sync, and
every "today" on screen was that day. `ensureCurrentLoad` closes the gap: before the API answers
a `GET`, and before `npm run stats`, it recomputes the series if the last row is older than the
rider's own calendar day (the computer's time zone, or `DISPLAY_TIMEZONE`, and not UTC).

Days since the last sync are therefore rows with no load. That is right for rest and wrong for
rides not imported yet, and the model cannot tell which, so the interface says how old the data
is wherever it matters.

## Precision

The series keeps full precision from day to day and rounds only the value it stores. Rounding
each day before feeding it to the next accumulates: it turns a form of −35.71 into −35.72. One
test exists purely to pin this down, because it is the kind of change that looks like nothing
in a diff.

## The warm-up window

The first 42 days of any history — one fitness time constant — are flagged `is_warmup = 1`.
Starting both curves at zero means the early values say more about where the arithmetic began
than about the rider. The days are kept and shown; they are flagged rather than hidden.

## Rides the model cannot trust

This is the part of the project that matters most, and the part a chart would otherwise hide.

Two kinds of ride carry a load that is wrong:

**1. Garmin gave no load at all.** `activityTrainingLoad` is `NULL`. Easy to spot — 42 rides
here, nearly all of them indoor or virtual.

**2. The ride was recorded without a heart-rate strap.** Garmin still reports a load, and it
is about eight times too low, because the figure is EPOC-derived and EPOC needs heart rate.
Across this history, rides with heart rate average 67 load points per hour and rides without
average 8. One concrete case: the road ride of 19 October 2026 scored TSS 91 — harder, by
power, than the 8 October ride's 77 — and was given a training load of 22 against that ride's
105, purely because the strap was off.

A `NULL` announces itself. A plausible-looking wrong number does not, which is why the second
case is the dangerous one. The rule is one SQL fragment, `UNRELIABLE_LOAD_SQL`, used
everywhere that looks for these rides:

```sql
(activity_training_load IS NULL
 OR (avg_hr IS NULL AND COALESCE(duration_s, 0) > 600))
```

The ten-minute floor keeps a short strapless spin from being flagged, where the error is too
small to matter.

### Estimated from power

Most of these rides have a power meter, and power measures the same work on another scale. So
[`src/calc/rideLoad.ts`](../src/calc/rideLoad.ts) gives each of them an `estimated_load`:

```
estimated_load = TSS × points per TSS
points per TSS = median of (training load / TSS) over the rides that have both and heart rate
```

- **The scale is the rider's own**, taken from their rides rather than from a constant. Here it
  is 1.10, from 89 rides. With fewer than ten such rides nothing is estimated.
- **Garmin leaves TSS out of virtual rides**, so there it is worked out from normalized power:
  `100 × hours × (NP / FTP)²`, with the last FTP Garmin gave by that day. A ride with no FTP
  before it stays unmeasured.
- **A measured load is never replaced**, and Garmin's own figure stays in
  `activity_training_load` untouched.
- **Everything is worked out again on each recompute**, so a new ride can move the scale, and
  every past estimate with it, by a little.

How good it is, with each of the 89 rides predicted from the other 88: half of the estimates are
within 22 % of Garmin's figure, and one in ten is out by half or more. The misses go both ways, so the
total comes out 3 % low, and it is the total that fitness follows. Fitting duration and
intensity separately came to 20 %, and a scale taken from the nearest rides in time was no
better, so the simplest version stayed.

What that test cannot show: only three of the 89 were ridden indoors, while most of the rides
being estimated are. Until some virtual rides are ridden with a strap, their scale is the road's.

In this history 94 of the 100 rides have power. The six that do not stay **unmeasured**, and
their load reads as next to nothing.

### How they are surfaced

- `daily_load.estimated_rides` and `daily_load.unmeasured_rides` count the two kinds **on that
  day**.
- `daily_load.is_estimated` is 1 when **any** day in the preceding 42 days had one of either
  kind, because those days feed the same 42-day window. The screens call such a day "less sure".
  In this history that marks 710 of 1,542 days.
- A load is never shown as if it were measured: an estimate carries a `~`, explained once on each
  table that shows it.
- The load calendar gives an estimated day a **dashed** edge and draws an unmeasured one
  **hatched** instead of filled. Trends breaks both down by ride type.
- When unmeasured rides are half or more of the last 42 days' riding, Overview's headline says
  that instead of reporting a drop in fitness. Estimated ones do not change the headline: on the
  trainer, without a strap, every ride is one.

An unmeasured ride is not corrected. The work happened and nothing recorded how hard it was; the
honest thing is to say so where the number is read, not to interpolate something plausible.

## Placing today's form

Form on its own is close to unreadable, and the usual thresholds make it worse. The generic
cycling figures — above +15 fresh, below −10 tired — belong to somebody else's history.
Against this one, −10 is an ordinary Tuesday: a quarter of all measured days sit below it.

[`src/calc/form.ts`](../src/calc/form.ts) places today against the rider's own measured days
instead. It stores nothing; it reads `daily_load` and reports a position.

| Figure | What it is |
| --- | --- |
| `percentile`, `rank` | Where today's form falls among all non-warm-up days. The percentile is **floored**: with four days above it, 99.65% must not round to 100 and claim today beat every day on record. |
| `band` | Which fifth of the rider's own distribution today is in. A fifth, never a number. The screen says it in words, from "much fresher than usual" to "much more tired than usual", once there are 28 measured days to call usual. |
| `streak` | Consecutive days ending today on the same side of zero. Zero itself counts as the fresh side, so a run does not break on it. |
| `change` | Form **and** fitness over the same 28 days. |
| `lastInBand` | The last day before the current run that was also in this band. |
| `confidence` | How many of the last 90 days are `is_estimated`. |

**The pair is the point.** Form rises when fitness falls exactly as it rises when fatigue
does. On 22 October 2026 form was +39.93 — the fifth-freshest day of 1,430 — and over the
same four weeks fitness had fallen 20.99 points. That is not a taper, and the form figure
alone cannot say so. The two are computed and returned together so that neither can be read
without the other.

None of it is advice. Where the number sits is a fact about this history; what to do about
it is not something arithmetic over Garmin's load figures can know.

### What the form tests pin down

[`src/calc/form.test.ts`](../src/calc/form.test.ts):

- the warm-up is excluded from the ranking, so a young history does not flatter itself;
- the percentile never reaches 100, because today is one of the days it is counted against;
- a run of days on one side of zero is counted, and a form of exactly zero does not break it;
- form and fitness are measured over the same window, and a history shorter than the window
  reports the span it actually had;
- the last time in this band skips the run today is in, or the answer would be yesterday;
- the bands come from the rider's own distribution: the same absolute form lands in the top
  fifth of one history and the bottom fifth of another.

## Projecting it forward

The Planning screen carries these same series past today under an assumed load. It calls
`computeLoadSeries` on the history plus the assumed days, so there is one formula, not two,
and it never writes to `daily_load`. See [`planning.md`](planning.md).

## What the model is not

- **Not a recovery measurement.** It describes training you have already done. Garmin's own
  load figure is itself an estimate.
- **Not comparable to another rider's**, or to a TSS-based curve. The units are Garmin
  training-load points.
- **Not meaningful in its first 42 days**, which is why they are flagged.

## What the tests pin down

[`src/calc/load.test.ts`](../src/calc/load.test.ts):

- every calendar day gets a row, so a rest day is a zero rather than a gap;
- fitness and fatigue move by `load/42` and `load/7`;
- form lags a day;
- both decay towards zero through a rest, and converge on a steady load with fatigue
  arriving first;
- the warm-up and estimated flags cover exactly 42 days;
- a ride estimated from power shades the same 42 days as an unmeasured one, and overlapping ones
  leave no clear day between them;
- the series is fed the estimate and not the figure it replaces;
- a series left by an earlier version of the formula is computed again;
- the series keeps full precision between days and rounds only what it stores;
- a series that stops weeks ago is carried on to today, one that reaches today is left alone,
  and an empty history stays empty;
- today is the day on the rider's calendar, and a failed sync does not count as a sync.

A database test covers the classification itself: a ride with no load, a ride with a load but
no heart-rate strap, and a short strapless ride that should **not** be flagged.

[`src/calc/rideLoad.test.ts`](../src/calc/rideLoad.test.ts) covers the estimate: the scale and
its minimum of ten rides, one odd ride not moving it, TSS worked out from normalized power and
the FTP of the day, the rides that stay unmeasured, and a measured load that is never touched.
