package io.github.nannolo45.everyday;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Paint;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONObject;

/** The Home-screen widget: today's list from the last copy of the plan (Snapshot), ticks, and a + that opens the app. */
public class TodayWidget extends AppWidgetProvider {

    private static final String TICK = "io.github.nannolo45.everyday.TICK";
    // Heights in dp, as in widget_today.xml and widget_row.xml.
    private static final int FRAME = 56; // padding and title
    private static final int ADD = 48;
    private static final int ROW = 46;
    private static final int NOTE = 38;

    @Override
    public void onReceive(Context ctx, Intent intent) {
        if (TICK.equals(intent.getAction())) {
            String id = intent.getStringExtra("id");
            boolean on = intent.getBooleanExtra("on", true);
            new Snapshot(ctx).addTap(on ? "done" : "undone", id);
            if (on) Reminders.dismiss(ctx, id);
            redraw(ctx);
            PhonePlugin.tapped();
            return;
        }
        super.onReceive(ctx, intent);
    }

    @Override
    public void onUpdate(Context ctx, AppWidgetManager wm, int[] ids) { for (int id : ids) draw(ctx, wm, id); }

    @Override
    public void onAppWidgetOptionsChanged(Context ctx, AppWidgetManager wm, int id, Bundle options) { draw(ctx, wm, id); }

    static void redraw(Context ctx) {
        AppWidgetManager wm = AppWidgetManager.getInstance(ctx);
        if (wm == null) return;
        for (int id : wm.getAppWidgetIds(new ComponentName(ctx, TodayWidget.class))) draw(ctx, wm, id);
    }

    private static void draw(Context ctx, AppWidgetManager wm, int widget) {
        // Android gives two heights: the smaller is for landscape, the larger for portrait.
        Bundle o = wm.getAppWidgetOptions(widget);
        int low = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0);
        int high = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0);
        if (high <= 0) high = low > 0 ? low : FRAME + ADD + 4 * ROW;
        RemoteViews portrait = build(ctx, high);
        wm.updateAppWidget(widget, low <= 0 || low == high ? portrait : new RemoteViews(build(ctx, low), portrait));
    }

    static RemoteViews build(Context ctx, int height) {
        boolean add = height >= FRAME + ADD + ROW; // too short for both: the list matters more than the field
        int free = height - FRAME - (add ? ADD : 0);
        int room = Math.max(1, free / ROW);
        Snapshot s = new Snapshot(ctx);
        JSONObject data = s.read();
        JSONObject days = data.optJSONObject("days");
        JSONObject day = days == null ? null : days.optJSONObject(LocalDate.now().toString());
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_today);
        v.setTextViewText(R.id.widget_title, Snapshot.word(data, "today", ctx.getString(R.string.widget_today)));
        v.setTextViewText(R.id.widget_add, Snapshot.word(data, "add", ctx.getString(R.string.widget_add)));
        v.setViewVisibility(R.id.widget_add, add ? View.VISIBLE : View.GONE);
        v.setOnClickPendingIntent(R.id.widget_head, Reminders.open(ctx, "open", ""));
        v.setOnClickPendingIntent(R.id.widget_add, Reminders.open(ctx, "add", ""));
        v.removeAllViews(R.id.widget_rows);

        Map<String, Boolean> ticks = s.ticks();
        List<JSONObject> open = new ArrayList<>();
        List<JSONObject> all = new ArrayList<>();
        int ticked = 0;
        int count = 0;
        JSONArray rows = day == null ? null : day.optJSONArray("rows");
        for (int i = 0; rows != null && i < rows.length(); i++) {
            JSONObject r = rows.optJSONObject(i);
            if (r == null) continue;
            Boolean tap = ticks.get(r.optString("id"));
            boolean done = tap != null ? tap : r.optBoolean("done");
            try { r.put("done", done); } catch (org.json.JSONException e) { continue; }
            all.add(r);
            if (!done) open.add(r);
            if (r.optString("id").isEmpty()) continue; // appointments from Google have nothing to tick
            count++;
            if (done) ticked++;
        }
        v.setTextViewText(R.id.widget_count, count == 0 ? (day == null ? "" : day.optString("name"))
            : Snapshot.word(data, "count", "{d}/{n}").replace("{d}", String.valueOf(ticked)).replace("{n}", String.valueOf(count)));

        // What doesn't fit: the done ones go first, then the last of the day.
        List<JSONObject> show = all.size() <= room ? all : open;
        int fits = show.size() <= room ? show.size() : Math.max(1, (free - NOTE) / ROW);
        for (int i = 0; i < fits; i++) v.addView(R.id.widget_rows, row(ctx, show.get(i)));
        String note = "";
        if (day == null) note = Snapshot.word(data, "old", ctx.getString(R.string.widget_old));
        else if (all.isEmpty()) note = Snapshot.word(data, "empty", "");
        else if (show.size() > fits && free >= fits * ROW + NOTE) note = Snapshot.word(data, "more", "+{n}").replace("{n}", String.valueOf(show.size() - fits));
        v.setTextViewText(R.id.widget_note, note);
        v.setViewVisibility(R.id.widget_note, note.isEmpty() ? View.GONE : View.VISIBLE);
        v.setOnClickPendingIntent(R.id.widget_note, Reminders.open(ctx, "open", ""));
        return v;
    }

    private static RemoteViews row(Context ctx, JSONObject r) {
        String id = r.optString("id");
        boolean done = r.optBoolean("done");
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_row);
        // Two titles with their colours in the layout: a colour set from here would stay the same when the phone
        // switches between light and dark.
        int title = done ? R.id.row_title_done : R.id.row_title;
        v.setViewVisibility(R.id.row_title, done ? View.GONE : View.VISIBLE);
        v.setViewVisibility(R.id.row_title_done, done ? View.VISIBLE : View.GONE);
        v.setTextViewText(title, r.optString("title"));
        if (done) v.setInt(title, "setPaintFlags", Paint.STRIKE_THRU_TEXT_FLAG | Paint.ANTI_ALIAS_FLAG);
        v.setTextViewText(R.id.row_sub, r.optString("sub"));
        v.setViewVisibility(R.id.row_sub, r.optString("sub").isEmpty() ? View.GONE : View.VISIBLE);
        v.setTextViewText(R.id.row_time, r.optString("time"));
        boolean tick = r.optBoolean("tick");
        v.setImageViewResource(R.id.row_tick, !tick ? R.drawable.widget_dot : done ? R.drawable.widget_tick_on : R.drawable.widget_tick_off);
        int color;
        try { color = Color.parseColor(r.optString("color")); } catch (IllegalArgumentException e) { color = 0xff22686c; }
        v.setInt(R.id.row_tick, "setColorFilter", color);
        v.setOnClickPendingIntent(R.id.row_body, Reminders.open(ctx, "open", id));
        if (tick) {
            Uri uri = new Uri.Builder().scheme("everyday").authority(done ? "untick" : "tick").appendPath(id).build();
            v.setContentDescription(R.id.row_tick, r.optString("title"));
            v.setOnClickPendingIntent(R.id.row_tick, PendingIntent.getBroadcast(ctx, 0,
                new Intent(ctx, TodayWidget.class).setAction(TICK).setData(uri).putExtra("id", id).putExtra("on", !done),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        }
        return v;
    }
}
