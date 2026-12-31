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
  icon,
  info,
  aside,
  foot,
  flush,
  className,
  bodyClassName,
  children,
}: {
  title: string;
  /** For the cards that open Overview, where the icon says which kind of figure this is. */
  icon?: ReactNode;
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
          {icon != null && <span className="card-icon">{icon}</span>}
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

/** An info mark whose tooltip opens on hover and on keyboard focus. */
function Info({ children }: { children: ReactNode }) {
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
        aria-hidden="true"
        style={value < 0 ? { transform: 'rotate(180deg)' } : undefined}
      >
        <path d="M6 10V2M2.5 5.5 6 2l3.5 3.5" />
      </svg>
      {text}
    </span>
  );
}
