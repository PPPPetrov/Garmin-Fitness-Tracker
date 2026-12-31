# The interface

The dashboard's design system, so a new screen or a new chart can be added without guessing.
Everything here is in [`web/src/app.css`](../web/src/app.css) as a token or a class. The shared
pieces are in [`web/src/ui.tsx`](../web/src/ui.tsx) and the icons in
[`web/src/icons.tsx`](../web/src/icons.tsx).

## The shape

Dark glass over mountains at dusk. The top 720px of every page is a drawn scene
([`Scene.tsx`](../web/src/Scene.tsx)): three ridges with haze between them, a slope of spruces,
and the light trail of a road on its switchbacks. It is generated from fixed seeds, so it is
the same on every load, and it fades into a near-black ground.

On top of it sit three things:

- **The rail**, a column of 48px round buttons, one per screen. The current one is filled in
  the text colour; the rest are outlined. A button's name appears beside it on hover and focus. Its icons are
  solid; those on cards and controls are lines.
- **The header**: the mark, the ride search in the middle, and on the right how fresh the data
  is and the Sync button.
- **The cards**: every block of figures is a pane of dark glass with 22px corners, holding a
  title, its info mark, a quiet note on the right, a body, and a footer link only when there is
  a screen to go to.

```
1440px:
  page    = 1440 − 24 − 56 rail − 24 − 24          = 1312
  thirds:  (1312 − 2 × 14) / 3 = 428, two thirds 870 → 870 + 14 + 428 = 1312
```

One gutter, 14px, horizontally and vertically. Rows are `bento`, `grid-6`, `grid-2-1`,
`grid-1-2`, `grid-1-1`, `grid-1-1-1` and `grid-1-1-1-1`; a `column` stacks two cards in one cell. Cards
in a row share a bottom edge, so each row is balanced by its content.

## Overview opens on the finding

Overview's header is taller. Its headline is computed, not written, and it goes to whatever
most needs attention. Anything that makes the figures wrong comes before the figures:

1. no rides yet;
2. no sync for two days or more, because the days since are counted as rest;
3. at least five, and at least half, of the rides in the last 42 days not measured;
4. otherwise fitness against the same day last year, and the band today's form is in.

A load estimated from power is not on that list. The trainer is ridden without a strap, so all
winter every ride has one, and a headline that says the same thing every day says nothing. The
estimate is marked where it is shown: see [below](#data-states).

The rules are in [`overviewCopy.ts`](../web/src/views/overviewCopy.ts), with tests beside them.
The search is one element for the whole app, mounted in the header, and Overview renders its
headline into a slot above it. That way typing the first letter, which moves to Activities,
does not lose the caret.

Below it the `bento` block answers the screen's question at a glance: three small cards (this
week, fitness, time in zone), two wider ones (the season, efficiency) and the form gauge,
as tall as both rows. The zones are by heart rate or by power, whichever recorded more time in the
90 days, so the card is not empty in a winter without a strap.

## Colour

Two warm steps carry the data and the accent. Everything subordinate is a warm grey.

```css
--ground    #0b0c0a   the page
--glass               a card: translucent, dark enough for text over the brightest haze
--surface   #20211b   what a card looks like, for the few things that must be opaque
--float     #2f3029   tooltips and labels

--text      #f4f2ea   --muted #bab8ab

--accent    #ff6b35   the Sync button, the period in progress, the current mark
--chart-1   #ffb02e   the main data mark
--chart-2   #a3a295   the subordinate series
--chart-1-dim, --chart-2-dim   the same two where the days are assumed, not measured

--heat-1…4            load per day, dark for little
--zone-1…7            time in zone, dull for easy, red for hardest; 6 and 7 exist only by power

--positive  #a9d574   --negative #ff8a94   --warning #ffc46b
```

- `--muted` is at least 5:1 on a card, and 5:1 on the warm form card, over the brightest part
  of the scene. Check a new text colour there, not on the plain ground.
- `--positive` and `--negative` say **good or bad, not up or down**. Fitness falling is bad;
  fatigue moving is neither and stays grey.
- The subordinate series is grey, and dashed as well where there is no legend beside it, so the
  two lines are never told apart by colour alone.
- `--warning` has one job: the header's note that the data is old.
- The only filled button on a screen is Sync.

The type is **DM Sans** throughout, with tabular figures on every number that is compared or
updates (`.fig`, `.num`, `.figure`).

Sizes: headline 34 · title 30 · KPI 34 · card title 15 · body 14 · captions 13 · axis ticks and
table headers 12 · weekday and zone labels 11. Radii: card 22, control 12, chip 9; buttons and
the search are fully round.

## The screens

Each answers one question, and the biggest block on it is the answer.

