import { useEffect, useRef, useState } from 'react';
import {
  useApi,
  type Eddington,
  type SeasonRecords,
  type SeasonReview,
  type SeasonTotals,
} from '../api';
import { ColumnLegend, Columns } from '../charts/Columns';
import { num, thisYear, typeName } from '../format';
import { seasonHref, type SeasonId } from '../route';
import { Card, RideLink } from '../ui';
import {
  eddingtonLines,
  recordRows,
  seasonColumns,
  seasonFigures,
  seasonFinding,
  seasonTitle,
} from './seasonCopy';

/** The screen's question: how did the season go, and what is there to beat? */
export function Season({
  season,
  recordType,
  onRecordType,
}: {
  season: SeasonId;
  /** Which records are open. Kept outside, so going back from a record's ride finds them open. */
  recordType: string | null;
  onRecordType: (type: string | null) => void;
}) {
  const review = useApi<SeasonReview>(`/api/seasons/${season}`, [season]);
  const ready = review.state === 'ready' ? review.data : null;

  /* The switch stays where it is while the season picked on it is being read. */
  const [seasons, setSeasons] = useState<SeasonTotals[]>([]);
  useEffect(() => {
    if (ready) setSeasons(ready.seasons);
  }, [ready]);
  const open = ready ? (ready.season ?? 'all') : season;
  /* Before the first answer, and for a year without a ride, at least the way to the whole history. */
  const years: (number | 'all')[] =
    seasons.length > 0
      ? [...seasons.map((s) => s.year), 'all']
      : [...(typeof season === 'number' ? [season] : []), 'all'];
  const track = useRef<HTMLElement>(null);
  useEffect(() => {
    const picked = track.current?.querySelector<HTMLElement>('[aria-current]');
    if (!picked) return;
    /* In the middle of the track, so that the ones on both sides of it can be picked next. */
    track.current!.scrollLeft =
      picked.offsetLeft - (track.current!.clientWidth - picked.offsetWidth) / 2;
  }, [open, seasons]);

  return (
    <>
      <div className="title-row season-title">
        <div className="title-block">
          <h1>
            {open === 'latest' ? 'Season' : seasonTitle(open === 'all' ? null : open)}
          </h1>
          <p className="subtitle">{ready ? seasonFinding(ready) : ' '}</p>
        </div>
        <nav ref={track} className="seg seg-scroll" aria-label="Season">
          {years.map((id) => (
            <a key={id} href={seasonHref(id)} aria-current={id === open ? 'page' : undefined}>
              {id === 'all' ? 'All time' : id}
            </a>
          ))}
        </nav>
      </div>

      {review.state === 'loading' && <Loading allTime={season === 'all'} />}
      {review.state === 'error' && <p className="state state-error">{review.message}</p>}
      {ready && (
        <div className="stack">
          <div className="grid ride-figures">
            {seasonFigures(ready).map((f) => (
              <Card key={f.title} title={f.title}>
                <div className="figure">
                  {f.figure}
                  {f.unit != null && <span className="unit">{f.unit}</span>}
                </div>
                {f.before != null && <div className="caption fig">{f.before}</div>}
              </Card>
            ))}
          </div>

          <div className="grid grid-2-1">
            <div className="column">
              <HoursCard review={ready} />
              {ready.eddington.number > 0 && (
                <EddingtonCard eddington={ready.eddington} season={ready.season} />
              )}
            </div>
            <RecordsCard
              records={ready.records}
              withYear={ready.season == null}
              type={recordType}
              onType={onRecordType}
            />
          </div>
        </div>
      )}
    </>
  );
}

function HoursCard({ review }: { review: SeasonReview }) {
  const { title, name, labels, short, values, behind } = seasonColumns(review);
  /* A season in progress is in the accent, as this week is on Overview. */
  const colour = review.through == null ? 'var(--chart-1)' : 'var(--accent)';
  return (
    <Card
      className="season-hours"
      title={title}
      info={
        behind == null
          ? 'Garmin ride time, on every bike and on the trainer.'
          : `Garmin ride time, on every bike and on the trainer. ${behind.name} is drawn whole, whatever day it is now.`
      }
      aside={
        behind != null && (
          <ColumnLegend
            marks={[
              { name, colour },
              { name: behind.name, colour: 'var(--chart-2-dim)' },
            ]}
          />
        )
      }
    >
      <Columns
        labels={labels}
        short={short}
        name={name}
        values={values}
        colour={colour}
        current={review.season == null ? labels.indexOf(String(thisYear())) : undefined}
        behind={behind}
        unit="h"
      />
    </Card>
  );
}

function EddingtonCard({ eddington, season }: { eddington: Eddington; season: number | null }) {
  const { meaning, next, done } = eddingtonLines(eddington, season);
  return (
    <Card
      title="Eddington number"
      info="The most days on which you rode at least that many kilometres. It covers the whole history up to then, it never falls, and each step takes longer than the one before."
    >
      <div className="eddington">
        <div className="figure">{num(eddington.number)}</div>
        <div>
          <div className="fig">{meaning}</div>
          {next != null && done != null && (
            <>
              <div className="track">
                <div className="track-fill" style={{ width: `${done * 100}%` }} />
              </div>
              <div className="caption fig">{next}</div>
            </>
          )}
        </div>
      </div>
    </Card>
  );
}

function RecordsCard({
  records,
  withYear,
  type,
  onType,
}: {
  records: SeasonRecords[];
  withYear: boolean;
  type: string | null;
  onType: (type: string | null) => void;
}) {
  const shown = records.find((r) => r.type === type) ?? records[0]!;
  return (
    <Card
      title="Records"
      info="Time is Garmin ride time. The best week is the one with the most hours, Monday to Sunday, and counts for the year its Monday is in."
    >
      {records.length > 1 && (
        <div className="seg seg-fill" role="group" aria-label="Records on">
          {records.map((r) => (
            <button
              key={r.type}
              type="button"
              aria-pressed={r === shown}
              onClick={() => onType(r.type)}
            >
              {r.type == null ? 'All' : typeName(r.type)}
            </button>
          ))}
        </div>
      )}
      <div className="rows records">
        {recordRows(shown, withYear).map((r) => (
          <div key={r.label} className={r.rideId == null ? 'row' : 'row linked'}>
            <div className="row-main">
              <div className="row-name">
                {r.rideId == null ? r.label : <RideLink id={r.rideId}>{r.label}</RideLink>}
              </div>
              <div className="row-sub fig">{r.note}</div>
            </div>
            <div className="row-figure">
              {r.figure}
              {r.unit != null && <span className="unit">{r.unit}</span>}
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

/** The final layout with each value a flat bar at its real size: nothing shifts. */
function Loading({ allTime }: { allTime: boolean }) {
  return (
    <div className="stack">
      <div className="grid ride-figures">
        {['Distance', 'Time', 'Climb', 'Rides'].map((title) => (
          <Card title={title} key={title}>
            <div className="skeleton skeleton-value" />
            <div className="skeleton skeleton-row" />
          </Card>
        ))}
      </div>
      <div className="grid grid-2-1">
        <div className="column">
          <Card title={allTime ? 'Hours by year' : 'Hours by month'}>
            <div className="skeleton skeleton-plot" style={{ height: 300 }} />
          </Card>
          <Card title="Eddington number">
            <div className="skeleton skeleton-value" />
          </Card>
        </div>
        <Card title="Records">
          <div className="skeleton skeleton-plot" style={{ height: 300 }} />
        </Card>
      </div>
    </div>
  );
}
