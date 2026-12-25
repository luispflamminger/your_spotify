import { insightsApi } from "../../services/apis/insights";
import {
  Dialog,
  EmptyState,
  ErrorState,
  formatListening,
  formatPlural,
  SkeletonRows,
  useQuery,
} from "../../ui";
import { formatClock, formatLongDay } from "./dates";
import { MakePlaylist } from "./MakePlaylist";
import { SongRows } from "./SongRows";

/** Everything that was played on one day. */
export function DayDialog({
  date,
  onClose,
}: {
  date: string | undefined;
  onClose: () => void;
}) {
  const { data, error, loading, refetch } = useQuery(date ?? null, () =>
    insightsApi.day(date!),
  );
  const day = data?.date === date ? data : undefined;
  return (
    <Dialog
      open={date !== undefined}
      onClose={onClose}
      title={date ? formatLongDay(date) : ""}
      description={
        day &&
        `${formatListening(day.ms)} of music, ${formatPlural(day.plays.length, "play")}`
      }
      width={560}
      actions={
        day &&
        day.plays.length > 0 && (
          <span onClickCapture={onClose}>
            <MakePlaylist
              songIds={[...new Set(day.plays.map((play) => play.songId))]}
            />
          </span>
        )
      }>
      {error && !loading ? (
        <ErrorState what="this day" onRetry={refetch} />
      ) : !day ? (
        <SkeletonRows />
      ) : day.plays.length === 0 ? (
        <EmptyState title="No music on this day" />
      ) : (
        <SongRows
          songs={day.songs}
          items={day.plays.map(({ songId, minute }, index) => ({
            songId,
            key: `${index}`,
            value: formatClock(minute),
          }))}
        />
      )}
    </Dialog>
  );
}