| Screen | Question | Shape |
| --- | --- | --- |
| Overview | Am I fitter than I was, and how much fatigue am I carrying into today? | The finding and the search; the bento block; a year of fitness and fatigue beside best power; the load calendar and the coverage ring beside the ten most recent rides |
| Trends | How has the load moved over this period? | A range track in the title row; six KPI cards; training load beside the zones; form beside ride types stacked over untrusted rides; season and biggest-week tables |
| Performance | Is my body getting stronger, not just busier? | Four KPI cards (critical power, efficiency, ramp rate, VO2 max with a small line of its months), or three while no month has enough VO2 max values; critical power beside Garmin's FTP, next to power by season; efficiency by month beside the efforts and rides these rest on. No range control |
| Planning | Where would my form be on the day, if I rode this much until then, and am I on plan? | Three KPI cards (form and fitness on the day, what is left to go); the projection chart beside the scenario controls; with a saved plan, its load against the load ridden, added up by day, beside three figures; what happens along the way beside what the figures rest on. One saved plan, picked as Rest, Usual, Taper or Custom and saved as it changes |
| Activities | Find the ride I am thinking of. | A type filter in the title row beside the two downloads, one card holding the table, paging in its footer with the range stated |
| One ride | Was this ride hard or easy for me? | Four cards (time, distance, climb, load), each beside the usual ride of its kind; time in zone and best power beside the effort and what the day did to fitness and form |
| One season | How did the season go, and what is there to beat? | The seasons as a switch in the title row; four cards (distance, time, climb, rides), each over the year before; hours by month and the Eddington number beside the records |

On the screens after Overview the finding is the line under the title.

One ride has no button of its own. It opens from a row of either table, at `#ride/<id>`, and the
rail keeps Activities marked. "All rides" and the browser's back button return to the list as it was
left: the same filter, the same page, the same place on it.

"Usual" is the middle ride of the same type in the year before this one. Only earlier rides count, so
riding more does not move what a ride is held against. With fewer than five of them there is nothing
to call usual: the line under the title says so and the figures stand alone.

One season has no button either. It opens from the season card on Overview and from a year on Trends, at
`#season/2026` or `#season/all`, and the rail keeps Trends marked. `#season` alone is the newest season
with a ride, so a new year does not open on an empty screen.

A season in progress is held against the same days of the year before, and a finished one against the
whole of it. Trends counts every year only up to today, so a finished year is shorter there. The year the
history starts in is no yardstick unless it starts in January: a short year would make the next one look
like a leap.

The records are for all rides, and for road and mountain apart, because the longer road rides would hide
the mountain ones. A trainer ride counts among all of them.

The search finds rides by name or place, so it always answers on Activities: typing anywhere
moves there and filters as you type.

**Export CSV** holds the rides the list shows, on every page, and goes away when there are none.
**Back up** is the whole database, whatever the filter. Both are plain links that download, so the
browser shows how far they are and where they went.

On Performance the efficiency chart is the one line chart whose scale does not reach zero
(`includeZero={false}`): its values sit between about 1.1 and 1.3 watts per beat, and against
zero that movement flattens into a line. Every load chart keeps zero, so it reads from nothing.

## Definitions live in the info mark

A card shows figures, not essays. What a figure means — how fitness is averaged, why a
strapless ride's load is an estimate — sits behind the ⓘ next to the card's title, a tooltip
that opens on hover, on keyboard focus and on a tap. What stays visible in the body is the
data-dependent caveat: how many days the curve is less sure of, how much ride time the zones
cover.

**A caveat is said once per screen, not beside each figure it touches.** On the trainer, without a
strap, every day of the winter is less sure, and a tag on each figure would only repeat it. It
stands under the training load chart on Overview and Trends, and as a row in "What these rest on" on
Performance and "What this rests on" on Planning.

## The load calendar

The last 13 weeks as a calendar: a column per week, Monday at the top, each day filled by its
Garmin training load in four steps (under 60, 60–119, 120–239, 240 and over).

A day with a load estimated from power is filled like any other, inside a **dashed** edge. A day
with a ride that has neither heart rate nor power is **hatched** instead of filled: the work
happened, and the model cannot see it. A rest day is an empty square, days still to come are not
drawn, and today is outlined.

`web/src/charts/LoadCalendar.tsx`. Its legend swatches are the calendar's own cells, scaled
down, so the two cannot drift apart. The hatch colour is `--chart-1` written out by hand in
`app.css`, because a custom property cannot reach inside a data URI: change both together. On a
card wider than the calendar needs, its summary and legend move beside it.

## Charts

Hand-drawn SVG in `web/src/charts/`, measured in real pixels with a `ResizeObserver` — a fixed
`viewBox` scaled to its container would render a 12px tick at about 4px on a phone.

