import type { MediaSession } from "media-detection";
import { type Accessor, cleanup, computed, effect, platform } from "nsh";
import { Application, currentWindow, isAvailable as isDesktop, Tray } from "nsh/desktop";
import logo from "~/assets/asuna.png";

export function useSystemTray(sessions: Accessor<MediaSession[]>) {
  if (!isDesktop || (platform.os !== "windows" && platform.os !== "linux")) return;

  const win = currentWindow();
  const show = () => {
    win.show();
    win.focus();
  };
  win.set({ closeOnPress: false });
  win.on("closePress", () => win.hide());

  const title = computed(() => sessions().find((session) => session.state === "playing")?.title);
  effect(() => {
    Tray.set({
      icon: logo,
      tooltip: title() ? `Asuna: ${title()}` : "Asuna",
      onClick: show,
      menu: [
        { label: "Mostrar", onSelect: show },
        { label: "Sair", onSelect: () => Application.quit() },
      ],
    });
  });
  cleanup(() => Tray.set(null));
}
