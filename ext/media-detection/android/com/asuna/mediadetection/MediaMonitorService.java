package com.asuna.mediadetection;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.media.MediaMetadata;
import android.media.session.MediaController;
import android.media.session.MediaSession;
import android.media.session.MediaSessionManager;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.HashMap;
import java.util.Map;

public final class MediaMonitorService extends Service {
    private static final Object LOCK = new Object();
    private static final String PREFS = "media_monitor";
    private static final String CHANNEL = "media_monitor";
    private static final int NOTIFICATION_ID = 12731;
    private static final long MIN_INTERVAL = 1000;
    private static final int MAX_EVENTS = 500;
    private static boolean requested;
    private static boolean running;
    private static boolean stopping;
    private static long interval;
    private static String error;
    private static JSONArray sessions = new JSONArray();
    private HandlerThread thread;
    private Handler handler;
    private final Map<MediaSession.Token, JSONObject> previous = new HashMap<>();

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static String failure(Exception e) {
        try { return new JSONObject().put("error", e.toString()).toString(); }
        catch (Exception ignored) { return "{\"error\":\"Media monitor failed\"}"; }
    }

    public static String start(Context context, long intervalMs) {
        synchronized (LOCK) {
            boolean startedHere = false;
            try {
                if (intervalMs < MIN_INTERVAL) throw new IllegalArgumentException("intervalMs must be at least 1000");
                if (!"true".equals(MediaDetectionService.hasAccess(context))) {
                    throw new SecurityException("Notification listener access is not enabled");
                }
                if (requested || stopping) throw new IllegalStateException("Monitor already started, starting or stopping");
                interval = intervalMs;
                error = null;
                requested = true;
                startedHere = true;
                Intent intent = new Intent(context, MediaMonitorService.class);
                if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(intent);
                else context.startService(intent);
                return new JSONObject().put("accepted", true).toString();
            } catch (Exception e) {
                if (startedHere) { requested = false; error = e.toString(); }
                return failure(e);
            }
        }
    }

    public static String stop(Context context) {
        synchronized (LOCK) {
            try {
                if (requested) {
                    stopping = true;
                    try {
                        if (!context.stopService(new Intent(context, MediaMonitorService.class))) stopping = false;
                    } catch (RuntimeException e) {
                        stopping = false;
                        throw e;
                    }
                }
                requested = false;
                running = false;
                return new JSONObject().put("stopped", true).toString();
            } catch (Exception e) { return failure(e); }
        }
    }

    public static String status(Context context) {
        synchronized (LOCK) {
            try {
                SharedPreferences store = prefs(context);
                JSONArray queue = new JSONArray(store.getString("events", "[]"));
                return new JSONObject().put("requested", requested).put("running", running).put("stopping", stopping)
                    .put("intervalMs", interval).put("queued", queue.length())
                    .put("sessions", sessions)
                    .put("overflow", store.getBoolean("overflow", false))
                    .put("error", error == null ? JSONObject.NULL : error).toString();
            } catch (Exception e) { return failure(e); }
        }
    }

    public static String drain(Context context) {
        synchronized (LOCK) {
            try {
                SharedPreferences store = prefs(context);
                JSONArray queue = new JSONArray(store.getString("events", "[]"));
                String result = new JSONObject().put("events", queue)
                    .put("overflow", store.getBoolean("overflow", false)).toString();
                if (!store.edit().putString("events", "[]").putBoolean("overflow", false).commit()) {
                    throw new IllegalStateException("Could not persist drained queue");
                }
                return result;
            } catch (Exception e) { return failure(e); }
        }
    }

    @Override public void onCreate() {
        super.onCreate();
        thread = new HandlerThread("media-monitor");
        thread.start();
        handler = new Handler(thread.getLooper());
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        synchronized (LOCK) {
            if (!requested) { stopSelf(startId); return START_NOT_STICKY; }
            try {
                NotificationManager manager = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
                if (manager == null) throw new IllegalStateException("NotificationManager unavailable");
                Notification.Builder builder;
                if (Build.VERSION.SDK_INT >= 26) {
                    manager.createNotificationChannel(new NotificationChannel(CHANNEL, "Media monitoring", NotificationManager.IMPORTANCE_LOW));
                    builder = new Notification.Builder(this, CHANNEL);
                } else {
                    builder = new Notification.Builder(this);
                }
                builder.setContentTitle("Media monitoring active")
                    .setContentText("Monitoring playback on this device")
                    .setSmallIcon(android.R.drawable.ic_media_play).setOngoing(true)
                    .setCategory(Notification.CATEGORY_SERVICE);
                Intent launch = getPackageManager().getLaunchIntentForPackage(getPackageName());
                if (launch != null) {
                    int pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT;
                    if (Build.VERSION.SDK_INT >= 23) pendingFlags |= PendingIntent.FLAG_IMMUTABLE;
                    builder.setContentIntent(PendingIntent.getActivity(this, 0, launch, pendingFlags));
                }
                Notification notification = builder.build();
                if (Build.VERSION.SDK_INT >= 34) {
                    startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
                } else {
                    startForeground(NOTIFICATION_ID, notification);
                }
                running = true;
                handler.removeCallbacksAndMessages(null);
                handler.post(poll);
            } catch (Exception e) {
                error = e.toString();
                requested = false;
                running = false;
                stopping = true;
                stopSelf(startId);
            }
        }
        return START_NOT_STICKY;
    }

