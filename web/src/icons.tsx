import type { ReactNode } from 'react';

/** The icons on cards and controls: a 16-unit box, one stroke, the text's own colour. */
function Icon({ size = 18, children }: { size?: number; children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

/** The icons of the screens: solid shapes in a 24-unit box, told apart at a glance on the rail. */
function SolidIcon({ children }: { children: ReactNode }) {
  return (
    <svg width={24} height={24} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      {children}
    </svg>
  );
}

export const OverviewIcon = () => (
  <SolidIcon>
    <path
      fillRule="evenodd"
      d="M10.9 3.5a1.75 1.75 0 0 1 2.2 0l7.25 5.9c.4.33.65.83.65 1.36v8.49A1.75 1.75 0 0 1 19.25 21H4.75A1.75 1.75 0 0 1 3 19.25v-8.49c0-.53.24-1.03.65-1.36zM9.75 14.5V21h4.5v-6.5a.75.75 0 0 0-.75-.75h-3a.75.75 0 0 0-.75.75z"
    />
  </SolidIcon>
);

export const TrendsIcon = () => (
  <SolidIcon>
    <rect x="3.5" y="12.5" width="4.6" height="8" rx="1.4" />
    <rect x="9.7" y="8" width="4.6" height="12.5" rx="1.4" />
    <rect x="15.9" y="3.5" width="4.6" height="17" rx="1.4" />
  </SolidIcon>
);

/** A bolt: what the engine can do, as against the bike, which is the rides. */
export const PerformanceIcon = () => (
  <SolidIcon>
    <path d="M13.6 2.7c.5-.7 1.6-.25 1.5.6l-.9 6.3h4.6c.8 0 1.25.9.77 1.53l-8.2 10.4c-.52.67-1.6.2-1.48-.64l.95-6.5H5.7c-.8 0-1.25-.9-.78-1.54z" />
  </SolidIcon>
);

/** A flag on a pole: the day being planned towards. */
export const PlanningIcon = () => (
  <SolidIcon>
    <rect x="3.9" y="2.4" width="2.2" height="19.7" rx="1.1" />
    <path d="M5 3.9c2.4-1.3 4.7-1.2 7 0 2.2 1.1 4.3 1.2 6.6.1.55-.27 1.15.1 1.15.7v9c0 .4-.22.75-.58.93-2.5 1.2-4.8 1.1-7.17-.1-2.3-1.15-4.6-1.25-7-.03z" />
  </SolidIcon>
);

/** Wheels filled in would be two dots, so this one is a heavy line. */
export const ActivitiesIcon = () => (
  <SolidIcon>
    <g
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="5.25" cy="15.75" r="4" />
      <circle cx="18.75" cy="15.75" r="4" />
      <path d="M5.25 15.75 9.1 9h6.2l-4 6.75L8 6.5M6.4 6.25h3.2M18.75 15.75 14.6 5.75h2.9" />
    </g>
  </SolidIcon>
);

export const TrendIcon = () => (
  <Icon>
    <path d="M1.75 11.5 5.5 7.25l3 2.5 5.75-6" />
    <path d="M10.75 3.75h3.5v3.5" />
  </Icon>
);

export const BikeIcon = () => (
  <Icon>
    <circle cx="3.5" cy="10.5" r="2.65" />
    <circle cx="12.5" cy="10.5" r="2.65" />
    <path d="M3.5 10.5 6.05 6h4.15l-2.65 4.5L5.35 4.35M4.25 4.15H6.4M12.5 10.5 9.75 3.85h1.95" />
  </Icon>
);

export const HeartIcon = () => (
  <Icon>
    <path d="M8 13.5S2.25 10.2 2.25 6.3A3 3 0 0 1 8 5a3 3 0 0 1 5.75 1.3C13.75 10.2 8 13.5 8 13.5z" />
  </Icon>
);

export const PowerIcon = () => (
  <Icon>
    <path d="M9 1.75 3.25 9H8l-1 5.25L12.75 7H8z" />
  </Icon>
);

export const SearchIcon = () => (
  <Icon>
    <circle cx="7" cy="7" r="4.75" />
    <path d="m10.5 10.5 3 3" />
  </Icon>
);

export const SyncIcon = () => (
  <Icon size={16}>
    <path d="M13.25 6.5A5.5 5.5 0 0 0 3.2 4.8M2.75 9.5a5.5 5.5 0 0 0 10.05 1.7" />
    <path d="M3 2v3h3M13 14v-3h-3" />
  </Icon>
);

export const CalendarIcon = () => (
  <Icon size={16}>
    <rect x="2.25" y="3.25" width="11.5" height="10.5" rx="2" />
    <path d="M2.25 6.75h11.5M5.25 1.75v3M10.75 1.75v3" />
  </Icon>
);
