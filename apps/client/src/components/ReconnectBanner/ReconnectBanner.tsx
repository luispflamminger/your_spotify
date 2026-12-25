import { ReactNode } from "react";

import { getSpotifyLogUrl } from "../../services/tools";
import { Button } from "../../ui";

import s from "./index.module.css";

/**
 * Asks the user to sign in to Spotify again, because a feature needs new
 * permissions. Show it if `needsReconnect` of `libraryApi.status` is true.
 */
export function ReconnectBanner({ children }: { children: ReactNode }) {
  return (
    <section className={s.root} aria-label="Reconnect Spotify">
      <div>
        <h2>Reconnect Spotify</h2>
        <p>{children}</p>
      </div>
      <Button
        variant="primary"
        onClick={() => window.location.assign(getSpotifyLogUrl())}>
        Reconnect
      </Button>
    </section>
  );
}
