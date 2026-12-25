import { Close } from "@mui/icons-material";
import { useEffect, useRef } from "react";
import { useSelector } from "react-redux";

import { selectMessage } from "../../services/redux/modules/message/selector";
import { Button } from "../../ui";

import s from "./index.module.css";

const VISIBLE_MS = 5000;

/** Tells for a few seconds what an action did. See `alertMessage`. */
export function Toast() {
  const message = useSelector(selectMessage);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const toast = ref.current;
    if (!message || !toast) {
      return undefined;
    }
    // As a popover, it is also visible above an open dialog.
    toast.hidePopover();
    toast.showPopover();
    const timer = setTimeout(() => toast.hidePopover(), VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [message]);

  return (
    <div
      ref={ref}
      popover="manual"
      className={s.toast}
      data-level={message?.level}
      role={message?.level === "error" ? "alert" : "status"}>
      <span>{message?.message}</span>
      <Button
        variant="ghost"
        size="sm"
        icon={<Close />}
        aria-label="Close this message"
        onClick={() => ref.current?.hidePopover()}
      />
    </div>
  );
}
