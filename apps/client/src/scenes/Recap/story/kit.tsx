import clsx from "clsx";
import {
  animate,
  motion,
  MotionValue,
  useMotionValue,
  useMotionValueEvent,
} from "motion/react";
import {
  createContext,
  CSSProperties,
  Fragment,
  ReactNode,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";

import { hasRightToLeft, initialOf, splitWords } from "../../../services/bidi";
import { SpotifyImage } from "../../../services/types";
import { hash } from "../art/color";
import { fitText } from "./fitText";

import s from "./kit.module.css";

export const EASE = [0.16, 1, 0.3, 1] as const;

interface Stage {
  /**
   * Show the final state at once: for exported images and for people who
   * prefer reduced motion. Each animation of a slide must respect it.
   */
  still: boolean;
  /** The slide waits while the user holds it or reads the explanation. */
  paused: boolean;
  /** Answers to the questions of this story, by slide kind. */
  answers: Partial<Record<string, string>>;
  answer: (kind: string, value: string) => void;
}

export const StageContext = createContext<Stage>({
  still: true,
  paused: false,
  answers: {},
  answer: () => {},
});

export const useStage = () => useContext(StageContext);
export const useStill = () => useContext(StageContext).still;

/** A size in stage units, see .stage in Story.module.css. */
export const units = (value: number) => `calc(${value} * var(--u))`;

/** Goes from 0 to 1 once. The animation stops while the story is paused. */
export function useProgress(seconds: number, delay = 0, linear = false) {
  const { still, paused } = useStage();
  const progress = useMotionValue(still ? 1 : 0);
  const controls = useRef<ReturnType<typeof animate>>(undefined);
  useEffect(() => {
    if (still) {
      progress.set(1);
      return undefined;
    }
    progress.set(0);
    const animation = animate(progress, 1, {
      duration: seconds,
      delay,
      ease: linear ? "linear" : EASE,
    });
    controls.current = animation;
    return () => animation.stop();
  }, [progress, seconds, delay, linear, still]);
  useEffect(() => {
    if (paused) {
      controls.current?.pause();
    } else {
      controls.current?.play();
    }
  }, [paused]);
  return progress;
}

/** The value of a progress as state, in few steps. For text and counters. */
export function useStep(progress: MotionValue<number>, steps: number) {
  const [step, setStep] = useState(() => Math.floor(progress.get() * steps));
  useMotionValueEvent(progress, "change", (value) =>
    setStep(Math.min(steps, Math.floor(value * steps + 0.0001))),
  );
  return step;
}

interface RiseProps {
  children: ReactNode;
  /** Seconds after the start of the slide. */
  at?: number;
  /** Where it comes from, in percent of its own size. */
  y?: number;
  x?: number;
  scale?: number;
  rotate?: number;
  className?: string;
  style?: CSSProperties;
}

/** An entrance: things move into their place and stay there. */
export function Rise({
  children,
  at = 0,
  y = 30,
  x = 0,
  scale = 1,
  rotate = 0,
  className,
  style,
}: RiseProps) {
  const still = useStill();
  return (
    <motion.div
      className={className}
      style={style}
      initial={
        still ? false : { opacity: 0, y: `${y}%`, x: `${x}%`, scale, rotate }
      }
      animate={{ opacity: 1, y: "0%", x: "0%", scale: 1, rotate: 0 }}
      transition={{ duration: 0.8, delay: at, ease: EASE }}>
      {children}
    </motion.div>
  );
}

interface WordsProps {
  text: string;
  at?: number;
  /** The size in stage units, or the box that the text has to fit into. */
  size?: number;
  fit?: Parameters<typeof fitText>[1];
  className?: string;
  as?: "h2" | "p" | "span";
}

/**
 * Large type that comes up word by word, and gets wider and heavier while it
 * lands. The full text stays in one element for screen readers.
 */
export function Words({
  text,
  at = 0,
  size,
  fit,
  className,
  as: Tag = "p",
}: WordsProps) {
  const still = useStill();
  const fontSize = fit ? fitText(text, fit) : (size ?? 9);
  return (
    <Tag
      className={clsx(s.words, className, {
        [s.joined!]: hasRightToLeft(text),
      })}
      style={{ fontSize: units(fontSize) }}>
      <span className={s.spoken}>{text}</span>
      {splitWords(text).map(({ isName, words }, part) => {
        const spans = words.map(({ word, index }) => (
          <span key={index} className={s.mask} aria-hidden>
            <motion.span
              initial={
                still
                  ? false
                  : {
                      y: "115%",
                      fontVariationSettings: '"wght" 300, "wdth" 75',
                    }
              }
              animate={{
                y: "0%",
                fontVariationSettings: '"wght" 780, "wdth" 82',
              }}
              transition={{
                duration: 0.95,
                delay: at + Math.min(index, 8) * 0.07,
                ease: EASE,
              }}>
              {word}
            </motion.span>
          </span>
        ));
        return isName ? (
          <bdi key={part}>{spans}</bdi>
        ) : (
          <Fragment key={part}>{spans}</Fragment>
        );
      })}
    </Tag>
  );
}

/** A number that counts up to its value. */
export function Count({
  value,
  format,
  seconds = 1.6,
  at = 0,
}: {
  value: number;
  format: (value: number) => string;
  seconds?: number;
  at?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const progress = useProgress(seconds, at);
  useMotionValueEvent(progress, "change", (current) => {
    if (ref.current) {
      ref.current.textContent = format(value * current);
    }
  });
  return (
    <span className={s.count}>
      {/* Holds the final width, so that the text around it does not move. */}
      <span className={s.countspace}>{format(value)}</span>
      <span ref={ref} className={s.countvalue} aria-hidden>
        {format(value * progress.get())}
      </span>
    </span>
  );
}

const SLEEVES = [
  ["#e8562a", "#fbe3c8", "#3a1020"],
  ["#2742c8", "#ffd65c", "#f4efe6"],
  ["#12483b", "#ff9d7a", "#e9f3da"],
  ["#5a1a4a", "#ffb3c4", "#ffcf4a"],
  ["#f2b632", "#7a1f0c", "#fff3dc"],
  ["#16202e", "#7fc4ff", "#ff7f55"],
  ["#c42b3a", "#ffe2d4", "#24160a"],
  ["#7d5cf0", "#d8f05a", "#1c1230"],
] as const;

/** Abstract art for things without a picture. The same name, the same art. */
function Sleeve({ name, round }: { name: string; round?: boolean }) {
  const seed = hash(name);
  const colors = SLEEVES[Math.floor(seed * SLEEVES.length)]!;
  const [ground, first, second] = colors;
  const turn = Math.floor(hash(`${name}1`) * 4) * 90;
  const variant = Math.floor(hash(`${name}2`) * 4);
  const letter = initialOf(name.replace(/^the\s+/i, ""));
  return (
    <svg viewBox="0 0 100 100" aria-hidden>
      <rect width="100" height="100" fill={ground} />
      <g transform={`rotate(${turn} 50 50)`}>
        {variant === 0 && (
          <>
            <circle cx="0" cy="100" r="82" fill={first} />
            <circle cx="0" cy="100" r="48" fill={second} />
          </>
        )}
        {variant === 1 && (
          <>
            <rect x="50" width="50" height="100" fill={first} />
            <circle cx="50" cy="50" r="34" fill={second} />
          </>
        )}
        {variant === 2 &&
          [0, 1, 2, 3, 4].map((line) => (
            <rect
              key={line}
              y={line * 20}
              width="100"
              height={4 + line * 3.2}
              fill={line === 3 ? second : first}
            />
          ))}
        {variant === 3 && (
          <>
            <path d="M0 0H100L0 100Z" fill={first} />
            <circle cx="66" cy="66" r="22" fill={second} />
          </>
        )}
      </g>
      <text
        x={round ? 50 : 9}
        y={round ? 68 : 91}
        textAnchor={round ? "middle" : "start"}
        className={s.letter}
        fill="#fff"
        stroke={ground}
        strokeWidth="5"
        paintOrder="stroke">
        {letter}
      </text>
    </svg>
  );
}

/** The largest picture: a story fills the screen. */
export const largest = (images: SpotifyImage[]) =>
  [...images].sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0]?.url;

interface CoverProps {
  images: SpotifyImage[];
  name: string;
  round?: boolean;
  className?: string;
  style?: CSSProperties;
}

/** A cover or a portrait. Its box gives the size. */
export function Cover({ images, name, round, className, style }: CoverProps) {
  const url = largest(images);
  const [failed, setFailed] = useState<string>();
  return (
    <span
      className={clsx(s.cover, { [s.round!]: round }, className)}
      style={style}>
      {url && url !== failed ? (
        // The export draws the picture on a canvas, which needs CORS.
        <img
          src={url}
          alt=""
          crossOrigin="anonymous"
          draggable={false}
          onError={() => setFailed(url)}
        />
      ) : (
        <Sleeve name={name} round={round} />
      )}
    </span>
  );
}
