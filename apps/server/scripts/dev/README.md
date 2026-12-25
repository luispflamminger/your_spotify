# Development scripts

These scripts use the code of the server. They need the MongoDB of the tests
(`pnpm test:db`) and cannot reach Spotify's Web API.

## A database with real plays

    pnpm dev:database --source <database> --history <file> --library <file>

creates the database `ys_dev` (or `--target`):

1. It copies the database `--source`, if given.
2. It adds the user `dev`, who owns the copied plays. The access token is fake.
3. It imports `--history` with the import of the server: a gzipped file with
   one play per line, in the short form of `ShortPlay` in `exportFormat.ts`.
4. It stores the tracks of `--library`, a snapshot of a Spotify library that
   `test/fakeSpotify.ts` can serve too.

The database is built under another name and replaces the old one at the end.
Images of the old database are kept.

    pnpm dev:images --artists 300 --albums 300

adds pictures of the artists and albums with the most listening time. They
come from Spotify's public oEmbed endpoint, one per second.

Keep personal data out of this repository.

## Performance of the import

    pnpm dev:benchmark-import --plays 130000

imports a synthetic history into a temporary database, and prints the time and
the peak memory. Use `NODE_OPTIONS=--max-old-space-size=200` to see that it
works with little memory.

## Genres of artists

The genres come from public databases with one request per second, so it takes
hours to collect them for a whole library. This copies them:

    pnpm dev:genres export --source <database> --file genres.jsonl.gz
    pnpm dev:genres import --target <database> --file genres.jsonl.gz
