const HOUR_MS = 3_600_000;
export const DAY_MS = 24 * HOUR_MS;

/**
 * Converts times to the user's time zone. A play has to be converted several
 * times, and `Intl` is slow, so the offset of each day is kept.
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

  private offsetOfDayStart(utcDay: number) {
    let offset = this.offsets.get(utcDay);
    if (offset === undefined) {
      offset = this.readOffset(utcDay * DAY_MS);
      this.offsets.set(utcDay, offset);
    }
    return offset;
  }

  offset(at: number) {
    const utcDay = Math.floor(at / DAY_MS);
    const offset = this.offsetOfDayStart(utcDay);
    // On the two days of a year when the clocks change, ask for the exact time.
    return offset === this.offsetOfDayStart(utcDay + 1)
      ? offset
      : this.readOffset(at);
  }

  /** Milliseconds since 1970 as if the local time was UTC. */
  toLocal(at: number) {
    return at + this.offset(at);
  }

  /** The time when a local day starts. */
  startOfDay(day: number) {
    const local = day * DAY_MS;
    const guess = local - this.offset(local);
    return local - this.offset(guess);
  }
}

/** Local days are counted from 1970-01-01. */
export const toDay = (year: number, month: number, date = 1) =>
  Date.UTC(year, month - 1, date) / DAY_MS;

export const dayKey = (day: number) =>
  new Date(day * DAY_MS).toISOString().slice(0, 10);

/** 0 is Monday. */
export const weekdayOf = (day: number) => (day + 3) % 7;

/** Months are counted from year 0, so that neighbours differ by one. */
export const monthOf = (day: number) => {
  const date = new Date(day * DAY_MS);
  return date.getUTCFullYear() * 12 + date.getUTCMonth();
};

export const monthStart = (month: number) =>
  toDay(Math.floor(month / 12), (month % 12) + 1);

export const monthKey = (month: number) =>
  `${Math.floor(month / 12)}-${String((month % 12) + 1).padStart(2, "0")}`;
