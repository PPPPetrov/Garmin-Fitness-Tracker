import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { csvStyle, csvText, HEADERS, rideCells, ridesCsv, type ExportedRide } from './csv.js';

const POINT = csvStyle('.');
const COMMA = csvStyle(',');

/** The text without its byte order mark, a line an item. */
const lines = (text: string) => text.slice(1).split('\r\n');

const RIDE: ExportedRide = {
  activity_id: 1,
  activity_name: 'Evening ride',
  activity_type: 'road_biking',
  start_time_local: '2026-06-15 18:05:30',
  local_date: '2026-06-15',
  location_name: 'Sofia',
  duration_s: 3723.4,
  moving_duration_s: 3600,
  elapsed_duration_s: 4000,
  distance_m: 30_456,
  elevation_gain_m: 300.4,
  elevation_loss_m: 290,
  avg_power: 150.6,
  max_power: 600,
  normalized_power: 170,
  max_power_20min: 190,
  ftp_at_ride: 200,
  intensity_factor: 0.8512,
  training_stress_score: 74.96,
  activity_training_load: 81.26,
  estimated_load: null,
  training_effect: 3.2,
  anaerobic_training_effect: 0.4,
  avg_hr: 140.6087,
  max_hr: 171,
  avg_cadence: 82,
  avg_temperature: -1.25,
  calories: 700,
  vo2max: 50,
  hr_zone_1_s: 600,
  hr_zone_2_s: 1200,
  hr_zone_3_s: 1500,
  hr_zone_4_s: 423,
  hr_zone_5_s: 0,
  power_zone_1_s: 60,
  power_zone_2_s: 120,
  power_zone_3_s: 180,
  power_zone_4_s: 240,
  power_zone_5_s: 300,
  power_zone_6_s: 360,
  power_zone_7_s: 0,
};

/** One ride by column name, so a test does not count columns. */
const cells = (ride: Partial<ExportedRide> = {}) => {
  const row = rideCells({ ...RIDE, ...ride });
  assert.equal(row.length, HEADERS.length);
  return Object.fromEntries(HEADERS.map((name, i) => [name, row[i]]));
};

describe('csvStyle', () => {
  it('separates with a semicolon where the decimal sign is a comma, as a spreadsheet there does', () => {
    assert.deepEqual(csvStyle(','), { separator: ';', decimal: ',' });
    assert.deepEqual(csvStyle('.'), { separator: ',', decimal: '.' });
  });

  it('follows this computer when told nothing', () => {
    assert.equal(csvStyle().decimal, (1.5).toLocaleString().charAt(1));
  });

  it('takes the ordinary form for a sign that is neither', () => {
    assert.deepEqual(csvStyle('٫'), { separator: ',', decimal: '.' });
  });
});

describe('csvText', () => {
  it('starts with a byte order mark and ends each row with CRLF', () => {
    assert.equal(csvText([['a', 'b'], ['c', 1]], POINT), '\uFEFFa,b\r\nc,1\r\n');
  });

  it('writes decimals with the sign of the style', () => {
    assert.deepEqual(lines(csvText([['a', 12.5]], POINT)), ['a,12.5', '']);
    assert.deepEqual(lines(csvText([['a', 12.5]], COMMA)), ['a;"12,5"', '']);
  });

  it('keeps a text with a separator, a quote or a line break in its cell', () => {
    const row = [['Up, down', 'a;b', 'the "long" way', 'two\nlines', 'plain']];
    const quoted = ['"Up, down"', '"a;b"', '"the ""long"" way"', '"two\nlines"', 'plain'];
    assert.deepEqual(lines(csvText(row, POINT)), [quoted.join(','), '']);
    assert.deepEqual(lines(csvText(row, COMMA)), [quoted.join(';'), '']);
  });

  it('leaves a missing value empty, and writes a zero that was measured', () => {
    assert.deepEqual(lines(csvText([['a', null, 0]], POINT)), ['a,,0', '']);
  });

  it('does not let a text run as a formula, and leaves a negative number a number', () => {
    const row = [['=1+1', '+1', '-1', '@a', '\t=1', -1.5]];
    assert.deepEqual(lines(csvText(row, POINT)), ["'=1+1,'+1,'-1,'@a,'\t=1,-1.5", '']);
  });
});

