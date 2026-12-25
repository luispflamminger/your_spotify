import {
  AlbumOutlined,
  BarChartOutlined,
  History as HistoryIcon,
  HomeOutlined,
  InsightsOutlined,
  LibraryMusicOutlined,
  MusicNoteOutlined,
  NotificationsNoneOutlined,
  PeopleOutlined,
  PersonOutlined,
  QueueMusicOutlined,
  SettingsOutlined,
  TimerOutlined,
} from "@mui/icons-material";
import { ReactNode } from "react";

export interface NavigationLink {
  to: string;
  label: string;
  icon: ReactNode;
  /** Shown in the bar at the bottom on a phone. At most four links. */
  tab?: boolean;
  /** Only the owner of the data can use the page, not a guest. */
  ownerOnly?: boolean;
  /** Needs the "affinity" preference of the server. */
  affinity?: boolean;
}

export interface NavigationGroup {
  label?: string;
  links: NavigationLink[];
}

/** The sidebar, the phone menu and the command palette use this list. */
export const navigation: NavigationGroup[] = [
  {
    links: [
      { to: "/", label: "Home", icon: <HomeOutlined />, tab: true },
      {
        to: "/insights",
        label: "Insights",
        icon: <InsightsOutlined />,
        tab: true,
        ownerOnly: true,
      },
    ],
  },
  {
    label: "Charts",
    links: [
      { to: "/top/songs", label: "Songs", icon: <MusicNoteOutlined /> },
      { to: "/top/artists", label: "Artists", icon: <PersonOutlined /> },
      { to: "/top/albums", label: "Albums", icon: <AlbumOutlined /> },
      { to: "/history", label: "History", icon: <HistoryIcon /> },
      { to: "/sessions", label: "Longest sessions", icon: <TimerOutlined /> },
      { to: "/all", label: "All statistics", icon: <BarChartOutlined /> },
      {
        to: "/collaborative/affinity",
        label: "Affinity",
        icon: <PeopleOutlined />,
        ownerOnly: true,
        affinity: true,
      },
    ],
  },
  {
    label: "Library",
    links: [
      {
        to: "/library",
        label: "Library",
        icon: <LibraryMusicOutlined />,
        tab: true,
        ownerOnly: true,
      },
      {
        to: "/playlists",
        label: "Playlists",
        icon: <QueueMusicOutlined />,
        ownerOnly: true,
      },
    ],
  },
  {
    links: [
      {
        to: "/activity",
        label: "Activity",
        icon: <NotificationsNoneOutlined />,
        ownerOnly: true,
      },
      {
        to: "/settings/account",
        label: "Settings",
        icon: <SettingsOutlined />,
        ownerOnly: true,
      },
    ],
  },
];
