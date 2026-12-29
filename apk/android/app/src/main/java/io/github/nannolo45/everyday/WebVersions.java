package io.github.nannolo45.everyday;

import android.content.Context;
import android.content.SharedPreferences;
import com.getcapacitor.plugin.WebView;
import java.io.File;

/**
 * Which copy of the web app to open. A downloaded version is "on trial" until it says it started (ready());
 * if it fails to twice, the previous one comes back and that version is not offered again.
 */
final class WebVersions {

    private static final int MAX_STARTS = 2;

    private final SharedPreferences own;
    private final SharedPreferences cap;
    private final File root;

    WebVersions(Context ctx) {
        own = ctx.getSharedPreferences("EverydayUpdates", Context.MODE_PRIVATE);
        cap = ctx.getSharedPreferences(WebView.WEBVIEW_PREFS_NAME, Context.MODE_PRIVATE);
        root = new File(ctx.getFilesDir(), "web");
    }

    File folder(int version) { return new File(root, "v" + version); }

    /** Path of the copy to open; empty = the one inside the APK. */
    String path() { return cap.getString(WebView.CAP_SERVER_PATH, ""); }

    int trial() { return own.getInt("trial", 0); }

    int bad() { return own.getInt("bad", 0); }

    /** Before the web view loads. A new APK starts again from the files inside it. */
    void onStart(int apkVersion) {
        if (own.getInt("apk", 0) != apkVersion) {
            own.edit().clear().putInt("apk", apkVersion).commit();
            cap.edit().putString(WebView.CAP_SERVER_PATH, "").commit();
            WebBundle.delete(root);
            return;
        }
        int trial = trial();
        if (trial == 0) return;
        int starts = own.getInt("starts", 0);
        if (starts >= MAX_STARTS) {
            cap.edit().putString(WebView.CAP_SERVER_PATH, own.getString("previous", "")).commit();
            own.edit().putInt("bad", trial).remove("trial").remove("starts").remove("previous").commit();
        } else {
            own.edit().putInt("starts", starts + 1).commit();
        }
    }

    /** A version was downloaded: it opens at the next start, or when the user taps «Update». */
    void setTrial(int version) {
        SharedPreferences.Editor e = own.edit().putInt("trial", version).putInt("starts", 0);
        // Replacing a downloaded version that never ran: the one to go back to stays the same.
        if (trial() == 0) e.putString("previous", path());
        e.commit();
        cap.edit().putString(WebView.CAP_SERVER_PATH, folder(version).getPath()).commit();
    }

    /** The web app started: its version is good, and older copies can go. */
    void ready(int version) {
        if (trial() != 0 && trial() != version) return; // the old one is still open, the new one waits
        own.edit().remove("trial").remove("starts").remove("previous").commit();
        File[] all = root.listFiles();
        if (all != null) for (File f : all) if (!f.getPath().equals(path())) WebBundle.delete(f);
    }
}
