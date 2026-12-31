import { useId, type ReactNode } from 'react';
import { DASH } from './format';
import { START_COMMAND } from './request';
import { rideHref } from './route';

/**
 * A card: a pane of dark glass with a title and its info mark, a body, and a footer link only
 * when there is somewhere to go from it.
 */
export function Card({
  title,
  info,
  aside,
  foot,
  flush,
  className,
  bodyClassName,
  children,
}: {
  title: string;
  /** The definition behind the title, kept out of the body so the body shows figures. */
  info?: ReactNode;
  aside?: ReactNode;
  foot?: ReactNode;
  /** The body has no padding of its own: a table carries it in its cells. */
  flush?: boolean;
  className?: string;
  bodyClassName?: string;
  children: ReactNode;
}) {
  return (
    <section className={className ? `card ${className}` : 'card'}>
      <header className="card-head">
        <div className="card-title-wrap">
          <h2 className="card-title">{title}</h2>
          {info != null && <Info>{info}</Info>}
        </div>
        {aside != null && <div className="card-aside">{aside}</div>}
      </header>
      <div className={['card-body', flush && 'flush', bodyClassName].filter(Boolean).join(' ')}>
        {children}
      </div>
      {foot != null && <footer className="card-foot">{foot}</footer>}
    </section>
  );
}

/** The name of a screen with a fact about it, and beside them whatever the whole screen follows. */
export function ScreenTitle({
  children: name,
  fact,
  beside,
}: {
  children: string;
  fact?: string | null;
  beside?: ReactNode;
}) {
  return (
    <div className="title-row title-short">
      <div className="title-name">
        <h1>{name}</h1>
        {fact && <span className="title-fact fig">{fact}</span>}
      </div>
      {beside}
    </div>
  );
}

/** An info mark whose tooltip opens on hover and on keyboard focus. */
export function Info({ children }: { children: ReactNode }) {
  const id = useId();
  return (
    <button type="button" className="info" aria-label="About this figure" aria-describedby={id}>
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <circle cx="8" cy="8" r="6.25" stroke="currentColor" strokeWidth="1.5" />
        <path d="M8 7.25v3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="8" cy="5.1" r="0.9" fill="currentColor" />
      </svg>
      <span className="tip" role="tooltip" id={id}>
        {children}
      </span>
    </button>
  );
}

/** What could not be read, in the place where it would have stood, and what to do about it. */
export function LoadError({
  what,
  message,
  inset,
}: {
  /** Left out inside a card, whose title says it. */
  what?: string;
  message: string;
  /** In a card whose body has no padding of its own. */
  inset?: boolean;
}) {
  const [before, after] = message.split(START_COMMAND);
  return (
    <p className="state state-error" style={inset ? { margin: 16 } : undefined}>
      <span>
        {what != null && `Could not load ${what}. `}
        {before}
        {after != null && (
          <>
            <code>{START_COMMAND}</code>
            {after}
          </>
        )}
      </span>
    </p>
  );
}

/** One figure of a list inside a card, with its name and a line on what it is. */
export function Row({
  name,
  sub,
  figure,
  unit,
}: {
  name: string;
  sub: string;
  figure: string;
  unit?: string;
}) {
  return (
    <div className="row">
      <div className="row-main">
        <div className="row-name">{name}</div>
        <div className="row-sub">{sub}</div>
      </div>
      <div className="row-figure">
        {figure === DASH ? <span className="dash">{DASH}</span> : figure}
        {unit && <span className="unit"> {unit}</span>}
      </div>
    </div>
  );
}

/**
 * A ride's name in a table, as the link to its own screen. Its row carries the class `linked`,
 * and the link's hit area covers all of it.
 */
export function RideLink({ id, children }: { id: number; children: ReactNode }) {
  return (
    <a className="row-link" href={rideHref(id)}>
      {children}
    </a>
  );
}

/** The way out of a card, to the screen that has the rest; `back` points the other way. */
export function More({
  href,
  back,
  children,
}: {
  href: string;
  back?: boolean;
  children: ReactNode;
}) {
  return (
    <a className={back ? 'more more-back' : 'more'} href={href}>
      {children}
      <svg
        width="14"
        height="14"
        viewBox="0 0 14 14"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M2 7h10M8 3l4 4-4 4" />
      </svg>
    </a>
  );
}

