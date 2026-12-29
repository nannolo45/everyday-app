package io.github.nannolo45.everyday;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.security.MessageDigest;
import java.util.Map;

/**
 * Puts together a new copy of the web app in a folder: files that didn't change come from the copy the app is
 * running now, the others are downloaded. Every file must match its git hash, or nothing is installed.
 * No Android classes here, so it is tested on its own (WebBundleTest).
 */
final class WebBundle {

    interface Source {
        /** The file's bytes, or null when this source doesn't have it. */
        byte[] read(String path) throws IOException;
    }

    private WebBundle() {}

    static void build(File target, Map<String, String> files, Source current, Source remote) throws IOException {
        File tmp = new File(target.getParentFile(), target.getName() + ".tmp");
        delete(tmp);
        try {
            for (Map.Entry<String, String> f : files.entrySet()) {
                String path = f.getKey();
                if (!safe(path)) throw new IOException("bad path: " + path);
                byte[] data = current.read(path);
                if (data == null || !gitHash(data).equals(f.getValue())) {
                    data = remote.read(path);
                    if (data == null || !gitHash(data).equals(f.getValue())) throw new IOException("bad file: " + path);
                }
                File out = new File(tmp, path);
                if (!out.getParentFile().isDirectory() && !out.getParentFile().mkdirs()) throw new IOException("mkdir: " + path);
                try (OutputStream os = new FileOutputStream(out)) { os.write(data); }
            }
            if (!new File(tmp, "index.html").isFile()) throw new IOException("no index.html");
            delete(target);
            if (!tmp.renameTo(target)) throw new IOException("rename failed");
        } finally {
            delete(tmp);
        }
    }

    static boolean safe(String path) {
        if (path.isEmpty() || path.startsWith("/") || path.contains("\\")) return false;
        for (String part : path.split("/", -1)) if (part.isEmpty() || part.equals(".") || part.equals("..")) return false;
        return true;
    }

    /** The hash git gives a file: sha1("blob <size>\0" + content). */
    static String gitHash(byte[] data) throws IOException {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-1");
            md.update(("blob " + data.length + "\0").getBytes("UTF-8"));
            return hex(md.digest(data));
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IOException(e);
        }
    }

    static String hex(byte[] bytes) {
        StringBuilder s = new StringBuilder();
        for (byte b : bytes) s.append(String.format("%02x", b));
        return s.toString();
    }

    static byte[] readAll(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[16384];
        for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
        return out.toByteArray();
    }

    static void delete(File f) {
        File[] inside = f.listFiles();
        if (inside != null) for (File x : inside) delete(x);
        f.delete();
    }
}
