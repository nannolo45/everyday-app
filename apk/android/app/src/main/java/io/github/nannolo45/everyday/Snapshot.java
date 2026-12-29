package io.github.nannolo45.everyday;

import android.content.Context;
import android.content.SharedPreferences;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.HashMap;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * What the web app (js/phone.js) last told Android about the plan, and what you tapped since on a notification or on
 * the widget. The taps wait here until the web app takes them; until then they are drawn over the copy.
 */
final class Snapshot {

    private static final Object LOCK = new Object();

    private final SharedPreferences prefs;

    Snapshot(Context ctx) { prefs = ctx.getSharedPreferences("EverydayPhone", Context.MODE_PRIVATE); }

    SharedPreferences prefs() { return prefs; }

    void save(String json) throws JSONException {
        new JSONObject(json); // nothing unreadable is kept
        prefs.edit().putString("data", json).commit();
    }

    JSONObject read() {
        try { return new JSONObject(prefs.getString("data", "{}")); } catch (JSONException e) { return new JSONObject(); }
    }

    static String word(JSONObject data, String key, String otherwise) {
        JSONObject words = data.optJSONObject("words");
        return words == null ? otherwise : words.optString(key, otherwise);
    }

    // ---------- taps ----------

    void addTap(String act, String id) {
        synchronized (LOCK) {
            JSONArray all = taps();
            JSONObject t = new JSONObject();
            try { t.put("act", act).put("id", id == null ? "" : id).put("date", LocalDate.now().toString()); } catch (JSONException e) { return; }
            all.put(t);
            prefs.edit().putString("taps", all.toString()).commit();
        }
    }

    JSONArray takeTaps() {
        synchronized (LOCK) {
            JSONArray all = taps();
            // Kept as «taken» until the next copy arrives, so a tick doesn't flash back meanwhile.
            prefs.edit().remove("taps").putString("taken", all.toString()).commit();
            return all;
        }
    }

    void forgetTaken() { prefs.edit().remove("taken").commit(); }

    private JSONArray taps() { return list("taps"); }

    private JSONArray list(String key) {
        try { return new JSONArray(prefs.getString(key, "[]")); } catch (JSONException e) { return new JSONArray(); }
    }

    /** id → ticked or not, for what was tapped and isn't in the copy yet. */
    Map<String, Boolean> ticks() {
        Map<String, Boolean> out = new HashMap<>();
        for (String key : new String[] { "taken", "taps" }) {
            JSONArray all = list(key);
            for (int i = 0; i < all.length(); i++) {
                JSONObject t = all.optJSONObject(i);
                if (t == null) continue;
                String act = t.optString("act");
                if (act.equals("done")) out.put(t.optString("id"), true);
                if (act.equals("undone")) out.put(t.optString("id"), false);
            }
        }
        return out;
    }

    // ---------- times ----------

    /** A day and its minutes from midnight, on the phone's own clock: right also after a change of time zone. */
    static long millis(String date, int min) {
        return LocalDate.parse(date).atTime(LocalTime.of(min / 60, min % 60)).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli();
    }
}
