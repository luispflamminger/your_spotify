import { useState } from "react";

import {
  Concert,
  ConcertSource,
  ConcertsPage,
  EventMark,
  radarApi,
} from "../../services/apis/radar";
import {
  Chip,
  ErrorState,
  formatPlural,
  formatRelative,
  Section,
  SkeletonRows,
  useQuery,
} from "../../ui";
import { formatCountdown } from "./dates";
import { JamBaseCredit } from "./JamBaseCredit";
import { NoConcerts } from "./NoConcerts";
import { RadarPage } from "./RadarPage";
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

const withMark = (
  concerts: Concert[],
  id: string,
  mark: EventMark | undefined,
) => concerts.map((entry) => (entry.id === id ? { ...entry, mark } : entry));

function describe({ concerts, place }: ConcertsPage) {
  if (!place) {
    return undefined;
  }
  const shown = concerts.filter(FILTERS.all.has);
  const next = shown.find(({ status }) => status === "scheduled");
  if (!next) {
    return `Concerts of your artists near ${place.city}.`;
  }
  return `${formatPlural(shown.length, "concert")} of your artists near ${place.city}. Next: ${next.reasons[0]?.artist ?? next.title}, ${formatCountdown(next.day)}.`;
}

/** Only when something is wrong. */
function SourceState({ source }: { source: ConcertSource }) {
  const { failingSince, limitReached, checkedAt } = source;
  if (!failingSince && !limitReached) {
    return null;
  }
  const problem = limitReached
    ? "The free searches of this month are used up."
    : "JamBase does not answer at the moment.";
  return (
    <p className={s.state}>
      {problem}
      {checkedAt && ` These concerts are from ${formatRelative(checkedAt)}.`}
    </p>
  );
}

export function Concerts() {
  const { data, error, refetch, setData } = useQuery(
    "radar-concerts",
    radarApi.concerts,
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

  const country = data.place?.country;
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
        {own.length > 0 && (
          <Timeline concerts={own} country={country} onMark={mark} />
        )}
        {own.length === 0 && filter === "all" && (
          <NoConcerts page={data} refetch={refetch} />
        )}
      </div>
      {suggestions.length > 0 && (
        <Section
          title="Might interest you"
          description="Artists that you play now and then, or that are close to your favourites.">
          <Timeline concerts={suggestions} country={country} onMark={mark} />
        </Section>
      )}
      <div>
        <SourceState source={data.source} />
        {everything.length > 0 && <JamBaseCredit />}
      </div>
    </RadarPage>
  );
}
