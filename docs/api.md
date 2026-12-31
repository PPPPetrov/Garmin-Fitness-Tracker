# Local HTTP API

`src/server.ts`, a Hono app listening on `API_PORT` (8787 by default). Every response is JSON.

**There is no authentication.** The API reads a local file and exposes a sync trigger; it is
meant for `localhost` and must not be exposed beyond it. Vite proxies `/api` to this port in
development, so the browser only talks to one origin.

**Only this computer's own names are answered.** A request to any route that came by a name other
than `localhost`, `127.0.0.1` or `[::1]` gets 403 and runs nothing, so that no web site can point its
own name at this computer and read the rides, change the plan or start a sync. The port does not
matter, and the Vite proxy passes on the name the browser used.

**Only this computer's own pages change anything.** A request other than `GET` or `HEAD` whose
`Origin` is not one of those names, on any port, gets 403 and runs nothing, so that a page of another
site cannot start a sync. A request with no `Origin`, such as one from `curl`, is let in.

Dates are `YYYY-MM-DD` strings in Garmin's own local calendar (`local_date`). Timestamps are
ISO 8601 instants. A field that is `null` means the sensor or the value was absent — never
zero.

**"Today" is today.** The load series is computed by a sync, so before answering any `GET` the
server carries it on to the current day if it stops short. The days since the last sync count as
rest until they are imported; `syncedOn` below says how many there are.

---

## `GET /api/status`

Coverage, data quality and sync state. The dashboard's top bar is built from this.

```json
{
  "coverage":      { "start": "2022-10-12", "end": "2026-10-21", "total": 423 },
  "fieldCoverage": { "total": 423, "withLoad": 381, "withTss": 132,
                     "estimatedLoad": 47, "unmeasuredLoad": 6 },
  "lastSync":      { "finished_at": "2026-10-22T05:03:40.450Z", "status": "ok", "...": "..." },
  "syncedOn":      "2026-10-22",
  "syncing":       false,
  "timeZone":      "Europe/Athens"
}
```

