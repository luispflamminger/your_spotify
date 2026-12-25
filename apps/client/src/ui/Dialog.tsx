import { Close } from "@mui/icons-material";
import { ReactNode, useEffect, useId, useRef } from "react";

import { Button } from "./Button";

import s from "./Dialog.module.css";

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  /** Buttons at the bottom, the main action last. */
  actions?: ReactNode;
  children?: ReactNode;
  width?: number;
}

/** A modal dialog. On a phone, it slides up from the bottom. */
export function Dialog({
  open,
  onClose,
  title,
  description,
  actions,
  children,
  width = 480,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (open && !dialog?.open) {
      dialog?.showModal();
    } else if (!open && dialog?.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      className={s.root}
      style={{ maxWidth: width }}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(event) => {
        // The backdrop belongs to the dialog element itself.
        if (event.target === ref.current) {
          onClose();
        }
      }}>
      {open && (
        <div className={s.content}>
          <header>
            <h2 id={titleId}>{title}</h2>
            <Button
              variant="ghost"
              size="sm"
              icon={<Close />}
              aria-label="Close"
              onClick={onClose}
            />
          </header>
          {description && <p className={s.description}>{description}</p>}
          {children}
          {actions && <footer>{actions}</footer>}
        </div>
      )}
    </dialog>
  );
}
