package io.github.nannolo45.everyday;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import androidx.core.content.pm.PackageInfoCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    /** Opened from a notification or the widget: «act» and «id» say on what. */
    static final String TAP = "io.github.nannolo45.everyday.TAP";

    private boolean starting; // Capacitor calls onNewIntent itself while starting, with the intent onCreate already kept

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        new WebVersions(this).onStart(apkVersion(this)); // before the web view picks its files
        registerPlugin(UpdaterPlugin.class);
        registerPlugin(PhonePlugin.class);
        registerPlugin(SharedPlugin.class);
        if (savedInstanceState == null) keepTap(getIntent());
        starting = true;
        super.onCreate(savedInstanceState);
        starting = false;
        EdgeToEdge.enable(this);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (!starting && keepTap(intent)) PhonePlugin.tapped();
    }

    private boolean keepTap(Intent i) {
        // Reopened from the list of recent apps, Android passes the old intent again: not a new tap.
        if (i == null || !TAP.equals(i.getAction()) || (i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return false;
        String act = i.getStringExtra("act");
        if (act == null || !act.matches("open|add|start|snooze")) return false;
        String id = i.getStringExtra("id");
        new Snapshot(this).addTap(act, id);
        Reminders.dismiss(this, id); // a notification's buttons don't close it
        return true;
    }

    static int apkVersion(Context ctx) {
        try {
            return (int) PackageInfoCompat.getLongVersionCode(ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0));
        } catch (PackageManager.NameNotFoundException e) {
            return 0;
        }
    }
}