| Field | Meaning |
| --- | --- |
| `coverage` | First and last ride, and how many there are. |
| `fieldCoverage.withLoad` | Rides where `activity_training_load` is not null. |
| `fieldCoverage.withTss` | Rides with a power-derived training stress score. |
| `fieldCoverage.estimatedLoad` | Rides Garmin gave no usable load, whose load is [estimated from power](load-model.md#estimated-from-power). |
| `fieldCoverage.unmeasuredLoad` | Rides with no usable load and no power to estimate one from. The two do not overlap, so `total − estimatedLoad − unmeasuredLoad` is the number of rides with a measured load. |
| `lastSync` | The most recent `sync_run` row, or `null`. |
| `syncedOn` | The local day of the last sync that **finished**, or `null` before the first. Days after it are unknown, not rested. |
| `syncing` | Whether a sync started through this server is still running. `lastSync` can already say `ok` while this is `true`: the rides are in and the power files are still coming. |

---

## `POST /api/sync`

Starts an incremental sync in-process, recomputes the load model, then downloads the FIT file
of every powered ride that does not have one yet. Returns immediately; it does not wait for any
of that to finish.

- `200 { "started": true }`
- `409 { "started": false, "reason": "A sync is already running" }`

Requires `GARMIN_PERSONAL_API_KEY`; without it the import throws and the run is recorded as
failed. A failed sync is written to the server's log and leaves the server running.

---

## `POST /api/sync/auto`

Starts the same sync, but only when one is due. The page calls it when it is opened and when it
comes back to the front; the server alone decides.

- `200 { "started": true }`
- `200 { "started": false }` when nothing was started, which is not an error

A sync is due when the last attempt started more than an hour ago, or there has been none. Attempts
count whatever their outcome, so a sync that fails is not tried again on every visit. Nothing starts
while a sync is running, without `GARMIN_PERSONAL_API_KEY`, or with `AUTO_SYNC=off`.

---

## `GET /api/overview`

Everything the Overview screen needs, in one request.

```json
{
  "today":  { "local_date": "2026-10-22", "fitness": 73.33, "fatigue": 30.16, "form": 39.93, "...": "..." },
  "weeks":  [ { "week_start": "2026-04-20", "rides": 3, "hours": 6, "km": 120, "elevation_m": 1500, "load_points": 300 } ],
  "recent": [ { "activity_id": 123, "activity_name": "Sofia Road Cycling", "...": "..." } ]
}
```

- `today` — the `daily_load` row for today, or `null` if nothing is imported.
- `weeks` — weekly rollups over the last 182 days, oldest first, as in [`/api/weeks`](#get-apiweeks).
- `recent` — the ten newest rides.

---

## `GET /api/load`

The daily load series.

| Parameter | Default | Meaning |
| --- | --- | --- |
| `from` | `1970-01-01` | Inclusive start date. |
| `to` | `2999-12-31` | Inclusive end date. |

```json
{
  "rows": [
    {
      "local_date": "2026-10-21",
      "load_points": 0, "ride_count": 1,
      "fitness": 75.12, "fatigue": 35.19, "form": 35.9,
      "is_warmup": 0, "unmeasured_rides": 1, "estimated_rides": 0, "is_estimated": 1
    }
  ],
  "formula": "EWMA of Garmin activity training load, estimated from power where there was no heart rate; 42d fitness, 7d fatigue"
}
```

**Every calendar day has a row**, including rest days, which carry `load_points: 0` rather
than being absent. The flags are what the dashboard draws:

| Flag | Meaning |
| --- | --- |
| `is_warmup` | Within the first 42 days of the history, where the curve has not settled. |
| `unmeasured_rides` | Rides **on this day** with no usable load, not even an estimated one. |
| `estimated_rides` | Rides **on this day** whose load was estimated from power. |
| `is_estimated` | Some day within the preceding 42 days had a ride of either kind, so this day's fitness is less sure. |

---

## `GET /api/form`

Where today's form sits in the rider's own history. Everything here is read from
`daily_load`; nothing new is stored.

```json
{
  "position": {
    "date": "2026-10-22",
    "form": 39.93, "fitness": 73.33,
    "percentile": 99, "rank": 5, "measuredDays": 1430,
    "band": "freshest", "streak": 13,
    "change":     { "days": 28, "form": 42.55, "fitness": -20.99 },
    "lastInBand": "2026-10-04",
    "confidence": { "estimated": 53, "days": 90 }
  },
  "windows": { "change": 28, "confidence": 90 }
}
```

`position` is `null` while the whole history is still inside its 42-day warm-up.

| Field | Meaning |
| --- | --- |
| `percentile` | Share of measured days with a lower form. **Floored**, so a day with four days above it reports 99 rather than rounding to 100 and claiming to have beaten every day on record. |
| `rank` | 1 is the freshest day ever recorded. |
| `measuredDays` | Days behind the ranking. Warm-up days are not among them. |
| `band` | Which fifth of this rider's own form distribution today falls in: `buried`, `tired`, `typical`, `fresh`, `freshest`. Derived from the distribution, never from an absolute number. |
| `streak` | Consecutive days ending today on the same side of zero, today included. A form of exactly zero counts as the positive side. |
| `change` | Form **and** fitness over the same trailing window, with the span actually available — a young history reports what it measured rather than assuming 28 days. |
| `lastInBand` | The last day before the current run that was also in this band, or `null`. The current run is skipped, or the answer would always be yesterday. |
| `confidence` | How many of the last 90 days carry `is_estimated`. |

**Why `change` carries fitness.** Form rises when fitness falls exactly as it rises when
fatigue does. A +40 reached by tapering and a +40 reached by not riding for a fortnight are
the same number and opposite situations, and only the fitness line over the same window
tells them apart. The two are returned together so a caller cannot read one without the
other.

**Why the band and not a threshold.** The generic cycling figures — above +15 fresh, below
−10 tired — are somebody else's. Against this history −10 is an ordinary Tuesday: a quarter
of all measured days sit below it. The bands are fifths of the rider's own distribution, so
they mean something for this rider and nothing for anyone else.

---

## `GET /api/weeks`

Weekly rollups over an arbitrary range. Same `from` / `to` as `/api/load`.

```json
{ "rows": [ { "week_start": "2026-04-20", "rides": 3, "hours": 6, "km": 120, "elevation_m": 1500, "load_points": 300 } ] }
```

`week_start` is the week's Monday, so the week around New Year is one week. Only the rides inside
the range count, so the first and last weeks of a range may be partial.

---

## `GET /api/zones`

Seconds in each heart-rate zone and in each power zone over a span, each with the span of equal
length before it.

| Parameter | Default | Meaning |
| --- | --- | --- |
| `from` | `1970-01-01` | Inclusive start date. |
| `to` | today | Inclusive end date. |

```json
{
  "heartRate": {
    "period":   { "from": "2026-10-02", "to": "2026-12-31",
                  "seconds": [7444, 22508, 25586, 10737, 5078], "zoneSeconds": 71353,
                  "rides": 7, "ridesTotal": 58, "coverage": 0.94 },
    "previous": { "from": "2026-07-03", "to": "2026-10-01", "...": "..." }
  },
  "power": {
    "period":   { "seconds": [67261, 66410, 28665, 7079, 2450, 1090, 70],
                  "rides": 55, "ridesTotal": 58, "...": "..." },
    "previous": { "...": "..." }
  }
}
```

| Field | Meaning |
| --- | --- |
| `seconds` | Five buckets by heart rate, seven by power, in seconds, summed over the rides that carried **all of them**. |
| `rides` / `ridesTotal` | Rides that carried zones, and rides in the span. |
| `coverage` | `zoneSeconds` over the duration of **the rides that carried zones** — about 0.9 recently and 0.8 across the whole history, because paused time and lost signal fall into no bucket. `null` when nothing carried them. |

A ride with a partial set of buckets is dropped rather than having its gaps read as zero, for
the same reason the load model flags a strapless ride instead of averaging it in. So is a ride
whose buckets are **all zero**: that is how Garmin sends a virtual ride without a strap.

The two kinds are never added together. The mountain bike has no power meter and the trainer is
ridden without a strap, so it takes both to cover the riding, but their zones are cut at different
places. Overview shows whichever recorded more time in its 90 days; Trends has a switch.

`previous` exists so the two can be compared, but **only the shares are comparable** — zone
coverage differs between spans, so the absolute seconds behind them are not the same quantity.
The dashboard says so under the table.

---

## `GET /api/activities`

The paged ride list.

| Parameter | Default | Meaning |
| --- | --- | --- |
| `limit` | 50 | Capped at 200. |
| `offset` | 0 | |
| `type` | — | Exact `activity_type` match, e.g. `mountain_biking`. |
| `search` | — | Substring of the ride name **or** the location name. |
| `from`, `to` | — | Inclusive `local_date` bounds. |

```json
{ "total": 423, "limit": 50, "offset": 0, "rows": [ { "activity_id": 123, "...": "..." } ] }
```

`total` is the count **after** filtering. Rows are newest first and carry the full measured
set: distances, three durations, elevation, the power fields, training load, training effect,
heart rate, cadence and location.

---

## `GET /api/export/rides.csv`

The rides as a file for a spreadsheet, one row a ride, newest first. It takes `type`, `search`, `from`
and `to` of [`GET /api/activities`](#get-apiactivities) and holds every ride that matches, not a page.

```
Ride ID,Date,Start,Name,Type,Place,Distance (km),Time,…
123,2026-10-04,09:12,Evening ride,road biking,Sofia,30.46,1:02:03,…
```

- **The separator and the decimal sign follow the computer.** Where the decimal sign is a comma, `;`
  separates and decimals have a comma, because a spreadsheet there puts a row with commas in one
  cell. Anywhere else it is `,` and a point.
- An empty cell is a figure Garmin does not have, never a zero: the five heart-rate zones of a virtual
  ride without a strap, and a zero in distance, moving time, descent, calories or cadence. The two
  training effects are empty without heart rate, because Garmin works them out from it.
  [`GET /api/activities/:id`](#get-apiactivitiesid) has every column as Garmin sent it.
- `Load` is the figure the list shows. `Load source` is `Garmin`, `Estimated from power`, or
  `Garmin, without heart rate` for a ride whose figure is far too low; see
  [`load-model.md`](load-model.md#rides-the-model-cannot-trust).
- Times are `h:mm:ss`, which a spreadsheet can add up.
- UTF-8 with a byte order mark, without which Excel garbles Cyrillic names.
- A name that starts like a formula gets a `'` in front. Group rides are named by other people. A
  spreadsheet still reads a name such as `10/12` as a date.

## `GET /api/export/database`

A copy of the whole database as one file, with what is still in the write-ahead log. Copying
`garmin.db` by hand while the app runs would miss that. How to put it back is in the
[README](../README.md#backup-and-export).

Both answers are downloads named after the day, and are never cached.

---

## `GET /api/activities/:id`

One ride, with everything attached to it, and its main figures beside the rider's usual ride of
that kind.

```json
{
  "activity":   { "activity_id": 123, "...": "every column" },
  "compared":   21,
  "measures": {
    "time":     { "value": 4200, "usual": { "median": 3480, "low": 1320, "high": 7800 } },
    "distance": { "value": 38200, "usual": { "...": "..." } },
    "climb":    { "value": 410, "usual": null },
    "load":     { "value": 72, "usual": { "...": "..." } }
  },
  "zones": {
    "heartRate": null,
    "power":     { "seconds": [600, 900, 1200, 700, 300, 60, 0], "zoneSeconds": 3760 }
  },
  "powerCurve": [ { "duration_s": 300, "watts": 262, "year_best": 278 } ],
  "day": {
    "rides":  1,
    "before": { "fitness": 61.2, "fatigue": 70.1 },
    "after":  { "fitness": 61.5, "fatigue": 75.4 }
  },
  "fit":        { "status": "parsed", "record_count": 7412, "sample_rate_s": 1, "...": "..." }
}
```

`404 { "error": "No ride with this id." }` if the id is unknown.

**Usual** is the median of the rides of the same `activity_type` in the 365 days before this one,
and `compared` is how many there were. A later ride never counts among them. An estimated load can
still move a little, because its scale is taken again from every ride with both figures at each sync.
`usual` is `null` when fewer than five of them have that figure.

- `distance.value` is `null` for a distance of zero, which is a sensor that was not there.
- `load` is the load the model counts, measured or estimated. It is `null` for a ride that neither
  heart rate nor power measured, and such a ride is in nobody's usual.
- A kind of `zones` is `null` when no time was recorded in it, five zeros included.
- `year_best` is the most held for as long in the 365 days before, on a ride of any type, and `null`
  with fewer than five rides that lasted long enough.
- `powerCurve` is empty for a ride with no power meter, and for one whose file is not `parsed`: not
  downloaded yet, or put back because it disagreed with Garmin's own figures.
- `day` holds the whole day, so two rides on one day share it. It is `null` in the first 42 days of
  the history, while the curve settles.
- `fit` is `null` for a ride whose file was never asked for.

---

## `GET /api/power-curve`

The best power ever held at each duration, with the ride that set it.

| Parameter | Default | Meaning |
| --- | --- | --- |
| `since` | — | Only consider rides on or after this `local_date`. |
| `to` | — | Only consider rides on or before this `local_date`. |

```json
{ "rows": [ { "duration_s": 300, "watts": 344.1, "activity_id": 123, "local_date": "2026-05-02" } ] }
```

One row per duration, ascending. Durations with no data are absent rather than zero.

Both bounds together are what make a season comparable with the one before it: the
Performance screen asks for this year, then for last year stopped on today's day of the year. A peak
held over ten months against one held over twelve is not a comparison.

---

## `GET /api/performance`

Everything the Performance screen shows: efficiency on road rides, critical power beside
Garmin's FTP, ramp rate placed against the rider's own weeks, and Garmin's VO2 max by month. No
parameters. Computed on each request; nothing is stored. The maths is in [`performance.md`](performance.md).

```json
{
  "efficiency": {
    "months": [ { "month": "2026-09", "median": 1.29, "rides": 13 } ],
    "thisMonth": { "month": "2026-10", "median": 1.301, "rides": 3 },
    "recent": 1.286, "before": 1.194, "change": 0.076,
    "recentSpan": ["2026-07", "2026-09"], "beforeSpan": ["2026-04", "2026-06"], "current": true,
    "rides": 84
  },
  "criticalPower": {
    "months": [ { "month": "2026-10", "cp": 228.1, "wPrimeJ": 21474, "rides": 34, "garminFtp": 237 } ],
    "window": {
      "from": "2026-07-28", "to": "2026-10-25",
      "bests": [ { "durationS": 1200, "watts": 245.1, "date": "2026-09-15" } ]
    }
  },
  "ramp": {
    "date": "2026-10-22", "perWeek": -6.93, "percentile": 5, "percentAbove": 94,
    "band": "lowest", "lastInBand": "2026-10-02", "estimated": true
  },
  "vo2max": [ { "month": "2026-05", "median": 40.5, "rides": 4 } ],
  "heldBack": 0,
  "formula": { "efficiency": "…", "criticalPower": "…", "ramp": "…", "vo2max": "…" }
}
```

- `efficiency.months` holds complete months only, from the first qualifying ride, with empty
  months present. `median` is `null` for a month with fewer than 3 rides. The month in
  progress is `thisMonth`, never part of `months`.
- `recent` covers the latest three complete months with at least 5 rides, and `before` the latest
  three before those with at least 5; either is `null` when there are none, and `change` with it.
  `recentSpan` and `beforeSpan` say which months they are. `current` is `false` when `recent` is
  older than the last three complete months. `change` is a fraction: 0.076 is +7.6%.
- `criticalPower.months` runs from the first month with a parsed power curve to the month in
  progress, whose window ends today. `cp` and `wPrimeJ` are `null` when the window holds fewer
  than three of the four durations, or the fit gives no positive W′. `garminFtp` is the FTP in
  force on the window's last day, or `null` before the first.
- `window.bests` holds at most four rows, one per duration in seconds (120, 300, 600, 1200).
  A duration with no effort in the window is absent rather than zero.
- `ramp` is `null` until the history is longer than the warm-up plus a week. `date` is the
  latest day the load model holds, which is today.
- `vo2max` runs from the first month with a median to the last one, the months between included, and
  is empty when there is none. `median` is `null` for a month with fewer than 3 rides that carry a
  value. The month in progress is in it once it has 3.
- Rides held back by the Garmin cross-check are left out of critical power, which reads the
  FIT-derived curves, and counted in `heldBack`. Efficiency uses Garmin's own normalized power
  and ramp rate uses the load model, so neither depends on the FIT file.

---

## `GET /api/seasons`

Each calendar year, counted only as far into it as today is.

```json
{ "rows": [ { "year": 2026, "rides": 100, "hours": 200, "km": 5000, "elevation_m": 50000, "load_points": 9000 } ] }
```

Newest year first. The cutoff is today's month and day, so a season in progress is held
against the same span of the ones before it rather than against their full twelve months.
The first year of the history is short for the same honest reason: it begins on the day
the account does.

---

## `GET /api/seasons/:season`

One season in full: a year, `all` for the whole history, or `latest` for the newest season with a
ride, which on 1 January is still the old one.

```json
{
  "season":  2026,
  "through": "2026-06-15",
  "since":   "2023-01-05",
  "seasons": [ { "year": 2026, "rides": 60, "hours": 120, "km": 3000, "elevation_m": 30000 } ],
  "totals":  { "rides": 60, "hours": 120, "km": 3000, "elevation_m": 30000 },
  "before":  { "year": 2025, "rides": 50, "hours": 100, "km": 2500, "elevation_m": 25000 },
  "months":  [ { "hours": 10, "before": 8 } ],
  "records": [
    {
      "type": null,
      "distance": { "activity_id": 123, "activity_name": "Morning ride", "activity_type": "road_biking", "local_date": "2026-05-03", "value": 100000 },
      "time":     { "...": "in seconds" },
      "climb":    { "...": "in metres" },
      "week":     { "week_start": "2026-05-04", "rides": 4, "hours": 12.5 }
    }
  ],
  "eddington": { "number": 40, "was": 30, "next": { "km": 41, "days": 3 } }
}
```

`404 { "error": "No rides in 1999." }` for a year without a ride.

- `through` is today for the season in progress and `null` for a finished one. `before` is the year
  before up to the same day, or the whole of it when the season is finished. It is `null` when that
  year has no ride by then, and when the history starts in it later than January.
- `seasons` are whole years, newest first, unlike in `/api/seasons`.
- `months` are twelve; `before` is the whole month a year earlier, also while that year has no ride by
  this day yet, and `null` when it is no yardstick at all. `null` for `all`.
- `records` come for every ride first (`type` is `null`), then for `road_biking` and
  `mountain_biking` where the season has such rides and others too. A distance or a climb of zero is no
  record, and a tie stays with the earlier ride.
- `week` is the one with the most hours, whole, and belongs to the year of its Monday.
- `eddington.number` is the most days that were each at least as many kilometres long, over the whole
  history up to the end of the season. `was` is the same number when the season began, and `next`
  how many days of `km` or more are missing for one more, `null` once a season is over.

---

## `GET /api/types`

Ride types with their counts and data quality. Drives the Activities filter and the Trends
share tables.

```json
{
  "rows": [
    { "activity_type": "mountain_biking", "n": 245, "powered": 0,  "estimated": 0,  "unmeasured": 5 },
    { "activity_type": "road_biking",     "n": 112, "powered": 90, "estimated": 5,  "unmeasured": 0 }
  ]
}
```

| Field | Meaning |
| --- | --- |
| `n` | Rides of this type. |
| `powered` | Rides with an average power reading. |
| `estimated` | Rides whose load was estimated from power. |
| `unmeasured` | Rides with no usable load and no power to estimate one from. |

The two are the same rules as in `/api/status`, so the types add up to its totals.

---

## `GET /api/planning`

Where form and fitness go between now and an event, if the rider rides a given share of
their usual load before and after a switch day. Computed on each request.

With no parameters it projects the saved plan, or the default scenario (rest from today for
28 days) when there is none or its event has passed. With all four of the parameters below
it projects that scenario **without saving it**; this is what the controls call while the
rider tries things out.

| Parameter | Meaning |
| --- | --- |
| `event` | Event date, `YYYY-MM-DD`, after today and within 180 days. |
| `switch` | First day the `after` share applies: today or later, and not after `event`. |
| `before` | Percent of usual load on days before the switch: 0, 25, 50, 75, 100, 125 or 150. |
| `after` | The same, for the switch day onward. |

```json
{
  "plan": { "name": "Gran fondo", "eventDate": "2026-11-15", "switchDate": "2026-11-01",
            "beforePct": 50, "afterPct": 0,
            "phases": [ { "from": "2026-10-20", "pct": 50 }, { "from": "2026-11-01", "pct": 0 } ] },
  "progress": {
    "from": "2026-10-20", "to": "2026-10-24", "eventDate": "2026-11-15", "finished": false,
    "load": { "planned": 100, "actual": 120 },
    "fitness": { "planned": 37.3, "actual": 37.72 },
    "form": { "planned": 22.09, "actual": 22.29 },
    "unmeasured": 0,
    "days": [ { "date": "2026-10-19", "planned": 0, "actual": 0 },
              { "date": "2026-10-20", "planned": 20, "actual": 60 } ]
  },
  "scenario": { "eventDate": "2026-11-15", "switchDate": "2026-11-01",
                "beforePct": 50, "afterPct": 0, "source": "saved" },
  "past": null,
  "start": { "date": "2026-10-24", "fitness": 37.72, "fatigue": 29.06, "form": 8.67 },
  "usual": { "perDay": 40, "perWeek": 280, "rides": 14, "unmeasured": 0,
             "from": "2026-09-22", "to": "2026-10-19" },
  "series": [ { "date": "2026-09-13", "fitness": 39.52, "fatigue": 36.92, "form": -2.6,
                "projected": false, "estimated": false } ],
  "event": { "date": "2026-11-15", "form": 22.29, "fitness": 24.96, "fitnessChange": -12.76,
             "percentile": 94, "band": "freshest", "rank": 55, "measuredDays": 1000 },
  "turnsPositive": null,
  "peak": { "date": "2026-11-12", "form": 22.59, "fitness": 26.83 },
  "switchDay": { "date": "2026-11-01", "form": 11.89, "fitness": 34.97 },
  "lessSureUntil": null,
  "formula": "…"
}
```

- `plan` is the saved row as stored, or `null`; its `phases` are the share by date since it began.
  `scenario` is what was projected, and `source` says which it was: `saved`, `query` or `default`.
- `progress` holds the saved plan against what was ridden, or `null` with no plan or no day of it to
  count yet. `load` and `fitness` are as of `to`; `form` is on the event day. `days` is the load added
  up by the end of each day, from the eve of `from` to the event day, with `actual` `null` after `to`.
  See [`planning.md`](planning.md#the-plan-against-what-was-ridden).
- `usual` is taken from the 28 days before the saved plan began, or before today when the scenario is
  not the saved plan.
- `past` is the saved event's date when that date has gone by, otherwise `null`. `plan` still
  carries it and the default scenario is projected.
- `series` holds 42 days of history, then today up to the event date. `projected` is true on
  days whose load is assumed rather than recorded.
- `lessSureUntil` is the first day whose 42-day window is clear of the last ride with no
  usable load, so the projection is less sure until then. It may fall after the event. It is
  `null` when no projected day is less sure.
- The body is `null` (status 200) when there is no history, or no complete day to start from.
- Status codes: 200; 400 with `{ "error": "…" }`, one sentence naming the first wrong
  parameter, for a bad value or for some but not all four parameters.

---

## `PUT /api/planning`

Saves the one plan, replacing any earlier one, and returns the same body as `GET` with no
parameters.

```json
{ "name": "Gran fondo", "eventDate": "2026-11-15", "switchDate": "2026-11-01",
  "beforePct": 50, "afterPct": 0 }
```

The fields are checked against the same rules as the query. `name` is optional, at most 60
characters; it is trimmed, and an empty name is stored as `null`. One rule is softer: a switch
date that has gone by is saved as today, because a page left open overnight still counts from the
day before.

The fields speak of the days from today on, or from tomorrow once today has a ride. When the event of the plan being replaced is still ahead,
the days gone by keep the share they had, and the plan the day it began.

- 200 with the report.
- 400 with `{ "error": "…" }` for a body that is not a JSON object, a field of the wrong type,
  or a value the rules reject. A rejected plan leaves the saved one unchanged.
- 415 with `{ "error": "Send the plan as JSON." }` when `Content-Type` is not
  `application/json`. The server listens on localhost only, and the JSON-only rule keeps a
  plain cross-site form post from writing to it.

---

## `DELETE /api/planning`

Removes the saved plan. Returns 204 with no body, whether or not there was one.

---

## Errors

A failed query propagates as a 500 with Hono's default body. There is no structured error
envelope: this is a single-user local server, and the dashboard shows the status text inside
the block that failed rather than as a page-level banner.
