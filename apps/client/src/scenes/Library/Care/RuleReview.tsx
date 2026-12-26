import { ArrowBack } from "@mui/icons-material";
import { AnimatePresence } from "motion/react";
import { useDeferredValue, useEffect, useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";

import { activityApi } from "../../../services/apis/activity";
import {
  CareRuleOverview,
  libraryApi,
  RuleSettings as Settings,
  Suggestion,
} from "../../../services/apis/library";
import {
  Button,
  Dialog,
  EmptyState,
  ErrorState,
  formatPlural,
  SkeletonRows,
  useQuery,
} from "../../../ui";
import { Dock } from "../Dock";
import { describeChange, Notice, requestFailed } from "../notice";
import { ModeSwitch } from "./ModeSwitch";
import { isRuleId, RULES } from "./rules";
import { hasSettings, RuleSettings } from "./RuleSettings";
import { SuggestionItem } from "./SuggestionItem";

import s from "./RuleReview.module.css";

/** Longer lists are slow to draw, and nobody reads them to the end. */
const PAGE_LENGTH = 60;
const PREVIEW_DELAY_MS = 250;

interface RuleReviewProps {
  rules: CareRuleOverview[] | undefined;
  version: string | undefined;
  onChange: () => void;
}

export function RuleReview({ rules, ...props }: RuleReviewProps) {
  const { rule: id } = useParams();
  if (!isRuleId(id)) {
    return <Navigate to="/library/care" replace />;
  }
  const rule = rules?.find((entry) => entry.id === id);
  return rule ? (
    <Review key={id} rule={rule} {...props} />
  ) : (
    <SkeletonRows count={8} />
  );
}

/** Number of library entries that change when the user accepts. */
const countChanges = (suggestions: Suggestion[]) =>
  suggestions.reduce(
    (sum, { versions }) => sum + (versions ? versions.length - 1 : 1),
    0,
  );

function Review({
  rule,
  version,
  onChange,
}: Omit<RuleReviewProps, "rules"> & { rule: CareRuleOverview }) {
  const texts = RULES[rule.id];
  const off = rule.mode === "off";

  /** Settings that the user tries out. */
  const [draft, setDraft] = useState<Settings>();
  const [previewed, setPreviewed] = useState<Settings>();
  useEffect(() => {
    const timer = setTimeout(() => setPreviewed(draft), PREVIEW_DELAY_MS);
    return () => clearTimeout(timer);
  }, [draft]);

  const settings = previewed ?? rule.settings;
  const { data, error, refetch } = useQuery(
    `${version} ${JSON.stringify(settings)}`,
    () => libraryApi.suggestions(rule.id, settings),
  );
  const suggestions = useDeferredValue(data?.suggestions ?? []);

  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [keep, setKeep] = useState<Record<string, string>>({});
  const [asking, setAsking] = useState<Suggestion[]>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>();
  const [length, setLength] = useState(PAGE_LENGTH);

  const chosen = suggestions.filter(({ key }) => selected.has(key));
  const canAct = !draft && !off;

  /** Runs an action, then loads what is left. */
  async function run(action: () => Promise<Notice | undefined>) {
    setBusy(true);
    try {
      setNotice(await action());
    } catch {
      setNotice(requestFailed);
    }
    await refetch();
    onChange();
    setBusy(false);
  }

  const restore = (keys: string[] | undefined) => async () => {
    await libraryApi.restore(rule.id, keys);
    return undefined;
  };

  function accept(accepted: Suggestion[]) {
    const keys = accepted.map(({ key }) => key);
    setAsking(undefined);
    return run(async () => {
      const { data: result } = await libraryApi.accept(
        rule.id,
        keys,
        // Also the choices that the user left as they are: the server could
        // prefer another version by now.
        Object.fromEntries(
          accepted
            .filter(({ versions }) => versions)
            .map(({ key, entry }) => [key, keep[key] ?? entry.id]),
        ),
      );
      setSelected(new Set());
      const { activityId } = result;
      return {
        ...describeChange(result, texts.done, texts.noun),
        action: activityId
          ? { label: "Undo", run: () => undo(activityId, keys) }
          : undefined,
      };
    });
  }

  const undo = (activityId: string, keys: string[]) =>
    run(async () => {
      await activityApi.undo(activityId);
      return {
        text: "Undone. The app will not suggest it again.",
        action: { label: "Suggest again", run: () => run(restore(keys)) },
      };
    });

  function dismiss(dismissed: Suggestion[]) {
    const keys = dismissed.map(({ key }) => key);
    return run(async () => {
      await libraryApi.dismiss(rule.id, keys);
      setSelected(new Set());
      return {
        text:
          dismissed.length === 1
            ? `Dismissed ${dismissed[0]!.entry.name}`
            : `Dismissed ${formatPlural(dismissed.length, "suggestion")}`,
        action: { label: "Undo", run: () => run(restore(keys)) },
      };
    });
  }

  function select(key: string, on: boolean) {
    const next = new Set(selected);
    if (on) {
      next.add(key);
    } else {
      next.delete(key);
    }
    setSelected(next);
  }

  async function storeSettings() {
    setBusy(true);
    try {
      await libraryApi.updateRule(rule.id, { settings: draft });
      setSelected(new Set());
      onChange();
    } catch {
      setNotice(requestFailed);
    }
    setBusy(false);
  }

  // The stored settings are the draft now, so the preview is over.
  const isDraft =
    draft && JSON.stringify(draft) !== JSON.stringify(rule.settings);
  if (draft && !isDraft) {
    setDraft(undefined);
  }

  /** Adding one entry is easy to take back. Everything else needs a yes. */
  const onAccept = (suggestion: Suggestion) =>
    rule.action === "add" ? void accept([suggestion]) : setAsking([suggestion]);

  return (
    <div className={s.root}>
      <aside className={s.aside}>
        <Link to="/library/care" className={s.back}>
          <ArrowBack />
          All rules
        </Link>
        <div>
          <h2>{texts.title}</h2>
          <p>{texts.description}</p>
        </div>
        <div className={s.mode}>
          <ModeSwitch key={rule.mode} rule={rule} onChange={onChange} />
          <p>
            {rule.mode === "auto"
              ? `${texts.automatic} Older suggestions stay here for your review.`
              : off
                ? "This rule does nothing."
                : rule.manualOnly
                  ? "Nothing changes until you accept a suggestion. This rule has no automatic mode, because it removes something."
                  : "Nothing changes until you accept a suggestion."}
          </p>
        </div>
        {hasSettings(rule.id) && !off && (
          <div className={s.settings}>
            <RuleSettings
              rule={rule.id}
              settings={draft ?? rule.settings}
              onChange={setDraft}
            />
            {isDraft && (
              <div className={s.draft}>
                <Button variant="ghost" onClick={() => setDraft(undefined)}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  busy={busy}
                  onClick={() => void storeSettings()}>
                  Use these settings
                </Button>
              </div>
            )}
          </div>
        )}
      </aside>

      <div className={s.main}>
        {!data ? (
          error ? (
            <ErrorState what="the suggestions" onRetry={refetch} />
          ) : (
            <SkeletonRows count={8} />
          )
        ) : off ? (
          <EmptyState title="This rule is off">
            {suggestions.length > 0
              ? `Turned on, it would have ${formatPlural(suggestions.length, "suggestion")} for you.`
              : "Turned on, it would have nothing to suggest now."}
          </EmptyState>
        ) : (
          <>
            <div className={s.head}>
              <h3 aria-live="polite">
                {formatPlural(suggestions.length, "suggestion")}
                {isDraft && <span> with these settings</span>}
              </h3>
              {canAct && suggestions.length > 1 && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    setSelected(
                      chosen.length === suggestions.length
                        ? new Set()
                        : new Set(suggestions.map(({ key }) => key)),
                    )
                  }>
                  {chosen.length === suggestions.length
                    ? "Select none"
                    : "Select all"}
                </Button>
              )}
            </div>
            {suggestions.length === 0 ? (
              <EmptyState title="Nothing to do here">{texts.empty}</EmptyState>
            ) : (
              <ul
                className={s.list}
                data-wide={rule.id === "remove-duplicates" || undefined}>
                <AnimatePresence initial={false} mode="popLayout">
                  {suggestions.slice(0, length).map((suggestion) => (
                    <SuggestionItem
                      key={suggestion.key}
                      suggestion={suggestion}
                      verb={texts.verb}
                      busy={busy}
                      keep={keep[suggestion.key] ?? suggestion.entry.id}
                      onKeep={(id) =>
                        setKeep({ ...keep, [suggestion.key]: id })
                      }
                      actions={
                        canAct
                          ? {
                              selected: selected.has(suggestion.key),
                              onSelect: (on) => select(suggestion.key, on),
                              onAccept: () => onAccept(suggestion),
                              onDismiss: () => void dismiss([suggestion]),
                            }
                          : undefined
                      }
                    />
                  ))}
                </AnimatePresence>
              </ul>
            )}
            {suggestions.length > length && (
              <Button
                className={s.more}
                onClick={() => setLength(length + PAGE_LENGTH)}>
                Show {Math.min(PAGE_LENGTH, suggestions.length - length)} more
              </Button>
            )}
            {data.hidden > 0 && canAct && (
              <p className={s.hidden}>
                {formatPlural(data.hidden, "suggestion")}{" "}
                {data.hidden === 1 ? "is" : "are"} hidden, because you dismissed{" "}
                {data.hidden === 1 ? "it" : "them"} or removed{" "}
                {data.hidden === 1 ? "it" : "them"} from your library.{" "}
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => void run(restore(undefined))}>
                  Suggest again
                </Button>
              </p>
            )}
          </>
        )}
        <Dock notice={notice} onNotice={setNotice}>
          {canAct && chosen.length > 0 && (
            <>
              <span className={s.selection}>{chosen.length} selected</span>
              <Button
                variant="ghost"
                disabled={busy}
                onClick={() => void dismiss(chosen)}>
                Dismiss
              </Button>
              <Button
                variant="primary"
                busy={busy}
                onClick={() => setAsking(chosen)}>
                {texts.verb} {formatPlural(countChanges(chosen), texts.noun)}
              </Button>
            </>
          )}
        </Dock>
      </div>
      <ConfirmDialog
        rule={rule}
        suggestions={asking}
        onClose={() => setAsking(undefined)}
        onConfirm={accept}
      />
    </div>
  );
}

function ConfirmDialog({
  rule,
  suggestions = [],
  onClose,
  onConfirm,
}: {
  rule: CareRuleOverview;
  suggestions: Suggestion[] | undefined;
  onClose: () => void;
  onConfirm: (suggestions: Suggestion[]) => void;
}) {
  const { verb, noun } = RULES[rule.id];
  const count = countChanges(suggestions);
  const what = `${verb} ${formatPlural(count, noun)}`;
  const names = suggestions.slice(0, 4).map(({ entry }) => entry.name);
  const others = suggestions.length - names.length;
  return (
    <Dialog
      open={suggestions.length > 0}
      onClose={onClose}
      title={`${what}?`}
      description={
        <>
          {names.join(", ")}
          {others > 0 && ` and ${others} more`}
        </>
      }
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => onConfirm(suggestions)}>
            {what}
          </Button>
        </>
      }>
      <p>
        This makes {formatPlural(count, "change")} in your Spotify library.{" "}
        {rule.id === "remove-duplicates"
          ? "The version that you keep of each song stays liked. You can undo it, but Spotify then shows the songs as newly liked."
          : "You can undo it here or on the Activity page."}
      </p>
    </Dialog>
  );
}
