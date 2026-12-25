# Design guide

The app is a personal music magazine: warm ink on paper, large confident
numbers, artwork as the only decoration. `scenes/Home` is the reference page.

## Principles

- **The data is the design.** One strong statement per screen (a number, a
  name, a cover), then the details. Do not decorate with icons, gradients or
  boxes that carry no information.
- **Artwork gives the colour.** `<Page artwork={url}>` lights the top of a page
  with the colours of a cover. The accent colour is for the one most important
  action or the highlighted mark in a chart.
- **Few boxes.** Use `Section` for parts of a page. Use `Card` only for things
  that stand on their own, next to other such things. Never a card in a card.
- **Words help.** Say what a number means: "Twice as much as in the month
  before", not "+100 %". Write short, plain English in sentence case. No
  exclamation marks, no emoji, no jokes in error messages.
- Use names of this app (Recap, Radar, Insights). Do not use the names, the
  green or the look of Spotify's own features.

## Building blocks

Import from `src/ui`:

| Need | Component |
| --- | --- |
| Page with title, actions, sticky toolbar | `Page` |
| The main number of a page, with facts and a chart | `Hero` |
| Part of a page | `Section` |
| Box, grid of boxes | `Card`, `CardGrid` |
| Number with label | `Stat`, `CountUp` |
| Share of a whole | `Meter` |
| Song, artist, album, playlist in a list | `EntityList`, `EntityRow` |
| Cover or picture, with a fallback | `Artwork` |
| Covers next to each other | `CoverGrid`, `Cover` |
| Actions | `Button`, `LinkButton`, `AnchorButton` for other sites (primary: at most one per screen) |
| Less common actions of one thing | `Menu` |
| Choices | `Segmented` (2-5 views), `TabLinks` (pages), `Chip` (filters), `Switch`, `Range` |
| Form fields, progress | `TextField`, `Select`, `Progress` |
| Popup | `Dialog` |
| Charts | `Bars`, `StackedBars`, `Line`, `HeatGrid`, `Sparkline`; `Tip` for the tooltip of a new kind |
| Loading, empty, failed | `Skeleton`, `SkeletonRows`, `EmptyState`, `ErrorState` |
| Data from the server | `useQuery`; `usePages` with `LoadMore` for endless lists |
| Numbers and dates as text | `format.ts` |
| Entrance on scroll | `Reveal` |

If something is missing, extend the kit; do not make a second version. There is
no chart library: the kit draws the few forms that the app needs.

Parts that know the app are in `src/components`:

| Need | Component |
| --- | --- |
| Time range of the app | `IntervalSelector/PageInterval` |
| Song in a list, with play, playlist and Spotify in its menu | `SongRow`, `SongMenu` |
| Choose several songs, then act on them | `useSelection`, `SelectButton`, `SelectionBar` |
| Add songs to a playlist | dispatch `setPlaylistContext`; the dialog is in `App` |
| Frame of the artist, album and song pages | `EntityPage` |
| First and last play, history, habits, neighbours in the ranking | `Listening` |
| Full-screen message without navigation | `ScreenMessage` |

`useIsGuest` tells whether to hide what a guest may not do.

## Style

- Use the tokens of `ui/tokens.css` for all colours, sizes, radii and times.
  No literal colours in components, except colours taken from artwork.
- Type: `--font-display` for titles and large numbers, `--font` for the rest.
  Changing numbers use tabular figures.
- The texts are English, but dates, clocks, numbers and the first day of the
  week follow the browser (`services/locale.ts`). A name that stands alone
  gets `dir={directionOf(name)}` (`services/bidi.ts`) for Arabic and Hebrew.
- Charts: `--accent` for one series, `--series-1` to `--series-8` in this order
  for categories (first three only for points on a map or scatter plot),
  `--heat-0` to `--heat-4` for intensity. A category keeps its colour when a
  filter changes. More than eight categories become "Other". Two or more
  series need a legend. Text never has the colour of a series. Never two y
  axes in one chart.
- Each chart has a tooltip that also works with touch, and the same data for
  screen readers.
- Motion explains a change or an entrance: `transform` and `opacity`, below
  400 ms, `--ease-out`. Respect `prefers-reduced-motion`.

## Each page

- works from 360 px width without horizontal scrolling; touch targets are at
  least 44 px high; nothing depends on hover only
- has a loading state with the shape of the content, an empty state that says
  what to do, and an error state with "Try again"
- works with the keyboard and in dark and light mode
- has a link in `components/Layout/navigation.tsx` and a route in `routes.tsx`,
  loaded with `lazy`, so that the first visit stays small. Large libraries
  (the date picker, `motion`) belong only into such pages or dialogs
- is in the list of `apps/e2e/smoke.mjs`, which opens every page in both colour
  schemes and widths, and fails on errors and horizontal scrolling

## Look at it

```sh
pnpm --filter @your_spotify/server build && pnpm --filter @your_spotify/client build
node apps/dev/preview.mjs --db <database> --user <user id> --port 4300
```

The preview runs the server and the client on one port, signs you in as the
given user, and never contacts Spotify. Take screenshots at 1440 px and 390 px
in both colour schemes, and read them critically before you finish.

```sh
pnpm --filter @your_spotify/client test
pnpm --filter @your_spotify/e2e smoke
```
