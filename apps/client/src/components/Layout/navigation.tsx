import {
  AutoAwesomeMosaicOutlined,
  BarChartOutlined,
  EmojiEventsOutlined,
  History as HistoryIcon,
  HomeOutlined,
  InsightsOutlined,
  LibraryMusicOutlined,
  NotificationsNoneOutlined,
  PeopleOutlined,
  QueueMusicOutlined,
  RadarOutlined,
  SettingsOutlined,
  TimerOutlined,
} from "@mui/icons-material";
import { ReactNode } from "react";

export interface NavigationLink {
  to: string;
  label: string;
  icon: ReactNode;
  /** All addresses below this one belong to the link. Default: `to`. */
  section?: string;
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
      { to: "/recap", label: "Recap", icon: <AutoAwesomeMosaicOutlined /> },
      {
        to: "/insights",
        label: "Insights",
        icon: <InsightsOutlined />,
        tab: true,
        ownerOnly: true,
      },
      {
        to: "/radar",
        label: "Radar",
        icon: <RadarOutlined />,
        tab: true,
        ownerOnly: true,
      },
    ],
  },
  {
    label: "Your listening",
    links: [
      {
        to: "/top/songs",
        label: "Charts",
        icon: <EmojiEventsOutlined />,
        section: "/top",
      },
      { to: "/history", label: "History", icon: <HistoryIcon /> },
      { to: "/all", label: "Statistics", icon: <BarChartOutlined /> },
      { to: "/sessions", label: "Longest sessions", icon: <TimerOutlined /> },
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
        section: "/settings",
      },
    ],
  },
];
