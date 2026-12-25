import { useState } from "react";

import { Entities, PlacesReport, Trip } from "../../services/apis/insights";
import { countryInText, countryName } from "../../services/countries";
import {
  Artwork,
  Button,
  EmptyState,
  EntityList,
  EntityRow,
  formatListening,
  formatPlural,
  formatShare,
  Section,
} from "../../ui";
import { formatDays } from "./dates";
import { MakePlaylist } from "./MakePlaylist";
import { SongRows } from "./SongRows";
import { Finding, ReportView } from "./View";
import { WorldMap } from "./WorldMap";

import s from "./Places.module.css";

const COUNTRIES_SHOWN = 8;
const TRIPS_SHOWN = 8;
const COVERS = 4;

/** The others of a long trip are only counted. */
const TRIP_COUNTRIES = 4;

const listOf = new Intl.ListFormat("en");

function formatTrip({ countries }: Trip) {
  const names = countries.map(countryInText);
  return listOf.format(
    names.length > TRIP_COUNTRIES
      ? [
          ...names.slice(0, TRIP_COUNTRIES - 1),
          `${names.length - TRIP_COUNTRIES + 1} more countries`,
        ]
      : names,
  );
}

const artistNames = (ids: string[], artists: Entities["artists"]) =>
  ids.flatMap((id) => artists[id]?.name ?? []);

export default function Places() {
  return (
    <ReportView name="places">
      {({ report, artists, songs }) =>
        report.enough ? (
          <PlacesStory report={report} artists={artists} songs={songs} />
        ) : (
          <EmptyState title="No map yet">
            Only the extended streaming history says in which country you
            listened.{" "}
            {report.coverage > 0 &&
              `${formatShare(report.coverage)} of your plays have one. `}
            Import the history from Spotify to see your map and your trips.
          </EmptyState>
        )
      }
    </ReportView>
  );
}

function PlacesStory({
  report,
  artists,
  songs,
}: { report: PlacesReport } & Entities) {
  const { countries, trips, home } = report;
  const abroad = countries.filter(({ code }) => code !== home);
  const [selected, setSelected] = useState(
    () => (abroad[0] ?? countries[0]!).code,
  );
  const [all, setAll] = useState(false);
  const [allTrips, setAllTrips] = useState(false);
  const country = countries.find(({ code }) => code === selected)!;
  const longest = trips.reduce<Trip | undefined>(
    (best, trip) => (best && best.days >= trip.days ? best : trip),
    undefined,
  );
  const max = Math.max(...abroad.map(({ days }) => days), 1);

  return (
    <>
      <div>
        <Finding>
          {!home ? (
            <>
              You have played music in <em>{countries.length} countries</em>,
              and moved on too often for one of them to be your home.
            </>
          ) : longest ? (
            <>
              You have played music in {countries.length} countries. The longest
              trip, {formatPlural(longest.days, "day")} in {formatTrip(longest)}
              , sounds like{" "}
              <em>{artistNames(longest.artistIds, artists)[0]}</em>.
            </>
          ) : (
            <>
              {abroad.length > 0 ? "Almost all" : "All"} your music plays at
              home, in <em>{countryInText(home)}</em>.
            </>
          )}
        </Finding>
        <WorldMap
          countries={countries}
          home={home}
          selected={selected}
          onSelect={setSelected}
          nameOf={countryName}
        />
        {report.coverage < 0.98 && (
          <p className={s.note}>
            The country is known for {formatShare(report.coverage)} of your
            plays.
          </p>
        )}
      </div>

      {countries.length > 1 && (
        <div className={s.countries}>
          <Section title={home ? "Away from home" : "Countries"}>
            <ol className={s.list}>
              {(all ? abroad : abroad.slice(0, COUNTRIES_SHOWN)).map(
                (entry) => (
                  <li key={entry.code}>
                    <button
                      type="button"
                      aria-pressed={entry.code === selected}
                      onClick={() => setSelected(entry.code)}>
                      <span
                        className={s.bar}
                        style={{ transform: `scaleX(${entry.days / max})` }}
                        aria-hidden
                      />
                      <strong>{countryName(entry.code)}</strong>
                      <span>{formatListening(entry.ms)}</span>
                      <span>{formatPlural(entry.days, "day")}</span>
                    </button>
                  </li>
                ),
              )}
            </ol>
            {abroad.length > COUNTRIES_SHOWN && (
              <Button variant="ghost" size="sm" onClick={() => setAll(!all)}>
                {all ? "Show fewer" : `Show all ${abroad.length}`}
              </Button>
            )}
          </Section>
          <Section
            title={`The sound of ${countryInText(selected)}`}
            description={`Played there much more than elsewhere. ${formatPlural(country.days, "day")} with music between ${formatDays(country.firstDay, country.lastDay)}.`}
            actions={<MakePlaylist songIds={country.songIds} />}>
            <div className={s.sound}>
              <EntityList>
                {country.artistIds.map((id) => {
                  const artist = artists[id];
                  return (
                    artist && (
                      <EntityRow
                        key={id}
                        name={artist.name}
                        images={artist.images}
                        round
                        to={`/artist/${id}`}
                      />
                    )
                  );
                })}
              </EntityList>
              <SongRows
                songs={songs}
                items={country.songIds
                  .slice(0, 5)
                  .map((songId) => ({ songId }))}
              />
            </div>
          </Section>
        </div>
      )}

      {trips.length > 0 && (
        <Section
          title="Trips and their soundtracks"
          description="Days in a row away from the country where you listened most in the years around it.">
          <ol className={s.trips}>
            {(allTrips ? trips : trips.slice(0, TRIPS_SHOWN)).map(
              (trip, index, shown) => {
                const year = trip.from.slice(0, 4);
                const covers = trip.songIds
                  .flatMap((id) => songs[id] ?? [])
                  .slice(0, COVERS);
                return (
                  <li key={trip.from}>
                    <span className={s.year}>
                      {shown[index - 1]?.from.slice(0, 4) !== year && year}
                    </span>
                    <div className={s.trip}>
                      <div>
                        <h3>{formatTrip(trip)}</h3>
                        <p>
                          {formatDays(trip.from, trip.to)} ·{" "}
                          {formatPlural(trip.days, "day")} ·{" "}
                          {formatListening(trip.ms)}
                        </p>
                        <p>
                          {artistNames(trip.artistIds, artists)
                            .slice(0, 3)
                            .join(", ")}
                        </p>
                      </div>
                      <div className={s.covers} aria-hidden>
                        {covers.map((song) => (
                          <Artwork
                            key={song.id}
                            images={song.images}
                            name={song.name}
                            size={52}
                          />
                        ))}
                      </div>
                      <MakePlaylist songIds={trip.songIds} />
                    </div>
                  </li>
                );
              },
            )}
          </ol>
          {trips.length > TRIPS_SHOWN && (
            <Button onClick={() => setAllTrips(!allTrips)}>
              {allTrips ? "Show fewer" : `Show all ${trips.length} trips`}
            </Button>
          )}
        </Section>
      )}
    </>
  );
}
