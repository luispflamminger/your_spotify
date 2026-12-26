import { lazy, ReactNode } from "react";

import Login from "./scenes/Account/Login";
import Home from "./scenes/Home";

// Each page is a file of its own, which the browser loads when it is opened.
// Only the first pages of a visit are part of the main file.
const Activity = lazy(() => import("./scenes/Activity"));
const Affinity = lazy(() => import("./scenes/Affinity"));
const Album = lazy(() => import("./scenes/Album"));
const AllStatistics = lazy(() => import("./scenes/AllStatistics"));
const Artist = lazy(() => import("./scenes/Artist"));
const Benchmarks = lazy(() => import("./scenes/Benchmarks"));
const Charts = lazy(() => import("./scenes/Charts"));
const History = lazy(() => import("./scenes/History"));
const Insights = lazy(() => import("./scenes/Insights"));
const Library = lazy(() => import("./scenes/Library"));
const Logout = lazy(() => import("./scenes/Logout"));
const NotFound = lazy(() => import("./scenes/NotFound"));
const Playlists = lazy(() => import("./scenes/Playlists"));
const Sessions = lazy(() => import("./scenes/Sessions"));
const Settings = lazy(() => import("./scenes/Settings"));
const Song = lazy(() => import("./scenes/Song"));
const ApiEndpointSetToFrontend = lazy(
  () => import("./scenes/Error/ApiEndpointSetToFrontend"),
);
const Recaps = lazy(() => import("./scenes/Recap/Recaps"));
const RecapStory = lazy(() => import("./scenes/Recap/RecapStory"));
const RegistrationsDisabled = lazy(
  () => import("./scenes/Error/RegistrationsDisabled"),
);
const OldAffinityLink = lazy(() => import("./scenes/Affinity/OldAffinityLink"));

// The pages of the radar share one file.
const radar = () => import("./scenes/Radar");
const RadarArtists = lazy(async () => ({
  default: (await radar()).RadarArtists,
}));
const RadarConcerts = lazy(async () => ({
  default: (await radar()).RadarConcerts,
}));
const RadarReleases = lazy(async () => ({
  default: (await radar()).RadarReleases,
}));
const RadarSettings = lazy(async () => ({
  default: (await radar()).RadarSettings,
}));

interface PageRoute {
  path: string;
  element: ReactNode;
}

/** All pages that need a signed-in user. Add new pages here. */
export const privateRoutes: PageRoute[] = [
  { path: "/", element: <Home /> },
  { path: "/recap", element: <Recaps /> },
  { path: "/recap/:period", element: <RecapStory /> },
  { path: "/insights/:view?", element: <Insights /> },
  { path: "/radar", element: <RadarConcerts /> },
  { path: "/radar/releases", element: <RadarReleases /> },
  { path: "/radar/artists", element: <RadarArtists /> },
  { path: "/radar/settings", element: <RadarSettings /> },
  { path: "/history", element: <History /> },
  { path: "/sessions", element: <Sessions /> },
  { path: "/all", element: <AllStatistics /> },
  { path: "/top/:kind", element: <Charts /> },
  { path: "/collaborative/affinity", element: <Affinity /> },
  { path: "/collaborative/top/:kind/:mode", element: <OldAffinityLink /> },
  { path: "/artist/:id", element: <Artist /> },
  { path: "/album/:id", element: <Album /> },
  { path: "/song/:id", element: <Song /> },
  { path: "/library/*", element: <Library /> },
  { path: "/playlists/*", element: <Playlists /> },
  { path: "/activity", element: <Activity /> },
  { path: "/settings/:tab?", element: <Settings /> },
  { path: "/benchmarks", element: <Benchmarks /> },
];

export const publicRoutes: PageRoute[] = [
  { path: "/login", element: <Login /> },
  { path: "/logout", element: <Logout /> },
  { path: "/registrations-disabled", element: <RegistrationsDisabled /> },
  // The server handles this address, unless its API_ENDPOINT is wrong.
  { path: "/oauth/spotify", element: <ApiEndpointSetToFrontend /> },
  { path: "*", element: <NotFound /> },
];
