# Garmin Fitness Tracker

A private cycling tracker built on the Garmin Connect Personal API. It imports a whole ride
history into a local SQLite file and shows how training load, fitness and power records have
moved over time.

Nothing leaves the machine. There is no account, no hosting, no telemetry and no third-party
service: a Node process talks to Garmin, writes a file on disk, and serves a dashboard to
`localhost`.

It is built for one rider's data, but nothing in it is specific to that account — point it at
your own Personal API key and it will import your history instead.

## What it does

**Imports** every activity and its detail through Garmin's Personal API, handling the
rate limiter, the token exchange and four undocumented traps in the API (see
[`docs/data-inventory.md`](docs/data-inventory.md)). Re-running is safe: rides are keyed by
their Garmin id, so an interrupted import resumes rather than duplicating.

**Optionally downloads the original `.fit` files** for rides with a power meter and extracts
the peak mean power at thirteen durations from 1 second to 90 minutes. Only the derived curve
is kept; the files are discarded.

**Models training load** as two exponentially weighted averages of Garmin's
`activityTrainingLoad` — 42 days for fitness, 7 for fatigue, with form the difference. The
maths is in [`docs/load-model.md`](docs/load-model.md).

**Places today's form** against every day the model has measured, rather than against the
generic cycling thresholds, which belong to somebody else's history — against this one, −10 is
an ordinary Tuesday. It reports the rank, the fifth of your own distribution you are in, how
long you have been on this side of zero, and when you were last here. It reports the change in
fitness over the same four weeks beside the change in form, because form rises when fitness
falls exactly as it rises when fatigue does, and only the pair tells a taper from a fortnight
off. It does not tell you what to ride.

**Measures performance**, not just load. Fitness in the load model rises with any month of hard
riding, so a separate screen shows the figures that move only when the rider gets stronger:
efficiency (normalized power per heartbeat, on road rides), critical power fitted from the
90-day best efforts and drawn beside Garmin's own FTP, the weekly ramp in fitness placed against
the rider's own weeks, and Garmin's VO2 max by month. The maths is in [`docs/performance.md`](docs/performance.md).

**Projects form forward.** Pick an event date and a share of your own usual load (rest, half,
the usual, more) and the Planning screen carries fitness, fatigue and form to that day with the
same arithmetic as the load model, drawn in a dimmer line so it is not mistaken for a
measurement. It says how long the projection stays less sure, given the rides without a measured
load in the last 42 days. It is not a forecast and no scenario is suggested. A saved plan is also held
against what was ridden since it began. The maths is in
[`docs/planning.md`](docs/planning.md).

**Breaks the riding down by zone**, by heart rate and by power. It takes both: the mountain bike has
no power meter, and the trainer is ridden without a heart-rate strap. Garmin reports the buckets per
ride in the activity list, by heart rate on 262 of 471 rides and by power on 144. The figures are
shares of recorded time rather than of the ride, because paused time falls into no bucket, and a
ride carrying a partial set, or nothing but zeros, is dropped rather than read as time in a zone.

**Tells you where it cannot see.** Two kinds of ride carry a training load the model cannot
trust: one Garmin gave no load at all, and one recorded without a heart-rate strap, where
Garmin returns a figure about eight times too low instead of returning nothing. Where such a ride
has power, its load is estimated from that, on a scale taken from your own rides that have both,
and shown with a `~`. The rest are counted as unmeasured. Every day within 42 days of either is
marked as less sure. It also knows how old its data is: the figures
are always for today, and when the last sync is days behind, Overview says so before anything
else.

**Serves five screens** on `localhost`, one for each season and one for each ride:

| Screen | The question it answers |
| --- | --- |
| Overview | Am I fitter than I was, and how much fatigue am I carrying into today? |
| Trends | How has the load moved over this period? |
| Performance | Is my body getting stronger, not just busier? |
| Planning | Where would my form be on the day, if I rode this much until then, and am I on plan? |
| Activities | Find the ride I am thinking of. |
| One ride | Was this ride hard or easy for me? |
| One season | How did the season go, and what is there to beat? |

## Requirements

- Node 22 or newer
- A Garmin Connect account with cycling activities
- A Garmin Connect **Personal API key**

## Setup

```bash
npm install
```

Create a Personal API key at <https://connect.garmin.com/app/settings/personalApiToken>. It is
shown once, so treat it like a password. Then:

```bash
cp .env.example .env
```

