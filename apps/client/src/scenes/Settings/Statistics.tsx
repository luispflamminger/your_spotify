import { Search, VisibilityOutlined } from "@mui/icons-material";
import { useEffect, useState } from "react";
import { useSelector } from "react-redux";

import { HideArtistDialog } from "../../components/HideArtistDialog";
import { api } from "../../services/apis/api";
import {
  changeDateFormat,
  changeStatUnit,
  changeTimezone,
} from "../../services/redux/modules/settings/thunk";
import {
  selectBlacklistedArtists,
  selectDateFormat,
  selectStatMeasurement,
  selectTimezone,
} from "../../services/redux/modules/user/selector";
import { useAppDispatch } from "../../services/redux/tools";
import { Artist } from "../../services/types";
import {
  Button,
  EntityList,
  EntityRow,
  Section,
  Segmented,
  Select,
  TextField,
  useQuery,
} from "../../ui";
import { dateFormats } from "./dateFormats";
import { SettingList, SettingRow } from "./SettingRow";

import s from "./index.module.css";

const SERVER_TIMEZONE = "follow";
const MIN_LENGTH = 2;
const SEARCH_DELAY_MS = 200;
const MAX_RESULTS = 5;

export function StatisticsSettings() {
  const dispatch = useAppDispatch();
  const metric = useSelector(selectStatMeasurement);
  const timezone = useSelector(selectTimezone);
  const dateFormat = useSelector(selectDateFormat);
  // A stored name can be missing in the list of this browser.
  const timezones = [
    ...new Set([
      ...Intl.supportedValuesOf("timeZone"),
      "UTC",
      ...(timezone === SERVER_TIMEZONE ? [] : [timezone]),
    ]),
  ].sort();

  return (
    <>
      <Section title="Numbers and dates">
        <SettingList>
          <SettingRow
            label="Rank by"
            description="What decides the order of your top songs, artists and albums">
            <Segmented
              label="Rank by"
              value={metric}
              onChange={(value) => dispatch(changeStatUnit(value))}
              options={[
                { value: "number", label: "Plays" },
                { value: "duration", label: "Time" },
              ]}
            />
          </SettingRow>
          <SettingRow
            label="Time zone"
            description="Decides to which day and hour a play belongs">
            <Select
              label="Time zone"
              value={timezone}
              onChange={({ target }) =>
                dispatch(
                  changeTimezone(
                    target.value === SERVER_TIMEZONE ? null : target.value,
                  ),
                )
              }>
              <option value={SERVER_TIMEZONE}>Like the server</option>
              {timezones.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </Select>
          </SettingRow>
          <SettingRow
            label="Date format"
            description="How dates, months and times are written">
            <Select
              label="Date format"
              value={dateFormat}
              onChange={({ target }) =>
                dispatch(changeDateFormat(target.value))
              }>
              <option value="default">Like the browser</option>
              {dateFormats.map(({ code, name }) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
            </Select>
          </SettingRow>
        </SettingList>
      </Section>
      <HiddenArtists />
    </>
  );
}

/** Called "blacklist" in the API. */
function HiddenArtists() {
  const ids = useSelector(selectBlacklistedArtists);
  const [asked, setAsked] = useState<Artist>();
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const hidden = useQuery(ids.length > 0 ? ids.join() : null, () =>
    api.getArtists(ids),
  );
  const found = useQuery(query.length >= MIN_LENGTH ? query : null, () =>
    api.search(query),
  );

  useEffect(() => {
    const timer = setTimeout(() => setQuery(text.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [text]);

  const results =
    query.length >= MIN_LENGTH
      ? (found.data?.artists ?? [])
          .filter((artist) => !ids.includes(artist.id))
          .slice(0, MAX_RESULTS)
      : [];

  return (
    <Section
      title="Hidden artists"
      description="Their songs do not count in any statistics, and do not appear in your history. For example, music that only helps you to sleep.">
      <div className={s.hidden}>
        <TextField
          label="Hide an artist"
          type="search"
          icon={<Search />}
          placeholder="Name of the artist"
          value={text}
          onChange={setText}
        />
        <div className={s.results} aria-live="polite">
          <EntityList>
            {results.map((artist) => (
              <EntityRow
                key={artist.id}
                name={artist.name}
                images={artist.images}
                round
                trailing={
                  <Button size="sm" onClick={() => setAsked(artist)}>
                    Hide
                  </Button>
                }
              />
            ))}
          </EntityList>
          {found.data && query.length >= MIN_LENGTH && results.length === 0 && (
            <p className={s.note}>No artist of your history has this name.</p>
          )}
        </div>
        {ids.length === 0 ? (
          <p className={s.note}>You have not hidden any artist.</p>
        ) : (
          <EntityList>
            {hidden.data
              ?.filter((artist) => ids.includes(artist.id))
              .map((artist) => (
                <EntityRow
                  key={artist.id}
                  name={artist.name}
                  images={artist.images}
                  round
                  to={`/artist/${artist.id}`}
                  trailing={
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={<VisibilityOutlined />}
                      onClick={() => setAsked(artist)}>
                      Show again
                    </Button>
                  }
                />
              ))}
          </EntityList>
        )}
      </div>
      <HideArtistDialog
        artist={asked}
        onClose={() => {
          setAsked(undefined);
          setText("");
        }}
      />
    </Section>
  );
}
