import {
  getBackgroundMonitorStatus,
  hasNotificationAccess,
  type MediaSession,
  monitorMediaSessions,
  openNotificationSettings,
  startBackgroundMonitor,
} from "media-detection";
import { cleanup, platform, signal } from "nsh";

export type MediaDetectionState = ReturnType<typeof useMediaDetection>;

export function useMediaDetection(intervalMs: number) {
  const sessions = signal<MediaSession[]>([]);
  const error = signal("");
  const access = signal<boolean | null>(null);
  const reportError = (cause: unknown) => {
    error.set(cause instanceof Error ? cause.message : String(cause));
  };

  if (platform.os === "windows" || platform.os === "linux") {
    const stop = monitorMediaSessions({
      intervalMs,
      onSnapshot(snapshot) {
        sessions.set(snapshot);
        error.set("");
      },
      onStart() {},
      onEnd() {},
      onError: reportError,
    });
    cleanup(stop);
  } else if (platform.os === "android") {
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const update = async () => {
      try {
        const allowed = await hasNotificationAccess();
        if (disposed) return;
        access.set(allowed);
        if (!allowed) {
          sessions.set([]);
          error.set("");
          return;
        }

        const status = await getBackgroundMonitorStatus();
        if (disposed) return;
        sessions.set(status.sessions);
        error.set(status.error ?? "");
        if (!status.requested && !status.running && !status.stopping) {
          await startBackgroundMonitor(intervalMs);
        }
      } catch (cause) {
        if (!disposed) reportError(cause);
      } finally {
        if (!disposed) timer = setTimeout(update, intervalMs);
      }
    };

    void update();
    // Only the UI poll belongs to this owner. The Android service outlives it.
    cleanup(() => {
      disposed = true;
      if (timer !== undefined) clearTimeout(timer);
    });
  }

  return {
    sessions,
    error,
    access,
    openSettings: () => openNotificationSettings().catch(reportError),
  };
}
