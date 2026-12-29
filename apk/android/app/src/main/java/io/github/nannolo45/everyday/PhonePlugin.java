package io.github.nannolo45.everyday;

import android.Manifest;
import android.app.NotificationManager;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.lang.ref.WeakReference;

/** Between js/phone.js and the reminders and widget. */
@CapacitorPlugin(name = "Phone", permissions = @Permission(alias = "notify", strings = { Manifest.permission.POST_NOTIFICATIONS }))
public class PhonePlugin extends Plugin {

    private static WeakReference<PhonePlugin> open = new WeakReference<>(null);

    @Override
    public void load() { open = new WeakReference<>(this); }

    /** Something was tapped outside the app: if the app is running, it takes it now. */
    static void tapped() {
        PhonePlugin p = open.get();
        if (p != null) p.notifyListeners("tap", new JSObject());
    }

    /** { data }: the copy of the plan, as JSON. */
    @PluginMethod
    public void set(PluginCall call) {
        try {
            Reminders.update(getContext(), call.getString("data", "{}"));
            TodayWidget.redraw(getContext());
            call.resolve();
        } catch (Exception e) { call.reject(String.valueOf(e.getMessage()), e); }
    }

    /** What was tapped since the last time: { items: [{ act, id, date }] }. */
    @PluginMethod
    public void take(PluginCall call) {
        JSObject r = new JSObject();
        r.put("items", new Snapshot(getContext()).takeTaps());
        call.resolve(r);
    }

    /** Asks for permission to notify: { allowed }. */
    @PluginMethod
    public void allow(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notify") != PermissionState.GRANTED) {
            boolean before = getPermissionState("notify") == PermissionState.DENIED;
            if (!before) { requestPermissionForAlias("notify", call, "answered"); return; }
        }
        answer(call);
    }

    @PermissionCallback
    private void answered(PluginCall call) {
        JSObject r = new JSObject();
        r.put("allowed", notifications());
        call.resolve(r);
    }

    private boolean notifications() { return getContext().getSystemService(NotificationManager.class).areNotificationsEnabled(); }

    /** Refused before, or turned off in Android: only its own settings can change that. */
    private void answer(PluginCall call) {
        boolean ok = notifications();
        if (!ok) getActivity().startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName()));
        JSObject r = new JSObject();
        r.put("allowed", ok);
        call.resolve(r);
    }

    /** Asks the Home screen to add the widget: { asked }. */
    @PluginMethod
    public void pinWidget(PluginCall call) {
        Context ctx = getContext();
        AppWidgetManager wm = ctx.getSystemService(AppWidgetManager.class);
        JSObject r = new JSObject();
        r.put("asked", wm != null && wm.isRequestPinAppWidgetSupported() && wm.requestPinAppWidget(new ComponentName(ctx, TodayWidget.class), null, null));
        call.resolve(r);
    }
}
