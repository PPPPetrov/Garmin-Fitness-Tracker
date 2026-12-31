import { useLayoutEffect, useRef, useState } from 'react';

/**
 * Measure the element so charts can be drawn in real pixels.
 *
 * Scaling a fixed viewBox to the container also scales its text: a 12px tick label
 * would render at about 4px on a phone, under the legibility floor.
 *
 * The first measurement comes before the first paint: a frame at the fallback width is wider
 * than a phone, and the browser stretches the bar at its foot to match.
 */
export function useWidth(fallback = 640): [React.RefObject<HTMLDivElement>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(fallback);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;

    const measure = (next: number) => {
      if (next > 0) setWidth(Math.round(next));
    };
    measure(element.getBoundingClientRect().width);
    const observer = new ResizeObserver(([entry]) => measure(entry?.contentRect.width ?? 0));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return [ref, width];
}
