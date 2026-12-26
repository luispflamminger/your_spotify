import { get } from "../env";

export const credentials = {
  spotify: {
    public: get("SPOTIFY_PUBLIC"),
    secret: get("SPOTIFY_SECRET"),
    scopes: [
      "user-read-private",
      "user-read-email",
      "user-read-recently-played",
      "user-modify-playback-state",
      "user-read-playback-state",
      "user-top-read",
      "user-library-read",
      "user-library-modify",
      "user-follow-read",
      "user-follow-modify",
      "playlist-read-private",
      "playlist-read-collaborative",
      "playlist-modify-private",
      "playlist-modify-public",
    ].join(" "),
    redirectUri: `${get("API_ENDPOINT")}/oauth/spotify/callback`,
  },
};
