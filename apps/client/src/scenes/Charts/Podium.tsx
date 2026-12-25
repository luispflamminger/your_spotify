import { PlayArrow } from "@mui/icons-material";
import clsx from "clsx";
import { Link } from "react-router-dom";

import { SongMenu } from "../../components/SongRow";
import { Metric } from "../../services/apis/api";
import { useIsGuest } from "../../services/hooks/hooks";
import { playTrack } from "../../services/redux/modules/user/thunk";
import { useAppDispatch } from "../../services/redux/tools";
import { Artwork, Button, formatPlural, Reveal } from "../../ui";
import { ChartEntry, ItemDetail, Values } from "./ChartRow";
import { ChartKind, PAGES } from "./items";

import s from "./index.module.css";

interface PodiumProps {
  kind: ChartKind;
  metric: Metric;
  /** Up to three. */
  entries: ChartEntry[];
}

function changeText(change: ChartEntry["change"]) {
  if (change === undefined) {
    return undefined;
  }
  if (change === "new") {
    return "New since the period before";
  }
  if (change === 0) {
    return "Same place as before";
  }
  const places = Math.abs(change);
  return `${places > 99 ? "More than 99 places" : formatPlural(places, "place")} ${change > 0 ? "up" : "down"}`;
}

/** The first three, the winner largest. */
export function Podium({ kind, metric, entries }: PodiumProps) {
  const dispatch = useAppDispatch();
  const isGuest = useIsGuest();
  return (
    <ol className={s.podium}>
      {entries.map(({ item, rank, change }) => (
        <li key={item.id} className={clsx({ [s.winner!]: rank === 1 })}>
          <Reveal delay={rank * 0.05}>
            <Link
              to={`/${PAGES[kind]}/${item.id}`}
              className={s.cover}
              // The name below is the same link.
              tabIndex={-1}
              aria-hidden>
              <Artwork
                images={item.images}
                name={item.name}
                size="fill"
                round={kind === "artists"}
                eager
              />
            </Link>
            <div className={s.place}>
              <span className={s.number}>{rank}</span>
              <div>
                <Link to={`/${PAGES[kind]}/${item.id}`} className={s.name}>
                  {item.name}
                </Link>
                <div className={s.detail}>
                  <ItemDetail kind={kind} item={item} />
                </div>
                <Values item={item} metric={metric} />
                {change !== undefined && (
                  <small className={s.change}>{changeText(change)}</small>
                )}
                {kind === "songs" && (
                  <div className={s.songactions}>
                    {!isGuest && !item.id.startsWith("local-") && (
                      <Button
                        size="sm"
                        icon={<PlayArrow />}
                        aria-label={`Play ${item.name}`}
                        onClick={() => dispatch(playTrack(item.id))}
                      />
                    )}
                    <SongMenu song={item} artist={item.artist?.name} />
                  </div>
                )}
              </div>
            </div>
          </Reveal>
        </li>
      ))}
    </ol>
  );
}
