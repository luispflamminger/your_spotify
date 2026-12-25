import { Skeleton, SkeletonRows } from "../../ui";

import s from "./index.module.css";

/** Stands in for a page whose code or user is not there yet. */
export function PageSkeleton() {
  return (
    <div className={s.root}>
      <Skeleton width="min(420px, 70%)" height={44} />
      <Skeleton height={220} />
      <SkeletonRows count={6} />
    </div>
  );
}
