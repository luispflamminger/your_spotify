import { EventOutlined } from "@mui/icons-material";
import { useState } from "react";

import { StepProgress } from "../../components/JobProgress";
import {
  Concert,
  ConcertsPage,
  EventMark,
  radarApi,
} from "../../services/apis/radar";
import {
  Chip,
  EmptyState,
  ErrorState,
  formatPlural,
  LinkButton,
  Section,
  SkeletonRows,
  usePolling,
  useQuery,
} from "../../ui";
import { formatCountdown } from "./dates";
import { NoArtists } from "./NoArtists";
import { RadarPage } from "./RadarPage";
import { Sources } from "./Sources";
import { Timeline } from "./Timeline";
import { useMessage } from "./useMessage";

import s from "./concerts.module.css";

type Filter = "all" | "going" | "interested" | "festivals" | "hidden";

const FILTERS: Record<Filter, { label: string; has: (c: Concert) => boolean }> =
  {
    all: { label: "All", has: ({ mark }) => mark !== "hidden" },
    going: { label: "Going", has: ({ mark }) => mark === "going" },
    interested: {
      label: "Interested",
      has: ({ mark }) => mark === "interested",
    },
    festivals: {
      label: "Festivals",
      has: ({ festival, mark }) => festival && mark !== "hidden",
    },
    hidden: { label: "Hidden", has: ({ mark }) => mark === "hidden" },
  };

const POLL_MS = 5000;

const withMark = (
  concerts: Concert[],
  id: string,
  mark: EventMark | undefined,
) => concerts.map((entry) => (entry.id === id ? { ...entry, mark } : entry));

function describe({ concerts, place }: ConcertsPage) {
  const shown = concerts.filter(FILTERS.all.has);
  const next = shown.find(({ status }) => status === "scheduled");
  if (!next) {
    return `Concerts of your artists near ${place.city}.`;
  }
  return `${formatPlural(shown.length, "concert")} of your artists near ${place.city}. Next: ${next.reasons[0]?.artist ?? next.title}, ${formatCountdown(next.day)}.`;
}

function NoConcerts({ page, read }: { page: ConcertsPage; read: number }) {
  const { place, sources } = page;
  return read < sources.length ? (
    <EmptyState
      icon={<EventOutlined />}
      title={`Looking for concerts near ${place.city}`}
      action={
        <StepProgress
          label={`${read} of ${formatPlural(sources.length, "source")} read`}
          value={read / sources.length}
          detail="usually a minute or two"
        />
      }>
      Radar reads the calendars of several sources and looks for your artists in
      them. Concerts appear here by themselves. Later, it looks once a day.
    </EmptyState>
  ) : (
    <EmptyState
      icon={<EventOutlined />}
      title={`No concerts found near ${place.city}`}
      action={
        <LinkButton to="/radar/settings">Change place or distance</LinkButton>
      }>
      Radar looks for the artists that you play most, once a day. The sources
      below do not list all concerts.
    </EmptyState>
  );
}

export function Concerts() {
  const { data, error, refetch, setData } = useQuery(
    "radar-concerts",
    radarApi.concerts,
  );
  const read =
    data?.sources.filter(
      ({ checkedAt, failingSince }) => checkedAt || failingSince,
    ).length ?? 0;
  usePolling(
    data !== undefined && (read < data.sources.length || data.choosingArtists),
    refetch,
    POLL_MS,
  );
  const [chosen, setChosen] = useState<Filter>("all");
  const showMessage = useMessage();

  const mark = async (concert: Concert, next: EventMark | null) => {
    const change = (value: EventMark | undefined) =>
      setData((page) => ({
        ...page,
        concerts: withMark(page.concerts, concert.id, value),
        suggestions: withMark(page.suggestions, concert.id, value),
      }));
    change(next ?? undefined);
    try {
      await radarApi.markConcert(concert.id, next);
    } catch {
      change(concert.mark);
      showMessage("error", "Could not save your choice");
    }
  };

  if (!data) {
    return (
      <RadarPage>
        {error ? (
          <ErrorState what="the concerts" onRetry={refetch} />
        ) : (
          <SkeletonRows count={6} />
        )}
      </RadarPage>
    );
  }

  const everything = [...data.concerts, ...data.suggestions];
  const filters = (Object.keys(FILTERS) as Filter[]).filter(
    (name) => name === "all" || everything.some(FILTERS[name].has),
  );
  // The last concert of a filter can go away, for example "Hidden".
  const filter = filters.includes(chosen) ? chosen : "all";
  const own = data.concerts.filter(FILTERS[filter].has);
  const suggestions = data.suggestions.filter(FILTERS[filter].has);

  return (
    <RadarPage
      description={describe(data)}
      artwork={data.concerts.find(FILTERS.all.has)?.images[0]?.url}>
      <div className={s.lists}>
        {filters.length > 1 && (
          <div className={s.filters}>
            {filters.map((name) => (
              <Chip
                key={name}
                selected={name === filter}
                onClick={() => setChosen(name)}>
                {FILTERS[name].label}
              </Chip>
            ))}
          </div>
        )}
        {own.length > 0 && <Timeline concerts={own} onMark={mark} />}
        {own.length === 0 && filter === "all" && data.choosingArtists && (
          <NoArtists choosing />
        )}
        {own.length === 0 && filter === "all" && !data.choosingArtists && (
          <NoConcerts page={data} read={read} />
        )}
      </div>
      {suggestions.length > 0 && (
        <Section
          title="Might interest you"
          description="Not by your artists, but close to them. Each concert says why it is here.">
          <Timeline concerts={suggestions} onMark={mark} />
        </Section>
      )}
      <Sources sources={data.sources} city={data.place.city} />
    </RadarPage>
  );
}
