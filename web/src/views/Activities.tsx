import { useState } from 'react';
import { useApi, type Activity, type RideType } from '../api';
import { DASH, duration, km, longDate, num, rideName, typeName, watts } from '../format';
import { Card, LoadError, RideLink, ScreenTitle } from '../ui';
import { rideLoad } from './rideLoad';

interface Page {
  total: number;
  limit: number;
  offset: number;
  rows: Activity[];
}

const PAGE = 50;

/* The screen's question: which was the ride I am thinking of? The search lives at the top of the
   app, so it is the same field on every screen.

   Built on the dashboard-design skill, with the same differences as Overview.tsx, and no strip of
   figures: here the list itself is the answer. */
export function Activities({ search }: { search: string }) {
  const [type, setType] = useState('');
  const [offset, setOffset] = useState(0);
  const [lastSearch, setLastSearch] = useState(search);

  /* A new search starts again from the first page. */
  if (search !== lastSearch) {
    setLastSearch(search);
    setOffset(0);
  }

  const filter = new URLSearchParams();
  if (type) filter.set('type', type);
  if (search) filter.set('search', search);
  const query = new URLSearchParams([
    ['limit', String(PAGE)],
    ['offset', String(offset)],
    ...filter,
  ]);

  const page = useApi<Page>(`/api/activities?${query}`, [type, search, offset]);
  const types = useApi<{ rows: RideType[] }>('/api/types');

  const total = page.state === 'ready' ? page.data.total : null;
  /* What the last answer said, so that the download does not come and go with each letter typed. */
  const [lastTotal, setLastTotal] = useState(total);
  if (total !== null && total !== lastTotal) setLastTotal(total);
  const filtered = Boolean(type || search);

  return (
    <>
      <ScreenTitle
        beside={
          <div className="title-actions">
            <select
              className="field"
              value={type}
              aria-label="Ride type"
              onChange={(e) => {
                setOffset(0);
                setType(e.target.value);
              }}
            >
              <option value="">All types</option>
              {types.state === 'ready' &&
                types.data.rows.map((t) => (
                  <option key={t.activity_type} value={t.activity_type}>
                    {typeName(t.activity_type)} ({t.n})
                  </option>
                ))}
            </select>
            {lastTotal !== 0 && (
              <a
                className="btn-quiet"
                href={`/api/export/rides.csv?${filter}`}
                title="These rides, on every page, for a spreadsheet"
                download
              >
                Export CSV
              </a>
            )}
            <a
              className="btn-quiet"
              href="/api/export/database"
              title="A copy of everything, whatever the filter"
              download
            >
              Back up
            </a>
          </div>
        }
      >
        Activities
      </ScreenTitle>

      <Card
        title={filtered ? 'Matching rides' : 'All rides'}
        info="Every ride imported from Garmin, newest first. A dash means the sensor was not there, never a zero. A load marked ~ is estimated from power."
        aside={
          total == null ? (
            'Counting…'
          ) : (
            <span>
              <span className="fig">{num(total)}</span> ride{total === 1 ? '' : 's'}
              {search ? <> matching “{search}”</> : ''}
            </span>
          )
        }
        flush
        foot={
          page.state === 'ready' && page.data.total > 0 ? (
            <div className="pager">
              <span className="sub fig">
                {offset + 1}–{Math.min(offset + PAGE, page.data.total)} of {num(page.data.total)}
              </span>
              <div className="pager-buttons">
                <button
                  className="btn-quiet"
                  type="button"
                  disabled={offset === 0}
                  onClick={() => setOffset(Math.max(0, offset - PAGE))}
                >
                  Previous
                </button>
                <button
                  className="btn-quiet"
                  type="button"
                  disabled={offset + PAGE >= page.data.total}
                  onClick={() => setOffset(offset + PAGE)}
                >
                  Next
                </button>
              </div>
            </div>
          ) : undefined
        }
      >
        {page.state === 'error' && <LoadError inset what="the rides" message={page.message} />}

        {page.state === 'ready' && page.data.total === 0 && (
          <p className="state" style={{ margin: 16 }}>
            No rides match these filters. Clear the search or choose another type.
          </p>
        )}

        {(page.state === 'loading' || (page.state === 'ready' && page.data.total > 0)) && (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Ride</th>
                  <th>Type</th>
                  <th className="num">Time</th>
                  <th className="num">km</th>
                  <th className="num">Climb m</th>
                  <th className="num">Avg W</th>
                  <th className="num">NP</th>
                  <th className="num">FTP</th>
                  <th className="num">TSS</th>
                  <th className="num">Load</th>
                  <th className="num">Avg HR</th>
                </tr>
              </thead>
              <tbody>
                {page.state === 'loading' &&
                  Array.from({ length: 12 }, (_, i) => (
                    <tr key={i}>
                      <td colSpan={12}>
                        <div className="skeleton skeleton-row" style={{ width: '100%' }} />
                      </td>
                    </tr>
                  ))}

                {page.state === 'ready' &&
                  page.data.rows.map((a) => {
                    const load = rideLoad(a);
                    return (
                      <tr key={a.activity_id} className="linked">
                        <td className="date fig">{longDate(a.local_date)}</td>
                        <td className="name">
                          <div className="cell-name">
                            <RideLink id={a.activity_id}>
                              {rideName(a.activity_name, typeName(a.activity_type))}
                            </RideLink>
                          </div>
                          {(a.location_name || load.note) && (
                            <div className="sub">
                              {[a.location_name, load.note].filter(Boolean).join(' · ')}
                            </div>
                          )}
                        </td>
                        <td>
                          <span className="pill">{typeName(a.activity_type)}</span>
                        </td>
                        <td className="num">{duration(a.duration_s)}</td>
                        <td className="num">{km(a.distance_m)}</td>
                        <td className="num">
                          <Cell value={a.elevation_gain_m} />
                        </td>
                        <td className="num">
                          <Cell value={a.avg_power} format={watts} />
                        </td>
                        <td className="num">
                          <Cell value={a.normalized_power} format={watts} />
                        </td>
                        <td className="num">
                          <Cell value={a.ftp_at_ride} format={watts} />
                        </td>
                        <td className="num">
                          <Cell value={a.training_stress_score} format={(v) => num(v, 0)} />
                        </td>
                        <td className="num" style={{ fontWeight: 600 }}>
                          {load.figure ?? <span className="dash">{DASH}</span>}
                        </td>
                        <td className="num">
                          <Cell value={a.avg_hr} />
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}

function Cell({
  value,
  format = (v: number) => num(v),
}: {
  value: number | null;
  format?: (v: number) => string;
}) {
  if (value == null) return <span className="dash">{DASH}</span>;
  return <>{format(value)}</>;
}