/**
 * A change with its direction drawn and its meaning coloured: `tone` says whether this
 * direction is good or bad for this metric, or neither. Zero is grey and has no arrow.
 */
export function Delta({
  value,
  text,
  tone,
}: {
  value: number;
  text: string;
  tone: 'good' | 'bad' | 'even';
}) {
  if (value === 0) return <span className="delta even">{text}</span>;
  return (
    <span className={`delta ${tone}`}>
      <svg
        width="12"
        height="12"
        viewBox="0 0 12 12"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        role="img"
        aria-label={value < 0 ? 'down' : 'up'}
        style={value < 0 ? { transform: 'rotate(180deg)' } : undefined}
      >
        <path d="M6 10V2M2.5 5.5 6 2l3.5 3.5" />
      </svg>
      {text}
    </span>
  );
}

export interface Metric<Id extends string = string> {
  id: Id;
  name: string;
  figure: string;
  unit?: string;
  /** What the figure is held against, in a few words. */
  base?: ReactNode;
  /** A small picture under the figure. */
  picture?: ReactNode;
  /** The figure is past a line worth a look, and says so by a mark as well as by colour. */
  flag?: string;
}

/**
 * The figures a screen opens with, in one card. With `onSelect` each is a button, and the chart
 * under the strip draws the one that is picked; without it they only report.
 */
export function MetricStrip<Id extends string>({
  metrics,
  selected,
  onSelect,
  label,
}: {
  metrics: Metric<Id>[];
  selected?: Id;
  onSelect?: (id: Id) => void;
  label: string;
}) {
  return (
    <div className="card strip" role="group" aria-label={label} data-count={metrics.length}>
      {metrics.map((m) => {
        const inside = (
          <span className="metric-in">
            <span className="metric-name">
              {m.name}
              {m.flag != null && <span className="flag">{m.flag}</span>}
            </span>
            <span className="figure">
              {m.figure === DASH ? <span className="dash">{DASH}</span> : m.figure}
              {m.unit != null && m.figure !== DASH && <span className="unit">{m.unit}</span>}
            </span>
            {m.picture}
            <span className="metric-base fig">{m.base ?? '\u00a0'}</span>
          </span>
        );
        return onSelect ? (
          <button
            key={m.id}
            type="button"
            className="metric"
            aria-pressed={m.id === selected}
            onClick={() => onSelect(m.id)}
          >
            {inside}
          </button>
        ) : (
          <div key={m.id} className="metric">
            {inside}
          </div>
        );
      })}
    </div>
  );
}

/** The strip while its figures are being read: every value a flat bar, so nothing shifts. */
export function LoadingStrip({ names }: { names: string[] }) {
  return (
    <div className="card strip" aria-hidden="true" data-count={names.length}>
      {names.map((name) => (
        <div key={name} className="metric">
          <span className="metric-in">
            <span className="metric-name">{name}</span>
            <span className="skeleton skeleton-value" />
            <span className="metric-base">&nbsp;</span>
          </span>
        </div>
      ))}
    </div>
  );
}

/** A choice of a few, one of them made. */
export function Segments<Id extends string>({
  options,
  value,
  onChange,
  label,
  fill,
}: {
  /** One that is `off` cannot be picked now, and says why when it is pointed at. */
  options: readonly { id: Id; label: string; off?: string }[];
  value: Id;
  onChange: (id: Id) => void;
  label: string;
  /** Takes the full width, its options sharing it. */
  fill?: boolean;
}) {
  return (
    <div className={fill ? 'seg seg-fill' : 'seg'} role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={o.id === value}
          disabled={o.off != null}
          title={o.off}
          onClick={() => onChange(o.id)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** What makes the figures under it wrong or old, with the way to put it right beside it. */
export function Notice({
  title,
  detail,
  children,
}: {
  title: string;
  detail: string;
  children?: ReactNode;
}) {
  return (
    <div className="notice" role="status">
      <strong>{title}</strong>
      <Info>{detail}</Info>
      {children}
    </div>
  );
}
