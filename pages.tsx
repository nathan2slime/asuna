import {
  BookmarkSquareBold,
  CalendarBold,
  ChartBold,
  ClapperboardPlayBold,
  DownloadBold,
  HistoryBold,
  LibraryBold,
  ListBold,
  MagnifierBold,
  PlayCircleBold,
  Widget4Bold,
} from "icon-solar";
import { View } from "nsh";
import type { MediaDetectionState } from "~/hooks/use-media-detection";
import { Index } from "~/screens";
import { LibraryScreen } from "~/screens/library-screen";
import { MediaScreen } from "~/screens/media-screen";

export const pages = [
  {
    path: "/",
    label: "Overview",
    icon: Widget4Bold,
    color: "lavender",
    render: () => <Index />,
  },
  {
    path: "/anime",
    label: "Anime",
    icon: LibraryBold,
    color: "sakura",
    render: () => <LibraryScreen category="Anime" />,
  },
  {
    path: "/manga",
    label: "Manga",
    icon: BookmarkSquareBold,
    color: "sakura",
    render: () => <LibraryScreen category="Manga" />,
  },
  {
    path: "/media",
    label: "Media",
    icon: PlayCircleBold,
    color: "mint",
    render: (media: MediaDetectionState) => <MediaScreen media={media} />,
  },
] as const;

export const sidebar = [
  {
    path: "/",
    label: "Now Playing",
    icon: ClapperboardPlayBold,
    color: "mint",
    render: (media: MediaDetectionState) => <MediaScreen media={media} />,
  },
  {
    path: "/anime",
    label: "Anime List",
    icon: ListBold,
    color: "sakura",
    render: () => <LibraryScreen category="Anime" />,
  },
  {
    path: "/history",
    label: "History",
    icon: HistoryBold,
    color: "lavender",
    render: () => <View />,
  },
  {
    path: "/statistics",
    label: "Statistics",
    icon: ChartBold,
    color: "sky",
    render: () => <View />,
  },
  {
    path: "/search",
    label: "Search",
    icon: MagnifierBold,
    color: "peach",
    render: () => <View />,
  },
  {
    path: "/seasons",
    label: "Seasons",
    icon: CalendarBold,
    color: "lemon",
    render: () => <View />,
  },
  {
    path: "/torrents",
    label: "Torrents",
    icon: DownloadBold,
    color: "lavender",
    render: () => <View />,
  },
] as const;

export type AppRoute = (typeof pages)[number]["path"];
export const homePath = pages[0].path;