and put the key in `GARMIN_PERSONAL_API_KEY`. `.env` is git-ignored; never commit it. Every
setting is listed in [`.env.example`](.env.example) and explained in
[`docs/architecture.md`](docs/architecture.md#configuration).

## Importing

```bash
npm run sync
```

Pulls every activity and its detail. The first run fetches the full history and pauses when the
API rate-limits it, which it will roughly once per hundred requests. For a four-year history of
about 400 rides, expect a few minutes and about five pauses.

```bash
npm run sync:fit
```

Also downloads the original `.fit` files for rides with a power meter and extracts the power
curve. Rides with no power meter are skipped, because there is nothing in them to extract. The
files are kept in `data/fit-cache` (about 335 MB for the full history) so a re-parse reads the
disk; pass `-- --discard-files` to skip that. Each curve is checked against Garmin's own peak
power figures, and a ride that disagrees is left out of the records until it parses cleanly.

After that the dashboard keeps itself up to date: opening it, or coming back to it, fetches the new
rides and their power files when the last attempt is more than an hour old. The **Sync** button does
the same at any time. Set `AUTO_SYNC=off` in `.env` to leave it to the button.

```bash
npm run stats                 # coverage and the current numbers, in the terminal
npx tsx src/cli.ts recompute  # rebuild the load model without touching the network
npx tsx src/cli.ts backfill   # promote stored fields into columns, also offline
npx tsx src/cli.ts verify-power  # check stored power curves against Garmin's, offline
```

## Running the dashboard

```bash
npm run dev
```

The API starts on <http://localhost:8787> and the interface on <http://localhost:5273>. Both
ports are configurable — set `API_PORT` and `WEB_PORT` in `.env` to run a second checkout
alongside the first.

Reading an already-imported database needs no Garmin key: the key is only read when something
actually calls Garmin, so you can browse and develop against an existing `data/garmin.db`
without one. It does not try to sync by itself then either.

## Backup and export

Two buttons on Activities:

- **Export CSV** saves the rides the list is showing, with a type or a search only those, for a
  spreadsheet. Numbers are written the way they are in your computer's region, so the file opens as it
  is in Excel. LibreOffice asks for the separator first: tick the semicolon if your decimal sign is a comma.
- **Back up** saves the whole database as one file, also while the app is running. The Garmin key is not
  in it, but the places you ride are, so keep it private. The `.fit` files are not in it either.

To go back to a backup:

1. Stop the app. On a new computer, go through [Setup](#setup) and make the folder `data/` instead, and
   skip the next step.
2. In `data/`, move `garmin.db`, `garmin.db-wal` and `garmin.db-shm` to another folder, whichever of them
   are there. **Leave none behind:** an old `garmin.db-wal` is written into the backup when the app opens
   it, and undoes it without a word.
3. Copy the backup into `data/` and name it `garmin.db`.
4. Start the app.

## Tests

```bash
npm test          # node:test via tsx
npm run typecheck
```

The test suite covers the parts that are easy to get quietly wrong: the load model, where today's
form sits, the zone totals, FIT handling, and the planning projection. What each one
pins down is described in
[`docs/load-model.md`](docs/load-model.md#what-the-tests-pin-down),
[`docs/load-model.md`](docs/load-model.md#what-the-form-tests-pin-down),
[`docs/architecture.md`](docs/architecture.md#fit-files) and
[`docs/planning.md`](docs/planning.md#what-the-tests-pin-down).

## Documentation

| Document | What is in it |
| --- | --- |
| [`docs/architecture.md`](docs/architecture.md) | How the pieces fit: the import pipeline, the Garmin client, FIT handling, configuration, the layout of the source |
| [`docs/performance.md`](docs/performance.md) | Efficiency, critical power and ramp rate: the rules, the data limits, and what the tests pin down |
| [`docs/planning.md`](docs/planning.md) | The projection: the scenario, the even-spread assumption, where it is less sure, and what the tests pin down |
| [`docs/load-model.md`](docs/load-model.md) | The fitness and fatigue maths, the warm-up window, how unreliable rides are handled, and what the tests pin down |
| [`docs/data-model.md`](docs/data-model.md) | Every table and column, and why each one exists |
| [`docs/api.md`](docs/api.md) | The local HTTP API: every endpoint, its parameters and its response shape |
| [`docs/interface.md`](docs/interface.md) | The dashboard's design system: the scene, tokens, type, charts, states and the rules the screens follow |
| [`docs/data-inventory.md`](docs/data-inventory.md) | What Garmin's Personal API actually returns, measured rather than assumed, including four undocumented traps |
| [`docs/plan.md`](docs/plan.md) | What is being built and why, what comes next in order, and what the data ruled out |

## What it deliberately does not do

- **No wellness data.** Sleep, HRV, Body Battery, stress, steps, resting heart rate and
  Training Readiness all come back empty for an account whose only device is a bike computer.
  They are out of scope rather than deferred.
- **No TSS-based curve.** Only about a third of these rides have a power meter — mountain
  biking, which is most of the riding, has none — so a TSS curve would read the biggest days
  as rest. Garmin's heart-rate-derived training load is used instead, because it is present on
  the whole history.
- **No recovery claim.** Fitness, fatigue and form are arithmetic over Garmin's load numbers.
  They describe what you have done, not how recovered you are.
- **No hosting.** There is no authentication, so do not expose the API port beyond
  `localhost`.

## Privacy

`data/` holds the SQLite database, the cached bearer token and any downloaded ride files. The
whole directory is git-ignored, along with `.env`, `*.key`, `*.db*`, `*.csv`, `*.fit` and `*.zip`. Nothing is
sent anywhere except to Garmin's own API, with your own key.

## Licence

MIT. See [`LICENSE`](LICENSE).
