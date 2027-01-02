package io.github.nannolo45.everyday;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.ParcelFileDescriptor;
import java.io.File;
import java.io.FileNotFoundException;
import java.security.MessageDigest;

/**
 * The door through which Tom's other apps on this phone read what this one has to tell them (js/neighbours.js): one
 * JSON file, read only. Opened only to the apps the web app named, and only when signed with the key it gave for them:
 * another app with the same name gets nothing. Ricette and Palestra have this same file, in their own package.
 */
public class SharedProvider extends ContentProvider {

    static final String FILE = "shared.json";

    /** app → the SHA-256 of the certificate it must be signed with. */
    static SharedPreferences allowed(Context ctx) { return ctx.getSharedPreferences("SharedWith", Context.MODE_PRIVATE); }

    @SuppressWarnings("deprecation")
    static boolean signedWith(Context ctx, String app, String cert) {
        if (app == null || cert == null || !cert.matches("[0-9a-f]{64}")) return false;
        PackageManager pm = ctx.getPackageManager();
        try {
            byte[] want = new byte[32];
            for (int i = 0; i < 32; i++) want[i] = (byte) Integer.parseInt(cert.substring(i * 2, i * 2 + 2), 16);
            if (Build.VERSION.SDK_INT >= 28) return pm.hasSigningCertificate(app, want, PackageManager.CERT_INPUT_SHA256);
            Signature[] all = pm.getPackageInfo(app, PackageManager.GET_SIGNATURES).signatures;
            return all != null && all.length == 1 && MessageDigest.isEqual(MessageDigest.getInstance("SHA-256").digest(all[0].toByteArray()), want);
        } catch (Exception e) {
            return false;
        }
    }

    @Override
    public boolean onCreate() { return true; }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        Context ctx = getContext();
        String app = getCallingPackage(); // Android checks that it's really the caller's
        if (ctx == null || !"r".equals(mode) || app == null || !signedWith(ctx, app, allowed(ctx).getString(app, null))) throw new SecurityException("Not for " + app);
        // A new version takes the old one's place whole, so a file being read never changes underneath.
        return ParcelFileDescriptor.open(new File(ctx.getFilesDir(), FILE), ParcelFileDescriptor.MODE_READ_ONLY);
    }

    // Nothing else can be done here.
    @Override
    public Cursor query(Uri uri, String[] projection, String selection, String[] args, String order) { return null; }

    @Override
    public String getType(Uri uri) { return "application/json"; }

    @Override
    public Uri insert(Uri uri, ContentValues values) { return null; }

    @Override
    public int delete(Uri uri, String selection, String[] args) { return 0; }

    @Override
    public int update(Uri uri, ContentValues values, String selection, String[] args) { return 0; }
}
