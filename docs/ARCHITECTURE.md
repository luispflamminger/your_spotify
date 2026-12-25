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

## One song, several IDs

Spotify has several IDs for one recording (single and album, explicit and
clean, regions, new releases), and the same for albums. `features/duplicates`
finds them and writes the main ID, the one with the most plays, on the plays of
the others: `songId` and `releaseId`. The IDs of Spotify stay as they are.

- Songs belong together with the same main artist, name and length (3 seconds).
  Albums need the same main artist, name and type. Remixes, live versions and
  remasters have other names, so they stay apart.
- Statistics count and group by `ItemType.track.key` and
  `ItemType.album.key` (`database/queries/stats.ts`), never by `id` or
  `albumId`. To match one song or album, `getSameIds` gives all its IDs, so the
  indexes on the IDs still work.
- What needs the exact release keeps `id` and `albumId`: metadata, the history
  and the library care.

## Connection to Spotify

Spotify ends the authorization six months after the sign-in, and a refresh
does not extend it. `src/tools/oauth/connection.ts` is the only place that
reads or stores tokens: jobs take their users from `getConnectedUsers()`, and
routes that need Spotify use the `connected` middleware. All other code gets a
`SpotifyConnectionError`, which nobody retries.

## Genres

- The job `genres.collect` asks open databases about each artist, the most
  played first, and computes the genres after the first batch. ListenBrainz
  finds the artist by songs and gives tags, country and similar artists;
  Wikidata finds the rest by the Spotify ID. Both answer for 100 artists at
  once. Deezer needs several requests per artist, so it gets only the artists
  for which the others have no exact genre or no similar artists. Do not use
  musicbrainz.org: it refuses most requests at busy times.
- A source that is down is not an answer: old data stays, and the artist is
  asked again soon. After a short outage, the job repeats the same artists.
- A web page instead of data means that the database refuses our requests. Do
  not work around it: the client then sends nothing for some hours, and the job
  goes on without this source. `needsListenBrainz` marks the artists to ask it
  about later. `API_CONTACT` lets the operators reach the owner of the server.
- Increase `SOURCES_VERSION` when the sources change.
- `genreTree.ts` is the vocabulary, one line per genre. Each genre name of
  MusicBrainz must have a place in it. Do not rename genres, because stored
  playlists use the names.
- No rules for one country. `scenes.ts` lists the countries, their names and
  their region. "trap" from France becomes "french trap", because the tree has
  such a genre, and playlists compare the region of a song with their own.

## Radar

- Concerts come only from [JamBase](https://data.jambase.com), which covers the
  world with one API (`jambase.ts`). The free plan has 1,000 requests a month
  and does not block more, but bills them. So each request goes through
  `takeRequest`, which stops at 900 in 31 days.
- `concertSync.ts` asks per place: everything every 14 days, and once a day
  only the changes. Users in one city share the requests. Removed events are
  deleted, except those that a user marked.
- JamBase knows most artists by their Spotify ID, so `matching.ts` compares
  IDs. Only for the others it compares the complete name. A short name, or one
  that several known artists have, then needs a clear favourite; otherwise the
  concert is only a suggestion.
- Users have no place until they choose one. Do not guess it on the server:
  each new place costs requests.
- The terms of JamBase ask for a link wherever its concerts are shown
  (`JamBaseCredit`), and for unchanged ticket links.

## Tests

- `pnpm --filter @your_spotify/server test:db` starts a MongoDB for tests in
  Docker. `pnpm --filter @your_spotify/server test` runs the tests.
- `apps/server/test/fakeSpotify.ts` is an in-memory Spotify Web API. Tests
  use it through `spotify` from `test/setup.ts`. No test may reach the
  internet: inject or stub other data sources.
- `apps/server/test/personas.ts` invents the listening histories of very
  different people. `features/personas.test.ts` reads each insight and recap
  of all of them, and the browser test in `apps/e2e` opens the app as some of
  them. Add a persona for each way to listen that breaks a page. Compare with
  the rest of the person's own music, not with a fixed number of hours, and
  leave a statement out when the plays do not support it.
- Test behaviour through the feature's functions or HTTP routes, not the
  implementation.
