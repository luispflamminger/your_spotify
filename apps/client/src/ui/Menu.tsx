import { MoreHoriz } from "@mui/icons-material";
import {
  CSSProperties,
  KeyboardEvent,
  ReactNode,
  ToggleEvent,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";

import { Button } from "./Button";

import s from "./Menu.module.css";

export interface MenuAction {
  label: string;
  icon?: ReactNode;
  onSelect?: () => void;
  /** For a link to another site instead of an action. */
  href?: string;
}

interface MenuProps {
  /** Name of the button, for example "More for Blue Monday". */
  label: string;
  actions: MenuAction[];
  size?: "sm" | "md";
}

const WIDTH = 220;
const ITEM_HEIGHT = 44;
const GAP = 4;
const SCROLL_TOLERANCE = 24;

/** Places the menu at the button, on the side that has space. */
function placeAt(button: Element, itemCount: number): CSSProperties {
  const box = button.getBoundingClientRect();
  const height = itemCount * ITEM_HEIGHT + 2 * GAP;
  const above = box.bottom + height + GAP > window.innerHeight;
  return {
    width: WIDTH,
    left: Math.max(GAP, Math.min(box.right, window.innerWidth) - WIDTH),
    ...(above
      ? { bottom: window.innerHeight - box.top + GAP }
      : { top: box.bottom + GAP }),
  };
}

/** The less common actions of one thing, behind a button with three dots. */
export function Menu({ label, actions, size = "sm" }: MenuProps) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<CSSProperties>();
  const open = place !== undefined;

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    ref.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    // The menu would stay behind while the page moves. The end of a scroll that
    // began before the menu opened must not close it.
    const from = window.scrollY;
    const onScroll = () => {
      if (Math.abs(window.scrollY - from) > SCROLL_TOLERANCE) {
        ref.current?.hidePopover();
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [open]);

  function onBeforeToggle(event: ToggleEvent<HTMLDivElement>) {
    const button = event.currentTarget.previousElementSibling;
    setPlace(
      event.newState === "open" && button
        ? placeAt(button, actions.length)
        : undefined,
    );
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step) {
      event.preventDefault();
      const items = [...event.currentTarget.children] as HTMLElement[];
      const index = items.indexOf(document.activeElement as HTMLElement);
      items[(index + step + items.length) % items.length]?.focus();
    }
  }

  return (
    <>
      <Button
        variant="ghost"
        size={size}
        icon={<MoreHoriz />}
        aria-label={label}
        aria-haspopup="menu"
        popoverTarget={id}
      />
      <div
        ref={ref}
        id={id}
        popover="auto"
        role="menu"
        aria-label={label}
        className={s.menu}
        style={place}
        onBeforeToggle={onBeforeToggle}
        onKeyDown={onKeyDown}>
        {open &&
          actions.map((action) =>
            action.href ? (
              <a
                key={action.label}
                role="menuitem"
                href={action.href}
                target="_blank"
                rel="noreferrer"
                onClick={() => ref.current?.hidePopover()}>
                {action.icon}
                {action.label}
              </a>
            ) : (
              <button
                key={action.label}
                type="button"
                role="menuitem"
                onClick={() => {
                  ref.current?.hidePopover();
                  action.onSelect?.();
                }}>
                {action.icon}
                {action.label}
              </button>
            ),
          )}
      </div>
    </>
  );
}
