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

## Built

| Part | Described in |
| --- | --- |
| Import, detail records, FIT files and the power check against Garmin | [`architecture.md`](architecture.md) |
| Fitness, fatigue, form, and where today's form sits | [`load-model.md`](load-model.md) |
| Load estimated from power where there was no heart rate | [`load-model.md`](load-model.md#estimated-from-power) |
| Time in heart-rate zones | [`api.md`](api.md#get-apizones) |
| Efficiency, critical power and ramp rate | [`performance.md`](performance.md) |
| Projection to an event | [`planning.md`](planning.md) |
| The five screens | [`interface.md`](interface.md) |

## Candidates, in order

Ranked by reach, impact and confidence against effort. Each needs only what is already in the
database unless it says otherwise.

1. **Sync by itself** when the app is opened and the data is more than a day old. Calls Garmin
   with the rider's key, so it has to be possible to turn off.
2. **A screen for one ride.** `GET /api/activities/:id` already returns everything it needs.
3. **Yearly goals** for distance, hours and climb, against the pace needed to reach them.
4. **Power zones** beside the heart-rate ones. Stored for the rides that have them, never read.
5. **Beats per minute on the heart-rate zones**, from `/biometric-service/heartRateZones/v2`.
   Never probed; needs one request.
6. **Records and a season review**: longest ride, biggest climb, best week, Eddington number.
7. **Backup and export** of the database and of the rides as CSV.
8. **A weekly summary.**
9. **A route map** for one ride. Needs the FIT file of every ride, not only the powered ones.

Further out: phone access, which needs authentication first; W/kg, which needs a weight; and
route comparison.

## Declared by Garmin, never probed

Each of these is a probe before it is a feature.

| Endpoint | Why it might matter |
| --- | --- |
| `/biometric-service/heartRateZones/v2` | The limits that would label the zones. |
| `/wellnessactivity-service/activity/summary/range/{from}/{untilDate}` | Time in zone as a range query: one request instead of one per ride. |
| `/fitnessage-service/fitnessage/v2/{calendarDate}` | VO2 max and fitness age were ruled out without trying this one. |
| `/weight-service/weight/range/{startDate}/{endDate}` | With power, weight gives W/kg. |
| `/activity-service/activity/{activityId}/workouts` | Structured workouts attached to a ride. |

## Closed, with the measurement that closed it

| Candidate | Measurement |
| --- | --- |
| Sleep, HRV, Body Battery, stress, steps, hydration, nutrition | Endpoints respond, values empty. No wearable. |
| Per-ride splits and laps | `splitSummaries` non-empty on 6 of 423 rides. |
| Garmin's own record flag | `isPR` true on 4 of 423 rides. |
| Excluding rides from the power curve | `excludeFromPowerCurveReports` true on 0 rides. |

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
