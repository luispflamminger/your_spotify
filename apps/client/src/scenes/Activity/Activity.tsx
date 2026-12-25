import clsx from "clsx";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { activityApi, ActivityItem } from "../../services/apis/activity";
import { DateFormatter } from "../../services/date";
import {
  Artwork,
  Button,
  EmptyState,
  ErrorState,
  Page,
  Section,
  SkeletonRows,
  useQuery,
} from "../../ui";
import { formatDay } from "./dates";

import s from "./Activity.module.css";

const PAGE_LENGTH = 30;

const groupByDay = (items: ActivityItem[]) =>
  Map.groupBy(items, (item) => formatDay(item.createdAt));

/** What the app did for the user, newest first, with undo. */
export default function Activity() {
  const { data, error, refetch, setData } = useQuery("activity", () =>
    activityApi.list({ limit: PAGE_LENGTH }),
  );
  const [atEnd, setAtEnd] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [failed, setFailed] = useState(false);
  const loaded = data !== undefined;

  // Entries that are new now keep their mark until the next visit.
  useEffect(() => {
    if (loaded) {
      activityApi.markRead().catch(console.error);
    }
  }, [loaded]);

  async function loadMore(before: string) {
    setLoadingMore(true);
    setFailed(false);
    try {
      const { data: page } = await activityApi.list({
        limit: PAGE_LENGTH,
        before,
      });
      setAtEnd(page.items.length < PAGE_LENGTH);
      setData((previous) => ({
        ...previous,
        items: [...previous.items, ...page.items],
      }));
    } catch {
      setFailed(true);
    }
    setLoadingMore(false);
  }

  const onUndone = (id: string) =>
    setData((previous) => ({
      ...previous,
      items: previous.items.map((item) =>
        item._id === id
          ? { ...item, canUndo: false, undoneAt: new Date().toISOString() }
          : item,
      ),
    }));

  return (
    <Page
      title="Activity"
      description="What the app changed or found for you. You can undo changes to your Spotify library here.">
      {!data ? (
        error ? (
          <ErrorState what="your activity" onRetry={refetch} />
        ) : (
          <SkeletonRows count={6} />
        )
      ) : data.items.length === 0 ? (
        <EmptyState title="Nothing happened yet">
          When you accept a suggestion or turn on an automatic rule in your{" "}
          <Link to="/library/care">library</Link>, the changes appear here.
        </EmptyState>
      ) : (
        <div className={s.days}>
          {[...groupByDay(data.items)].map(([day, items]) => (
            <Section key={day} title={day}>
              <ul className={s.list}>
                {items.map((item) => (
                  <Entry
                    key={item._id}
                    item={item}
                    onUndone={() => onUndone(item._id)}
                  />
                ))}
              </ul>
            </Section>
          ))}
          {data.items.length >= PAGE_LENGTH && !atEnd && (
            <Button
              className={s.more}
              busy={loadingMore}
              onClick={() => void loadMore(data.items.at(-1)!.createdAt)}>
              {failed ? "Could not load more. Try again" : "Show older"}
            </Button>
          )}
        </div>
      )}
    </Page>
  );
}

function Entry({
  item,
  onUndone,
}: {
  item: ActivityItem;
  onUndone: () => void;
}) {
  const { title, detail, image, link, createdAt, readAt, undoneAt, canUndo } =
    item;
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function undo() {
    setBusy(true);
    setFailed(false);
    try {
      await activityApi.undo(item._id);
      onUndone();
    } catch {
      setFailed(true);
    }
    setBusy(false);
  }

  return (
    <li className={clsx(s.entry, { [s.undone!]: undoneAt })}>
      <Artwork images={image} name={title} size={56} />
      <div className={s.texts}>
        <span className={s.title}>
          {link ? <Link to={link}>{title}</Link> : title}
          {!readAt && <span className={s.new}>New</span>}
        </span>
        {detail && <span className={s.detail}>{detail}</span>}
        {failed && (
          <span className={s.error} role="alert">
            Spotify did not take back all of it. Try again in a few minutes.
          </span>
        )}
      </div>
      <time dateTime={createdAt}>
        {DateFormatter.toTime(new Date(createdAt))}
      </time>
      {canUndo ? (
        <Button
          size="sm"
          busy={busy}
          aria-label={`Undo: ${title}`}
          onClick={() => void undo()}>
          Undo
        </Button>
      ) : (
        undoneAt && <span className={s.state}>Undone</span>
      )}
    </li>
  );
}
