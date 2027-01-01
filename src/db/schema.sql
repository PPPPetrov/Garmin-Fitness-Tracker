-- Garmin Fitness Tracker schema.
-- Every table keeps enough provenance to trace a number on screen back to a ride.

PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

-- Normalized records. One row per Garmin activity, whatever the sport.
CREATE TABLE IF NOT EXISTS activity (
  activity_id            INTEGER PRIMARY KEY,
  activity_name          TEXT,
  activity_type          TEXT    NOT NULL,
  -- 0 when Garmin files it under another sport. Such a row is kept, and read by nothing that
  -- counts: see the view `ride` below.
  is_ride                INTEGER NOT NULL DEFAULT 1,
  -- start_time_local is Garmin's own local wall clock; local_date is what we group days by.
  start_time_local       TEXT    NOT NULL,
  start_time_gmt         TEXT,
  local_date             TEXT    NOT NULL,
  time_zone              TEXT,

  -- Garmin reports three different durations and they disagree. Keep all three.
  duration_s             REAL,
  moving_duration_s      REAL,
  elapsed_duration_s     REAL,

  distance_m             REAL,
  elevation_gain_m       REAL,
  elevation_loss_m       REAL,
  calories               REAL,

  avg_hr                 INTEGER,
  max_hr                 INTEGER,
  avg_cadence            REAL,
  avg_temperature        REAL,

  -- Power fields. NULL on mountain-bike rides: no power meter, not a zero.
  avg_power              REAL,
  max_power              REAL,
  normalized_power       REAL,
  max_power_20min        REAL,
  ftp_at_ride            REAL,
  intensity_factor       REAL,
  training_stress_score  REAL,

  -- Present on every ride regardless of power meter. The primary load series.
  activity_training_load REAL,
  -- That figure worked out from power instead, for a ride where Garmin's own is missing or
  -- was made without heart rate. NULL on every ride Garmin measured. See src/calc/rideLoad.ts.
  estimated_load         REAL,
  training_effect        REAL,
  anaerobic_training_effect REAL,
  training_effect_label  TEXT,

  -- Garmin's own estimate, in ml/kg/min, from the activity list response. It comes only with
  -- some of the rides that have both power and heart rate, and NULL is every other ride.
  vo2max                 REAL,

  -- Seconds in each heart-rate zone, from the activity list response, and on no ride before
  -- 2024: Garmin began reporting them partway through the history. A ride without heart rate
  -- has NULL in all five, or 0 in all five when it is a virtual one. See src/calc/zones.ts.
  hr_zone_1_s            REAL,
  hr_zone_2_s            REAL,
  hr_zone_3_s            REAL,
  hr_zone_4_s            REAL,
  hr_zone_5_s            REAL,

  -- The same in each of Garmin's seven power zones. NULL on a ride without a power meter.
  power_zone_1_s         REAL,
  power_zone_2_s         REAL,
  power_zone_3_s         REAL,
  power_zone_4_s         REAL,
  power_zone_5_s         REAL,
  power_zone_6_s         REAL,
  power_zone_7_s         REAL,

  location_name          TEXT,
  uploaded_at            TEXT,
  last_updated_at        TEXT,
  imported_at            TEXT    NOT NULL,
  detail_fetched         INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_activity_local_date ON activity(local_date);
CREATE INDEX IF NOT EXISTS idx_activity_type       ON activity(activity_type);

-- The cycling alone. Every figure, list and export reads this and not `activity`, so a run
-- or a swim cannot enter one by a condition somebody forgot.
CREATE VIEW IF NOT EXISTS ride AS SELECT * FROM activity WHERE is_ride = 1;

-- Original API responses, kept verbatim so reprocessing never needs another round trip.
CREATE TABLE IF NOT EXISTS activity_raw (
  activity_id INTEGER PRIMARY KEY REFERENCES activity(activity_id) ON DELETE CASCADE,
  list_json   TEXT,
  detail_json TEXT,
  fetched_at  TEXT NOT NULL
);

-- Peak mean power per duration, parsed from the FIT file.
-- Only exists for rides with a power meter.
CREATE TABLE IF NOT EXISTS power_curve (
  activity_id INTEGER NOT NULL REFERENCES activity(activity_id) ON DELETE CASCADE,
  duration_s  INTEGER NOT NULL,
  watts       REAL    NOT NULL,
  PRIMARY KEY (activity_id, duration_s)
);

-- FIT download and parse state, so an interrupted backfill can resume.
CREATE TABLE IF NOT EXISTS fit_file (
  activity_id   INTEGER PRIMARY KEY REFERENCES activity(activity_id) ON DELETE CASCADE,
  status        TEXT    NOT NULL CHECK (status IN ('pending','downloaded','parsed','skipped','failed')),
  byte_size     INTEGER,
  record_count  INTEGER,
  power_records INTEGER,
  sample_rate_s REAL,
  error         TEXT,
  updated_at    TEXT    NOT NULL
);

-- Daily load model output. Recomputed wholesale; cheap at this data volume.
CREATE TABLE IF NOT EXISTS daily_load (
  local_date      TEXT PRIMARY KEY,
  load_points     REAL    NOT NULL,
  ride_count      INTEGER NOT NULL,
  fitness         REAL    NOT NULL,
  fatigue         REAL    NOT NULL,
  form            REAL    NOT NULL,
  -- 1 while inside the 42-day seeding window, where the curve is not yet meaningful.
  is_warmup       INTEGER NOT NULL DEFAULT 0,
  -- Rides on this day with no usable training load and no power to estimate one from. They
  -- are real training that the curve cannot see, so the day understates the work done.
  unmeasured_rides INTEGER NOT NULL DEFAULT 0,
  -- Rides on this day whose load was estimated from power.
  estimated_rides  INTEGER NOT NULL DEFAULT 0,
  -- 1 when any day in the preceding 42 days had an unmeasured or an estimated ride, so
  -- this day's fitness value is less sure than one built on measured rides alone.
  is_estimated    INTEGER NOT NULL DEFAULT 0,
  formula_version TEXT    NOT NULL,
  computed_at     TEXT    NOT NULL
);

-- Garmin's own VO2 max for cycling by day, in ml/kg/min, with a decimal. A day can have a value and
-- no ride here: the ride it came from may no longer be in Garmin's list.
CREATE TABLE IF NOT EXISTS daily_vo2max (
  local_date TEXT NOT NULL PRIMARY KEY,
  value      REAL NOT NULL,
  read_at    TEXT NOT NULL
);

-- One row per sync attempt.
CREATE TABLE IF NOT EXISTS sync_run (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  started_at       TEXT NOT NULL,
  finished_at      TEXT,
  mode             TEXT NOT NULL,
  activities_seen  INTEGER NOT NULL DEFAULT 0,
  activities_added INTEGER NOT NULL DEFAULT 0,
  activities_updated INTEGER NOT NULL DEFAULT 0,
  details_fetched  INTEGER NOT NULL DEFAULT 0,
  fit_downloaded   INTEGER NOT NULL DEFAULT 0,
  coverage_start   TEXT,
  coverage_end     TEXT,
  status           TEXT NOT NULL CHECK (status IN ('running','ok','failed')),
  error            TEXT
);

-- The one plan the rider typed. Sync and recompute never read or write it.
CREATE TABLE IF NOT EXISTS plan (
  id          INTEGER PRIMARY KEY CHECK (id = 1),
  name        TEXT,
  event_date  TEXT NOT NULL,
  switch_date TEXT NOT NULL,
  before_pct  INTEGER NOT NULL,
  after_pct   INTEGER NOT NULL,
  -- The share by date from the day the plan began: [{"from": "2026-12-03", "pct": 100}, ...].
  phases_json TEXT,
  updated_at  TEXT NOT NULL
);
