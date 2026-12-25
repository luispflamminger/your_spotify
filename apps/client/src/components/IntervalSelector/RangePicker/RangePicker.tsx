import { createTheme, ThemeProvider } from "@mui/material/styles";
import {
  DateCalendar,
  LocalizationProvider,
  PickerDayProps,
} from "@mui/x-date-pickers";
import { AdapterDateFns } from "@mui/x-date-pickers/AdapterDateFns";
import clsx from "clsx";
import {
  endOfDay,
  endOfMonth,
  endOfWeek,
  isSameDay,
  startOfDay,
  startOfMonth,
  startOfWeek,
  subDays,
  subHours,
  subMonths,
  subWeeks,
  subYears,
} from "date-fns";
import { enUS } from "date-fns/locale/en-US";
import { createContext, useContext, useState } from "react";

import { DateFormatter } from "../../../services/date";
import { useIsDark } from "../../../services/hooks/hooks";
import { dateFormat, getWeekOptions } from "../../../services/locale";
import { Chip, formatCount } from "../../../ui";

import s from "./index.module.css";

export type Range = [start: Date | undefined, end: Date | undefined];

/** Whole periods of the past, and ranges that end now. */
const presets: { label: string; create: () => Range }[] = [
  {
    label: "Yesterday",
    create: () => {
      const day = subDays(new Date(), 1);
      return [startOfDay(day), endOfDay(day)];
    },
  },
  {
    label: "Last week",
    create: () => {
      const day = subWeeks(new Date(), 1);
      return [
        startOfWeek(day, getWeekOptions()),
        endOfWeek(day, getWeekOptions()),
      ];
    },
  },
  {
    label: "Last month",
    create: () => {
      const day = subMonths(new Date(), 1);
      return [startOfMonth(day), endOfMonth(day)];
    },
  },
  ...(
    [
      ["24 hours", (now) => subHours(now, 24)],
      ["7 days", (now) => subDays(now, 7)],
      ["30 days", (now) => subDays(now, 30)],
      ["3 months", (now) => subMonths(now, 3)],
      ["12 months", (now) => subYears(now, 1)],
      ["2 years", (now) => subYears(now, 2)],
      ["10 years", (now) => subYears(now, 10)],
    ] satisfies [string, (now: Date) => Date][]
  ).map(([label, startFrom]) => ({
    label: `Past ${label}`,
    create: (): Range => {
      const now = new Date();
      return [startFrom(now), now];
    },
  })),
];

interface DayState {
  /** The chosen range, or the one that a click would choose now. */
  range: Range;
  onHover: (day: Date | undefined) => void;
  onChoose: (day: Date) => void;
}

const DayContext = createContext<DayState>({
  range: [undefined, undefined],
  onHover: () => {},
  onChoose: () => {},
});

function Day({ day, outsideCurrentMonth, disabled }: PickerDayProps) {
  const {
    range: [start, end],
    onHover,
    onChoose,
  } = useContext(DayContext);
  const isStart = start !== undefined && isSameDay(day, start);
  const isEnd = end !== undefined && isSameDay(day, end);
  return (
    <button
      type="button"
      disabled={disabled}
      aria-label={DateFormatter.toLongDate(day)}
      aria-pressed={isStart || isEnd}
      onClick={() => onChoose(day)}
      onMouseEnter={() => onHover(day)}
      onMouseLeave={() => onHover(undefined)}
      className={clsx(s.day, {
        [s.outside!]: outsideCurrentMonth,
        [s.between!]: start && end && day > start && day < end,
        [s.edge!]: isStart || isEnd,
      })}>
      {formatCount(day.getDate())}
    </button>
  );
}

const slots = { day: Day };

/** The calendar in the language and with the first weekday of the user. */
const createCalendarLocale = (): typeof enUS => ({
  ...enUS,
  options: { ...enUS.options, ...getWeekOptions() },
  localize: {
    ...enUS.localize,
    month: (month) =>
      dateFormat({ month: "long", timeZone: "UTC" }).format(
        Date.UTC(2024, month, 1),
      ),
    // 7 January 2024 was a Sunday.
    day: (day) =>
      dateFormat({ weekday: "narrow", timeZone: "UTC" }).format(
        Date.UTC(2024, 0, 7 + day),
      ),
  },
});

interface RangePickerProps {
  value: Range;
  onChange: (range: Range) => void;
}

export default function RangePicker({ value, onChange }: RangePickerProps) {
  const isDark = useIsDark();
  const [hovered, setHovered] = useState<Date>();
  const [start, end] = value;

  const theme = createTheme({
    palette: { mode: isDark ? "dark" : "light" },
    typography: { fontFamily: "inherit" },
  });

  const inOrder = (first: Date, second: Date): Range =>
    first <= second ? [first, second] : [second, first];

  return (
    <ThemeProvider theme={theme}>
      <LocalizationProvider
        dateAdapter={AdapterDateFns}
        adapterLocale={createCalendarLocale()}>
        <div className={s.presets}>
          {presets.map((preset) => (
            <Chip key={preset.label} onClick={() => onChange(preset.create())}>
              {preset.label}
            </Chip>
          ))}
        </div>
        <DayContext.Provider
          value={{
            range: start && !end && hovered ? inOrder(start, hovered) : value,
            onHover: setHovered,
            onChoose: (day) =>
              onChange(start && !end ? inOrder(start, day) : [day, undefined]),
          }}>
          <DateCalendar
            disableFuture
            className={s.calendar}
            value={end ?? start ?? null}
            slots={slots}
          />
        </DayContext.Provider>
        <p className={s.summary} role="status">
          {start
            ? `${DateFormatter.toLongDate(start)} – ${end ? DateFormatter.toLongDate(end) : "choose the last day"}`
            : "Choose the first day"}
        </p>
      </LocalizationProvider>
    </ThemeProvider>
  );
}
