/** When most people sleep. */
const USUAL_DAY_START = 5;
/** The quiet hours around the start of a day: two before and two after it. */
const QUIET_HOURS = [-2, -1, 0, 1];
/** With this share of the music in them, the hours are not quiet. */
const NOT_QUIET = 0.05;

const distance = (hour: number) => {
  const difference = Math.abs(hour - USUAL_DAY_START);
  return Math.min(difference, 24 - difference);
};

/**
 * The hour when the day of a listener starts. What plays before it belongs to
 * the evening before. This is 5 in the morning, except for people who listen
 * at that time: a night worker has the quiet hours in the afternoon.
 *
 * @param hours how much is played in each of the 24 hours of the day
 */
export function findDayStart(hours: number[]) {
  const total = hours.reduce((sum, amount) => sum + amount, 0);
  const candidates = hours
    .map((_, hour) => ({
      hour,
      amount: QUIET_HOURS.reduce(
        (sum, offset) => sum + hours[(hour + offset + 24) % 24]!,
        0,
      ),
    }))
    .sort((a, b) => distance(a.hour) - distance(b.hour));
  const usual = candidates[0]!;
  return usual.amount <= total * NOT_QUIET
    ? usual.hour
    : candidates.reduce((best, candidate) =>
        candidate.amount < best.amount ? candidate : best,
      ).hour;
}

/** Whether somebody sleeps at night, so that "late" and "early" make sense. */
export const isDaytimePerson = (dayStart: number) => distance(dayStart) <= 3;

/** The places where the weekend is Friday and Saturday. */
const FRIDAY_WEEKEND = new Set([
  "Africa/Algiers",
  "Africa/Cairo",
  "Africa/Khartoum",
  "Africa/Tripoli",
  "Asia/Aden",
  "Asia/Amman",
  "Asia/Baghdad",
  "Asia/Bahrain",
  "Asia/Damascus",
  "Asia/Dhaka",
  "Asia/Gaza",
  "Asia/Hebron",
  "Asia/Jerusalem",
  "Asia/Kuwait",
  "Asia/Muscat",
  "Asia/Qatar",
  "Asia/Riyadh",
]);

/** The two days of the weekend in a time zone. 0 is Monday. */
export const weekendOf = (timezone: string) =>
  FRIDAY_WEEKEND.has(timezone) ? [4, 5] : [5, 6];