describe('rideCells', () => {
  it('puts each figure under its own header, in the unit the header names', () => {
    assert.deepEqual(cells(), {
      'Ride ID': 1,
      'Date': '2026-06-15',
      'Start': '18:05',
      'Name': 'Evening ride',
      'Type': 'road biking',
      'Place': 'Sofia',
      'Distance (km)': 30.46,
      'Time': '1:02:03',
      'Moving time': '1:00:00',
      'Elapsed time': '1:06:40',
      'Climb (m)': 300,
      'Descent (m)': 290,
      'Average power (W)': 151,
      'Highest power (W)': 600,
      'Normalized power (W)': 170,
      'Best 20 min power (W)': 190,
      'FTP (W)': 200,
      'Intensity factor': 0.85,
      'TSS': 75,
      'Load': 81.3,
      'Load source': 'Garmin',
      'Aerobic effect': 3.2,
      'Anaerobic effect': 0.4,
      'Average heart rate': 141,
      'Highest heart rate': 171,
      'Cadence': 82,
      'Temperature (°C)': -1.3,
      'Calories': 700,
      'VO2 max': 50,
      'Heart rate zone 1': '0:10:00',
      'Heart rate zone 2': '0:20:00',
      'Heart rate zone 3': '0:25:00',
      'Heart rate zone 4': '0:07:03',
      'Heart rate zone 5': '0:00:00',
      'Power zone 1': '0:01:00',
      'Power zone 2': '0:02:00',
      'Power zone 3': '0:03:00',
      'Power zone 4': '0:04:00',
      'Power zone 5': '0:05:00',
      'Power zone 6': '0:06:00',
      'Power zone 7': '0:00:00',
    });
  });

  it('gives no training effect without heart rate, as Garmin works it out from that', () => {
    const c = cells({ avg_hr: null, max_hr: null, estimated_load: 70 });
    assert.equal(c['Aerobic effect'], null);
    assert.equal(c['Anaerobic effect'], null);
  });

  it('gives the load the list shows, and says where it is from', () => {
    const from = (ride: Partial<ExportedRide>) => {
      const c = cells(ride);
      return [c['Load'], c['Load source']];
    };
    assert.deepEqual(from({}), [81.3, 'Garmin']);
    assert.deepEqual(from({ avg_hr: null, activity_training_load: 9, estimated_load: 70 }), [
      70,
      'Estimated from power',
    ]);
    assert.deepEqual(from({ avg_hr: null, activity_training_load: 9 }), [
      9,
      'Garmin, without heart rate',
    ]);
    assert.deepEqual(from({ avg_hr: null, activity_training_load: 9, duration_s: 600 }), [9, 'Garmin']);
    assert.deepEqual(from({ activity_training_load: null }), [null, null]);
  });

  it('leaves the zones empty when none has any time, and keeps a zone that was not reached', () => {
    const none = { hr_zone_1_s: 0, hr_zone_2_s: 0, hr_zone_3_s: 0, hr_zone_4_s: 0, hr_zone_5_s: 0 };
    assert.equal(cells()['Heart rate zone 5'], '0:00:00');
    assert.equal(cells(none)['Heart rate zone 1'], null);
    assert.equal(cells(none)['Heart rate zone 5'], null);
    assert.equal(cells(none)['Power zone 7'], '0:00:00');
  });

  it('leaves out a zero that only means there was no sensor', () => {
    const c = cells({
      avg_cadence: 0,
      distance_m: 0,
      moving_duration_s: 0,
      calories: 0,
      elevation_loss_m: 0,
    });
    assert.equal(c['Descent (m)'], null);
    assert.equal(c['Cadence'], null);
    assert.equal(c['Distance (km)'], null);
    assert.equal(c['Moving time'], null);
    assert.equal(c['Calories'], null);
  });

  it('has a row for a ride with nothing but a date and a type', () => {
    const bare = Object.fromEntries(Object.keys(RIDE).map((key) => [key, null])) as unknown as ExportedRide;
    const row = rideCells({
      ...bare,
      activity_id: 2,
      activity_type: 'cycling',
      local_date: '2026-06-16',
      start_time_local: '2026-06-16 09:00:00',
    });
    assert.deepEqual(row.filter((cell) => cell !== null), [2, '2026-06-16', '09:00', 'cycling']);
  });
});

describe('ridesCsv', () => {
  it('names every column once, over a row for each ride', () => {
    const [header, first, last, ...rest] = lines(ridesCsv([RIDE, { ...RIDE, activity_id: 2 }], POINT));
    assert.equal(new Set(HEADERS).size, HEADERS.length);
    assert.equal(header, HEADERS.join(','));
    assert.match(first!, /^1,2026-06-15,18:05,Evening ride,/);
    assert.match(last!, /^2,/);
    assert.deepEqual(rest, ['']);
  });

  it('is the header alone when there is no ride', () => {
    assert.deepEqual(lines(ridesCsv([], POINT)), [HEADERS.join(','), '']);
  });
});
