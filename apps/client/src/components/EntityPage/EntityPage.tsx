import { OpenInNew, Search } from "@mui/icons-material";
import { ReactNode } from "react";

import { Listening, Rank } from "../../services/apis/api";
import { isLocal, spotifyLinkLabel } from "../../services/spotify";
import { SpotifyImage } from "../../services/types";
import {
  AnchorButton,
  Artwork,
  EmptyState,
  ErrorState,
  LinkButton,
  Page,
  Skeleton,
  SkeletonRows,
  useQuery,
} from "../../ui";
import {
  Habits,
  ListeningFacts,
  RankNeighbours,
  RecentPlays,
} from "../Listening";

import s from "./index.module.css";

interface EntityPageProps<T extends Listening> {
  kind: "artist" | "album" | "song";
  id: string;
  load: () => Promise<{ data: T | { code: "NEVER_LISTENED" } }>;
  loadRank: () => Promise<{ data: Rank }>;
  /** What the header shows, and where Spotify has the item. */
  describe: (stats: T) => {
    name: string;
    images: SpotifyImage[] | undefined;
    description: ReactNode;
    spotifyUrl: string;
    actions?: ReactNode;
  };
  /** The parts between the main facts and the habits. */
  children: (stats: T) => ReactNode;
}

/** The common frame of the pages of one artist, album or song. */
export function EntityPage<T extends Listening>({
  kind,
  id,
  load,
  loadRank,
  describe,
  children,
}: EntityPageProps<T>) {
  const { data, error, refetch } = useQuery(`${kind}-${id}`, load);
  const rank = useQuery(`${kind}-rank-${id}`, loadRank);

  if (error) {
    return <ErrorState what={`this ${kind}`} onRetry={refetch} />;
  }
  if (!data) {
    return <EntitySkeleton />;
  }
  if ("code" in data) {
    return (
      <EmptyState
        title={`You have never played this ${kind}`}
        action={<LinkButton to="/">Go to your home page</LinkButton>}>
        Its statistics appear here after the first play.
      </EmptyState>
    );
  }

  const { name, images, description, spotifyUrl, actions } = describe(data);
  return (
    <Page
      title={name}
      description={description}
      artwork={images?.[0]?.url}
      lead={
        <Artwork
          images={images}
          name={name}
          size="fill"
          round={kind === "artist"}
          eager
        />
      }
      actions={
        <>
          <AnchorButton
            icon={isLocal(id) ? <Search /> : <OpenInNew />}
            href={spotifyUrl}
            target="_blank"
            rel="noreferrer">
            {spotifyLinkLabel(id)}
          </AnchorButton>
          {actions}
        </>
      }>
      <ListeningFacts
        listening={data}
        rank={rank.data}
        kind={`${kind}s`}
        isSong={kind === "song"}
      />
      {children(data)}
      <div className={s.columns}>
        <Habits listening={data} />
        {!rank.error && <RankNeighbours id={id} rank={rank.data} kind={kind} />}
      </div>
      <RecentPlays listening={data} isSong={kind === "song"} />
    </Page>
  );
}

function EntitySkeleton() {
  return (
    <div className={s.skeleton} role="status" aria-label="Loading">
      <div>
        <Skeleton width={180} height={180} />
        <Skeleton width="min(420px, 50%)" height={56} />
      </div>
      <Skeleton height={260} />
      <SkeletonRows count={6} />
    </div>
  );
}
