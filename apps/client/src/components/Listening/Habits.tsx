import { useSelector } from "react-redux";

import { Listening } from "../../services/apis/api";
import { DateFormatter } from "../../services/date";
import { getWeekdays } from "../../services/locale";
import { selectStatMeasurement } from "../../services/redux/modules/user/selector";
import { formatPlays } from "../../services/timeline";
import { HeatGrid, Section } from "../../ui";

const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7];
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
/** With fewer plays, a pattern would be chance. */
const MIN_PLAYS = 10;

/** Weekdays and hours at which the user plays something. */
export function Habits({ listening }: { listening: Listening }) {
  const metric = useSelector(selectStatMeasurement);
  if (listening.total.count < MIN_PLAYS) {
    return null;
  }

  const cells = new Map(
    listening.hours.map((entry) => [
      `${entry._id.weekday}-${entry._id.hour}`,
      entry,
    ]),
  );
  const value = (key: string) => {
    const entry = cells.get(key);
    return (metric === "duration" ? entry?.duration_ms : entry?.count) ?? 0;
  };
  const sum = (keys: string[]) =>
    keys.reduce((total, key) => total + value(key), 0);
  const weekdaySums = WEEKDAYS.map((day) =>
    sum(HOURS.map((hour) => `${day}-${hour}`)),
  );
  const hourSums = HOURS.map((hour) =>
    sum(WEEKDAYS.map((day) => `${day}-${hour}`)),
  );
  const inOrder = getWeekdays().map((day) => day + 1);
  const bestDay = 1 + weekdaySums.indexOf(Math.max(...weekdaySums));
  const bestHour = hourSums.indexOf(Math.max(...hourSums));

  return (
    <Section
      title="When you listen"
      description={`Most of all on ${DateFormatter.fromNumberToWeekday(bestDay)}, and around ${DateFormatter.fromNumberToTime(bestHour)}`}>
      <HeatGrid
        label="Listening per weekday and hour"
        rowLabels={inOrder.map((day) =>
          DateFormatter.fromNumberToWeekday(day, "short"),
        )}
        columnLabels={HOURS.map((hour) =>
          hour % 6 === 0 ? DateFormatter.fromNumberToHour(hour) : undefined,
        )}
        rows={inOrder.map((day) =>
          HOURS.map((hour) => {
            const key = `${day}-${hour}`;
            return {
              key,
              value: value(key),
              title: `${DateFormatter.fromNumberToWeekday(day)}, ${DateFormatter.fromNumberToTime(hour)}: ${formatPlays(cells.get(key) ?? { count: 0, duration_ms: 0 })}`,
            };
          }),
        )}
      />
    </Section>
  );
}
