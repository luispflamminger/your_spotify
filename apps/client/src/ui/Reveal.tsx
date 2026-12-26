import clsx from "clsx";
import { ReactNode, useEffect, useRef, useState } from "react";

import s from "./Reveal.module.css";

/**
 * Lets content rise into place when it is scrolled into view. Use it for the
 * large parts of a page, not for each row. It is plain CSS, so that the first
 * load does not need the library `motion`; pages with rich animations load it.
 */
export function Reveal({
  children,
  delay = 0,
}: {
  children: ReactNode;
  /** Seconds. Use small steps (0.05) for neighbours. */
  delay?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        observer.disconnect();
        setVisible(true);
      }
    });
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={clsx(s.root, { [s.visible!]: visible })}
      style={{ transitionDelay: `${delay}s` }}>
      {children}
    </div>
  );
}
