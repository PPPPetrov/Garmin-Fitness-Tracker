import type { ReactNode } from 'react';

/** One drawing style for every icon: a 16-unit box, one stroke, the text's own colour. */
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

export const HomeIcon = () => (
  <Icon>
    <path d="M2.5 7 8 2.25 13.5 7v6.25h-11z" />
    <path d="M6.25 13.25V9.5h3.5v3.75" />
  </Icon>
);

export const TrendIcon = () => (
  <Icon>
    <path d="M1.75 11.5 5.5 7.25l3 2.5 5.75-6" />
    <path d="M10.75 3.75h3.5v3.5" />
  </Icon>
);

/** A gauge: what the engine can do, as against the bike, which is the rides. */
export const GaugeIcon = () => (
  <Icon>
    <path d="M2.25 12.25a5.75 5.75 0 1 1 11.5 0" />
    <path d="M8 12.25 10.75 7.5" />
    <path d="M4.25 8.5l.75.5M8 4.5v.9M11.75 8.5l-.75.5" />
  </Icon>
);

/** A flag on a pole: the day being planned towards. */
export const FlagIcon = () => (
  <Icon>
    <path d="M3.25 14.25V1.75" />
    <path d="M3.25 2.5h9.5l-2 3 2 3h-9.5" />
  </Icon>
);

export const BikeIcon = () => (
  <Icon>
    <circle cx="4" cy="11.5" r="2.5" />
    <circle cx="12" cy="11.5" r="2.5" />
    <path d="M4 11.5 6.5 6h4L12 11.5M6.5 6 8 11.5h-4M9.25 4h1.75" />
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
