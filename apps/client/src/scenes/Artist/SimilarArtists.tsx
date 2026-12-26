import { api } from "../../services/apis/api";
import { SimilarArtist } from "../../services/apis/genres";
import { Cover, CoverGrid, Section, useQuery } from "../../ui";

const COUNT = 6;

/** Artists of the listening history who sound alike. */
export function SimilarArtists({ artists }: { artists: SimilarArtist[] }) {
  const ids = artists.flatMap(({ artistId }) => artistId ?? []).slice(0, COUNT);
  const { data } = useQuery(ids.length > 0 ? ids.join() : null, () =>
    api.getArtists(ids),
  );
  if (!data || data.length === 0) {
    return null;
  }
  return (
    <Section title="You also listen to" description="Artists who sound alike">
      <CoverGrid>
        {ids
          .flatMap((id) => data.find((artist) => artist.id === id) ?? [])
          .map((artist) => (
            <Cover
              key={artist.id}
              round
              images={artist.images}
              name={artist.name}
              to={`/artist/${artist.id}`}
            />
          ))}
      </CoverGrid>
    </Section>
  );
}
