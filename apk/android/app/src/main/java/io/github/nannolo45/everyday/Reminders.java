package io.github.nannolo45.everyday;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * The reminders. One alarm at a time: when it rings, what is due is shown and the next one is set. It also rings just
 * after midnight, so the widget moves to the new day. Android forgets alarms at a restart, so they are set again then.
 */
public class Reminders extends BroadcastReceiver {

    static final String RING = "io.github.nannolo45.everyday.RING";
    static final String DONE = "io.github.nannolo45.everyday.DONE";
    private static final String CHANNEL = "reminders";
    private static final long LATE = 60 * 60_000L; // after a phone was off: no older reminders than this

    @Override
    public void onReceive(Context ctx, Intent intent) {
        String action = intent.getAction();
        if (DONE.equals(action)) {
            String id = intent.getStringExtra("id");
            new Snapshot(ctx).addTap("done", id);
            dismiss(ctx, id);
            TodayWidget.redraw(ctx);
            PhonePlugin.tapped();
            return;
        }
        ring(ctx); // RING, a restart, a new version, or the clock changed
        TodayWidget.redraw(ctx);
    }

    /** A new copy of the plan arrived. */
    static void update(Context ctx, String json) throws org.json.JSONException {
        show(ctx); // whatever is due in the old copy first
        Snapshot s = new Snapshot(ctx);
        s.save(json);
        s.forgetTaken();
        clearStale(ctx);
        plan(ctx);
    }

    private static void ring(Context ctx) { show(ctx); plan(ctx); }

    private static String key(JSONObject r) { return r.optString("id") + "@" + r.optString("date") + " " + r.optInt("min"); }

    private static synchronized void show(Context ctx) {
        Snapshot s = new Snapshot(ctx);
        long now = System.currentTimeMillis();
        long from = s.prefs().getLong("checked", now);
        if (from > now) from = now; // the clock was moved back
        from = Math.max(from, now - LATE);
        JSONObject data = s.read();
        JSONArray all = data.optJSONArray("reminders");
        Map<String, Boolean> ticks = s.ticks();
        Set<String> shown = new HashSet<>(s.prefs().getStringSet("shown", new HashSet<>()));
        for (int i = 0; all != null && i < all.length(); i++) {
            JSONObject r = all.optJSONObject(i);
            if (r == null || Boolean.TRUE.equals(ticks.get(r.optString("id")))) continue;
            try {
                long at = Snapshot.millis(r.getString("date"), r.getInt("min"));
                if (at <= from || at > now) continue;
                notify(ctx, data, r);
                shown.add(key(r));
            } catch (Exception e) { /* one bad reminder doesn't stop the others */ }
        }
        s.prefs().edit().putLong("checked", now).putStringSet("shown", shown).commit();
    }

    private static void plan(Context ctx) {
        AlarmManager am = ctx.getSystemService(AlarmManager.class);
        Snapshot s = new Snapshot(ctx);
        long now = System.currentTimeMillis();
        long next = LocalDate.now().plusDays(1).atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli() + 1000;
        JSONArray all = s.read().optJSONArray("reminders");
        for (int i = 0; all != null && i < all.length(); i++) {
            JSONObject r = all.optJSONObject(i);
            if (r == null) continue;
            try {
                long at = Snapshot.millis(r.getString("date"), r.getInt("min"));
                if (at > now && at < next) next = at;
            } catch (Exception e) { /* skipped */ }
        }
        PendingIntent pi = PendingIntent.getBroadcast(ctx, 0, new Intent(ctx, Reminders.class).setAction(RING),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        if (Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms()) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, pi);
        else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, pi);
    }

    private static void notify(Context ctx, JSONObject data, JSONObject r) throws Exception {
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL, Snapshot.word(data, "channel", "Reminders"), NotificationManager.IMPORTANCE_HIGH));
        String id = r.getString("id");
        JSONObject start = r.getJSONObject("start");
        Notification.Builder n = new Notification.Builder(ctx, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_everyday)
            .setColor(0xff22686c)
            .setContentTitle(r.optString("title"))
            .setContentText(r.optString("text"))
            .setStyle(new Notification.BigTextStyle().bigText(r.optString("text")))
            .setCategory(Notification.CATEGORY_REMINDER)
            .setWhen(Snapshot.millis(start.getString("date"), start.getInt("min"))) // Android writes «in 15 min» from this
            .setShowWhen(true)
            .setAutoCancel(true)
            .setContentIntent(open(ctx, "open", id));
        PendingIntent done = PendingIntent.getBroadcast(ctx, 0,
            new Intent(ctx, Reminders.class).setAction(DONE).setData(uri("done", id)).putExtra("id", id),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        n.addAction(new Notification.Action.Builder(null, Snapshot.word(data, "done", "Done"), done).build());
        n.addAction(new Notification.Action.Builder(null, Snapshot.word(data, "start", "Start"), open(ctx, "start", id)).build());
        if (r.optBoolean("snooze", true)) n.addAction(new Notification.Action.Builder(null, Snapshot.word(data, "snooze", "Snooze"), open(ctx, "snooze", id)).build());
        nm.notify(id, 1, n.build());
    }

    private static Uri uri(String act, String id) { return new Uri.Builder().scheme("everyday").authority(act).appendPath(id == null ? "" : id).build(); }

    /** Opens the app on something; MainActivity passes it to the web app. */
    static PendingIntent open(Context ctx, String act, String id) {
        Intent i = new Intent(ctx, MainActivity.class).setAction(MainActivity.TAP).setData(uri(act, id))
            .putExtra("act", act).putExtra("id", id).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(ctx, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static void dismiss(Context ctx, String id) {
        if (id != null) ctx.getSystemService(NotificationManager.class).cancel(id, 1);
    }

    /** Notifications of things since done, moved or deleted go away. */
    private static synchronized void clearStale(Context ctx) {
        Snapshot s = new Snapshot(ctx);
        Set<String> shown = s.prefs().getStringSet("shown", new HashSet<>());
        if (shown.isEmpty()) return;
        Set<String> live = new HashSet<>();
        JSONArray all = s.read().optJSONArray("reminders");
        for (int i = 0; all != null && i < all.length(); i++) if (all.optJSONObject(i) != null) live.add(key(all.optJSONObject(i)));
        Set<String> keep = new HashSet<>();
        for (String k : shown) if (live.contains(k)) keep.add(k); else dismiss(ctx, k.substring(0, k.lastIndexOf('@')));
        s.prefs().edit().putStringSet("shown", keep).commit();
    }
}
