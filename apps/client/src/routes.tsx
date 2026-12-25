import { ReactNode } from "react";

import Activity from "./scenes/Activity";
import AlbumStats from "./scenes/AlbumStats";
import AllStats from "./scenes/AllStats";
import ArtistStats from "./scenes/ArtistStats";
import Benchmarks from "./scenes/Benchmarks";
import Affinity from "./scenes/Collaborative/Affinity";
import CollaborativeAlbums from "./scenes/Collaborative/Affinity/Albums";
import CollaborativeArtists from "./scenes/Collaborative/Affinity/Artists";
import CollaborativeSongs from "./scenes/Collaborative/Affinity/Songs";
import History from "./scenes/History";
import Home from "./scenes/Home";
import Library from "./scenes/Library";
import LongestSessions from "./scenes/LongestSessions";
import {
  RadarArtists,
  RadarConcerts,
  RadarReleases,
  RadarSettings,
} from "./scenes/Radar";
import Settings from "./scenes/Settings";
import Albums from "./scenes/Tops/Albums";
import Artists from "./scenes/Tops/Artists";
import Songs from "./scenes/Tops/Songs";
import TrackStats from "./scenes/TrackStats";

/** All pages that need a signed-in user. Add new pages here. */
export const privateRoutes: { path: string; element: ReactNode }[] = [
  { path: "/", element: <Home /> },
  { path: "/history", element: <History /> },
  { path: "/sessions", element: <LongestSessions /> },
  { path: "/all", element: <AllStats /> },
  { path: "/top/songs", element: <Songs /> },
  { path: "/top/albums", element: <Albums /> },
  { path: "/top/artists", element: <Artists /> },
  { path: "/collaborative/affinity", element: <Affinity /> },
  { path: "/collaborative/top/songs/:mode", element: <CollaborativeSongs /> },
  { path: "/collaborative/top/albums/:mode", element: <CollaborativeAlbums /> },
  {
    path: "/collaborative/top/artists/:mode",
    element: <CollaborativeArtists />,
  },
  { path: "/radar", element: <RadarConcerts /> },
  { path: "/radar/releases", element: <RadarReleases /> },
  { path: "/radar/artists", element: <RadarArtists /> },
  { path: "/radar/settings", element: <RadarSettings /> },
  { path: "/artist/:id", element: <ArtistStats /> },
  { path: "/album/:id", element: <AlbumStats /> },
  { path: "/song/:id", element: <TrackStats /> },
  { path: "/library/*", element: <Library /> },
  { path: "/activity", element: <Activity /> },
  { path: "/settings/*", element: <Settings /> },
  { path: "/benchmarks", element: <Benchmarks /> },
];