    private final Runnable poll = new Runnable() {
        @Override public void run() {
            synchronized (LOCK) {
                if (!running || !requested) return;
                try {
                    if (!"true".equals(MediaDetectionService.hasAccess(MediaMonitorService.this))) {
                        throw new SecurityException("Notification listener access is not enabled");
                    }
                    MediaSessionManager manager = (MediaSessionManager) getSystemService(MEDIA_SESSION_SERVICE);
                    if (manager == null) throw new IllegalStateException("MediaSessionManager unavailable");
                    Map<MediaSession.Token, JSONObject> current = new HashMap<>();
                    JSONArray snapshot = new JSONArray();
                    for (MediaController controller : manager.getActiveSessions(MediaDetectionService.component(MediaMonitorService.this))) {
                        MediaMetadata metadata = controller.getMetadata();
                        String state = MediaDetectionService.state(controller.getPlaybackState());
                        MediaSession.Token token = controller.getSessionToken();
                        Object artist = MediaDetectionService.text(metadata, MediaMetadata.METADATA_KEY_ARTIST);
                        JSONArray artists = new JSONArray();
                        if (artist != JSONObject.NULL) artists.put(artist);
                        JSONObject session = new JSONObject().put("sourceId", controller.getPackageName())
                            .put("sourceName", JSONObject.NULL).put("state", state)
                            .put("title", MediaDetectionService.text(metadata, MediaMetadata.METADATA_KEY_TITLE))
                            .put("artists", artists)
                            .put("album", MediaDetectionService.text(metadata, MediaMetadata.METADATA_KEY_ALBUM));
                        snapshot.put(session);
                        if ("playing".equals(state)) {
                            current.put(token, session);
                        } else if (("changing".equals(state) || "unknown".equals(state)) && previous.containsKey(token)) {
                            current.put(token, previous.get(token));
                        }
                    }
                    SharedPreferences store = prefs(MediaMonitorService.this);
                    JSONArray events = new JSONArray(store.getString("events", "[]"));
                    int size = events.length();
                    long now = System.currentTimeMillis();
                    for (Map.Entry<MediaSession.Token, JSONObject> entry : previous.entrySet()) {
                        JSONObject next = current.get(entry.getKey());
                        if (next == null || !sameTrack(entry.getValue(), next)) events.put(event("end", now, entry.getValue()));
                    }
                    for (Map.Entry<MediaSession.Token, JSONObject> entry : current.entrySet()) {
                        JSONObject old = previous.get(entry.getKey());
                        if (old == null || !sameTrack(old, entry.getValue())) events.put(event("start", now, entry.getValue()));
                    }
                    if (events.length() != size || events.length() > MAX_EVENTS) {
                        boolean overflow = store.getBoolean("overflow", false) || events.length() > MAX_EVENTS;
                        JSONArray bounded = new JSONArray();
                        for (int i = Math.max(0, events.length() - MAX_EVENTS); i < events.length(); i++) {
                            bounded.put(events.get(i));
                        }
                        if (!store.edit().putString("events", bounded.toString()).putBoolean("overflow", overflow).commit()) {
                            throw new IllegalStateException("Could not persist event queue");
                        }
                    }
                    previous.clear();
                    previous.putAll(current);
                    sessions = snapshot;
                    error = null;
                } catch (Exception e) {
                    error = e.toString();
                }
                if (running && requested) handler.postDelayed(this, interval);
            }
        }
    };

    private static boolean sameTrack(JSONObject a, JSONObject b) throws Exception {
        return a.get("title").equals(b.get("title")) && a.get("album").equals(b.get("album"))
            && a.getJSONArray("artists").toString().equals(b.getJSONArray("artists").toString());
    }

    private static JSONObject event(String type, long timestamp, JSONObject session) throws Exception {
        return new JSONObject().put("type", type).put("timestampMs", timestamp)
            .put("session", session);
    }

    @Override public void onDestroy() {
        synchronized (LOCK) {
            running = false;
            sessions = new JSONArray();
            requested = false;
            stopping = false;
            if (handler != null) handler.removeCallbacksAndMessages(null);
            if (thread != null) thread.quitSafely();
        }
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) { return null; }
}
