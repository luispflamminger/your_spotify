import { useState } from "react";

import {
  CareRuleOverview,
  libraryApi,
  RuleMode,
} from "../../../services/apis/library";
import { Button, Dialog, formatPlural, Segmented } from "../../../ui";
import { RULES } from "./rules";

const LABELS = { off: "Off", suggest: "Suggest", auto: "Automatic" };

/** Off, suggest or automatic. Explains the automatic mode before it starts. */
export function ModeSwitch({
  rule,
  onChange,
  size,
}: {
  rule: CareRuleOverview;
  /** Called when the server has stored the new mode. */
  onChange: () => void;
  size?: "sm" | "md";
}) {
  const [asking, setAsking] = useState(false);
  /** Shown while the server stores it. */
  const [next, setNext] = useState<RuleMode>();
  const [failed, setFailed] = useState(false);
  const { title, automatic } = RULES[rule.id];
  const modes: RuleMode[] = rule.manualOnly
    ? ["off", "suggest"]
    : ["off", "suggest", "auto"];

  async function change(mode: RuleMode) {
    setNext(mode);
    setAsking(false);
    setFailed(false);
    try {
      await libraryApi.updateRule(rule.id, { mode });
      onChange();
    } catch {
      setNext(undefined);
      setFailed(true);
    }
  }

  return (
    <div>
      <Segmented
        label={`Mode of "${title}"`}
        size={size}
        value={next ?? rule.mode}
        options={modes.map((mode) => ({ value: mode, label: LABELS[mode] }))}
        onChange={(mode) =>
          mode === "auto" ? setAsking(true) : void change(mode)
        }
      />
      {failed && <p role="alert">Could not store the mode. Try again.</p>}
      <Dialog
        open={asking}
        onClose={() => setAsking(false)}
        title="Do this automatically?"
        description={
          <>
            {automatic} It checks every 15 minutes, and you can undo each change
            on the Activity page.
          </>
        }
        actions={
          <>
            <Button variant="ghost" onClick={() => setAsking(false)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => void change("auto")}>
              Turn on
            </Button>
          </>
        }>
        {rule.open > 0 && (
          <p>
            Only what is new from now on happens by itself. The{" "}
            {formatPlural(rule.open, "suggestion")} that you have now{" "}
            {rule.open === 1 ? "waits" : "wait"} for your review.
          </p>
        )}
      </Dialog>
    </div>
  );
}
