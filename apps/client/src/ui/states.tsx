import { ReactNode } from "react";

import { Button } from "./Button";

import s from "./states.module.css";

interface SkeletonProps {
  width?: number | string;
  height?: number | string;
  round?: boolean;
}

/** Holds the place of content that loads. */
export function Skeleton({
  width = "100%",
  height = 20,
  round,
}: SkeletonProps) {
  return (
    <span
      className={s.skeleton}
      style={{ width, height, borderRadius: round ? "50%" : undefined }}
      aria-hidden
    />
  );
}

export function SkeletonRows({ count = 5 }: { count?: number }) {
  return (
    <div className={s.rows} role="status" aria-label="Loading">
      {Array.from({ length: count }, (_, index) => (
        <div key={index}>
          <Skeleton width={48} height={48} />
          <div>
            <Skeleton width={`${55 - (index % 3) * 9}%`} height={14} />
            <Skeleton width={`${34 - (index % 2) * 8}%`} height={12} />
          </div>
        </div>
      ))}
    </div>
  );
}

interface MessageProps {
  icon?: ReactNode;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}

/** Nothing to show: say why, and what the user can do. */
export function EmptyState({ icon, title, children, action }: MessageProps) {
  return (
    <div className={s.message}>
      {icon}
      <strong>{title}</strong>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

/** A request failed. */
export function ErrorState({
  what,
  onRetry,
}: {
  /** What could not be loaded, for example "your albums". */
  what: string;
  onRetry?: () => void;
}) {
  return (
    <div className={s.message} role="alert">
      <strong>Could not load {what}</strong>
      <p>The server did not answer as expected.</p>
      {onRetry && <Button onClick={onRetry}>Try again</Button>}
    </div>
  );
}
