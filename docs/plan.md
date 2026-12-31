# What is being built, and why

Updated 31 December 2026. The figures come from live responses, recorded in
[`data-inventory.md`](data-inventory.md), not from documentation.

## Purpose

Show a rider whether their cycling fitness is improving and how hard they have been training
lately, from the years of rides already sitting in their Garmin account.

## What the data decided

**There is no wellness data, and there will be none without new hardware.** The only device is
a bike computer. Sleep, HRV, Body Battery, stress, steps, resting heart rate and Training
Readiness all return empty. They are cut from scope, not deferred.

**Power covers a third of the riding, and the rest is the main sport.** At the first import 135
of 423 rides had a power meter; mountain biking, 58 % of everything, had none. A fitness curve
built on TSS would read the biggest riding days as rest, so `activityTrainingLoad` is the
primary series and power is used for what it is good at: records, efficiency, critical power.

**The whole history is cheap.** Four years came back in nine requests, so the first run imports
everything rather than the last ninety days.

**FTP needs no history table.** Every powered activity already carries the FTP in effect on its
date.

**A ride without a heart-rate strap is not an easy ride.** Garmin gives it no load, or one about
eight times too low. With power its load is estimated and marked as an estimate; without power it
is counted as unmeasured, never averaged in quietly. See [`load-model.md`](load-model.md#rides-the-model-cannot-trust).

**The trainer is ridden without a strap, on purpose.** So a winter without heart rate is the normal
case and not a fault: 41 of the 46 rides after 24 October 2026 are virtual. No screen may go blank
over it or report it as something wrong. Whatever needs heart rate keeps its last figure and names
its months, and intensity is read from power instead.

## Built

| Part | Described in |
| --- | --- |
| Import, detail records, FIT files and the power check against Garmin | [`architecture.md`](architecture.md) |
| Fitness, fatigue, form, and where today's form sits | [`load-model.md`](load-model.md) |
| Load estimated from power where there was no heart rate | [`load-model.md`](load-model.md#estimated-from-power) |
| Time in zone, by heart rate and by power | [`api.md`](api.md#get-apizones) |
| Efficiency, critical power and ramp rate | [`performance.md`](performance.md) |
| Projection to an event | [`planning.md`](planning.md) |
| The five screens | [`interface.md`](interface.md) |

## Compared with similar products

Read on 31 December 2026 from each product's own pages, and from reviews for Garmin Connect+.
A dash means those pages do not mention it, not that the product lacks it.

| | This tracker | Strava, paid | TrainingPeaks Premium | intervals.icu | Garmin Connect+ | GoldenCheetah |
| --- | --- | --- | --- | --- | --- | --- |
| Fitness, fatigue and form | yes | yes | yes | yes | — | yes |
| Best power by duration | yes | yes | yes | yes | — | yes |
| Form projected ahead | yes | — | — | yes | — | — |
| One ride in detail | **no** | yes | yes | yes | yes | yes |
| Goals | **no** | yes | — | — | — | — |
| The same route over time | **no** | yes | — | yes | — | — |
| A summary of a week, month or year | **no** | month | week | — | year | — |
| Distance per bike or part | **no** | — | — | yes | — | — |
| Data stays on the rider's machine | yes | no | no | no | no | yes |

**What to take from them:** the four gaps that need nothing but the rides already stored: one ride
in detail, goals, the same route over time, and a summary.

**What to keep:** form placed against the rider's own history, and estimates marked as estimates.
None of the pages read describes either.

**What to leave:** written AI summaries, which two reviewers of Garmin's version found of little
use; segments and leaderboards, which need other riders; and food logging.

## Candidates, in order

Ranked by reach, impact and confidence against effort (S, M or L). Each needs only what is already
in the database unless it says otherwise. Counts are from 471 rides on 31 December 2026.

1. **Sync by itself** (S) when the app is opened and the data is more than a day old. Between 22
   October and 31 December, 48 rides waited for somebody to press the button. Calls Garmin with the
   rider's key, so it has to be possible to turn off.
2. **Yearly goals** for distance, hours and climb, against the pace needed to reach them (M).
3. **A screen for one ride** (M). `GET /api/activities/:id` already returns everything it needs.
4. **The same route over time** (M). The only candidate that measures progress on the mountain bike,
   which has no power meter: 18 routes were ridden three times or more, 65 rides in all, matched on
   start, end, distance and climb. No road route repeats that often.
5. **Records and a season review** (M): longest ride, biggest climb, best week, Eddington number.
6. **VO2 max by month** (S). Garmin has sent it with the ride list since July 2026, on 28 rides so
   far. It needs heart rate, so it says nothing about a winter on the trainer.
7. **The plan against what was ridden** (M). The projection always starts from today, so nothing
   shows whether the days since the plan was made followed it. Needs the plan's own start stored.
8. **Backup and export** of the database and of the rides as CSV (S).
9. **A weekly summary** (S). Worth little before the app syncs by itself.
10. **Service reminders** (M): distance on the mountain bike and on the road bike since a date the
    rider types in.
11. **Beats per minute on the heart-rate zones** (S), from `/biometric-service/heartRateZones/v2`.
    Never probed; needs one request.
12. **Durability** (L): best power after 1,500 kJ of work against best power when fresh. 28 rides are
    long enough. Needs most of their FIT files downloaded again.
13. **A route map** for one ride (L). Needs the FIT file of every ride, not only the powered ones.

Further out: phone access, which needs authentication first; and W/kg, which needs a weight.

## Declared by Garmin, never probed

Each of these is a probe before it is a feature.

| Endpoint | Why it might matter |
| --- | --- |
| `/biometric-service/heartRateZones/v2` | The limits that would label the zones. |
| `/wellnessactivity-service/activity/summary/range/{from}/{untilDate}` | Time in zone as a range query: one request instead of one per ride. |
| `/fitnessage-service/fitnessage/v2/{calendarDate}` | Fitness age, and VO2 max on days without a ride. With a ride it already comes in the list response. |
| `/weight-service/weight/range/{startDate}/{endDate}` | With power, weight gives W/kg. |
| `/activity-service/activity/{activityId}/workouts` | Structured workouts attached to a ride. |

## Closed, with the measurement that closed it

| Candidate | Measurement |
| --- | --- |
| Sleep, HRV, Body Battery, stress, steps, hydration, nutrition | Endpoints respond, values empty. No wearable. |
| Per-ride splits and laps | `splitSummaries` non-empty on 6 of 423 rides. |
| Garmin's own record flag | `isPR` true on 4 of 423 rides. |
| Excluding rides from the power curve | `excludeFromPowerCurveReports` true on 0 rides. |
| Climb per heartbeat as progress on the mountain bike | Between 40 and 44 m per 1,000 beats in every half-year since mid-2023. It does not move. |
| Grit, flow and jumps | Present on 4 of 471 rides. |

## Out of scope

Multi-user accounts, social features, live streaming, pushing workouts to the device, coaching
advice, and a single combined fitness score.

## Sources

- [Personal API overview](https://developer.garmin.com/gc-developer-program/personal/personal-api/)
- [Personal API FAQ](https://developer.garmin.com/gc-developer-program/personal/personal-faq/)
- [Swagger docs](https://developer.garmin.com/gc-developer-program/personal/swagger-docs/): the
  declared endpoints and their schemas
- [garmin/connect-personal-api-python](https://github.com/garmin/connect-personal-api-python):
  the authoritative endpoint list
- Similar products: [Strava](https://support.strava.com/hc/en-us/articles/216917657-Strava-Subscription-Features),
  [TrainingPeaks](https://www.trainingpeaks.com/blog/what-you-get-with-trainingpeaks-premium/),
  [intervals.icu](https://www.intervals.icu/pricing),
  [GoldenCheetah](https://www.goldencheetah.org/), and for Garmin Connect+
  [the5krunner](https://the5krunner.com/garmin-features/platform/garmin-connect-plus/) and
  [DC Rainmaker](https://dcrainmaker.com/2025/03/garmin-connect-plus-subscription-walkthrough.html)
