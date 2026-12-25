const HOUR_MS = 3_600_000;
export const DAY_MS = 24 * HOUR_MS;
export const MINUTE_MS = 60_000;

/**
 * Converts times to the time zone of the user. `Intl` is slow and a history
 * has 100,000 plays, so the offset of each day is kept.
 */
export class Zone {
  private readonly format: Intl.DateTimeFormat;

  private readonly offsets = new Map<number, number>();

  constructor(readonly name: string) {
    this.format = new Intl.DateTimeFormat("en-US", {
      timeZone: name,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    });
  }

  private readOffset(at: number) {
    const parts: Record<string, number> = {};
    for (const { type, value } of this.format.formatToParts(at)) {
      parts[type] = Number(value);
    }
    const local = Date.UTC(
      parts.year!,
      parts.month! - 1,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second,
    );
    return local - Math.floor(at / 1000) * 1000;
  }

  private offsetAtDayStart(utcDay: number) {
    let offset = this.offsets.get(utcDay);
    if (offset === undefined) {
      offset = this.readOffset(utcDay * DAY_MS);
      this.offsets.set(utcDay, offset);
    }
    return offset;
  }

  private offset(at: number) {
    const utcDay = Math.floor(at / DAY_MS);
    const offset = this.offsetAtDayStart(utcDay);
    // The offset changes on about two days per year. Only these need the
    // exact time.
    return offset === this.offsetAtDayStart(utcDay + 1)
      ? offset
      : this.readOffset(at);
  }

  /** Milliseconds since 1970 as if the local time was UTC. */
  toLocal(at: number) {
    return at + this.offset(at);
  }

  /** The moment when a local day starts. */
  startOfDay(day: number) {
    const local = day * DAY_MS;
    const guess = local - this.offset(local);
    return local - this.offset(guess);
  }
}

// Days are counted from 1970-01-01 and months from year 0, so that
// neighbours always differ by one.

export const dayOf = (year: number, month: number, date: number) =>
  Date.UTC(year, month - 1, date) / DAY_MS;

/** "2024-02-29" */
export const dayKey = (day: number) =>
  new Date(day * DAY_MS).toISOString().slice(0, 10);

export const parseDayKey = (key: string) => Date.parse(key) / DAY_MS;

/** 0 is Monday. */
export const weekdayOf = (day: number) => (((day + 3) % 7) + 7) % 7;

export const monthOf = (day: number) => {
  const date = new Date(day * DAY_MS);
  return date.getUTCFullYear() * 12 + date.getUTCMonth();
};

export const yearOfMonth = (month: number) => Math.floor(month / 12);

export const firstDayOfMonth = (month: number) =>
  dayOf(yearOfMonth(month), (month % 12) + 1, 1);

/** "2024-02" */
export const monthKey = (month: number) =>
  dayKey(firstDayOfMonth(month)).slice(0, 7);
