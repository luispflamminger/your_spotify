import { DoneAll } from "@mui/icons-material";
import { AnimatePresence } from "motion/react";
import { useEffect, useRef, useState } from "react";

import { activityApi } from "../../../services/apis/activity";
import {
  InboxItem,
  playlistsApi,
  SortingResult,
} from "../../../services/apis/playlists";
import {
  Button,
  EmptyState,
  ErrorState,
  formatPlural,
  formatShare,
  LinkButton,
  Section,
  SkeletonRows,
  usePolling,
  useQuery,
} from "../../../ui";
import { Dock } from "../../Library/Dock";
import { Notice, requestFailed } from "../../Library/notice";
import { NothingLearned } from "../NothingLearned";
import { BulkDialog } from "./BulkDialog";
import { Proposals } from "./Proposals";
import { SongCard } from "./SongCard";

import s from "./Inbox.module.css";

const PAGE_LENGTH = 40;
const LEARNING_MS = 2000;
/** Loads more when so few are left. */
const REFILL_AT = 8;

/** Says exactly what happened, for one or several playlists. */
function describe(results: SortingResult[], nameOf: (id: string) => string) {
  const added = new Set(results.flatMap((result) => result.added));
  const failed = results.filter((result) => result.failed.length > 0);
  if (failed.length > 0) {
    return {
      text: `${added.size > 0 ? `Added ${formatPlural(added.size, "song")}, but` : "Spotify"} did not accept ${formatPlural(new Set(failed.flatMap((result) => result.failed)).size, "song")} for ${failed.map((result) => nameOf(result.playlistId)).join(", ")}. They stay in the inbox.`,
      failed: true,
    };
  }
  const names = results
    .filter((result) => result.added.length > 0)
    .map((result) => nameOf(result.playlistId));
  return {
    text:
      names.length === 0
        ? "Already in the playlist"
        : `Added ${formatPlural(added.size, "song")} to ${names.length > 2 ? formatPlural(names.length, "playlist") : names.join(" and ")}`,
  };
}

