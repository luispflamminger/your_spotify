import clsx from "clsx";
import { CSSProperties, ReactNode, useEffect, useRef } from "react";

import { useArtworkColors } from "./artworkColors";

import s from "./Page.module.css";

const APP_NAME = "Your Spotify";

interface PageProps {
  /** Also the name of the browser tab. */
  title: string;
  /** One sentence. Leave out what the title already says. */
  description?: ReactNode;
  /** Buttons or an interval selector, on the right of the title. */
  actions?: ReactNode;
  /** A large artwork before the title. Use <Artwork size="fill">. */
  lead?: ReactNode;
  /** Cover URL whose colours light the top of the page. */
  artwork?: string;
  /** Tabs or filters below the title. They stay visible while scrolling. */
  toolbar?: ReactNode;
  children: ReactNode;
}

export function Page({
  title,
  description,
  actions,
  lead,
  artwork,
  toolbar,
  children,
}: PageProps) {
  const [first, second = first] = useArtworkColors(artwork);

  useEffect(() => {
    document.title = `${title} · ${APP_NAME}`;
    return () => {
      document.title = APP_NAME;
    };
  }, [title]);

  return (
    <div
      className={s.root}
      style={
        first
          ? ({
              "--glow": first,
              "--glow-2": second,
              "--glow-strength": 1,
            } as CSSProperties)
          : undefined
      }>
      <div className={s.glow} aria-hidden />
      <header className={clsx(s.header, { [s.withlead!]: lead })}>
        {lead && <div className={s.lead}>{lead}</div>}
        <div className={s.texts}>
          <h1 className={s.title}>{title}</h1>
          {description && <p className={s.description}>{description}</p>}
        </div>
        {actions && <div className={s.actions}>{actions}</div>}
      </header>
      {toolbar && <Toolbar>{toolbar}</Toolbar>}
      <div className={s.content}>{children}</div>
    </div>
  );
}

/**
 * Stays at the top while scrolling. Other sticky elements stop below it with
 * the variable --toolbar-height, because the toolbar can have several lines.
 */
function Toolbar({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const toolbar = ref.current!;
    const observer = new ResizeObserver(() =>
      toolbar.parentElement?.style.setProperty(
        "--toolbar-height",
        `${toolbar.offsetHeight}px`,
      ),
    );
    observer.observe(toolbar);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} className={s.toolbar}>
      {children}
    </div>
  );
}

interface SectionProps {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** A part of a page with its own heading and no box around it. */
export function Section({
  title,
  description,
  actions,
  className,
  children,
}: SectionProps) {
  return (
    <section className={clsx(s.section, className)}>
      {(title || actions) && (
        <div className={s.sectionheader}>
          <div>
            {title && <h2>{title}</h2>}
            {description && <p className={s.description}>{description}</p>}
          </div>
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}
