import { lazy, Suspense } from "react";
import { Navigate, useParams } from "react-router-dom";

import { Page, TabLinks } from "../../ui";
import { ViewSkeleton } from "./View";

// The charts and the world map are large, so each view loads on its own.
const VIEWS = {
  life: { label: "Life in music", View: lazy(() => import("./Life")) },
  rhythm: { label: "Rhythm", View: lazy(() => import("./Rhythm")) },
  places: { label: "Places", View: lazy(() => import("./Places")) },
  genres: { label: "Genre galaxy", View: lazy(() => import("./Galaxy")) },
  discovery: { label: "Discovery", View: lazy(() => import("./Discovery")) },
  records: { label: "Records", View: lazy(() => import("./Records")) },
};
const DEFAULT_VIEW = "life";

const pathOf = (view: string) =>
  view === DEFAULT_VIEW ? "/insights" : `/insights/${view}`;

export default function Insights() {
  const { view = DEFAULT_VIEW } = useParams();
  if (!(view in VIEWS)) {
    return <Navigate to="/insights" replace />;
  }
  const { View } = VIEWS[view as keyof typeof VIEWS];
  return (
    <Page
      title="Insights"
      toolbar={
        <TabLinks
          label="Insights"
          tabs={Object.entries(VIEWS).map(([name, { label }]) => ({
            to: pathOf(name),
            label,
            end: true,
          }))}
        />
      }>
      <Suspense key={view} fallback={<ViewSkeleton />}>
        <View />
      </Suspense>
    </Page>
  );
}
