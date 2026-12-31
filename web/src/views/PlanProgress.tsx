import type { PlanProgress } from '../api';
import { LineChart, LineLegend, type Annotation } from '../charts/Line';
import { dayDate, num, shortDate } from '../format';
import { Card, Row } from '../ui';
import { eventLabel, progressRows, progressSpan } from './planningCopy';

const INFO =
  'Load added up since the plan began. The distance between the lines says more over a week than on one day.';

/** How much of the chart has to be left after today for its label to fit beside the event's. */
const ROOM_FOR_TODAY = 0.15;

/** The saved plan beside what was ridden since it began: the load day by day, and where it leads. */
export function PlanProgressCards({ progress, name }: { progress: PlanProgress; name: string | null }) {
  const { days, to, finished } = progress;
  const last = days.length - 1;
  const counted = days.findIndex((day) => day.date === to);

  const annotations: Annotation[] = [];
  if (!finished && last - counted > last * ROOM_FOR_TODAY) {
    annotations.push({ index: counted, value: days[counted]!.planned, label: 'so far' });
  }
  annotations.push({ index: last, value: days[last]!.planned, label: eventLabel(progress, name) });

  return (
    <div className="grid grid-2-1">
      <Card
        title="Planned and ridden"
        info={INFO}
        aside={
          <LineLegend
            series={[
              { name: 'Ridden', colour: 'var(--chart-1)' },
              { name: 'Planned', colour: 'var(--chart-2)', dashed: true },
            ]}
          />
        }
      >
        <LineChart
          labels={days.map((day) => shortDate(day.date))}
          tipLabels={days.map((day) => dayDate(day.date))}
          height={230}
          yUnit="points"
          format={(v) => num(v)}
          annotations={annotations}
          series={[
            {
              name: 'Planned',
              colour: 'var(--chart-2)',
              width: 1.5,
              dashed: true,
              values: days.map((day) => day.planned),
              dimFrom: counted,
              dimColour: 'var(--chart-2-dim)',
            },
            {
              name: 'Ridden',
              colour: 'var(--chart-1)',
              width: 2.5,
              lead: true,
              values: days.map((day) => day.actual),
            },
          ]}
        />
      </Card>

      <Card title="Against the plan" aside={progressSpan(progress)}>
        <div className="rows fill rows-top">
          {progressRows(progress).map((row) => (
            <Row key={row.name} {...row} />
          ))}
        </div>
      </Card>
    </div>
  );
}
