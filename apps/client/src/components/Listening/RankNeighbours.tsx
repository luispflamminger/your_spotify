import { Rank } from "../../services/apis/api";
import {
  EntityList,
  EntityRow,
  formatCount,
  Section,
  SkeletonRows,
} from "../../ui";

interface RankNeighboursProps {
  id: string;
  rank: Rank | undefined;
  /** "artist", "album" or "song", also the first part of the page address. */
  kind: string;
}

/** The items just before and after this one in the ranking of all time. */
export function RankNeighbours({ id, rank, kind }: RankNeighboursProps) {
  return (
    <Section
      title="In your ranking"
      description={`The ${kind}s around it, by number of plays`}>
      {rank ? (
        <EntityList ordered>
          {rank.neighbours.map((item) => (
            <EntityRow
              key={item.id}
              rank={item.rank}
              name={item.name}
              images={item.images}
              round={kind === "artist"}
              to={item.id === id ? undefined : `/${kind}/${item.id}`}
              current={item.id === id}
              trailing={`${formatCount(item.count)}×`}
            />
          ))}
        </EntityList>
      ) : (
        <SkeletonRows count={5} />
      )}
    </Section>
  );
}
