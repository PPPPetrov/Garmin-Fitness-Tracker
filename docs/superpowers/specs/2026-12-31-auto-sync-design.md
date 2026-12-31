# Sync by itself: design

Approved on 31 December 2026. The first of six pieces taken from the candidates in
[`plan.md`](../../plan.md): this one, a screen for one ride, records and a season review, VO2 max,
the plan against what was ridden, and backup with export. Each gets its own design and pull request.

## Why

The app should be up to date when it is opened. Between 22 October and 31 December 2026, 48 rides
waited for somebody to press Sync, and until then every figure counted those days as rest.

## What the rider sees

- Opening the app, or coming back to it, starts a sync when the last attempt is more than an hour
  old. The header reads "Syncing…" as it does after the button.
- When the sync ends, the screens show the new figures without a reload. This holds after the button
  too, which today says "reload in a minute".
- A failed sync reads "Last sync failed", as now. The next automatic attempt is at least an hour
  later.
- The button works at any time, whatever the hour rule says.
- `AUTO_SYNC=off` in `.env` turns it off. It is on by default.

The candidate list said "more than a day old". An hour is used instead, because with a day an
afternoon ride would not be there in the evening of a day the app was already opened.

## Goals and non-goals

- It does exactly what the button does: rides, load model, power files. With nothing new that is one
  request to Garmin and about two seconds.
- It does not run while nobody has the app open.
- It does not change what a sync imports, and there is no switch for it on screen.

## Approaches

| Approach | Trade-off | |
| --- | --- | --- |
| The page asks when it is opened or comes back to the front, and the server decides whether a sync is due | Covers an app left open for days. Needs the page to follow the sync to its end | **Picked** |
| The server checks once, when it starts | Least code. Misses the app that is left running | |
| A scheduled task in Windows | Fresh before the app is opened. Spends the key when nobody is looking, and lives outside the repo | |

## Constraints

- The API key is Garmin's, limited to about 100 requests in a rolling window. The hour is counted
  from the last **attempt**, successful or not, so neither a failure nor several open tabs can turn
  into a stream of requests.
- A `GET` never starts a sync. Reading the dashboard stays free of side effects at Garmin.

## Settled while writing this down

Not discussed, and each open to correction:

- **Without an API key nothing starts.** Browsing an imported database needs no key today, and an
  automatic attempt would leave "Last sync failed" on the screen of somebody who never asked for one.
- **The old figures stay on screen until the new ones arrive**, with no skeletons in between, and a
  plan being typed on Planning is left alone.

## Left to the builder

The names, the way the page follows the sync, and how the screens are told to read again.
