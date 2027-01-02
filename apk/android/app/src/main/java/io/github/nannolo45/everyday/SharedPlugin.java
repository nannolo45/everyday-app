package io.github.nannolo45.everyday;

import android.content.SharedPreferences;
import android.net.Uri;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

/** Between js/neighbours.js and Tom's other apps on this phone: what this one tells them (SharedProvider), what they tell it. */
@CapacitorPlugin(name = "Shared")
public class SharedPlugin extends Plugin {

    // One for what goes out, in order; one for reading, which may have to wait for Android to start the other app.
    private final ExecutorService out = Executors.newSingleThreadExecutor();
    private final ExecutorService in = Executors.newSingleThreadExecutor();

    /** { data, allow: [{ app, cert }] }: the text the other apps may read, and which apps, with the SHA-256 of their certificate. */
    @PluginMethod
    public void publish(PluginCall call) {
        out.execute(() -> {
            try {
                SharedPreferences.Editor e = SharedProvider.allowed(getContext()).edit().clear();
                JSArray allow = call.getArray("allow", new JSArray());
                for (int i = 0; i < allow.length(); i++) {
                    JSONObject a = allow.getJSONObject(i);
                    e.putString(a.getString("app"), a.getString("cert"));
                }
                if (!e.commit()) throw new IOException("Not saved");
                File to = new File(getContext().getFilesDir(), SharedProvider.FILE);
                File part = new File(to.getPath() + ".new");
                try (FileOutputStream f = new FileOutputStream(part)) {
                    f.write(call.getString("data", "{}").getBytes(StandardCharsets.UTF_8));
                    f.getFD().sync();
                }
                Files.move(part.toPath(), to.toPath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
                call.resolve();
            } catch (Exception e) { call.reject(String.valueOf(e.getMessage()), e); }
        });
    }

    /** { app, cert } → { data }, or { } when that app isn't here, isn't the real one, or has nothing for this one. */
    @PluginMethod
    public void read(PluginCall call) {
        in.execute(() -> {
            JSObject r = new JSObject();
            String app = call.getString("app", "");
            if (SharedProvider.signedWith(getContext(), app, call.getString("cert"))) {
                try (InputStream f = getContext().getContentResolver().openInputStream(Uri.parse("content://" + app + ".shared/" + SharedProvider.FILE))) {
                    if (f != null) {
                        ByteArrayOutputStream all = new ByteArrayOutputStream();
                        byte[] part = new byte[65536];
                        for (int n; (n = f.read(part)) > 0; ) all.write(part, 0, n);
                        r.put("data", all.toString("UTF-8"));
                    }
                } catch (Exception e) { r.put("problem", String.valueOf(e.getMessage())); } // an older version of that app, or never opened
            }
            call.resolve(r);
        });
    }
}
