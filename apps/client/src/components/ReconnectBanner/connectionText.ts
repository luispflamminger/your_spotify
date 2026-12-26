import { DateFormatter } from "../../services/date";
import { SpotifyConnection } from "../../services/redux/modules/user/types";

export const formatDay = (date: string) =>
  DateFormatter.toLongDate(new Date(date));

/** How long the connection works, for example "It ends on 25 June 2027." */
export function describeEnd({ expiresAt, latest }: SpotifyConnection) {
  if (!expiresAt) {
    return "Spotify ends it 6 months after each sign-in.";
  }
  return latest
    ? `It ends on ${formatDay(expiresAt)} at the latest, because Spotify ends it 6 months after each sign-in. The app does not know the day of your last one.`
    : `It ends on ${formatDay(expiresAt)}, because Spotify ends it 6 months after each sign-in.`;
}
