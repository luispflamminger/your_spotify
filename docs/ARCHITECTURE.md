# Architecture

This fork turns your_spotify from a statistics page into a personal music
hub. It keeps the play recording, the imports and the statistics of the
upstream project, and adds the features below.

| Feature | Server | Client | API prefix |
| --- | --- | --- | --- |
| Library: copy of the Spotify library, clean-up rules, album suggestions | `src/features/library` | `scenes/Library` | `/library` |
| Genres: genre data and artist similarity from open sources | `src/features/genres` | (used by others) | `/genres` |
| Playlists: smart playlists and sorting of liked songs | `src/features/playlists` | `scenes/Playlists` | `/smart-playlists` |
| Recap: the yearly story | `src/features/recap` | `scenes/Recap` | `/recap` |
| Insights: map, clock, streaks, eras and other statistics | `src/features/insights` | `scenes/Insights` | `/insights` |
| Radar: concerts and new releases | `src/features/radar` | `scenes/Radar` | `/radar` |
| Activity: what the app did or found, with undo | `src/features/activity.ts` | `scenes/Activity` | `/activity` |

## Rules for server features

- One folder per feature in `src/features`. It has the database queries,
  the logic and the jobs. Routes are in `src/routes/<feature>.ts`. Mongoose
  schemas are in `src/database/schemas`, and models in
  `src/database/Models.ts`.
- **Only add to the database.** New collections and optional fields are
  fine. Do not rename, remove or reinterpret stored fields: a rollback to the
  previous version must work.
- Scheduled work is a job, see `src/jobs/scheduler.ts`. Each feature exports
  `register<Feature>Jobs()`, which `src/jobs/index.ts` calls. A job must
  survive a restart at any point and skip users without the needed scopes.
- A page that waits for a job says how far it is, with `describeProgress`
  (`src/jobs/progress.ts`) and `JobProgress` in the client, and loads again
  by itself. A job with a long list stores and shows the first results early.
- Settings of a feature use `defineFeatureSettings` (`src/features/settings.ts`).
- All Spotify requests go through `SpotifyAPI`. The lookups by ID
  (`/tracks`, `/albums`, `/artists`) share a quota of only about 440 items
  per day for the whole account, and history imports need it. **Features must
  not use these lookups.** The library, playlist and search endpoints have
  separate limits; stay frugal and pass `waitForQuota: false` where a user
  waits.
- Spotify no longer gives genres, popularity, followers, audio features,
  related artists or recommendations.
- Other data sources get their own client in `src/tools/apis`, with a rate
  limit, a timeout, a stored cache and a generic User-Agent without personal
  data. A source that is down must never break a page.
- Changes in the user's Spotify library follow three rules: they are off or
  in "suggest" mode by default, each change adds an activity entry with undo
  data, and the app never deletes or unlikes something on its own.

## Artist and album IDs

Plays from the extended streaming history have a real track ID, but only names
for the artist and the album. Until Spotify's lookup quota allows the real
data, these get local IDs that start with `local-`. Code must treat IDs as
opaque strings. Links to Spotify for a local ID use the search page, and local
IDs must never be sent to Spotify.

Spotify has no name any more for some removed music. Every stored song, album
and artist has a name all the same, see `src/spotify/unknownNames.ts`: do not
compare or look up those names.

## Connection to Spotify

Spotify ends the authorization six months after the sign-in, and a refresh
does not extend it. `src/tools/oauth/connection.ts` is the only place that
reads or stores tokens: jobs take their users from `getConnectedUsers()`, and
routes that need Spotify use the `connected` middleware. All other code gets a
`SpotifyConnectionError`, which nobody retries.

## Radar

- A source of concerts is one `ConcertSource` in
  `src/features/radar/sources`: a request, a zod schema, and the city that it
  covers. Add it to the list in `sources/index.ts`, and it gets the daily
  schedule, the merging with other sources and the error state. When a source
  gives an error or suddenly no events, its old events stay.
- Listings of one concert are merged by day, city and artist
  (`merge.ts`). Matching is by MusicBrainz ID, or by the complete name
  (`matching.ts`). A short name, or one that several known artists have, needs
  a clear favourite; otherwise the concert is only a suggestion.
- Store facts and a link to the source. Do not copy its texts or images.

## Tests

- `pnpm --filter @your_spotify/server test:db` starts a MongoDB for tests in
  Docker. `pnpm --filter @your_spotify/server test` runs the tests.
- `apps/server/test/fakeSpotify.ts` is an in-memory Spotify Web API. Tests
  use it through `spotify` from `test/setup.ts`. No test may reach the
  internet: inject or stub other data sources.
- Test behaviour through the feature's functions or HTTP routes, not the
  implementation.
