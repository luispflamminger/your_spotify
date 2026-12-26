import { ReactNode } from "react";
import { useSelector } from "react-redux";

import { selectConnection } from "../../services/redux/modules/user/selector";
import { getSpotifyLogUrl } from "../../services/tools";
import { Button } from "../../ui";

import s from "./index.module.css";

/** Leads to the sign-in of Spotify, which comes back to the app at once. */
export function SignInBanner({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className={s.root} aria-label={title}>
      <div>
        <h2>{title}</h2>
        <p>{children}</p>
      </div>
      <Button
        variant="primary"
        onClick={() => window.location.assign(getSpotifyLogUrl())}>
        Connect again
      </Button>
    </section>
  );
}

/**
 * Asks the user to sign in to Spotify again, because a feature needs new
 * permissions. Show it if `needsReconnect` of `libraryApi.status` is true.
 */
export function ReconnectBanner({ children }: { children: ReactNode }) {
  const connection = useSelector(selectConnection);
  // The banner of all pages asks for the same already.
  return connection?.state === "lost" ? null : (
    <SignInBanner title="Reconnect Spotify">{children}</SignInBanner>
  );
}
