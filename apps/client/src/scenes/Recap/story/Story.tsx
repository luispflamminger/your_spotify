import {
  ChevronLeft,
  ChevronRight,
  Close,
  IosShare,
  Pause,
  PlayArrow,
  QuestionMark,
} from "@mui/icons-material";
import clsx from "clsx";
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
} from "motion/react";
import {
  CSSProperties,
  PointerEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "react-router-dom";

import { Recap } from "../../../services/apis/recap";
import { World, worldStyle } from "../art/worlds";
import { periodTitle } from "../format";
import { definitionOf } from "../slides/registry";
import { EndActions } from "./EndActions";
import { Explanation } from "./Explanation";
import { EASE, StageContext } from "./kit";
import { ShareDialog } from "./ShareDialog";

import s from "./Story.module.css";

const HOLD_MS = 220;
const SWIPE_PX = 48;
const BACK_ZONE = 0.3;
const AUTOPLAY_KEY = "recap-autoplay";

const readAutoplay = () => {
  try {
    return localStorage.getItem(AUTOPLAY_KEY) !== "off";
  } catch {
    return true;
  }
};

const isControl = (target: EventTarget) =>
  target instanceof Element &&
  target.closest("button, a, input, label, [data-control]") !== null;

const variants = {
  enter: (direction: number) => ({
    clipPath: direction > 0 ? "inset(0 0 0 100%)" : "inset(0 100% 0 0)",
    zIndex: 1,
  }),
  center: { clipPath: "inset(0 0 0 0%)", x: "0%", scale: 1, zIndex: 1 },
  exit: (direction: number) => ({
    x: direction > 0 ? "-18%" : "18%",
    scale: 0.96,
    zIndex: 0,
  }),
};
const fade = {
  enter: { opacity: 0 },
  center: { opacity: 1 },
  exit: { opacity: 0 },
};

interface StoryProps {
  recap: Recap;
  /** One per slide. */
  worlds: World[];
  onClose: () => void;
}

/** Shows the slides of a recap on the whole screen, one after the other. */
export function Story({ recap, worlds, onClose }: StoryProps) {
  const { slides } = recap;
  const reduced = useReducedMotion() ?? false;
  const [params, setParams] = useSearchParams();
  const [autoplay, setAutoplay] = useState(() => !reduced && readAutoplay());
  const [held, setHeld] = useState(false);
  const [open, setOpen] = useState<"explanation" | "share">();
  const [answers, setAnswers] = useState<Partial<Record<string, string>>>({});
  const [direction, setDirection] = useState(1);
  const root = useRef<HTMLDivElement>(null);
  const progress = useMotionValue(0);
  const playback = useRef<ReturnType<typeof animate>>(undefined);
  const press = useRef<{ x: number; y: number; at: number; timer: number }>(
    undefined,
  );

  const index = Math.max(
    0,
    slides.findIndex((slide) => slide.kind === params.get("slide")),
  );
  const slide = slides[index]!;
  const definition = definitionOf(slide);
  const world = worlds[index]!;
  const isLast = index === slides.length - 1;
  const waiting = Boolean(definition.question && !answers[slide.kind]);
  const paused = held || open !== undefined;

  const goTo = (next: number) => {
    if (next < 0 || next >= slides.length || next === index) {
      return;
    }
    setDirection(next > index ? 1 : -1);
    setParams(
      (previous) => {
        previous.set("slide", slides[next]!.kind);
        return previous;
      },
      { replace: true },
    );
  };
  // The timer and the keyboard must not start again with each render.
  const actions = useRef({ goTo, onClose, index, open });
  useEffect(() => {
    actions.current = { goTo, onClose, index, open };
  });

  const toggleAutoplay = () => {
    setAutoplay(!autoplay);
    try {
      localStorage.setItem(AUTOPLAY_KEY, autoplay ? "off" : "on");
    } catch {
      // The choice then lasts until the story is closed.
    }
  };

  const running = autoplay && !waiting && !isLast;
  useEffect(() => {
    progress.set(0);
    if (!running) {
      return undefined;
    }
    const controls = animate(progress, 1, {
      duration: definition.seconds,
      ease: "linear",
      onComplete: () => actions.current.goTo(index + 1),
    });
    playback.current = controls;
    return () => {
      controls.stop();
      playback.current = undefined;
    };
  }, [index, running, definition.seconds, progress]);
  useEffect(() => {
    if (paused) {
      playback.current?.pause();
    } else {
      playback.current?.play();
    }
  }, [paused, index, running]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const { goTo: go, index: current, open: dialog } = actions.current;
      // Another dialog, like the one for a new playlist, has its own keys.
      if (dialog || !root.current?.contains(document.activeElement)) {
        return;
      }
      if (event.key === "Escape") {
        actions.current.onClose();
      } else if (event.key === "ArrowRight" || event.key === "PageDown") {
        go(current + 1);
      } else if (event.key === "ArrowLeft" || event.key === "PageUp") {
        go(current - 1);
      } else if (event.key === " " && !isControl(event.target!)) {
        event.preventDefault();
        go(current + (event.shiftKey ? -1 : 1));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Everything below the story is hidden, also for screen readers.
  useEffect(() => {
    const app = document.getElementById("root");
    const { overflow } = document.body.style;
    const focused = document.activeElement as HTMLElement | null;
    app?.setAttribute("inert", "");
    document.body.style.overflow = "hidden";
    root.current?.focus();
    return () => {
      app?.removeAttribute("inert");
      document.body.style.overflow = overflow;
      focused?.focus?.();
    };
  }, []);

  const onPointerDown = (event: PointerEvent) => {
    if (isControl(event.target) || event.button !== 0) {
      return;
    }
    press.current = {
      x: event.clientX,
      y: event.clientY,
      at: Date.now(),
      timer: window.setTimeout(() => setHeld(true), HOLD_MS),
    };
  };
  const onPointerEnd = (event: PointerEvent) => {
    const start = press.current;
    press.current = undefined;
    if (!start) {
      return;
    }
    window.clearTimeout(start.timer);
    setHeld(false);
    if (event.type === "pointercancel") {
      return;
    }
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy)) {
      goTo(index + (dx < 0 ? 1 : -1));
    } else if (dy > 2 * SWIPE_PX) {
      onClose();
    } else if (
      Date.now() - start.at < HOLD_MS &&
      Math.hypot(dx, dy) < SWIPE_PX / 4
    ) {
      const isBack = event.clientX < window.innerWidth * BACK_ZONE;
      goTo(index + (isBack ? -1 : 1));
    }
  };

  const title = definition.title(slide, recap);
  const { top, topLandscape = top, bottom } = definition.chrome ?? {};
  const chrome = {
    "--chrome-top": top,
    "--chrome-top-landscape": topLandscape,
    "--chrome-bottom": bottom,
  };
  return createPortal(
    <div
      ref={root}
      className={s.root}
      style={{ ...worldStyle(world), ...chrome } as CSSProperties}
      role="dialog"
      aria-modal
      aria-label={`Recap: ${periodTitle(recap.period)}`}
      tabIndex={-1}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}>
      <AnimatePresence initial={false} custom={direction}>
        <motion.section
          key={slide.kind}
          className={s.stage}
          style={
            {
              ...worldStyle(world),
              // Room for the buttons of the last slide.
              "--actions": isLast ? "58px" : "0px",
            } as CSSProperties
          }
          custom={direction}
          variants={reduced ? fade : variants}
          initial="enter"
          animate="center"
          exit="exit"
          transition={{ duration: reduced ? 0.2 : 0.65, ease: EASE }}
          aria-label={title}>
          <StageContext
            value={{
              still: reduced,
              paused,
              answers,
              answer: (kind, value) =>
                setAnswers((previous) => ({ ...previous, [kind]: value })),
            }}>
            <definition.View slide={slide} recap={recap} />
          </StageContext>
        </motion.section>
      </AnimatePresence>
      <p className={s.announcement} aria-live="polite">
        {title}
      </p>

      <header className={clsx(s.header, { [s.quiet!]: held })}>
        <div className={s.progress} data-control>
          {slides.map((entry, position) => (
            <button
              key={entry.kind}
              type="button"
              aria-label={`Slide ${position + 1}: ${definitionOf(entry).title(entry, recap)}`}
              aria-current={position === index ? "step" : undefined}
              onClick={() => goTo(position)}>
              <span>
                {position < index || (position === index && !running) ? (
                  <i />
                ) : (
                  position === index && (
                    <motion.i style={{ scaleX: progress }} />
                  )
                )}
              </span>
            </button>
          ))}
        </div>
        <strong>{periodTitle(recap.period)}</strong>
        {recap.running && recap.kind !== "all" && (
          <span className={s.running}>so far</span>
        )}
        <button
          type="button"
          className={s.icon}
          aria-label={autoplay ? "Stop autoplay" : "Start autoplay"}
          onClick={toggleAutoplay}>
          {autoplay ? <Pause /> : <PlayArrow />}
        </button>
        <button
          type="button"
          className={s.icon}
          aria-label="Close the recap"
          onClick={onClose}>
          <Close />
        </button>
      </header>

      {index > 0 && (
        <button
          type="button"
          className={clsx(s.arrow, s.previous)}
          aria-label="Previous slide"
          onClick={() => goTo(index - 1)}>
          <ChevronLeft />
        </button>
      )}
      {!isLast && (
        <button
          type="button"
          className={clsx(s.arrow, s.next)}
          aria-label="Next slide"
          onClick={() => goTo(index + 1)}>
          <ChevronRight />
        </button>
      )}

      {isLast && <EndActions recap={recap} onReplay={() => goTo(0)} />}
      <footer className={clsx(s.footer, { [s.quiet!]: held })}>
        <button type="button" onClick={() => setOpen("explanation")}>
          <QuestionMark />
          How is this calculated?
        </button>
        <button
          type="button"
          className={s.icon}
          aria-label="Share this slide"
          onClick={() => setOpen("share")}>
          <IosShare />
        </button>
      </footer>

      <Explanation
        open={open === "explanation"}
        onClose={() => setOpen(undefined)}
        slide={slide}
        recap={recap}
      />
      <ShareDialog
        open={open === "share"}
        onClose={() => setOpen(undefined)}
        slide={slide}
        recap={recap}
        world={world}
        answers={answers}
      />
    </div>,
    document.body,
  );
}
