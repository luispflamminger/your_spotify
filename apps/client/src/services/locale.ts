/**
 * The language of dates and numbers: the setting of the user, or that of the
 * browser. The words of the app are English in any case.
 */
let locale: string | undefined = "en-US";

// It takes long to create a formatter, and long lists need many texts.
const dateFormats = new Map<string, Intl.DateTimeFormat>();
const numberFormats = new Map<string, Intl.NumberFormat>();

/** @param language "default" for that of the browser */
export function setLocale(language: string) {
  locale = language === "default" ? undefined : language;
  dateFormats.clear();
  numberFormats.clear();
}

function cached<Options, Format>(
  formats: Map<string, Format>,
  options: Options,
  create: (options: Options) => Format,
) {
  const key = JSON.stringify(options);
  const format = formats.get(key) ?? create(options);
  formats.set(key, format);
  return format;
}

export const dateFormat = (options: Intl.DateTimeFormatOptions) =>
  cached(
    dateFormats,
    // All years of the app are of this calendar, also in Thailand or Iran.
    { calendar: "gregory", ...options },
    (all) => new Intl.DateTimeFormat(locale, all),
  );

/**
 * A time of the day. "5:00 p.m." loses its dots, because they look like the
 * end of a sentence in the middle and like a typing error at the end of one.
 */
export const formatTimeOfDay = (
  date: Date | number,
  options: Intl.DateTimeFormatOptions = {},
) =>
  dateFormat({ hour: "numeric", minute: "2-digit", ...options })
    .format(date)
    .replace(/\b([ap])\.\s?m\./i, "$1m");

export const numberFormat = (options: Intl.NumberFormatOptions = {}) =>
  cached(numberFormats, options, (all) => new Intl.NumberFormat(locale, all));

// For browsers that do not know the first day of the week. All others: Monday.
const SUNDAY_FIRST =
  "AG AS BD BR BS BT BW BZ CA CO DM DO ET GT GU HK HN ID IL IN JM JP KE KH KR LA MH MM MO MT MX MZ NI NP PA PE PH PK PR PT PY SA SG SV TH TT TW UM US VE VI WS YE ZA ZW";
const SATURDAY_FIRST = "AF BH DJ DZ EG IQ IR JO KW LY OM QA SD SY";

type WeekInfo = { firstDay: number };

const KM_PER_MILE = 1.609344;
const MILES = new Set(["US", "GB", "LR", "MM"]);

/**
 * "50 km", or "31 mi" in a country with miles. The language of the browser
 * does not tell this, because many people everywhere use American English.
 */
export const formatDistance = (km: number, country = "") =>
  MILES.has(country)
    ? `${numberFormat().format(Math.round(km / KM_PER_MILE))} mi`
    : `${numberFormat().format(Math.round(km))} km`;

/** The first day of the week in the language of the user. 0 is Monday. */
export function getFirstWeekday() {
  const language = new Intl.Locale(
    locale ?? new Intl.DateTimeFormat().resolvedOptions().locale,
  ) as Intl.Locale & { getWeekInfo?: () => WeekInfo; weekInfo?: WeekInfo };
  const info = language.getWeekInfo?.() ?? language.weekInfo;
  if (info) {
    return info.firstDay - 1;
  }
  const region = language.maximize().region ?? "";
  return SUNDAY_FIRST.includes(region)
    ? 6
    : SATURDAY_FIRST.includes(region)
      ? 5
      : 0;
}

/** The seven weekdays as numbers, 0 is Monday, in the order of the user. */
export const getWeekdays = () =>
  Array.from({ length: 7 }, (_, index) => (index + getFirstWeekday()) % 7);

/** For date-fns, where 0 is Sunday. */
export const getWeekOptions = () => ({
  weekStartsOn: ((getFirstWeekday() + 1) % 7) as 0 | 1 | 2 | 3 | 4 | 5 | 6,
});
