import { useSelector } from "react-redux";

import { selectConnection } from "../../services/redux/modules/user/selector";
import { describeEnd, formatDay } from "./connectionText";
import { SignInBanner } from "./ReconnectBanner";

import s from "./index.module.css";

/** On all pages, from two weeks before Spotify ends the connection. */
export function ConnectionBanner() {
  const connection = useSelector(selectConnection);
  if (!connection || connection.state === "ok") {
    return null;
  }
  const { state, lostAt } = connection;
  return (
    <div className={s.everywhere}>
      {state === "lost" ? (
        <SignInBanner title="The connection to Spotify has ended">
          {lostAt
            ? `New plays are not recorded since ${formatDay(lostAt)}.`
            : "New plays are not recorded."}{" "}
          Spotify remembers only your last 50 plays, so connect again soon.
        </SignInBanner>
      ) : (
        <SignInBanner title="Your Spotify connection ends soon">
          {describeEnd(connection)} Connect again before that, and no play gets
          lost.
        </SignInBanner>
      )}
    </div>
  );
}
