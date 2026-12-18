import { BookmarkSquareBold, LibraryBold, PlayCircleBold, Widget4Bold } from "icon-solar";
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

export type AppRoute = (typeof pages)[number]["path"];
export const homePath = pages[0].path;
