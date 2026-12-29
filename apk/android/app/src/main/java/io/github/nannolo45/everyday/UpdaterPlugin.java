package io.github.nannolo45.everyday;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

/** Updates from inside the app; js/appupdate.js decides when, this does the parts only Android can do. */
@CapacitorPlugin(name = "Updater")
public class UpdaterPlugin extends Plugin {

    private static final String FILES = "https://raw.githubusercontent.com/nannolo45/everyday-app/";
    private static final String APKS = "https://github.com/nannolo45/everyday-app/releases/download/";

    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private WebVersions versions;

    @Override
    public void load() { versions = new WebVersions(getContext()); }

    @PluginMethod
    public void info(PluginCall call) {
        JSObject r = new JSObject();
        r.put("build", BuildConfig.NATIVE_BUILD);
        r.put("waiting", versions.trial());
        r.put("bad", versions.bad());
        call.resolve(r);
    }

    @PluginMethod
    public void ready(PluginCall call) {
        versions.ready(call.getInt("version", 0));
        call.resolve();
    }

    /** { version, commit, files: [{ path, sha }] } */
    @PluginMethod
    public void download(PluginCall call) {
        int version = call.getInt("version", 0);
        String commit = call.getString("commit", "");
        JSArray list = call.getArray("files");
        if (version <= 0 || !commit.matches("[0-9a-f]{40}") || list == null) { call.reject("bad request"); return; }
        worker.execute(() -> {
            try {
                Map<String, String> files = new LinkedHashMap<>();
                for (int i = 0; i < list.length(); i++) {
                    JSONObject f = list.getJSONObject(i);
                    files.put(f.getString("path"), f.getString("sha"));
                }
                String now = getBridge().getServerBasePath();
                boolean bundled = !new File(now).isAbsolute();
                WebBundle.build(versions.folder(version), files, (path) -> {
                    try (InputStream in = bundled ? getContext().getAssets().open("public/" + path) : new FileInputStream(new File(now, path))) {
                        return WebBundle.readAll(in);
                    } catch (IOException e) { return null; }
                }, (path) -> {
                    HttpURLConnection c = open(FILES + commit + "/" + Uri.encode(path, "/"));
                    try (InputStream in = c.getInputStream()) { return WebBundle.readAll(in); } finally { c.disconnect(); }
                });
                versions.setTrial(version);
                call.resolve();
            } catch (Exception e) { call.reject(String.valueOf(e.getMessage()), e); }
        });
    }

    /** Opens the downloaded version now. */
    @PluginMethod
    public void apply(PluginCall call) {
        if (versions.trial() == 0) { call.reject("nothing to apply"); return; }
        call.resolve();
        getActivity().runOnUiThread(() -> {
            versions.onStart(MainActivity.apkVersion(getContext()));
            getBridge().setServerBasePath(versions.path());
        });
    }

    /** { url, sha256 }: downloads a new APK, checks it and opens Android's installer, which asks to confirm. */
    @PluginMethod
    public void installApk(PluginCall call) {
        String url = call.getString("url", "");
        String sha = call.getString("sha256", "");
        if (!url.startsWith(APKS) || url.contains("..") || !sha.matches("[0-9a-f]{64}")) { call.reject("bad request"); return; }
        if (!getContext().getPackageManager().canRequestPackageInstalls()) {
            getActivity().startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName())));
            JSObject r = new JSObject();
            r.put("needsPermission", true);
            call.resolve(r);
            return;
        }
        worker.execute(() -> {
            try {
                File dir = new File(getContext().getCacheDir(), "apk");
                WebBundle.delete(dir);
                dir.mkdirs();
                File apk = new File(dir, "everyday.apk");
                MessageDigest md = MessageDigest.getInstance("SHA-256");
                HttpURLConnection c = open(url);
                try (InputStream in = c.getInputStream(); OutputStream out = new FileOutputStream(apk)) {
                    byte[] buf = new byte[65536];
                    for (int n; (n = in.read(buf)) > 0; ) { out.write(buf, 0, n); md.update(buf, 0, n); }
                } finally { c.disconnect(); }
                if (!WebBundle.hex(md.digest()).equals(sha)) { WebBundle.delete(dir); throw new IOException("bad apk"); }
                Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", apk);
                Intent i = new Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                getActivity().startActivity(i);
                call.resolve();
            } catch (Exception e) { call.reject(String.valueOf(e.getMessage()), e); }
        });
    }

    /** { name, text }: «Save as…», because a web view can't download files by itself. */
    @PluginMethod
    public void saveFile(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType("application/json").putExtra(Intent.EXTRA_TITLE, call.getString("name", "everyday.json"));
        startActivityForResult(call, i, "fileChosen");
    }

    @ActivityCallback
    private void fileChosen(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri uri = result.getResultCode() == Activity.RESULT_OK && result.getData() != null ? result.getData().getData() : null;
        if (uri == null) { call.resolve(); return; } // cancelled
        try (OutputStream out = getContext().getContentResolver().openOutputStream(uri, "wt")) {
            out.write(call.getString("text", "").getBytes("UTF-8"));
            call.resolve();
        } catch (Exception e) { call.reject(String.valueOf(e.getMessage()), e); }
    }

    private static HttpURLConnection open(String url) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(20000);
        c.setReadTimeout(45000);
        if (c.getResponseCode() != 200) { c.disconnect(); throw new IOException("HTTP " + c.getResponseCode()); }
        return c;
    }
}
