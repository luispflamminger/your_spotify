import { CalendarMonthOutlined } from "@mui/icons-material";
import { endOfDay, endOfYear, startOfDay, startOfYear } from "date-fns";
import { lazy, Suspense, useState } from "react";
import { useSelector } from "react-redux";

import {
  DateFormatter,
  getAppropriateTimesplitFromRange,
} from "../../services/date";
import {
  allIntervals,
  getAllIndexFromIntervalDetail,
  IntervalDetail,
} from "../../services/intervals";
import { selectUser } from "../../services/redux/modules/user/selector";
import { Button, Dialog, Select, Skeleton } from "../../ui";
import type { Range } from "./RangePicker/RangePicker";

// The calendar needs a large library, and most visits do not open it.
const RangePicker = lazy(() => import("./RangePicker"));

interface IntervalSelectorProps {
  value: IntervalDetail;
  onChange: (newDetails: IntervalDetail) => void;
}

const CUSTOM = "custom";

const customInterval = (start: Date, end: Date): IntervalDetail => ({
  type: "custom",
  name: "custom",
  interval: {
    start,
    end,
    timesplit: getAppropriateTimesplitFromRange(start, end),
  },
});

/** The year, if the interval is one whole calendar year. */
function yearOf(value: IntervalDetail) {
  if (value.type !== "custom") {
    return undefined;
  }
  const { start, end } = value.interval;
  const year = start.getFullYear();
  return start.getTime() === startOfYear(start).getTime() &&
    end.getTime() === endOfYear(start).getTime()
    ? year
    : undefined;
}

export function IntervalSelector({ value, onChange }: IntervalSelectorProps) {
  const user = useSelector(selectUser);
  const [open, setOpen] = useState(false);
  const [range, setRange] = useState<Range>([undefined, undefined]);

  const thisYear = new Date().getFullYear();
  const firstYear = user?.firstListenedAt
    ? new Date(user.firstListenedAt).getFullYear()
    : thisYear;
  const pastYears = Array.from(
    { length: Math.max(0, thisYear - firstYear) },
    (_, index) => thisYear - 1 - index,
  );

  const presetIndex = getAllIndexFromIntervalDetail(value);
  const year = yearOf(value);
  const selected =
    presetIndex >= 0
      ? `preset-${presetIndex}`
      : year !== undefined && pastYears.includes(year)
        ? `year-${year}`
        : CUSTOM;

  function choose(option: string) {
    const [kind, number] = option.split("-");
    if (kind === "preset") {
      const interval = allIntervals[Number(number)];
      if (interval) {
        onChange(interval);
      }
    } else if (kind === "year") {
      const start = new Date(Number(number), 0, 1);
      onChange(customInterval(start, endOfYear(start)));
    } else {
      setOpen(true);
    }
  }

  const [start, end] = range;

  return (
    <>
      <Select
        label="Time range"
        icon={<CalendarMonthOutlined />}
        value={selected}
        onChange={(event) => choose(event.target.value)}>
        {allIntervals.map((interval, index) => (
          <option key={interval.name} value={`preset-${index}`}>
            {interval.name === "All" ? "All time" : interval.name}
          </option>
        ))}
        {pastYears.length > 0 && (
          <optgroup label="Years">
            {pastYears.map((pastYear) => (
              <option key={pastYear} value={`year-${pastYear}`}>
                {pastYear}
              </option>
            ))}
          </optgroup>
        )}
        {selected === CUSTOM && value.type === "custom" && (
          <option value={CUSTOM}>
            {DateFormatter.toDayMonthYear(value.interval.start)} –{" "}
            {DateFormatter.toDayMonthYear(value.interval.end)}
          </option>
        )}
        <option value="pick">Choose dates…</option>
      </Select>
      <Dialog
        title="Choose dates"
        open={open}
        onClose={() => setOpen(false)}
        width={420}
        actions={
          <Button
            variant="primary"
            disabled={!start || !end}
            onClick={() => {
              if (start && end) {
                onChange(customInterval(startOfDay(start), endOfDay(end)));
                setOpen(false);
              }
            }}>
            Apply
          </Button>
        }>
        <Suspense fallback={<Skeleton height={340} />}>
          <RangePicker value={range} onChange={setRange} />
        </Suspense>
      </Dialog>
    </>
  );
}
