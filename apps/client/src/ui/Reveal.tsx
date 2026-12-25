import { motion, useReducedMotion } from "motion/react";
import { ReactNode } from "react";

/**
 * Lets content rise into place when it is scrolled into view. Use it for the
 * large parts of a page, not for each row.
 */
export function Reveal({
  children,
  delay = 0,
}: {
  children: ReactNode;
  /** Seconds. Use small steps (0.05) for neighbours. */
  delay?: number;
}) {
  const reduced = useReducedMotion();
  if (reduced) {
    return <div>{children}</div>;
  }
  return (
    <motion.div
      initial={{ opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "0px 0px -40px" }}
      transition={{ duration: 0.5, delay, ease: [0.2, 0.8, 0.2, 1] }}>
      {children}
    </motion.div>
  );
}
