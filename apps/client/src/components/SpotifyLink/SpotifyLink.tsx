import { OpenInNew, Search } from "@mui/icons-material";

import { Album, Artist, Track } from "../../services/types";
import { LinkButton } from "../../ui";

interface SpotifyLinkProps {
  type: "artist" | "album" | "track";
  item: Pick<Artist | Album | Track, "id" | "external_urls" | "provisional">;
}

/**
 * Opens an artist, album or song in Spotify. Artists and albums that are
 * known only by name have no page there, so the link of the server searches
 * for them. Songs always have their real ID.
 */
export default function SpotifyLink({ type, item }: SpotifyLinkProps) {
  const isSearch = item.provisional && type !== "track";
  return (
    <LinkButton
      to={
        item.external_urls?.spotify ??
        `https://open.spotify.com/${type}/${item.id}`
      }
      target="_blank"
      rel="noreferrer"
      icon={isSearch ? <Search /> : <OpenInNew />}>
      {isSearch ? "Search in Spotify" : "Open in Spotify"}
    </LinkButton>
  );
}
