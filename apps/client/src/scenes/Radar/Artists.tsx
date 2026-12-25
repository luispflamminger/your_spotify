import {
  PersonSearchOutlined,
  PushPin,
  PushPinOutlined,
  VolumeOff,
  VolumeOffOutlined,
} from "@mui/icons-material";
import { useState } from "react";

import {
  ArtistChoice,
  radarApi,
  WatchedArtist,
} from "../../services/apis/radar";
import {
  Button,
  EmptyState,
  EntityList,
  EntityRow,
  ErrorState,
  formatPlural,
  Segmented,
  SkeletonRows,
  TextField,
  usePolling,
  useQuery,
} from "../../ui";
import { NoArtists } from "./NoArtists";
import { RadarPage } from "./RadarPage";
import { useMessage } from "./useMessage";

import s from "./settings.module.css";

type View = "all" | ArtistChoice;
const PAGE_SIZE = 50;
const POLL_MS = 5000;

interface ChoiceButtonsProps {
  artist: WatchedArtist;
  onChoose: (choice: ArtistChoice | null) => void;
}

function ChoiceButtons({ artist, onChoose }: ChoiceButtonsProps) {
  const { choice, name } = artist;
  const toggle = (next: ArtistChoice) =>
    onChoose(choice === next ? null : next);
  return (
    <>
      <Button
        variant={choice === "pinned" ? "secondary" : "ghost"}
        size="sm"
        icon={choice === "pinned" ? <PushPin /> : <PushPinOutlined />}
        aria-pressed={choice === "pinned"}
        aria-label={`Always watch ${name}`}
        title="Always watch"
        onClick={() => toggle("pinned")}
      />
      <Button
        variant={choice === "muted" ? "secondary" : "ghost"}
        size="sm"
        icon={choice === "muted" ? <VolumeOff /> : <VolumeOffOutlined />}
        aria-pressed={choice === "muted"}
        aria-label={`Never watch ${name}`}
        title="Never watch"
        onClick={() => toggle("muted")}
      />
    </>
  );
}

export function Artists() {
  const { data, error, refetch, setData } = useQuery(
    "radar-artists",
    radarApi.artists,
  );
  usePolling(data?.artists.length === 0, refetch, POLL_MS);
  const [view, setView] = useState<View>("all");
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(PAGE_SIZE);
  const showMessage = useMessage();

  const choose = async (artist: WatchedArtist, next: ArtistChoice | null) => {
    const change = (choice: ArtistChoice | undefined) =>
      setData(({ artists, ...page }) => ({
        ...page,
        artists: artists.map((entry) =>
          entry.id === artist.id ? { ...entry, choice } : entry,
        ),
      }));
    change(next ?? undefined);
    try {
      await radarApi.chooseArtist(artist.id, next);
    } catch {
      change(artist.choice);
      showMessage("error", "Could not save your choice");
    }
  };

  if (!data) {
    return (
      <RadarPage>
        {error ? (
          <ErrorState what="your artists" onRetry={refetch} />
        ) : (
          <SkeletonRows count={8} />
        )}
      </RadarPage>
    );
  }

  if (data.artists.length === 0) {
    return (
      <RadarPage>
        <NoArtists choosing={data.choosingArtists} />
      </RadarPage>
    );
  }

  const text = search.trim().toLowerCase();
  const found = data.artists.filter(
    ({ name, choice }) =>
      (view === "all" || choice === view) && name.toLowerCase().includes(text),
  );
  const watched = data.artists.filter(({ choice }) => choice !== "muted");
  const highest = Math.max(...data.artists.map(({ score }) => score), 1);
  return (
    <RadarPage
      description={`Radar watches ${formatPlural(watched.length, "artist")}: the ones you play a lot, like, save or follow. Pin an artist to keep them, mute one to hear nothing of them.`}>
      <div className={s.artists}>
        <div className={s.artistfilters}>
          <TextField
            label="Search artists"
            hideLabel
            type="search"
            placeholder="Search artists"
            value={search}
            onChange={setSearch}
          />
          <Segmented<View>
            label="Which artists"
            value={view}
            onChange={setView}
            options={[
              { value: "all", label: "All" },
              { value: "pinned", label: "Pinned" },
              { value: "muted", label: "Muted" },
            ]}
          />
        </div>
        {found.length === 0 ? (
          <EmptyState icon={<PersonSearchOutlined />} title="No artists here">
            No artist fits your search and filter.
          </EmptyState>
        ) : (
          <EntityList>
            {found.slice(0, limit).map((artist) => (
              <EntityRow
                key={artist.id}
                name={artist.name}
                images={artist.images}
                round
                to={`/artist/${artist.id}`}
                detail={
                  artist.hasReleases
                    ? artist.reason
                    : `${artist.reason} · releases not found yet`
                }
                bar={artist.score / highest}
                trailing={
                  <ChoiceButtons
                    artist={artist}
                    onChoose={(choice) => choose(artist, choice)}
                  />
                }
              />
            ))}
          </EntityList>
        )}
        {found.length > limit && (
          <Button onClick={() => setLimit(limit + PAGE_SIZE)}>
            Show more artists
          </Button>
        )}
      </div>
    </RadarPage>
  );
}
