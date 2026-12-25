import { Close } from "@mui/icons-material";
import clsx from "clsx";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ReactNode, useState } from "react";

import { Button } from "../../ui";
import { Notice, requestFailed } from "./notice";

import s from "./Dock.module.css";

interface DockProps {
  notice: Notice | undefined;
  onNotice: (notice: Notice | undefined) => void;
  /** Actions for the selection. They hide the notice. */
  children?: ReactNode;
}

/** A bar at the bottom of the screen: the selection, or the last result. */
export function Dock({ notice, onNotice, children }: DockProps) {
  const reduced = useReducedMotion();
  const [busy, setBusy] = useState(false);

  async function run(action: NonNullable<Notice["action"]>) {
    setBusy(true);
    try {
      await action.run();
    } catch {
      onNotice(requestFailed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={s.root}>
      <AnimatePresence>
        {(children || notice) && (
          <motion.div
            className={clsx(s.bar, {
              [s.failed!]: !children && notice?.failed,
            })}
            initial={{ opacity: 0, y: reduced ? 0 : 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: reduced ? 0 : 24 }}
            transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}>
            {children || (
              <>
                <span className={s.text}>{notice!.text}</span>
                {notice!.action && (
                  <Button
                    size="sm"
                    busy={busy}
                    onClick={() => void run(notice!.action!)}>
                    {notice!.action.label}
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<Close />}
                  aria-label="Close"
                  onClick={() => onNotice(undefined)}
                />
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
      <span className={s.announcement} role="status">
        {notice?.text}
      </span>
    </div>
  );
}
