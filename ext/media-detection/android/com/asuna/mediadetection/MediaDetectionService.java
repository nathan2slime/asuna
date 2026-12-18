package com.asuna.mediadetection;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.media.MediaMetadata;
import android.media.session.MediaController;
import android.media.session.MediaSessionManager;
import android.media.session.PlaybackState;
import android.provider.Settings;
import android.service.notification.NotificationListenerService;
import org.json.JSONArray;
import org.json.JSONObject;

public final class MediaDetectionService extends NotificationListenerService {
    static ComponentName component(Context context) {
        return new ComponentName(context, MediaDetectionService.class);
    }

    public static String hasAccess(Context context) {
        String enabled = Settings.Secure.getString(context.getContentResolver(), "enabled_notification_listeners");
        if (enabled != null) {
            for (String entry : enabled.split(":")) {
                if (component(context).equals(ComponentName.unflattenFromString(entry))) return "true";
            }
        }
        return "false";
    }

    public static String openSettings(Context context) {
        try {
            Intent intent = new Intent("android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS");
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
            return "ok";
        } catch (RuntimeException e) {
            return e.toString();
        }
    }

    static Object text(MediaMetadata metadata, String key) {
        if (metadata == null) return JSONObject.NULL;
        CharSequence value = metadata.getText(key);
        return value == null || value.length() == 0 ? JSONObject.NULL : value.toString();
    }

    static String state(PlaybackState state) {
        if (state == null) return "unknown";
        switch (state.getState()) {
            case PlaybackState.STATE_PLAYING: return "playing";
            case PlaybackState.STATE_PAUSED: return "paused";
            case PlaybackState.STATE_STOPPED: return "stopped";
            case PlaybackState.STATE_BUFFERING:
            case PlaybackState.STATE_CONNECTING:
            case PlaybackState.STATE_FAST_FORWARDING:
            case PlaybackState.STATE_REWINDING:
            case PlaybackState.STATE_SKIPPING_TO_NEXT:
            case PlaybackState.STATE_SKIPPING_TO_PREVIOUS:
            case PlaybackState.STATE_SKIPPING_TO_QUEUE_ITEM: return "changing";
            default: return "unknown";
        }
    }

    public static String snapshot(Context context) {
        try {
            if (!"true".equals(hasAccess(context))) {
                return new JSONObject().put("error", "Notification listener access is not enabled").toString();
            }
            MediaSessionManager manager = (MediaSessionManager) context.getSystemService(Context.MEDIA_SESSION_SERVICE);
            if (manager == null) throw new IllegalStateException("MediaSessionManager unavailable");
            JSONArray sessions = new JSONArray();
            for (MediaController controller : manager.getActiveSessions(component(context))) {
                MediaMetadata metadata = controller.getMetadata();
                Object artist = text(metadata, MediaMetadata.METADATA_KEY_ARTIST);
                JSONArray artists = new JSONArray();
                if (artist != JSONObject.NULL) artists.put(artist);
                sessions.put(new JSONObject()
                    .put("sourceId", controller.getPackageName())
                    .put("sourceName", JSONObject.NULL)
                    .put("state", state(controller.getPlaybackState()))
                    .put("title", text(metadata, MediaMetadata.METADATA_KEY_TITLE))
                    .put("artists", artists)
                    .put("album", text(metadata, MediaMetadata.METADATA_KEY_ALBUM)));
            }
            return new JSONObject().put("sessions", sessions).toString();
        } catch (Exception e) {
            try { return new JSONObject().put("error", e.toString()).toString(); }
            catch (Exception ignored) { return "{\"error\":\"Android media detection failed\"}"; }
        }
    }

    public static String start(Context context, long intervalMs) {
        return MediaMonitorService.start(context, intervalMs);
    }

    public static String stop(Context context) {
        return MediaMonitorService.stop(context);
    }

    public static String status(Context context) {
        return MediaMonitorService.status(context);
    }

    public static String drain(Context context) {
        return MediaMonitorService.drain(context);
    }
}