/** Liked songs with the playlists where they belong. */
export function Inbox() {
  const [version, setVersion] = useState(0);
  const inbox = useQuery(`playlists-inbox-${version}`, () =>
    playlistsApi.inbox(PAGE_LENGTH),
  );
  const sorting = useQuery("playlists-sorting", playlistsApi.sorting);
  const { data, setData } = inbox;
  const [active, setActive] = useState(0);
  /** Chosen playlists of songs where the user changed the suggestion. */
  const [choices, setChoices] = useState<Record<string, string[]>>({});
  const [notice, setNotice] = useState<Notice>();
  const [bulk, setBulk] = useState(false);
  const list = useRef<HTMLUListElement>(null);

  const items = data?.items ?? [];
  const current = Math.min(active, items.length - 1);
  const nameOf = (id: string) =>
    sorting.data?.playlists.find((playlist) => playlist.id === id)?.name ??
    "a playlist";
  const chosenOf = ({ track, targets }: InboxItem) =>
    choices[track.id] ?? [targets[0]!.playlistId];
  const reload = () => setVersion((previous) => previous + 1);

  // The inbox is empty until the app has learned the playlists.
  const learned = sorting.data && sorting.data.playlists.length > 0;
  usePolling(learned === false, sorting.refetch, LEARNING_MS);
  const hadLearned = useRef(learned);
  useEffect(() => {
    if (learned && hadLearned.current === false) {
      reload();
    }
    hadLearned.current = learned;
  }, [learned]);

  /** Takes songs out of the list at once. The server follows. */
  function takeOut(trackIds: string[]) {
    const gone = new Set(trackIds);
    setData(({ items: old, counts }) => {
      const left = old.filter(({ track }) => !gone.has(track.id));
      const removed = old.length - left.length;
      if (left.length < REFILL_AT && counts.matched > old.length) {
        setTimeout(reload, 600);
      }
      return {
        items: left,
        counts: { ...counts, matched: counts.matched - removed },
      };
    });
  }

  async function accept(accepted: InboxItem[]) {
    const decisions = accepted
      .map((item) => ({ trackId: item.track.id, playlistIds: chosenOf(item) }))
      .filter(({ playlistIds }) => playlistIds.length > 0);
    if (decisions.length === 0) {
      return;
    }
    takeOut(decisions.map(({ trackId }) => trackId));
    try {
      const { results } = (await playlistsApi.accept(decisions)).data;
      const entries = results.flatMap((result) => result.activityId ?? []);
      setNotice({
        ...describe(results, nameOf),
        action:
          entries.length > 0
            ? {
                label: "Undo",
                run: async () => {
                  for (const id of entries) {
                    await activityApi.undo(id);
                  }
                  setNotice({ text: "Undone" });
                  reload();
                },
              }
            : undefined,
      });
      if (results.some((result) => result.failed.length > 0)) {
        reload();
      }
    } catch {
      setNotice(requestFailed);
      reload();
    }
  }

  async function dismiss({ track }: InboxItem) {
    takeOut([track.id]);
    try {
      await playlistsApi.dismiss([track.id]);
      setNotice({
        text: `“${track.name}” stays without a playlist`,
        action: {
          label: "Undo",
          run: async () => {
            await playlistsApi.reopen([track.id]);
            setNotice(undefined);
            reload();
          },
        },
      });
    } catch {
      setNotice(requestFailed);
      reload();
    }
  }

  function toggle(item: InboxItem, playlistId: string) {
    const chosen = chosenOf(item);
    setChoices((previous) => ({
      ...previous,
      [item.track.id]: chosen.includes(playlistId)
        ? chosen.filter((id) => id !== playlistId)
        : [...chosen, playlistId],
    }));
  }

  function onKey(event: KeyboardEvent) {
    const target = event.target as HTMLElement;
    const item = items[current];
    if (
      !item ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      target.closest("input, textarea, select, dialog, [role=dialog]") ||
      (event.key === "Enter" && target.closest("button, a"))
    ) {
      return;
    }
    const position = Number(event.key);
    if (event.key === "j" || event.key === "ArrowDown") {
      setActive(Math.min(items.length - 1, current + 1));
    } else if (event.key === "k" || event.key === "ArrowUp") {
      setActive(Math.max(0, current - 1));
    } else if (event.key === "Enter") {
      void accept([item]);
    } else if (event.key === "x") {
      void dismiss(item);
    } else if (event.key === "u" && notice?.action) {
      notice.action.run().catch(() => setNotice(requestFailed));
    } else if (item.targets[position - 1]) {
      toggle(item, item.targets[position - 1]!.playlistId);
    } else {
      return;
    }
    event.preventDefault();
  }

  useEffect(() => {
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useEffect(() => {
    if (active > 0) {
      list.current?.children[active]?.scrollIntoView({ block: "nearest" });
    }
  }, [active]);

  if (!data || !sorting.data) {
    return inbox.error || sorting.error ? (
      <ErrorState
        what="your inbox"
        onRetry={() => {
          void inbox.refetch();
          void sorting.refetch();
        }}
      />
    ) : (
      <SkeletonRows count={6} />
    );
  }
  const { counts } = data;
  const suggestFrom = formatShare(sorting.data.settings.suggestFrom);

  return (
    <>
      <Section
        title={
          items.length > 0
            ? `${formatPlural(counts.matched, "liked song")} to sort`
            : undefined
        }
        description={`They are in none of your playlists. The app compared them with the ones you made yourself. It suggests a playlist when it is at least ${suggestFrom} sure.`}
        actions={
          items.length > 1 && (
            <Button icon={<DoneAll />} onClick={() => setBulk(true)}>
              Accept many
            </Button>
          )
        }>
        {items.length === 0 ? (
          sorting.data.playlists.length === 0 ? (
            <NothingLearned
              sorting={sorting.data}
              action={
                <LinkButton to="/playlists/learning">Learn them now</LinkButton>
              }
            />
          ) : (
            <EmptyState title="The inbox is empty">
              Like a song in Spotify, and it appears here with the playlists
              that fit, within 15 minutes.
            </EmptyState>
          )
        ) : (
          <>
            <p className={s.keys}>
              <kbd>↑</kbd> <kbd>↓</kbd> move <kbd>1</kbd>–<kbd>4</kbd> choose{" "}
              <kbd>Enter</kbd> add <kbd>X</kbd> skip <kbd>U</kbd> undo
            </p>
            <ul className={s.list} ref={list}>
              <AnimatePresence initial={false} mode="popLayout">
                {items.map((item, index) => (
                  <SongCard
                    key={item.track.id}
                    item={item}
                    active={index === current}
                    chosen={chosenOf(item)}
                    nameOf={nameOf}
                    onActivate={() => setActive(index)}
                    onToggle={(id) => toggle(item, id)}
                    onAccept={() => void accept([item])}
                    onDismiss={() => void dismiss(item)}
                  />
                ))}
              </AnimatePresence>
            </ul>
          </>
        )}
      </Section>
      {counts.unmatched > 0 && (
        <Proposals
          key={version}
          unmatched={counts.unmatched}
          onNotice={setNotice}
        />
      )}
      {bulk && (
        <BulkDialog
          total={counts.matched}
          nameOf={nameOf}
          onClose={() => setBulk(false)}
          onAccept={async (accepted) => {
            setBulk(false);
            await accept(accepted);
            reload();
          }}
        />
      )}
      <Dock notice={notice} onNotice={setNotice} />
    </>
  );
}