- **One question, one chart.** Two series at most, and the second is grey.
- **Straight segments**, broken where data is missing rather than interpolated. A point with a
  gap on both sides is drawn as a dot, because no line reaches it.
- **Gridlines**: 3–5 horizontal lines, no y-axis line. Round, even steps with the top tick
  above the maximum, and a lighter line at zero wherever zero is on the scale.
- **X labels**: 5 on a wide plot, 4 on a tablet, 3 on a phone, flat, never rotated, with the
  first and last pulled inside the plot.
- **Hover** on a line chart draws a guide, a ring on each series and a tooltip naming the day.
- **Annotate the event that matters**: a thin marker and a 12px label in a row reserved above
  the plot, and only when there is a label to put there.
- **A projection is drawn in the dim step of its series, continuous with the history.**
- **A period still in progress is in the accent**: this week's bar, this year's. A finished season's
  columns are amber, and so are the years before this one on All time.
- **What a column is held against stands behind it**, wider and grey, so it shows whichever is taller. A
  month still to come has no column.
- On a phone a plot is no taller than 200–220px, so the next card starts on the same screen.

`Mini.tsx` holds the small pictures: two lines, a column per week, a column per zone, and the range
line. They carry the shape and no axes. The figure is beside them, on Overview the card links to the
full chart, and each has a text alternative with its values. On the ride screen the zone columns are
taller, with the time over each.

The **range line** places one ride among the others: the line runs from their lowest to their
highest, the orange dot is this ride and the grey mark the usual one. A ride outside the others
stretches the line. It says where the ride stands, not whether that is good. The **gauge** is 41 ticks lit to today's form
percentile, the last one in the accent. The **ring** is one share of a whole.

## Tables and rows

12px grey sentence-case headers with a 1px rule under them. No zebra striping. Rows 48px, with a
faint hover. Numbers right-aligned in tabular figures with fixed decimals per metric, never
wrapping. The identity column gets the most width: long ride names are shortened editorially
once, in `format.ts`, and the same short name is used at every width; the ride's own screen has the
name in full. The ride type is a neutral pill.

A row that opens a ride is one link, on the name, stretched over the row (`RideLink`). So the whole
row can be clicked, opened in a new tab or reached with Tab, and the focus ring is around the row.

## Data states

- **A real zero prints as a zero.**
- **A missing value is a grey dash** at label size, never a zero and never `--`. One constant,
  `DASH`, in `format.ts`. That is for tables, where the column is there for the other rows.
- **On the ride screen what is missing is not drawn**: no dash, no empty card. A trainer ride without
  a strap and a mountain bike ride without power are both whole screens.
- **Days after the last sync are unknown.** The header says how far the data goes, and an empty
  week says it was not synced rather than that nobody rode.
- **An estimate says so.** An estimated load is printed with a `~`, from one function,
  `rideLoad.ts`, on both tables that show it, and each table says once what the mark means. A line
  under the ride's name is kept for a load that is missing or wrong.
- **A sync is finished only when its power files are in.** Until then the header reads "Syncing…",
  and a sync that failed reads "Last sync failed", never "Synced". One that was cut off reads
  "Data to …", with the day the last finished one reached.
- **New rides arrive on their own.** Opening the app, or coming back to it, asks the server for a
  sync, and the page follows it to its end (`syncFollower.ts`). Then every screen reads again with
  the old figures still in place, so nothing blinks. A plan being typed on Planning is left as it is.
- **Loading** is the final layout with each value replaced by a flat bar at its real size, so
  nothing shifts when the data lands. No shimmer.
- **An error sits inside the block that failed**, as one sentence plus what to do, never as a
  page-level banner.
- **An empty block keeps its frame and its heading** and adds one sentence.

## The phone and the tablet

Below 1280px the form card takes its own row, with the figures beside the dial. Below 1200px four
cards in a row become two by two. Below 900px the rail becomes a labelled bar at the foot of the
screen, the search moves under the mark, and the two- and three-column rows stack. Below 640px the bento is one column, the recent rides fold
their date, type, time and distance into a subline, and a wide table scrolls inside its own
frame with the date column fixed. The page never scrolls sideways.

The table header sticks only at widths where the table has no horizontal scroller of its own,
because that scroller would otherwise capture the sticky positioning.

## What this interface does not do

No photograph, no stock picture, no chart library, no emoji, no uppercase tracked labels, no
zebra rows, no placeholder data. Glass and the dusk gradient belong to the cards and the scene;
buttons, bars and text stay flat. Motion is feedback only — hover, focus, press — and nothing
performs an entrance. With reduced transparency asked for, the cards turn opaque.
