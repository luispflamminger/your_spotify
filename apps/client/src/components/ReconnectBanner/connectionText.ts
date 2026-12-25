import { SpotifyConnection } from "../../services/redux/modules/user/types";

const dayFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

export const formatDay = (date: string) => dayFormat.format(new Date(date));

/** How long the connection works, for example "It ends on 25 June 2027." */
export function describeEnd({ expiresAt, latest }: SpotifyConnection) {
  if (!expiresAt) {
    return "Spotify ends it 6 months after each sign-in.";
  }
  return latest
    ? `It ends on ${formatDay(expiresAt)} at the latest, because Spotify ends it 6 months after each sign-in. The app does not know the day of your last one.`
    : `It ends on ${formatDay(expiresAt)}, because Spotify ends it 6 months after each sign-in.`;
}
